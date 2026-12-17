import { notifyInfo } from '../services/notify';
import { useState, useEffect, useRef } from 'react';
import {
  saveDraft,
  readDraft,
  clearDraft,
  draftAgeText,
  DRAFT_MAX_AGE_MS,
  type StoredDraft,
} from '../services/draft';
import { toNumber } from '../utils/numbers';
import { isDriverExpenseDue, sumDueDriverExpenses } from '../utils/driverExpenseStatus';
import { advancesDeductedInWeek, sumAdvances } from '../utils/driverAdvances';
import { toLocalDateString } from '../utils/dates';
import {
  Driver,
  Operation,
  DriverExpense,
  DriverPayment,
  Vehicle,
  University,
  WeeklySettlementRecord,
} from '../types';
import {
  getDrivers,
  getOperations,
  getDriverExpenses,
  getDriverPayments,
  getVehicles,
  getUniversities,
  getWeeklySettlements,
  settleDriverWeek,
  STORAGE_KEYS,
  subscribeDataChanged,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
  getArabicDayName,
  getCurrentWeekRange,
  formatOwedAmount,
  toArabicDigits,
  isActualOperation,
  isFuelOnlyDay,
  isMaintenanceDay,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import { Printer, ShieldCheck, History } from 'lucide-react';
import ConfirmModal from './ConfirmModal';
import { useAccess } from '../context/AccessContext';

interface WeeklySettlementViewProps {
  initialDriverId?: string;
  readOnly?: boolean;
}

interface WeeklyDraft {
  driverId: string;
  startDate: string;
  endDate: string;
  viewMode: 'single' | 'all';
}

const WEEKLY_DRAFT_KEY = 'marsilia_weekly_settlement_draft';

export default function WeeklySettlementView({
  initialDriverId,
  readOnly = false,
}: WeeklySettlementViewProps) {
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

  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Approving a week, and the history of weeks already approved.
  const [settlements, setSettlements] = useState<WeeklySettlementRecord[]>([]);
  const [settleBusy, setSettleBusy] = useState(false);
  const [confirmSettle, setConfirmSettle] = useState(false);
  const [settleMessage, setSettleMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // «فيه مسودة من ...» — where he was last time on this screen.
  const [draftPrompt, setDraftPrompt] = useState<StoredDraft<WeeklyDraft> | null>(null);
  const draftWatch = useRef(false);

  useEffect(() => {
    const stored = readDraft<WeeklyDraft>(WEEKLY_DRAFT_KEY);
    if (!stored || Date.now() - stored.savedAt > DRAFT_MAX_AGE_MS) {
      if (stored) clearDraft(WEEKLY_DRAFT_KEY);
      return;
    }
    const sameWeek =
      stored.value.startDate === startDate && stored.value.endDate === endDate;
    const sameDriver = stored.value.driverId === (initialDriverId || '');
    if (!sameWeek || !sameDriver) setDraftPrompt(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draftWatch.current) {
      draftWatch.current = true;
      return;
    }
    if (!selectedDriverId) return;
    saveDraft<WeeklyDraft>(WEEKLY_DRAFT_KEY, { driverId: selectedDriverId, startDate, endDate, viewMode });
  }, [selectedDriverId, startDate, endDate, viewMode]);

  const resumeDraft = () => {
    if (!draftPrompt) return;
    const draft = draftPrompt.value;
    setSelectedDriverId(draft.driverId);
    setStartDate(draft.startDate);
    setEndDate(draft.endDate);
    setViewMode(draft.viewMode);
    setDraftPrompt(null);
  };

  const discardDraft = () => {
    clearDraft(WEEKLY_DRAFT_KEY);
    setDraftPrompt(null);
  };
  // Approving is the owner's call; the database enforces it too, this just
  // avoids offering a button that would refuse.
  const access = useAccess();

  const loadSettlements = async () => {
    try {
      const rows = await getWeeklySettlements();
      setSettlements(rows);
    } catch (err) {
      console.warn('Could not load saved settlements:', err);
    }
  };

  const loadData = async () => {
    const [drvs, vehs, unis] = await Promise.all([
      getDrivers(),
      getVehicles(),
      getUniversities(),
    ]);
    setDrivers(drvs);
    setVehicles(vehs);
    setUniversities(unis);
    await loadSettlements();

    if (!selectedDriverId && drvs.length > 0) {
      setSelectedDriverId(drvs[0].id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadWeekData = async () => {
    const [allOps, allExpenses, allPayments] = await Promise.all([
      getOperations({ start_date: startDate, end_date: endDate }),
      getDriverExpenses({ startDate, endDate }),
      // Advances carry over: every advance up to the end of the week, not
      // only ones taken inside it — unpaid ones are deducted below.
      getDriverPayments({ endDate }),
    ]);

    const filteredWeekExp = allExpenses.filter(
      (e) => e.date >= startDate && e.date <= endDate
    );
    const filteredWeekPay = allPayments.filter((p) => p.date <= endDate);

    setAllWeekOps(allOps);
    setAllWeekExpenses(filteredWeekExp);
    setAllWeekPayments(filteredWeekPay);

    if (selectedDriverId) {
      const dOps = allOps.filter((o) => o.driver_id === selectedDriverId);
      // Only expenses still due belong in this week's settlement: one already
      // paid or approved was reimbursed outside it and must not be due again.
      const dExp = filteredWeekExp.filter((e) => e.driver_id === selectedDriverId && isDriverExpenseDue(e));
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
    // Only the tables this screen reads.
    const unsubscribeDataChanged = subscribeDataChanged(
      [
        STORAGE_KEYS.OPERATIONS,
        STORAGE_KEYS.DRIVER_EXPENSES,
        STORAGE_KEYS.DRIVER_PAYMENTS,
        STORAGE_KEYS.DRIVERS,
        STORAGE_KEYS.VEHICLES,
        STORAGE_KEYS.UNIVERSITIES,
      ],
      handleChanged
    );
    return () => {
      window.removeEventListener('marsilia-expenses-changed', handleChanged);
      unsubscribeDataChanged();
    };
  }, [startDate, endDate]);

  const activeDriver = drivers.find((d) => d.id === selectedDriverId);
  const activeVehicle = vehicles.find((v) => v.driver_id === selectedDriverId);
  const activeUniversity = universities.find((u) => u.id === activeVehicle?.university_id);



  // Operations breakdown for selected driver
  const universityOps = driverOps.filter((o) => o.operation_type === 'university');
  const tripOps = driverOps.filter((o) => o.operation_type === 'trip');

  // Actual paying operations (excluding fuel-only days and maintenance days)
  const actualUniversityOps = universityOps.filter(isActualOperation);
  const actualTripOps = tripOps.filter(isActualOperation);
  const totalActualTripsCount = actualUniversityOps.length + actualTripOps.length;

  // 1. جامعة (القبض + الكارتة)
  const totalUniPay = universityOps.reduce((sum, o) => sum + toNumber(o.driver_amount), 0);
  const totalUniTolls = universityOps.reduce((sum, o) => sum + toNumber(o.toll_amount), 0);
  const totalUniversityWithTolls = totalUniPay + totalUniTolls;

  // 2. مشاوير (القبض + الكارتة)
  const totalTripPay = tripOps.reduce((sum, o) => sum + toNumber(o.driver_amount), 0);
  const totalTripTolls = tripOps.reduce((sum, o) => sum + toNumber(o.toll_amount), 0);
  const totalTripsWithTolls = totalTripPay + totalTripTolls;

  // 3. مصاريف (من جيبه)
  const totalReimbursements = sumDueDriverExpenses(driverExpenses);

  // إجمالي الكارتات والسلف
  const totalTolls = totalUniTolls + totalTripTolls;
  const deductedAdvances = advancesDeductedInWeek(
    driverPayments,
    selectedDriverId,
    endDate,
    settlements.find(
      (s) => s.driver_id === selectedDriverId && s.start_date === startDate && s.end_date === endDate
    )?.id
  );
  const totalAdvances = sumAdvances(deductedAdvances);

  // 4. مجموعهم
  const totalGrossDue = totalUniversityWithTolls + totalTripsWithTolls + totalReimbursements;
  const netDueThursday = totalGrossDue - totalAdvances;

  // What is left over when he owes the company becomes an advance on the week
  // that follows, so next week's statement opens with it instead of starting
  // from zero and hiding the difference.
  const carriedOver = netDueThursday < 0 ? Math.abs(netDueThursday) : 0;
  const nextWeekStart = (() => {
    if (!endDate) return endDate;
    const d = new Date(`${endDate}T12:00:00`);
    do {
      d.setDate(d.getDate() + 1);
    } while (d.getDay() !== 6); // Saturday starts the week
    return toLocalDateString(d);
  })();

  const driverSettlements = settlements.filter((s) => s.driver_id === selectedDriverId);
  const existingSettlement = driverSettlements.find(
    (s) => s.start_date === startDate && s.end_date === endDate
  );
  const hasWeekWork =
    driverOps.length > 0 || driverExpenses.length > 0 || deductedAdvances.length > 0;

  const handleApproveSettlement = async () => {
    if (!activeDriver) return;
    setConfirmSettle(false);
    setSettleBusy(true);
    setSettleMessage(null);
    try {
      const result = await settleDriverWeek({
        driverId: activeDriver.id,
        startDate,
        endDate,
        operationIds: driverOps.filter((o) => !o.is_settled).map((o) => o.id),
        expenseIds: driverExpenses.filter(isDriverExpenseDue).map((e) => e.id),
        // This screen does not edit payments; corrections happen on the
        // payments screen before the week is approved.
        paymentUpdates: [],
        grossDue: totalGrossDue,
        advancesDeducted: totalAdvances,
        carriedOver,
        netPaid: netDueThursday,
        notes: '',
        nextWeekDate: nextWeekStart,
        settledAt: '',
      });
      setSettleMessage({ kind: result.ok ? 'ok' : 'error', text: result.message });
      if (result.ok) clearDraft(WEEKLY_DRAFT_KEY);
      if (result.ok) {
        await Promise.all([loadWeekData(), loadSettlements()]);
      }
    } finally {
      setSettleBusy(false);
    }
  };

  // Calculate manager table for all drivers
  const managerDriversSummary = drivers.map((drv) => {
    const dOps = allWeekOps.filter((o) => o.driver_id === drv.id);
    const dExp = allWeekExpenses.filter((e) => e.driver_id === drv.id && isDriverExpenseDue(e));
    const dPay = advancesDeductedInWeek(
      allWeekPayments,
      drv.id,
      endDate,
      settlements.find(
        (s) => s.driver_id === drv.id && s.start_date === startDate && s.end_date === endDate
      )?.id
    );

    // Actual operations count excluding fuel-only and maintenance
    const actualDOps = dOps.filter(isActualOperation);

    const dUniPay = dOps
      .filter((o) => o.operation_type === 'university')
      .reduce((s, o) => s + toNumber(o.driver_amount), 0);
    const dUniTolls = dOps
      .filter((o) => o.operation_type === 'university')
      .reduce((s, o) => s + toNumber(o.toll_amount), 0);

    const dTripPay = dOps
      .filter((o) => o.operation_type === 'trip')
      .reduce((s, o) => s + toNumber(o.driver_amount), 0);
    const dTripTolls = dOps
      .filter((o) => o.operation_type === 'trip')
      .reduce((s, o) => s + toNumber(o.toll_amount), 0);

    const totalDriverPay = dUniPay + dTripPay;
    const totalDriverTolls = dUniTolls + dTripTolls;
    const totalDriverExpenses = sumDueDriverExpenses(dExp);
    const totalDriverAdvances = dPay.reduce((s, p) => s + toNumber(p.amount), 0);

    const totalDriverGross = totalDriverPay + totalDriverTolls + totalDriverExpenses;

    const netDue = totalDriverGross - totalDriverAdvances;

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

    setStartDate(toLocalDateString(currentStart));
    setEndDate(toLocalDateString(currentEnd));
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
              ? `-  ${formatCurrency(Math.abs(netDueThursday))}`
              : formatCurrency(netDueThursday),
            highlight: true,
          },
        ],
        tables: [
          ...(universityOps.length > 0
            ? [
                {
                  screenStyle: true,
                  title: `تشغيلات الجامعات (${actualUniversityOps.length} تشغيلة)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'اليوم والتاريخ', align: 'center' as const, render: (op: any) => `${getArabicDayName(op.date)} ${op.date}` },
                    {
                      header: 'الجامعة / المكان',
                      align: 'center' as const,
                      render: (op: any) => {
                        if (isMaintenanceDay(op)) return 'صيانة';
                        if (isFuelOnlyDay(op)) return '-';
                        return op.description || activeUniversity?.name || 'الجامعة';
                      },
                    },
                    {
                      header: 'قبض السائق',
                      align: 'center' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount),
                    },
                    {
                      header: 'الكارتة',
                      align: 'center' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.toll_amount ? '—' : formatCurrency(op.toll_amount),
                    },
                    {
                      header: 'الإجمالي (قبض + كارتة)',
                      align: 'center' as const,
                      render: (op: any) => {
                        const total = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                        return (isMaintenanceDay(op) || isFuelOnlyDay(op)) && total === 0 ? '—' : formatCurrency(total);
                      },
                    },
                  ],
                  rows: universityOps,
                  footerCells: [
                    { colSpan: 3, content: 'الإجمالي:', align: 'center' as const },
                    {
                      content: formatCurrency(universityOps.reduce((s: number, o: any) => s + (Number(o.driver_amount) || 0), 0)),
                      align: 'center' as const,
                    },
                    {
                      content: formatCurrency(universityOps.reduce((s: number, o: any) => s + (Number(o.toll_amount) || 0), 0)),
                      align: 'center' as const,
                    },
                    { content: formatCurrency(totalUniversityWithTolls), align: 'center' as const },
                  ],
                },
              ]
            : []),
          ...(tripOps.length > 0
            ? [
                {
                  screenStyle: true,
                  title: `المشاوير والرحلات الخارجية (${actualTripOps.length} مشوار)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'اليوم والتاريخ', align: 'center' as const, render: (op: any) => `${getArabicDayName(op.date)} ${op.date}` },
                    {
                      header: 'بيان المشوار',
                      align: 'center' as const,
                      render: (op: any) => {
                        if (isMaintenanceDay(op)) return 'صيانة';
                        if (isFuelOnlyDay(op)) return '-';
                        return op.description || 'مشوار';
                      },
                    },
                    {
                      header: 'قبض السائق',
                      align: 'center' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount),
                    },
                    {
                      header: 'الكارتة',
                      align: 'center' as const,
                      render: (op: any) =>
                        (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.toll_amount ? '—' : formatCurrency(op.toll_amount),
                    },
                    {
                      header: 'الإجمالي',
                      align: 'center' as const,
                      render: (op: any) => {
                        const total = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                        return (isMaintenanceDay(op) || isFuelOnlyDay(op)) && total === 0 ? '—' : formatCurrency(total);
                      },
                    },
                  ],
                  rows: tripOps,
                  footerCells: [
                    { colSpan: 3, content: 'إجمالي المشاوير:', align: 'center' as const },
                    { content: '', align: 'center' as const },
                    { content: '', align: 'center' as const },
                    { content: formatCurrency(totalTripsWithTolls), align: 'center' as const },
                  ],
                },
              ]
            : []),
          ...(driverExpenses.length > 0
            ? [
                {
                  screenStyle: true,
                  title: `المصاريف  (${driverExpenses.length})`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', key: 'date', align: 'center' as const },
                    { header: 'المصاريف', key: 'description', align: 'center' as const },
                    { header: 'المبلغ ', align: 'center' as const, render: (e: any) => formatCurrency(e.amount) },
                  ],
                  rows: driverExpenses,
                  footerCells: [
                    { colSpan: 3, content: 'إجمالي المصاريف :', align: 'center' as const },
                    { content: formatCurrency(totalReimbursements), align: 'center' as const },
                  ],
                },
              ]
            : []),
          ...(totalAdvances > 0 && deductedAdvances.length > 0
            ? [
                {
                  screenStyle: true,
                  title: `السلف النقدية  (${deductedAdvances.length} سلفة)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', key: 'date', align: 'center' as const },
                    { header: 'السلفة ', key: 'notes', align: 'center' as const },
                    { header: 'الحالة', align: 'center' as const, render: (p: any) => (p.is_repaid ? 'تم السداد' : 'لسه') },
                    {
                      header: 'مبلغ السلفة',
                      align: 'center' as const,
                      render: (p: any) => `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(p.amount)}</span>`,
                    },
                  ],
                  rows: deductedAdvances,
                  footerCells: [
                    { colSpan: 4, content: 'إجمالي السلف المخصومة:', align: 'center' as const },
                    {
                      content: `-  ${formatCurrency(totalAdvances)}`, negative: true,
                      align: 'center' as const,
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
        notifyInfo('لا يوجد أي سائقين قاموا بتشغيلات خلال هذه الفترة.');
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
              ? `-  ${formatCurrency(Math.abs(activeTotalNetDue))}`
              : formatCurrency(activeTotalNetDue),
            highlight: true,
          },
        ],
        tables: [
          {
            screenStyle: true,
            title: `حساب السائقين (${activeDriversToPrint.length} سائق)`,
            columns: [
              { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
              { header: 'السائق', align: 'center' as const, render: (r: any) => r.driver.name },
              { header: 'السيارة', align: 'center' as const, render: (r: any) => r.vehicle?.name || '—' },
              { header: 'قبض السائق', align: 'center' as const, render: (r: any) => formatCurrency(r.totalPay) },
              { header: 'الكارتة', align: 'center' as const, render: (r: any) => formatCurrency(r.totalTolls) },
              { header: 'المصاريف', align: 'center' as const, render: (r: any) => formatCurrency(r.totalExpenses) },
              { header: 'الإجمالي', align: 'center' as const, render: (r: any) => formatCurrency(r.grossDue) },
              {
                header: 'السلف',
                align: 'center' as const,
                render: (r: any) =>
                  r.advances > 0 ? `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(r.advances)}</span>` : '—',
              },
              {
                header: 'الصافي ',
                align: 'center' as const,
                render: (r: any) =>
                  r.netDue < 0
                    ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(r.netDue))}</span>`
                    : formatCurrency(r.netDue),
              },
            ],
            rows: activeDriversToPrint,
            footerCells: [
              { colSpan: 3, content: 'الإجمالي:', align: 'center' as const },
              { content: formatCurrency(activeTotalPay), align: 'center' as const },
              { content: formatCurrency(activeTotalTolls), align: 'center' as const },
              { content: formatCurrency(activeTotalExpenses), align: 'center' as const },
              { content: formatCurrency(activeTotalGross), align: 'center' as const },
              {
                content: activeTotalAdvances > 0 ? `-  ${formatCurrency(activeTotalAdvances)}` : '—', negative: activeTotalAdvances > 0,
                align: 'center' as const,
              },
              {
                content: activeTotalNetDue < 0
                  ? `-  ${formatCurrency(Math.abs(activeTotalNetDue))}`
                  : formatCurrency(activeTotalNetDue),
                negative: activeTotalNetDue < 0,
                align: 'center' as const,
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
      {draftPrompt && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-line rounded-xl px-3.5 py-2.5 shadow-card">
          <span className="text-xs text-slate-700">
            فيه مسودة {draftAgeText(draftPrompt.savedAt)} — تحب تكمّل من عندها؟
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resumeDraft}
              className="px-3 py-1 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold transition cursor-pointer"
            >
              كمّل
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="px-3 py-1 rounded-xl border border-line text-slate-700 text-xs font-semibold hover:bg-canvas transition cursor-pointer"
            >
              من الأول
            </button>
          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">
            الحسابات الأسبوعية للسائقين
          </h1>
        </div>

        {/* View Switcher Tabs & Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md border border-line text-xs font-semibold">
            <button
              onClick={() => setViewMode('single')}
              className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'single'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              <span>حساب سائق</span>
            </button>
            <button
              onClick={() => setViewMode('all')}
              className={`px-3 py-1 rounded transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'all'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'text-slate-600 hover:text-ink'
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
              className="p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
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
              className="p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title="طباعة كشف حسابات الإدارة"
              aria-label="طباعة كشف حسابات الإدارة"
            >
              <Printer className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Date Range & Driver Selector Bar */}
      <div className="bg-white p-3 rounded-xl border border-line shadow-card flex flex-wrap items-center justify-between gap-3 text-xs">
        {viewMode === 'single' ? (
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">السائق:</span>
            <select
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="px-2.5 py-1 border border-line rounded-md text-xs font-bold text-ink bg-canvas focus:bg-white focus:border-slate-400 outline-none cursor-pointer"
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
        <div className="flex items-center gap-1.5 bg-canvas px-2.5 py-1 rounded-md border border-line">
          <button
            onClick={() => shiftWeek('prev')}
            className="px-2 py-0.5 rounded text-slate-600 hover:text-ink hover:bg-slate-200 transition cursor-pointer font-bold"
            title="الأسبوع السابق"
          >
            السابق
          </button>
          <span className="text-slate-500 text-[11px]">من:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-1.5 py-0.5 border border-line rounded bg-white text-xs outline-none focus:border-slate-400 font-mono"
          />
          <span className="text-slate-500 text-[11px]">إلى:</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-1.5 py-0.5 border border-line rounded bg-white text-xs outline-none focus:border-slate-400 font-mono"
          />
          <button
            onClick={() => shiftWeek('next')}
            className="px-2 py-0.5 rounded text-slate-600 hover:text-ink hover:bg-slate-200 transition cursor-pointer font-bold"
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
          <div className="bg-white rounded-xl p-5 border border-line shadow-card">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4 pb-3.5 border-b border-slate-100">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-ink flex items-center gap-1.5">
                  <span>الحساب الأسبوعي:</span>
                  <span className="text-ink font-bold">{activeDriver?.name || 'اختر سائق'}</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  الفترة: {formatArabicDate(startDate)} إلى {formatArabicDate(endDate)} • السيارة: {activeVehicle?.name || '—'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right sm:text-left">
                  <span className="text-[11px] text-slate-500 block">
                    الصافي
                  </span>
                  <span className={`text-lg sm:text-xl font-bold font-mono ${netDueThursday < 0 ? 'text-slate-600' : 'text-ink'}`}>
                    {netDueThursday < 0 ? `-  ${formatCurrency(Math.abs(netDueThursday))} (عليه)` : formatCurrency(netDueThursday)}
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Summary Boxes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Box 1: الجامعة + الكارتة */}
              <div className="bg-canvas border border-line rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    الجامعة والكارتة
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    {universityOps.length} يوم
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-ink mt-1">
                  {formatCurrency(totalUniversityWithTolls)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-line text-[11px] text-slate-600">
                  <span>القبض: <strong className="font-mono text-ink">{formatCurrency(totalUniPay)}</strong></span>
                  <span>الكارتة: <strong className="font-mono text-slate-700">{formatCurrency(totalUniTolls)}</strong></span>
                </div>
              </div>

              {/* Box 2: المشاوير الخارجية + الكارتة */}
              <div className="bg-canvas border border-line rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    المشاوير والكارتة
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    {tripOps.length} رحلة
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-ink mt-1">
                  {formatCurrency(totalTripsWithTolls)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-line text-[11px] text-slate-600">
                  <span>القبض: <strong className="font-mono text-ink">{formatCurrency(totalTripPay)}</strong></span>
                  <span>الكارتة: <strong className="font-mono text-slate-700">{formatCurrency(totalTripTolls)}</strong></span>
                </div>
              </div>

              {/* Box 3: مصاريف السائق */}
              <div className="bg-canvas border border-line rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-700">
                    مصاريف السائق
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    {driverExpenses.length} مصروف
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-ink mt-1">
                  {formatCurrency(totalReimbursements)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-line text-[11px] text-slate-500">
                  <span>مصاريف للسائق</span>
                </div>
              </div>

              {/* Box 4: الإجمالي والصافي */}
              <div className="bg-canvas border border-line rounded-md p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-ink">
                    الإجمالي
                  </span>
                </div>
                <p className="text-lg font-bold font-mono text-ink mt-1">
                  {formatCurrency(totalGrossDue)}
                </p>
                <div className="flex items-center justify-between pt-1.5 mt-2 border-t border-line text-[11px] text-slate-600">
                  <span>السلف: <strong className={`font-mono ${totalAdvances > 0 ? 'text-slate-600 font-bold' : 'text-ink'}`}>{totalAdvances > 0 ? `-  ${formatCurrency(totalAdvances)}` : '0 ج.م'}</strong></span>
                  <span>الصافي: <strong className={`font-mono font-bold ${netDueThursday < 0 ? 'text-slate-600' : 'text-ink'}`}>{netDueThursday < 0 ? `-  ${formatCurrency(Math.abs(netDueThursday))} (عليه)` : formatCurrency(netDueThursday)}</strong></span>
                </div>
              </div>
            </div>
          </div>

          {/* Approving the week */}
          <div
            className={`rounded-xl border p-4 shadow-card ${
              existingSettlement ? 'bg-canvas/70 border-line' : 'bg-white border-line'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <span>تصفية الأسبوع</span>
                </h3>
                {existingSettlement ? (
                  <p className="text-[11px] text-slate-800 mt-1 font-bold leading-relaxed">
                    الأسبوع ده متصفّى ومتسجل في السحابة
                    {existingSettlement.settled_at ? ` بتاريخ ${existingSettlement.settled_at}` : ''}
                    {existingSettlement.settled_by ? ` — اعتمده ${existingSettlement.settled_by}` : ''}.
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    {carriedOver > 0
                      ? `عليه ${formatCurrency(carriedOver)} وهتتحوّل سلفة على أسبوع ${formatArabicDate(nextWeekStart)}.`
                      : netDueThursday > 0
                        ? `المطلوب دفعه للسواق ${formatCurrency(netDueThursday)}.`
                        : 'مفيش مبلغ مستحق في الأسبوع ده.'}
                  </p>
                )}
                {settleMessage && (
                  <p
                    className={`text-[11px] mt-1.5 font-bold leading-relaxed ${
                      settleMessage.kind === 'ok' ? 'text-slate-800' : 'text-slate-600'
                    }`}
                  >
                    {settleMessage.text}
                  </p>
                )}
              </div>

              {!existingSettlement && !access.isAdmin && (
                <span className="text-[11px] font-bold text-slate-500 shrink-0">
                  للمدير فقط
                </span>
              )}

              {!existingSettlement && access.isAdmin && (
                <button
                  type="button"
                  onClick={() => setConfirmSettle(true)}
                  disabled={settleBusy || !hasWeekWork || readOnly}
                  title={!hasWeekWork ? 'مفيش شغل مسجل في الأسبوع ده' : undefined}
                  className={`px-3.5 py-2 rounded-md text-xs font-bold transition shrink-0 ${
                    settleBusy || !hasWeekWork || readOnly
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-brand-700 hover:bg-brand-800 text-white cursor-pointer'
                  }`}
                >
                  {settleBusy ? 'بيتصفّى…' : 'اعتماد تصفية الأسبوع'}
                </button>
              )}
            </div>

            {driverSettlements.length > 0 && (
              <div className="mt-3 pt-3 border-t border-line/80">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-[11px] font-bold text-slate-700">تصفيات سابقة</span>
                </div>
                <div className="space-y-1">
                  {driverSettlements.slice(0, 6).map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-600 font-mono"
                    >
                      <span className="font-bold text-slate-800">
                        {formatArabicDate(s.start_date)} ← {formatArabicDate(s.end_date)}
                      </span>
                      <span>الإجمالي {formatCurrency(toNumber(s.gross_due))}</span>
                      <span>السلف {formatCurrency(toNumber(s.advances_deducted))}</span>
                      <span className={toNumber(s.net_paid) < 0 ? 'text-slate-600 font-bold' : 'text-ink font-bold'}>
                        الصافي {formatCurrency(toNumber(s.net_paid))}
                      </span>
                      {toNumber(s.advances_carried_over) > 0 && (
                        <span className="text-slate-700 font-bold">
                          مرحّل {formatCurrency(toNumber(s.advances_carried_over))}
                        </span>
                      )}
                      <span className="text-slate-400">
                        {s.settled_at ? formatArabicDate(s.settled_at.replace('T', ' ').slice(0, 10)) : ''}
                        {s.settled_at && s.settled_at.length > 10 ? (
                          <span dir="ltr"> {toArabicDigits(s.settled_at.replace('T', ' ').slice(11, 16))}</span>
                        ) : null}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <ConfirmModal
              isOpen={confirmSettle}
              title="اعتماد تصفية الأسبوع"
              message={
                `هيتم اعتماد تصفية ${activeDriver?.name || ''} لأسبوع ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}. ` +
                `العمليات هتتقفل، المصاريف هتتعلّم مدفوعة، والسجل هيتحفظ في السحابة.` +
                (carriedOver > 0
                  ? ` والباقي عليه ${formatCurrency(carriedOver)} هيتحوّل سلفة على أسبوع ${formatArabicDate(nextWeekStart)}.`
                  : '') +
                ' التصفية مش بتتكرر لنفس الأسبوع.'
              }
              confirmText="اعتماد"
              cancelText="رجوع"
              isDeleting={settleBusy}
              onConfirm={handleApproveSettlement}
              onCancel={() => setConfirmSettle(false)}
            />
          </div>

          {/* Detailed Tables */}
          <div className="space-y-5">
            {/* Operations Table */}
            <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
              <div className="p-3 bg-canvas border-b border-line flex justify-between items-center text-xs">
                <h3 className="font-bold text-slate-800">
                  الجامعة والمشاوير
                </h3>
                <span className="font-mono font-bold text-slate-700">
                  الإجمالي: {formatCurrency(totalUniversityWithTolls + totalTripsWithTolls)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
                      <th className="py-2.5 px-3.5">التاريخ</th>
                      <th className="py-2.5 px-3.5">اليوم</th>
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
                        <td colSpan={8} className="py-8 text-center text-slate-400">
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
                                ? 'bg-canvas/70 hover:bg-slate-100/70 text-slate-800'
                                : isFuelOnly
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : 'hover:bg-canvas/70'
                            }`}
                          >
                            <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-600 font-mono">
                              {formatArabicDate(op.date)}
                            </td>
                            <td className="py-2.5 px-3.5 font-bold text-ink">
                              {getArabicDayName(op.date)}
                            </td>
                            <td className="py-2.5 px-3.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                  isMaint
                                    ? 'bg-slate-100 text-slate-800 border-slate-300'
                                    : isFuelOnly
                                    ? 'bg-amber-100 text-slate-700 border-slate-300'
                                    : 'bg-slate-100 text-slate-700 border-line'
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
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold text-slate-800 bg-slate-100 border border-slate-300">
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
                                    <span className="text-slate-600 font-bold">
                                      {desc}
                                    </span>
                                  );
                                }
                                return <span>{desc || (op.operation_type === 'university' ? 'الجامعة' : 'رحلة')}</span>;
                              })()}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-ink">
                              {(isMaint || isFuelOnly) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount)}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600">
                              {(isMaint || isFuelOnly) && !op.toll_amount
                                ? '—'
                                : op.toll_amount
                                ? formatCurrency(op.toll_amount)
                                : '0 ج.م'}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono font-bold text-ink">
                              {(isMaint || isFuelOnly) && dayTotal === 0 ? '—' : formatCurrency(dayTotal)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {driverOps.length > 0 && (
                    <tfoot>
                      <tr className="bg-canvas font-bold border-t border-line">
                        <td colSpan={5} className="py-2.5 px-3.5 text-slate-800">
                          الإجمالي
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-ink">
                          {formatCurrency(totalUniPay + totalTripPay)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-slate-700">
                          {formatCurrency(totalTolls)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-ink">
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
              <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
                <div className="p-3 bg-canvas border-b border-line flex justify-between items-center text-xs">
                  <h3 className="font-bold text-slate-800">
                    مصاريف دفعها السائق
                  </h3>
                  <span className="font-mono font-bold text-ink">
                    {formatCurrency(totalReimbursements)}
                  </span>
                </div>
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-canvas text-slate-600 border-b border-line text-[11px]">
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
                          <td className="py-2 px-3 font-mono font-bold text-ink">
                            {formatCurrency(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Advances / Payments */}
              <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
                <div className="p-3 bg-canvas border-b border-line flex justify-between items-center text-xs">
                  <h3 className="font-bold text-slate-800">
                    سُلف
                  </h3>
                  <span className={`font-mono font-bold ${totalAdvances > 0 ? 'text-slate-600' : 'text-ink'}`}>
                    {totalAdvances > 0 ? `-  ${formatCurrency(totalAdvances)}` : '0 ج.م'}
                  </span>
                </div>
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-canvas text-slate-600 border-b border-line text-[11px]">
                      <th className="py-2 px-3">التاريخ</th>
                      <th className="py-2 px-3">السلفة</th>
                      <th className="py-2 px-3">الحالة</th>
                      <th className="py-2 px-3">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deductedAdvances.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-400">
                          لا يوجد
                        </td>
                      </tr>
                    ) : (
                      deductedAdvances.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-mono text-slate-600">{formatArabicDate(p.date)}</td>
                          <td className="py-2 px-3 text-slate-600">{p.notes || p.description || 'سلفة'}</td>
                          <td className="py-2 px-3 text-slate-600">{p.is_repaid ? 'تم السداد' : 'لسه'}</td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-600">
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
          <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
            <div className="p-4 bg-canvas border-b border-line">
              <h3 className="font-bold text-sm text-ink">
                كشف حسابات السائقين الإجمالي
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                الفترة من {formatArabicDate(startDate)} إلى {formatArabicDate(endDate)}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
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
                    <tr key={item.driver.id} className="hover:bg-canvas/70 transition">
                      <td className="py-2.5 px-3 font-mono text-slate-400">{index + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-ink">
                        {item.driver.name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {item.vehicle ? item.vehicle.name : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-ink">
                        {formatCurrency(item.totalPay)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {formatCurrency(item.totalTolls)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {formatCurrency(item.totalExpenses)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-ink">
                        {formatCurrency(item.grossDue)}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {item.advances > 0 ? (
                          <span className="text-slate-600 font-bold">-  {formatCurrency(item.advances)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {item.netDue < 0 ? (
                          <span className="text-slate-600 font-bold">{`-  ${formatCurrency(Math.abs(item.netDue))} (عليه)`}</span>
                        ) : (
                          <span className="font-bold text-ink">{formatCurrency(item.netDue)}</span>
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
                  <tr className="bg-canvas text-ink font-bold border-t border-line text-xs">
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
                        <span className="text-slate-600 font-bold">-  {formatCurrency(managerTotalAdvances)}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className={`py-3 px-3 font-mono font-bold ${managerTotalNetDue < 0 ? 'text-slate-600' : 'text-ink'}`}>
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


    </div>
  );
}