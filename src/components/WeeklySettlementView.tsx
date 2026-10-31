import { useState, useEffect } from 'react';
import {
  Driver,
  Operation,
  DriverExpense,
  DriverPayment,
  WeeklySettlementRecord,
  Vehicle,
  University,
} from '../types';
import {
  getDrivers,
  getOperations,
  getDriverExpenses,
  getDriverPayments,
  createDriverPayment,
  updateDriverPayment,
  updateOperation,
  getWeeklySettlements,
  createWeeklySettlement,
  deleteWeeklySettlement,
  batchSettleDriverWeek,
  getVehicles,
  getUniversities,
  updateDriverExpense,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
  getArabicDayName,
  getCurrentWeekRange,
  formatOwedAmount,
  isActualOperation,
  isFuelOnlyDay,
  isMaintenanceDay,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import { Printer, Check, X, RotateCcw, Undo2 } from 'lucide-react';

interface WeeklySettlementViewProps {
  initialDriverId?: string;
}

export default function WeeklySettlementView({ initialDriverId }: WeeklySettlementViewProps) {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);

  // View Mode: single driver statement vs all drivers manager report
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');

  const defaultWeek = getCurrentWeekRange();
  const [selectedDriverId, setSelectedDriverId] = useState<string>(initialDriverId || '');
  const [startDate, setStartDate] = useState<string>(defaultWeek.start);
  const [endDate, setEndDate] = useState<string>(defaultWeek.end);

  // Single Driver State
  const [driverOps, setDriverOps] = useState<Operation[]>([]);
  const [driverExpenses, setDriverExpenses] = useState<DriverExpense[]>([]);
  const [driverPayments, setDriverPayments] = useState<DriverPayment[]>([]);

  // All Drivers State for Manager View
  const [allWeekOps, setAllWeekOps] = useState<Operation[]>([]);
  const [allWeekExpenses, setAllWeekExpenses] = useState<DriverExpense[]>([]);
  const [allWeekPayments, setAllWeekPayments] = useState<DriverPayment[]>([]);

  // Weekly Settlements History & Active Status
  const [settlements, setSettlements] = useState<WeeklySettlementRecord[]>([]);

  // Modal State for advance deduction & installment carry-over
  const [advanceDeductAmount, setAdvanceDeductAmount] = useState<number>(0);
  const [settlementNotes, setSettlementNotes] = useState<string>('');

  const [settlementSuccessMsg, setSettlementSuccessMsg] = useState('');
  const [isConfirmSettlementOpen, setIsConfirmSettlementOpen] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const loadData = async () => {
    const [drvs, vehs, unis] = await Promise.all([
      getDrivers(),
      getVehicles(),
      getUniversities(),
    ]);
    setDrivers(drvs);
    setVehicles(vehs);
    setUniversities(unis);

    if (!selectedDriverId && drvs.length > 0) {
      setSelectedDriverId(drvs[0].id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadWeekData = async () => {
    const [allOps, allExpenses, allPayments, allSettlements] = await Promise.all([
      getOperations({ start_date: startDate, end_date: endDate }),
      getDriverExpenses({ startDate, endDate }),
      getDriverPayments({ startDate, endDate }),
      getWeeklySettlements(),
    ]);

    const filteredWeekExp = allExpenses.filter(
      (e) => e.date >= startDate && e.date <= endDate
    );
    const filteredWeekPay = allPayments.filter(
      (p) => p.date >= startDate && p.date <= endDate
    );

    setAllWeekOps(allOps);
    setAllWeekExpenses(filteredWeekExp);
    setAllWeekPayments(filteredWeekPay);
    setSettlements(allSettlements);

    if (selectedDriverId) {
      const dOps = allOps.filter((o) => o.driver_id === selectedDriverId);
      const dExp = filteredWeekExp.filter((e) => e.driver_id === selectedDriverId && e.status !== 'rejected');
      const dPay = filteredWeekPay.filter((p) => p.driver_id === selectedDriverId);

      dOps.sort((a, b) => a.date.localeCompare(b.date));
      dExp.sort((a, b) => a.date.localeCompare(b.date));
      dPay.sort((a, b) => a.date.localeCompare(b.date));

      setDriverOps(dOps);
      setDriverExpenses(dExp);
      setDriverPayments(dPay);
    }
  };

  useEffect(() => {
    if (!startDate || !endDate) return;
    const timer = setTimeout(() => {
      loadWeekData();
    }, 120);
    return () => clearTimeout(timer);
  }, [selectedDriverId, startDate, endDate]);

  useEffect(() => {
    const handleChanged = () => {
      if (startDate && endDate) {
        loadWeekData();
      }
    };
    window.addEventListener('marsilia-expenses-changed', handleChanged);
    window.addEventListener('marsilia_data_changed', handleChanged);
    return () => {
      window.removeEventListener('marsilia-expenses-changed', handleChanged);
      window.removeEventListener('marsilia_data_changed', handleChanged);
    };
  }, [startDate, endDate]);

  const activeDriver = drivers.find((d) => d.id === selectedDriverId);
  const activeVehicle = vehicles.find((v) => v.driver_id === selectedDriverId);
  const activeUniversity = universities.find((u) => u.id === activeVehicle?.university_id);

  const currentSettlement = settlements.find(
    (s) => s.driver_id === selectedDriverId && s.start_date === startDate && s.end_date === endDate
  );
  const isSettled = Boolean(currentSettlement);

  const getNextWeekStartDate = (currEnd: string) => {
    try {
      const d = new Date(currEnd);
      d.setDate(d.getDate() + 1);
      return d.toISOString().split('T')[0];
    } catch {
      return getTodayString();
    }
  };
  const nextWeekStartDate = getNextWeekStartDate(endDate);

  // Operations breakdown for selected driver
  const universityOps = driverOps.filter((o) => o.operation_type === 'university');
  const tripOps = driverOps.filter((o) => o.operation_type === 'trip');

  // Actual paying operations (excluding fuel-only days and maintenance days)
  const actualUniversityOps = universityOps.filter(isActualOperation);
  const actualTripOps = tripOps.filter(isActualOperation);
  const totalActualTripsCount = actualUniversityOps.length + actualTripOps.length;

  // 1. جامعة (القبض + الكارتة)
  const totalUniPay = universityOps.reduce((sum, o) => sum + (o.driver_amount || 0), 0);
  const totalUniTolls = universityOps.reduce((sum, o) => sum + (o.toll_amount || 0), 0);
  const totalUniversityWithTolls = totalUniPay + totalUniTolls;

  // 2. مشاوير (القبض + الكارتة)
  const totalTripPay = tripOps.reduce((sum, o) => sum + (o.driver_amount || 0), 0);
  const totalTripTolls = tripOps.reduce((sum, o) => sum + (o.toll_amount || 0), 0);
  const totalTripsWithTolls = totalTripPay + totalTripTolls;

  // 3. مصاريف (من جيبه)
  const totalReimbursements = driverExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  // إجمالي الكارتات والسلف
  const totalTolls = totalUniTolls + totalTripTolls;
  const totalAdvances = driverPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  // 4. مجموعهم
  const totalGrossDue = totalUniversityWithTolls + totalTripsWithTolls + totalReimbursements;
  const netDueThursday = totalGrossDue - totalAdvances;

  // Calculate manager table for all drivers
  const managerDriversSummary = drivers.map((drv) => {
    const dOps = allWeekOps.filter((o) => o.driver_id === drv.id);
    const dExp = allWeekExpenses.filter((e) => e.driver_id === drv.id && e.status !== 'rejected');
    const dPay = allWeekPayments.filter((p) => p.driver_id === drv.id);

    // Actual operations count excluding fuel-only and maintenance
    const actualDOps = dOps.filter(isActualOperation);

    const dUniPay = dOps
      .filter((o) => o.operation_type === 'university')
      .reduce((s, o) => s + (o.driver_amount || 0), 0);
    const dUniTolls = dOps
      .filter((o) => o.operation_type === 'university')
      .reduce((s, o) => s + (o.toll_amount || 0), 0);

    const dTripPay = dOps
      .filter((o) => o.operation_type === 'trip')
      .reduce((s, o) => s + (o.driver_amount || 0), 0);
    const dTripTolls = dOps
      .filter((o) => o.operation_type === 'trip')
      .reduce((s, o) => s + (o.toll_amount || 0), 0);

    const totalDriverPay = dUniPay + dTripPay;
    const totalDriverTolls = dUniTolls + dTripTolls;
    const totalDriverExpenses = dExp.reduce((s, e) => s + (e.amount || 0), 0);
    const totalDriverAdvances = dPay.reduce((s, p) => s + (p.amount || 0), 0);

    const totalDriverGross = totalDriverPay + totalDriverTolls + totalDriverExpenses;

    const drvSettlement = settlements.find(
      (s) => s.driver_id === drv.id && s.start_date === startDate && s.end_date === endDate
    );
    const isDrvSettled = Boolean(drvSettlement);
    const netDue = isDrvSettled ? 0 : totalDriverGross - totalDriverAdvances;

    const assignedVeh = vehicles.find((v) => v.driver_id === drv.id);

    // Has driver actually worked during this period?
    const hasWorked = actualDOps.length > 0 || totalDriverPay > 0 || totalDriverTolls > 0;

    return {
      driver: drv,
      vehicle: assignedVeh,
      totalPay: totalDriverPay,
      totalTolls: totalDriverTolls,
      totalExpenses: totalDriverExpenses,
      grossDue: totalDriverGross,
      advances: totalDriverAdvances,
      netDue,
      tripsCount: actualDOps.length,
      hasWorked,
      isSettled: isDrvSettled,
      settlement: drvSettlement,
    };
  });

  const managerTotalPay = managerDriversSummary.reduce((s, d) => s + d.totalPay, 0);
  const managerTotalTolls = managerDriversSummary.reduce((s, d) => s + d.totalTolls, 0);
  const managerTotalExpenses = managerDriversSummary.reduce((s, d) => s + d.totalExpenses, 0);
  const managerTotalGross = managerDriversSummary.reduce((s, d) => s + d.grossDue, 0);
  const managerTotalAdvances = managerDriversSummary.reduce((s, d) => s + d.advances, 0);
  const managerTotalNetDue = managerDriversSummary.reduce((s, d) => s + d.netDue, 0);

  const shiftWeek = (direction: 'prev' | 'next') => {
    const currentStart = new Date(startDate);
    const dayShift = direction === 'next' ? 7 : -7;
    currentStart.setDate(currentStart.getDate() + dayShift);

    const currentEnd = new Date(endDate);
    currentEnd.setDate(currentEnd.getDate() + dayShift);

    setStartDate(currentStart.toISOString().split('T')[0]);
    setEndDate(currentEnd.toISOString().split('T')[0]);
  };

  const handleFullSettlement = () => {
    if (!selectedDriverId) return;
    setAdvanceDeductAmount(totalAdvances);
    setSettlementNotes('');
    setIsConfirmSettlementOpen(true);
  };

  const handleConfirmFullSettlement = async () => {
    if (!selectedDriverId || !activeDriver || isSettling) return;
    setIsSettling(true);
    try {
      const deductAmt = totalAdvances > 0 ? Math.min(totalAdvances, Math.max(0, Number(advanceDeductAmount) || 0)) : 0;
      const carriedOver = totalAdvances > 0 ? Math.max(0, totalAdvances - deductAmt) : 0;
      const netPaid = totalGrossDue - deductAmt;

      const opIdsToSettle = driverOps.filter((o) => !o.is_settled).map((o) => o.id);
      const expIdsToPay = driverExpenses.filter((e) => !e.is_paid || e.status !== 'paid').map((e) => e.id);

      const paymentUpdates: { id: string; amount: number; notes?: string }[] = [];
      let carriedOverAdv: { amount: number; nextWeekDate: string; description: string; notes: string } | undefined;

      if (carriedOver > 0) {
        const dPayments = driverPayments.filter((p) => p.driver_id === selectedDriverId);
        if (dPayments.length === 1) {
          paymentUpdates.push({
            id: dPayments[0].id,
            amount: deductAmt,
            notes: `${dPayments[0].notes || ''} [خُصم ${deductAmt} ج.م ورُحّل ${carriedOver} ج.م للأسبوع القادم]`.trim(),
          });
        } else if (dPayments.length > 1) {
          let remainingToDeduct = deductAmt;
          for (const p of dPayments) {
            if (remainingToDeduct >= p.amount) {
              remainingToDeduct -= p.amount;
            } else if (remainingToDeduct > 0) {
              paymentUpdates.push({
                id: p.id,
                amount: remainingToDeduct,
                notes: `${p.notes || ''} [متبقي مخصوم جزئياً]`.trim(),
              });
              remainingToDeduct = 0;
            } else {
              paymentUpdates.push({
                id: p.id,
                amount: 0,
                notes: `رُحّلت بالكامل للأسبوع القادم`,
              });
            }
          }
        }

        carriedOverAdv = {
          amount: carriedOver,
          nextWeekDate: nextWeekStartDate,
          description: `سلفة مرحلة من أسبوع (${startDate} إلى ${endDate})`,
          notes: `متبقي سلفة (${carriedOver} ج.م) مرحل من تسوية الأسبوع السابق للسائق ${activeDriver.name}`,
        };
      }

      // Single atomic batch operation!
      await batchSettleDriverWeek({
        driverId: selectedDriverId,
        driverName: activeDriver.name,
        startDate,
        endDate,
        operationIds: opIdsToSettle,
        expenseIds: expIdsToPay,
        paymentUpdates,
        carriedOverAdvance: carriedOverAdv,
        settlementRecord: {
          driver_id: selectedDriverId,
          start_date: startDate,
          end_date: endDate,
          settled_at: getTodayString(),
          gross_due: totalGrossDue,
          advances_deducted: deductAmt,
          advances_carried_over: carriedOver,
          net_paid: netPaid,
          notes: settlementNotes || `تسوية أسبوعية للسائق ${activeDriver.name}`,
        },
      });

      setSettlementSuccessMsg(
        `تمت تصفية وتسوية حساب السائق ${activeDriver.name} بنجاح للأسبوع (${startDate} إلى ${endDate})` +
          (carriedOver > 0 ? ` • تم ترحيل ${formatCurrency(carriedOver)} للأسبوع القادم.` : '')
      );
      setTimeout(() => setSettlementSuccessMsg(''), 7000);
      setIsConfirmSettlementOpen(false);
      await loadWeekData();
    } catch (err) {
      console.error('Error during full settlement:', err);
    } finally {
      setIsSettling(false);
    }
  };

  const handleUndoSettlement = async () => {
    if (!currentSettlement) return;
    try {
      await deleteWeeklySettlement(currentSettlement.id);
      window.dispatchEvent(new CustomEvent('marsilia_data_changed'));
      window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
      setSettlementSuccessMsg(`تم إلغاء تصفية الأسبوع وإعادة فتح الحساب بنجاح.`);
      setTimeout(() => setSettlementSuccessMsg(''), 5000);
      await loadWeekData();
    } catch (err) {
      console.error('Error undoing settlement:', err);
    }
  };

  const handleExportSinglePdf = async () => {
    if (!activeDriver) return;
    setIsExportingPdf(true);
    try {
      await printOfficialReport({
        title: ` حساب السائق ${activeDriver.name}`,
        period: `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`,
        metaItems: [
          { label: 'السائق', value: activeDriver.name },
          { label: 'الهاتف', value: activeDriver.phone || '—' },
          { label: 'السيارة', value: activeVehicle?.name || '—' },
          // { label: 'الخط / الجامعة', value: activeUniversity?.name || '—' },
        ],
        summaryCards: [
          { label: ' شغل الجامعات والكارتة', value: formatCurrency(totalUniversityWithTolls) },
          // { label: '2. المشاوير والكارتة', value: formatCurrency(totalTripsWithTolls) },
          ...(totalReimbursements > 0
            ? [{ label: ' مصاريف للسائق', value: formatCurrency(totalReimbursements) }]
            : []),
          { label: 'الإجمالي', value: formatCurrency(totalGrossDue) },
          ...(totalAdvances > 0
            ? [{ label: 'سلف مخصومة', value: `-  ${formatCurrency(totalAdvances)}` }]
            : []),
          {
            label: netDueThursday < 0 ? 'الصافي (مطلوب من السائق)' : 'الصافي',
            value: netDueThursday < 0
              ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(netDueThursday))}</span>`
              : formatCurrency(netDueThursday),
            highlight: true,
          },
        ],
        tables: [
          ...(universityOps.length > 0
            ? [
                {
                  title: `تشغيلات الجامعات (${actualUniversityOps.length} تشغيلة)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'اليوم والتاريخ', align: 'center' as const, render: (op: any) => `${getArabicDayName(op.date)} ${op.date}` },
                    {
                      header: 'الجامعة / المكان',
                      align: 'right' as const,
                      render: (op: any) => {
                        if (isMaintenanceDay(op)) return 'صيانة';
                        if (isFuelOnlyDay(op)) return '-';
                        return op.description || activeUniversity?.name || 'الجامعة';
                      },
                    },
                    { header: ' الحساب', align: 'center' as const, render: (op: any) => (op.is_settled ? 'خالص ✔' : '—') },
                    {
                      header: 'قبض السائق',
                      align: 'left' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount),
                    },
                    {
                      header: 'الكارتة',
                      align: 'left' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.toll_amount ? '—' : formatCurrency(op.toll_amount),
                    },
                    {
                      header: 'الإجمالي (قبض + كارتة)',
                      align: 'left' as const,
                      render: (op: any) => {
                        const total = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                        return (isMaintenanceDay(op) || isFuelOnlyDay(op)) && total === 0 ? '—' : formatCurrency(total);
                      },
                    },
                  ],
                  rows: universityOps,
                  footerCells: [
                    { colSpan: 4, content: 'الإجمالي:', align: 'right' as const },
                    {
                      content: formatCurrency(universityOps.reduce((s: number, o: any) => s + (Number(o.driver_amount) || 0), 0)),
                      align: 'left' as const,
                    },
                    {
                      content: formatCurrency(universityOps.reduce((s: number, o: any) => s + (Number(o.toll_amount) || 0), 0)),
                      align: 'left' as const,
                    },
                    { content: formatCurrency(totalUniversityWithTolls), align: 'left' as const },
                  ],
                },
              ]
            : []),
          ...(tripOps.length > 0
            ? [
                {
                  title: `المشاوير والرحلات الخارجية (${actualTripOps.length} مشوار)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'اليوم والتاريخ', align: 'center' as const, render: (op: any) => `${getArabicDayName(op.date)} ${op.date}` },
                    {
                      header: 'بيان المشوار',
                      align: 'right' as const,
                      render: (op: any) => {
                        if (isMaintenanceDay(op)) return 'صيانة';
                        if (isFuelOnlyDay(op)) return '-';
                        return op.description || 'مشوار';
                      },
                    },
                    {
                      header: 'قبض السائق',
                      align: 'left' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount),
                    },
                    {
                      header: 'الكارتة',
                      align: 'left' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.toll_amount ? '—' : formatCurrency(op.toll_amount),
                    },
                    {
                      header: 'الإجمالي',
                      align: 'left' as const,
                      render: (op: any) => {
                        const total = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                        return (isMaintenanceDay(op) || isFuelOnlyDay(op)) && total === 0 ? '—' : formatCurrency(total);
                      },
                    },
                  ],
                  rows: tripOps,
                  footerCells: [
                    { colSpan: 3, content: 'إجمالي المشاوير:', align: 'right' as const },
                    { content: '', align: 'center' as const },
                    { content: '', align: 'center' as const },
                    { content: formatCurrency(totalTripsWithTolls), align: 'left' as const },
                  ],
                },
              ]
            : []),
          ...(driverExpenses.length > 0
            ? [
                {
                  title: `المصاريف  (${driverExpenses.length})`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', key: 'date', align: 'center' as const },
                    { header: 'المصاريف', key: 'description', align: 'right' as const },
                    { header: 'المبلغ ', align: 'left' as const, render: (e: any) => formatCurrency(e.amount) },
                  ],
                  rows: driverExpenses,
                  footerCells: [
                    { colSpan: 3, content: 'إجمالي المصاريف :', align: 'right' as const },
                    { content: formatCurrency(totalReimbursements), align: 'left' as const },
                  ],
                },
              ]
            : []),
          ...(totalAdvances > 0 && driverPayments.length > 0
            ? [
                {
                  title: `السلف النقدية  (${driverPayments.length} سلفة)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', key: 'date', align: 'center' as const },
                    { header: 'السلفة ', key: 'notes', align: 'right' as const },
                    {
                      header: 'مبلغ السلفة',
                      align: 'left' as const,
                      render: (p: any) => `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(p.amount)}</span>`,
                    },
                  ],
                  rows: driverPayments,
                  footerCells: [
                    { colSpan: 3, content: 'إجمالي السلف المخصومة:', align: 'right' as const },
                    {
                      content: `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(totalAdvances)}</span>`,
                      align: 'left' as const,
                    },
                  ],
                },
              ]
            : []),
        ],
      });
    } catch (err) {
      console.error('Error generating driver statement:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportManagerPdf = async () => {
    setIsExportingPdf(true);
    try {
      // Exclude registered drivers who did NOT work during this period
      const activeDriversToPrint = managerDriversSummary.filter((d) => d.hasWorked);

      if (activeDriversToPrint.length === 0) {
        alert('لا يوجد أي سائقين قاموا بتشغيلات خلال هذه الفترة.');
        return;
      }

      const activeTotalPay = activeDriversToPrint.reduce((s, d) => s + d.totalPay, 0);
      const activeTotalTolls = activeDriversToPrint.reduce((s, d) => s + d.totalTolls, 0);
      const activeTotalExpenses = activeDriversToPrint.reduce((s, d) => s + d.totalExpenses, 0);
      const activeTotalGross = activeDriversToPrint.reduce((s, d) => s + d.grossDue, 0);
      const activeTotalAdvances = activeDriversToPrint.reduce((s, d) => s + d.advances, 0);
      const activeTotalNetDue = activeDriversToPrint.reduce((s, d) => s + d.netDue, 0);

      await printOfficialReport({
        title: 'حساب السائقين الاسبوعي',
        period: `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`,
        metaItems: [{ label: 'عدد السائقين الفعليين', value: `${activeDriversToPrint.length} سائق` }],
        summaryCards: [
          { label: 'إجمالي قبض السائقين', value: formatCurrency(activeTotalPay) },
          { label: 'إجمالي الكارتات', value: formatCurrency(activeTotalTolls) },
          ...(activeTotalExpenses > 0
            ? [{ label: 'إجمالي المصاريف', value: formatCurrency(activeTotalExpenses) }]
            : []),
          { label: 'الإجمالي', value: formatCurrency(activeTotalGross) },
          ...(activeTotalAdvances > 0
            ? [{ label: 'إجمالي السلف', value: `-  ${formatCurrency(activeTotalAdvances)}` }]
            : []),
          {
            label: activeTotalNetDue < 0 ? 'الصافي بعد الخصم (مطلوب من السائقين)' : 'الصافي بعد الخصم',
            value: activeTotalNetDue < 0
              ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(activeTotalNetDue))}</span>`
              : formatCurrency(activeTotalNetDue),
            highlight: true,
          },
        ],
        tables: [
          {
            title: `حساب السائقين (${activeDriversToPrint.length} سائق)`,
            columns: [
              { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
              { header: 'السائق', align: 'right' as const, render: (r: any) => r.driver.name },
              { header: 'السيارة', align: 'right' as const, render: (r: any) => r.vehicle?.name || '—' },
              { header: 'قبض السائق', align: 'left' as const, render: (r: any) => formatCurrency(r.totalPay) },
              { header: 'الكارتة', align: 'left' as const, render: (r: any) => formatCurrency(r.totalTolls) },
              { header: 'المصاريف', align: 'left' as const, render: (r: any) => formatCurrency(r.totalExpenses) },
              { header: 'الإجمالي', align: 'left' as const, render: (r: any) => formatCurrency(r.grossDue) },
              {
                header: 'السلف',
                align: 'left' as const,
                render: (r: any) =>
                  r.advances > 0 ? `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(r.advances)}</span>` : '—',
              },
              {
                header: 'الصافي ',
                align: 'left' as const,
                render: (r: any) =>
                  r.netDue < 0
                    ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(r.netDue))}</span>`
                    : formatCurrency(r.netDue),
              },
            ],
            rows: activeDriversToPrint,
            footerCells: [
              { colSpan: 3, content: 'الإجمالي:', align: 'right' as const },
              { content: formatCurrency(activeTotalPay), align: 'left' as const },
              { content: formatCurrency(activeTotalTolls), align: 'left' as const },
              { content: formatCurrency(activeTotalExpenses), align: 'left' as const },
              { content: formatCurrency(activeTotalGross), align: 'left' as const },
              {
                content: activeTotalAdvances > 0 ? `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(activeTotalAdvances)}</span>` : '—',
                align: 'left' as const,
              },
              {
                content: activeTotalNetDue < 0
                  ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(activeTotalNetDue))}</span>`
                  : formatCurrency(activeTotalNetDue),
                align: 'left' as const,
              },
            ],
          },
        ],
      });
    } catch (err) {
      console.error('Error generating manager report:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            الحسابات الأسبوعية للسائقين
          </h1>
        </div>

        {/* View Switcher Tabs & Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => setViewMode('single')}
              className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'single'
                  ? 'bg-slate-900 text-white font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>حساب سائق</span>
            </button>
            <button
              onClick={() => setViewMode('all')}
              className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'all'
                  ? 'bg-slate-900 text-white font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>كشف مجمع</span>
            </button>
          </div>

          {viewMode === 'single' ? (
            <button
              type="button"
              onClick={handleExportSinglePdf}
              disabled={isExportingPdf || !activeDriver}
              className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title="طباعة كشف الحساب الأسبوعي"
              aria-label="طباعة كشف الحساب الأسبوعي"
            >
              <Printer className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExportManagerPdf}
              disabled={isExportingPdf}
              className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title="طباعة كشف حسابات الإدارة"
              aria-label="طباعة كشف حسابات الإدارة"
            >
              <Printer className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Success Banner */}
      {settlementSuccessMsg && (
        <div className="bg-slate-100 border border-slate-300 text-slate-800 px-3.5 py-2.5 rounded-md flex items-center gap-2 text-xs font-medium">
          <span>{settlementSuccessMsg}</span>
        </div>
      )}

      {/* Date Range & Driver Selector Bar */}
      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        {viewMode === 'single' ? (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">السائق:</span>
            <select
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="px-2.5 py-1 border border-slate-200 rounded-md text-xs font-bold text-slate-900 bg-slate-50 focus:bg-white focus:border-slate-400 outline-none cursor-pointer"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.phone ? `(${d.phone})` : ''}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 font-semibold text-slate-700">
            <span>عرض لكل السائقين ({drivers.length} سائق)</span>
          </div>
        )}

        {/* Week Picker */}
        <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200">
          <button
            onClick={() => shiftWeek('prev')}
            className="px-2 py-0.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200 transition cursor-pointer font-bold"
            title="الأسبوع السابق"
          >
            السابق
          </button>
          <span className="text-slate-500 text-[11px]">من:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-1.5 py-0.5 border border-slate-200 rounded bg-white text-xs outline-none focus:border-slate-400 font-mono"
          />
          <span className="text-slate-500 text-[11px]">إلى:</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-1.5 py-0.5 border border-slate-200 rounded bg-white text-xs outline-none focus:border-slate-400 font-mono"
          />
          <button
            onClick={() => shiftWeek('next')}
            className="px-2 py-0.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200 transition cursor-pointer font-bold"
            title="الأسبوع القادم"
          >
            التالي
          </button>
        </div>
      </div>

      {/* VIEW MODE 1: SINGLE DRIVER STATEMENT */}
      {viewMode === 'single' && (
        <div className="space-y-5">
          {/* Summary Panel */}
          <div className="bg-white rounded-lg p-5 border border-slate-200 shadow-2xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4 pb-3.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                  <span>الحساب الأسبوعي:</span>
                  <span className="text-slate-900 font-bold">{activeDriver?.name || 'اختر سائق'}</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  الفترة: {formatArabicDate(startDate)} إلى {formatArabicDate(endDate)} • السيارة: {activeVehicle?.name || '—'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right sm:text-left">
                  <span className="text-[10px] text-slate-500 block">
                    {isSettled ? ' الحساب' : 'الصافي'}
                  </span>
                  {isSettled ? (
                    <div className="flex flex-col items-end">
                      <span className="text-lg sm:text-xl font-black font-mono text-emerald-700">
                        0 ج.م
                      </span>
                      <span className="text-[10px] text-emerald-600 font-bold">
                        (خالص ومسوى للأسبوع)
                      </span>
                    </div>
                  ) : (
                    <span className={`text-lg sm:text-xl font-black font-mono ${netDueThursday < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                      {netDueThursday < 0 ? `-  ${formatCurrency(Math.abs(netDueThursday))} (عليه)` : formatCurrency(netDueThursday)}
                    </span>
                  )}
                </div>

                {isSettled ? (
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-md font-bold text-xs flex items-center gap-1.5 shadow-2xs">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>حساب خالص ✔</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleUndoSettlement}
                      className="px-2.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1"
                      title="إلغاء التصفية وإعادة فتح الحساب"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>إلغاء التصفية</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleFullSettlement}
                    disabled={totalGrossDue === 0 && totalAdvances === 0}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 shadow-2xs"
                  >
                    <span>تم تخليص الحساب</span>
                  </button>
                )}
              </div>
            </div>

            {/* Settled Details Banner if settled */}
            {isSettled && currentSettlement && (
              <div className="bg-emerald-50/90 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>تمت تصفية وتسوية حساب هذا الأسبوع:</strong> تم صرف صافي {formatCurrency(currentSettlement.net_paid)} نقداً للسائق بتاريخ {formatArabicDate(currentSettlement.settled_at)}.
                  </span>
                </div>
                {currentSettlement.advances_carried_over > 0 && (
                  <span className="px-2.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-xs">
                    رُحّل {formatCurrency(currentSettlement.advances_carried_over)} سلفة للأسبوع القادم
                  </span>
                )}
              </div>
            )}

            {/* 4 Summary Boxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Box 1: الجامعة + الكارتة */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    الجامعة والكارتة
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {universityOps.length} يوم
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-slate-900 mt-1">
                  {formatCurrency(totalUniversityWithTolls)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-slate-200 text-[11px] text-slate-600">
                  <span>القبض: <strong className="font-mono text-slate-900">{formatCurrency(totalUniPay)}</strong></span>
                  <span>الكارتة: <strong className="font-mono text-slate-700">{formatCurrency(totalUniTolls)}</strong></span>
                </div>
              </div>

              {/* Box 2: المشاوير الخارجية + الكارتة */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    المشاوير والكارتة
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {tripOps.length} رحلة
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-slate-900 mt-1">
                  {formatCurrency(totalTripsWithTolls)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-slate-200 text-[11px] text-slate-600">
                  <span>القبض: <strong className="font-mono text-slate-900">{formatCurrency(totalTripPay)}</strong></span>
                  <span>الكارتة: <strong className="font-mono text-slate-700">{formatCurrency(totalTripTolls)}</strong></span>
                </div>
              </div>

              {/* Box 3: مصاريف السائق */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    مصاريف السائق
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {driverExpenses.length} مصروف
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-slate-900 mt-1">
                  {formatCurrency(totalReimbursements)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-slate-200 text-[11px] text-slate-500">
                  <span>{isSettled ? 'تمت تسويتها بالكامل' : 'مصاريف للسائق'}</span>
                </div>
              </div>

              {/* Box 4: الإجمالي والصافي */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-900">
                    الإجمالي
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-slate-900 mt-1">
                  {formatCurrency(totalGrossDue)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-slate-200 text-[11px] text-slate-600">
                  <span>السلف: <strong className={`font-mono ${totalAdvances > 0 ? 'text-rose-600 font-bold' : 'text-slate-900'}`}>{totalAdvances > 0 ? `-  ${formatCurrency(totalAdvances)}` : '0 ج.م'}</strong></span>
                  <span>الصافي: <strong className={`font-mono font-bold ${isSettled ? 'text-emerald-700' : netDueThursday < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{isSettled ? '0 ج.م (خالص ✔)' : netDueThursday < 0 ? `-  ${formatCurrency(Math.abs(netDueThursday))} (عليه)` : formatCurrency(netDueThursday)}</strong></span>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Tables */}
          <div className="space-y-5">
            {/* Operations Table */}
            <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs">
                <h3 className="font-bold text-slate-800">
                  الجامعة والمشاوير (من السبت الي الخميس)
                </h3>
                <span className="font-mono font-bold text-slate-700">
                  الإجمالي: {formatCurrency(totalUniversityWithTolls + totalTripsWithTolls)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-2.5 px-3.5">التاريخ</th>
                      <th className="py-2.5 px-3.5">اليوم</th>
                      <th className="py-2.5 px-3.5 text-center"> الحساب</th>
                      <th className="py-2.5 px-3.5">النوع</th>
                      <th className="py-2.5 px-3.5">السيارة</th>
                      <th className="py-2.5 px-3.5">المكان</th>
                      <th className="py-2.5 px-3.5">قبض السائق</th>
                      <th className="py-2.5 px-3.5">الكارتة</th>
                      <th className="py-2.5 px-3.5">إجمالي اليوم</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {driverOps.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          لا يوجد
                        </td>
                      </tr>
                    ) : (
                      driverOps.map((op) => {
                        const dayTotal = (op.driver_amount || 0) + (op.toll_amount || 0);
                        const veh = vehicles.find((v) => v.id === op.vehicle_id);
                        const isMaint = isMaintenanceDay(op);
                        const isFuelOnly = isFuelOnlyDay(op);
                        return (
                          <tr
                            key={op.id}
                            className={`transition ${
                              isMaint
                                ? 'bg-rose-50/70 hover:bg-rose-100/70 text-rose-800'
                                : isFuelOnly
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-600 font-mono">
                              {formatArabicDate(op.date)}
                            </td>
                            <td className="py-2.5 px-3.5 font-bold text-slate-900">
                              {getArabicDayName(op.date)}
                            </td>
                            <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                              {op.is_settled ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                                  <span>خالص</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 text-xs">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                  isMaint
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : isFuelOnly
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {isMaint
                                  ? 'صيانة'
                                  : isFuelOnly
                                  ? 'تفويل فقط'
                                  : op.operation_type === 'university'
                                  ? 'جامعة'
                                  : 'رحلة / خارجي'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-slate-700 whitespace-nowrap">
                              {veh ? veh.name : '—'}
                            </td>
                            <td className="py-2.5 px-3.5 text-slate-800">
                              {(() => {
                                if (isMaint) {
                                  return (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-black text-rose-700 bg-rose-100 border border-rose-300">
                                      صيانة
                                    </span>
                                  );
                                }
                                if (isFuelOnly) {
                                  return <span className="font-bold text-slate-500 text-base">-</span>;
                                }
                                const desc = (op.description || '').trim();
                                const isUniv =
                                  !desc ||
                                  desc === 'الجامعة' ||
                                  desc === 'جامعة' ||
                                  desc === 'الجامعه' ||
                                  desc === 'جامعه' ||
                                  desc === 'تشغيل مارسيليا';
                                if (!isUniv && op.operation_type === 'university') {
                                  return (
                                    <span className="text-red-600 font-bold">
                                      {desc}
                                    </span>
                                  );
                                }
                                return <span>{desc || (op.operation_type === 'university' ? 'الجامعة' : 'رحلة')}</span>;
                              })()}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900">
                              {(isMaint || isFuelOnly) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount)}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600">
                              {(isMaint || isFuelOnly) && !op.toll_amount
                                ? '—'
                                : op.toll_amount
                                ? formatCurrency(op.toll_amount)
                                : '0 ج.م'}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900">
                              {(isMaint || isFuelOnly) && dayTotal === 0 ? '—' : formatCurrency(dayTotal)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {driverOps.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-50 font-bold border-t border-slate-200">
                        <td colSpan={6} className="py-2.5 px-3.5 text-slate-800">
                          الإجمالي
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900">
                          {formatCurrency(totalUniPay + totalTripPay)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-slate-700">
                          {formatCurrency(totalTolls)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900">
                          {formatCurrency(totalUniversityWithTolls + totalTripsWithTolls)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Expenses & Advances Side by Side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Out-of-pocket expenses */}
              <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs">
                  <h3 className="font-bold text-slate-800">
                    مصاريف دفعها السائق
                  </h3>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(totalReimbursements)}
                  </span>
                </div>
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                      <th className="py-2 px-3">التاريخ</th>
                      <th className="py-2 px-3">الوصف</th>
                      <th className="py-2 px-3">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {driverExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          لا يوجد
                        </td>
                      </tr>
                    ) : (
                      driverExpenses.map((e) => (
                        <tr key={e.id}>
                          <td className="py-2 px-3 font-mono text-slate-600">{formatArabicDate(e.date)}</td>
                          <td className="py-2 px-3 font-bold text-slate-800">{e.description || e.category}</td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900">
                            {formatCurrency(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Advances / Payments */}
              <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs">
                  <h3 className="font-bold text-slate-800">
                    سُلف
                  </h3>
                  <span className={`font-mono font-bold ${totalAdvances > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                    {totalAdvances > 0 ? `-  ${formatCurrency(totalAdvances)}` : '0 ج.م'}
                  </span>
                </div>
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[11px]">
                      <th className="py-2 px-3">التاريخ</th>
                      <th className="py-2 px-3">السلفة</th>
                      <th className="py-2 px-3">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {driverPayments.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          لا يوجد
                        </td>
                      </tr>
                    ) : (
                      driverPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-mono text-slate-600">{formatArabicDate(p.date)}</td>
                          <td className="py-2 px-3 text-slate-600">{p.notes || 'سلفة'}</td>
                          <td className="py-2 px-3 font-mono font-bold text-rose-600">
                            -  {formatCurrency(p.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: ALL DRIVERS MANAGER SUMMARY TABLE */}
      {viewMode === 'all' && (
        <div className="space-y-5">
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
            <div className="p-4 bg-slate-50 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                كشف حسابات السائقين الإجمالي (خاص بالإدارة)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                الفترة من {formatArabicDate(startDate)} إلى {formatArabicDate(endDate)}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                    <th className="py-2.5 px-3">م</th>
                    <th className="py-2.5 px-3">اسم السائق</th>
                    <th className="py-2.5 px-3">السيارة</th>
                    <th className="py-2.5 px-3">مجموع القبض</th>
                    <th className="py-2.5 px-3">الكارتة</th>
                    <th className="py-2.5 px-3">مصاريف من جيبه</th>
                    <th className="py-2.5 px-3">الإجمالي</th>
                    <th className="py-2.5 px-3">السلف</th>
                    <th className="py-2.5 px-3">الصافي</th>
                    <th className="py-2.5 px-3 text-center no-print">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {managerDriversSummary.map((item, index) => (
                    <tr key={item.driver.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-2.5 px-3 font-mono text-slate-400">{index + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {item.driver.name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {item.vehicle ? item.vehicle.name : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                        {formatCurrency(item.totalPay)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {formatCurrency(item.totalTolls)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {formatCurrency(item.totalExpenses)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                        {formatCurrency(item.grossDue)}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {item.advances > 0 ? (
                          <span className="text-rose-600 font-bold">-  {formatCurrency(item.advances)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {item.isSettled ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-emerald-700">0 ج.م</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">خالص ✔</span>
                          </div>
                        ) : item.netDue < 0 ? (
                          <span className="text-rose-600 font-black">{`-  ${formatCurrency(Math.abs(item.netDue))} (عليه)`}</span>
                        ) : (
                          <span className="font-bold text-slate-900">{formatCurrency(item.netDue)}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center no-print">
                        <button
                          onClick={() => {
                            setSelectedDriverId(item.driver.id);
                            setViewMode('single');
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold transition cursor-pointer"
                        >
                          عرض الكشف
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 text-slate-900 font-bold border-t border-slate-200 text-xs">
                    <td colSpan={3} className="py-3 px-3 font-bold">
                      الإجمالي لكل السائقين ({managerDriversSummary.length} سائق)
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {formatCurrency(managerTotalPay)}
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {formatCurrency(managerTotalTolls)}
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {formatCurrency(managerTotalExpenses)}
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {formatCurrency(managerTotalGross)}
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {managerTotalAdvances > 0 ? (
                        <span className="text-rose-600 font-bold">-  {formatCurrency(managerTotalAdvances)}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className={`py-3 px-3 font-mono font-black ${managerTotalNetDue < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                      {managerTotalNetDue < 0 ? `-  ${formatCurrency(Math.abs(managerTotalNetDue))} (عليه)` : formatCurrency(managerTotalNetDue)}
                    </td>
                    <td className="py-3 px-3 no-print"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Comprehensive Weekly Settlement Modal with Advance Installment Option */}
      {isConfirmSettlementOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto" dir="rtl">
            <div className="flex items-center justify-between border-b border-slate-150 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  تسوية وتصفية حساب السائق: {activeDriver?.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  الفترة: من {formatArabicDate(startDate)} إلى {formatArabicDate(endDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmSettlementOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Financial Summary */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block text-[11px]">مستحقات الشغل والكارتات:</span>
                <span className="font-bold font-mono text-slate-900 text-sm">
                  {formatCurrency(totalUniversityWithTolls + totalTripsWithTolls)}
                </span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block text-[11px]">مصاريف مدفوعة من السائق:</span>
                <span className="font-bold font-mono text-slate-900 text-sm">
                  {formatCurrency(totalReimbursements)}
                </span>
              </div>
              <div className="col-span-2 bg-slate-100/70 p-2.5 rounded-xl border border-slate-200 flex justify-between items-center">
                <span className="text-slate-700 font-semibold text-xs">الإجمالي للسائق:</span>
                <span className="font-bold font-mono text-slate-900 text-base">
                  {formatCurrency(totalGrossDue)}
                </span>
              </div>
            </div>

            {/* Advances & Installment / Carry-over Section */}
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <span>سلف مسجلة على السائق هذا الأسبوع:</span>
                </span>
                <span className="font-bold font-mono text-amber-900 text-sm">
                  {formatCurrency(totalAdvances)}
                </span>
              </div>

              {totalAdvances > 0 ? (
                <div className="space-y-2.5 pt-2 border-t border-amber-200/60">
                  <label className="text-xs font-semibold text-slate-700 block">
                    كم تريد أن تخصم من السلفة هذا الأسبوع؟
                  </label>
                  
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="0"
                        max={totalAdvances}
                        step="100"
                        value={advanceDeductAmount}
                        onChange={(e) => {
                          const val = Math.min(totalAdvances, Math.max(0, Number(e.target.value) || 0));
                          setAdvanceDeductAmount(val);
                        }}
                        className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold font-mono text-slate-900 focus:border-slate-500 outline-hidden"
                      />
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-bold pointer-events-none">
                        ج.م
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setAdvanceDeductAmount(totalAdvances)}
                        className="px-2 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold transition cursor-pointer"
                      >
                        خصم الكل
                      </button>
                      {totalAdvances >= 1000 && (
                        <button
                          type="button"
                          onClick={() => setAdvanceDeductAmount(1000)}
                          className="px-2 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold transition cursor-pointer"
                        >
                          1000 ج.م
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAdvanceDeductAmount(0)}
                        className="px-2 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-semibold transition cursor-pointer"
                      >
                        ترحيل الكل
                      </button>
                    </div>
                  </div>

                  {/* Carried over amount dynamic preview */}
                  {totalAdvances - Number(advanceDeductAmount || 0) > 0 ? (
                    <div className="bg-white/80 p-2.5 rounded-lg border border-amber-300 text-xs text-amber-950 space-y-1">
                      <div className="flex items-center justify-between font-bold">
                        <span>المتبقي للترحيل للأسبوع القادم:</span>
                        <span className="text-amber-800 font-mono text-sm">
                          {formatCurrency(totalAdvances - Number(advanceDeductAmount || 0))}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        سيتم ترحيل هذا المبلغ تلقائياً كسلفة تبدأ في الأسبوع القادم من تاريخ <strong>{formatArabicDate(nextWeekStartDate)}</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="text-[11px] text-emerald-700 font-medium">
                      سيتم خصم كامل السلفة هذا الأسبوع ولن يرحل أي متبقي.
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  لا توجد سلف مسجلة على السائق في هذا الأسبوع.
                </p>
              )}
            </div>

            {/* Net Amount to Pay */}
            <div className="bg-slate-900 text-white rounded-xl p-3.5 flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-300 block">الصافي المطلوب صرفه للسائق نقداً الآن:</span>
                <span className="text-[11px] text-slate-400">
                  ({totalGrossDue} مستحق - {totalAdvances > 0 ? Number(advanceDeductAmount || 0) : 0} مخصوم سلفة)
                </span>
              </div>
              <span className="text-xl sm:text-2xl font-black font-mono text-emerald-400">
                {formatCurrency(totalGrossDue - (totalAdvances > 0 ? Number(advanceDeductAmount || 0) : 0))}
              </span>
            </div>

            {/* Optional Notes */}
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                ملاحظات التسوية (اختياري):
              </label>
              <input
                type="text"
                placeholder="مثال: تم خصم 1000 من السلفة والباقي يرحل للأسبوع القادم..."
                value={settlementNotes}
                onChange={(e) => setSettlementNotes(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:border-slate-400 outline-hidden"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-150">
              <button
                type="button"
                onClick={() => setIsConfirmSettlementOpen(false)}
                disabled={isSettling}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={handleConfirmFullSettlement}
                disabled={isSettling}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white rounded-lg text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSettling ? (
                  <span>جاري التسوية...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>تأكيد تصفير الحساب</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}