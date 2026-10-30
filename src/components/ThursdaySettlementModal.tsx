import { useState, useEffect } from 'react';
import {
  Driver,
  Operation,
  DriverExpense,
  DriverPayment,
  Vehicle,
} from '../types';
import {
  getDrivers,
  getOperations,
  getDriverExpenses,
  getDriverPayments,
  getVehicles,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getCurrentWeekRange,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import {
  Bell,
  Printer,
  X,
  ChevronLeft,
  ChevronRight,
  User,
  Calendar,
  FileText,
  Car,
} from 'lucide-react';

interface ThursdaySettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToWeekly?: (driverId: string) => void;
}

export default function ThursdaySettlementModal({
  isOpen,
  onClose,
  onNavigateToWeekly,
}: ThursdaySettlementModalProps) {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [expenses, setExpenses] = useState<DriverExpense[]>([]);
  const [payments, setPayments] = useState<DriverPayment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  const week = getCurrentWeekRange();
  const startDate = week.start;
  const endDate = week.end;

  useEffect(() => {
    if (!isOpen) {
      setSelectedDriverId(null);
      return;
    }

    let isMounted = true;
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [drvs, vehs, ops, exps, pays] = await Promise.all([
          getDrivers(),
          getVehicles(),
          getOperations({ start_date: startDate, end_date: endDate }),
          getDriverExpenses(),
          getDriverPayments(),
        ]);

        if (!isMounted) return;

        setDrivers(drvs);
        setVehicles(vehs);
        setOperations(ops);
        setExpenses(exps.filter((e) => e.date >= startDate && e.date <= endDate && e.status !== 'rejected'));
        setPayments(pays.filter((p) => p.date >= startDate && p.date <= endDate));
      } catch (err) {
        console.error('Error loading Thursday settlement data:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [isOpen, startDate, endDate]);

  if (!isOpen) return null;

  // Driver summary calculation
  const driverSummaries = drivers.map((drv) => {
    const dOps = operations.filter((o) => o.driver_id === drv.id);
    const dExp = expenses.filter((e) => e.driver_id === drv.id);
    const dPay = payments.filter((p) => p.driver_id === drv.id);

    const totalPay = dOps.reduce((s, o) => s + (o.driver_amount || 0), 0);
    const totalTolls = dOps.reduce((s, o) => s + (o.toll_amount || 0), 0);
    const totalExpenses = dExp.reduce((s, e) => s + (e.amount || 0), 0);
    const totalAdvances = dPay.reduce((s, p) => s + (p.amount || 0), 0);

    const grossDue = totalPay + totalTolls + totalExpenses;
    const netDue = grossDue - totalAdvances;
    const assignedVeh = vehicles.find((v) => v.driver_id === drv.id);

    return {
      driver: drv,
      vehicle: assignedVeh,
      tripsCount: dOps.length,
      totalPay,
      totalTolls,
      totalExpenses,
      grossDue,
      advances: totalAdvances,
      netDue,
      ops: dOps,
      exps: dExp,
      pays: dPay,
    };
  });

  const selectedDriverSummary = driverSummaries.find((d) => d.driver.id === selectedDriverId);

  // Print individual driver settlement
  const handlePrintSingleDriver = async (summary: typeof driverSummaries[0]) => {
    setIsPrinting(true);
    try {
      await printOfficialReport({
        title: `كشف حساب السائق — ${summary.driver.name}`,
        period: `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`,
        metaItems: [
          { label: 'السائق', value: summary.driver.name },
          { label: 'السيارة', value: summary.vehicle?.name || '—' },
          // { label: 'تاريخ التسوية', value: formatArabicDate(endDate) },
          // { label: 'عدد الرحلات', value: `${summary.tripsCount} رحلة` },
        ],
        summaryCards: [
          { label: 'القبض الكامل ', value: formatCurrency(summary.totalPay + summary.totalTolls) },
          ...(summary.totalExpenses > 0
            ? [{ label: 'مصاريف السائق (من معاه)', value: formatCurrency(summary.totalExpenses) }]
            : []),
          ...(summary.advances > 0
            ? [{ label: 'السلف المخصومة', value: `-  ${formatCurrency(summary.advances)}` }]
            : []),
          {
            label: summary.netDue < 0 ? 'الصافي (مطلوب من السائق)' : 'الصافي النهائي',
            value: summary.netDue < 0
              ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(summary.netDue))}</span>`
              : formatCurrency(summary.netDue),
            highlight: true,
          },
        ],
        tables: [
          ...(summary.ops.length > 0
            ? [
                {
                  title: 'حساب السائق',
                  columns: [
                    { header: 'التاريخ', align: 'center' as const, render: (o: Operation) => formatArabicDate(o.date) },
                    { header: 'المكان', align: 'right' as const, render: (o: Operation) => o.description || 'مشوار' },
                    // { header: 'حالة الحساب', align: 'center' as const, render: (o: Operation) => (o.is_settled ? 'خالص ✔' : '—') },
                    { header: 'القبض', align: 'left' as const, render: (o: Operation) => formatCurrency(o.driver_amount || 0) },
                    { header: 'الكارتة', align: 'left' as const, render: (o: Operation) => formatCurrency(o.toll_amount || 0) },
                  ],
                  rows: summary.ops,
                },
              ]
            : []),
          ...(summary.exps.length > 0
            ? [
                {
                  title: ' المصاريف المدفوعة من جيب السائق',
                  columns: [
                    { header: 'التاريخ', align: 'center' as const, render: (e: DriverExpense) => formatArabicDate(e.date) },
                    { header: 'المصاريف', align: 'right' as const, render: (e: DriverExpense) => e.category || 'مصروف' },
                    { header: 'المبلغ', align: 'left' as const, render: (e: DriverExpense) => formatCurrency(e.amount) },
                  ],
                  rows: summary.exps,
                },
              ]
            : []),
          ...(summary.advances > 0 && summary.pays.length > 0
            ? [
                {
                  title: ' السل',
                  columns: [
                    { header: 'التاريخ', align: 'center' as const, render: (p: DriverPayment) => formatArabicDate(p.date) },
                    { header: 'السلفة', align: 'right' as const, render: (p: DriverPayment) => p.description || 'سلفة' },
                    {
                      header: 'المبلغ',
                      align: 'left' as const,
                      render: (p: DriverPayment) => `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(p.amount)}</span>`,
                    },
                  ],
                  rows: summary.pays,
                },
              ]
            : []),
        ],
      });
    } catch (err) {
      console.error('Error printing driver settlement:', err);
    } finally {
      setIsPrinting(false);
    }
  };

  // Print all drivers master list
  const handlePrintAll = async () => {
    setIsPrinting(true);
    try {
      const totalAllPay = driverSummaries.reduce((s, d) => s + d.totalPay + d.totalTolls, 0);
      const totalAllExpenses = driverSummaries.reduce((s, d) => s + d.totalExpenses, 0);
      const totalAllAdvances = driverSummaries.reduce((s, d) => s + d.advances, 0);
      const totalAllNetDue = driverSummaries.reduce((s, d) => s + d.netDue, 0);

      await printOfficialReport({
        title: 'كشف حساب السائقين الاسبوعي',
        period: `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`,
        metaItems: [
          // { label: 'تاريخ التسوية', value: formatArabicDate(endDate) },
          { label: 'عدد السائقين', value: `${drivers.length} سائق` },
        ],
        summaryCards: [
          { label: 'إجمالي القبض', value: formatCurrency(totalAllPay) },
          { label: 'إجمالي مصاريف السائقين', value: formatCurrency(totalAllExpenses) },
          ...(totalAllAdvances > 0
            ? [{ label: 'إجمالي السلف', value: `-  ${formatCurrency(totalAllAdvances)}` }]
            : []),
          {
            label: totalAllNetDue < 0 ? 'الصافي  (مطلوب من السائقين)' : 'الصافي النهائي',
            value: totalAllNetDue < 0
              ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(totalAllNetDue))}</span>`
              : formatCurrency(totalAllNetDue),
            highlight: true,
          },
        ],
        tables: [
          {
            title: 'حساب السائقين',
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'اسم السائق', align: 'right', render: (d) => d.driver.name },
              { header: 'السيارة', align: 'center', render: (d) => d.vehicle?.name || '—' },
              { header: 'القبض والكارتة', align: 'left', render: (d) => formatCurrency(d.totalPay + d.totalTolls) },
              { header: 'مصاريف من معاه', align: 'left', render: (d) => formatCurrency(d.totalExpenses) },
              {
                header: 'سلف',
                align: 'left',
                render: (d) =>
                  d.advances > 0 ? `<span style="color: #dc2626; font-weight: bold;">-  ${formatCurrency(d.advances)}</span>` : '—',
              },
              {
                header: 'الصافي',
                align: 'left',
                render: (d) =>
                  d.netDue < 0
                    ? `<span style="color: #dc2626; font-weight: 900;">-  ${formatCurrency(Math.abs(d.netDue))}</span>`
                    : formatCurrency(d.netDue),
              },
            ],
            rows: driverSummaries,
          },
        ],
      });
    } catch (err) {
      console.error('Error printing master report:', err);
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-2xs">
      <div
        className="bg-white rounded-2xl max-w-xl w-full max-h-[88vh] flex flex-col shadow-xl border border-slate-200/80 overflow-hidden text-slate-800"
        dir="rtl"
      >
        {/* Header - Calm & Clean */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            {selectedDriverSummary ? (
              <button
                type="button"
                onClick={() => setSelectedDriverId(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer flex items-center gap-1 text-xs font-semibold"
                title="الرجوع لقائمة الإشعارات"
              >
                <ChevronRight className="w-4 h-4" />
                <span>الإشعارات</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-bold text-slate-900">الإشعارات</h2>
                <span className="text-xs text-slate-400">·</span>
             
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            {!selectedDriverSummary && driverSummaries.length > 0 && (
              <button
                type="button"
                onClick={handlePrintAll}
                disabled={isPrinting || isLoading}
                className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف مجمع لكافة السائقين"
                aria-label="طباعة كشف مجمع لكافة السائقين"
              >
                <Printer className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="py-16 text-center text-slate-400 text-xs font-medium">
              جارٍ تحميل حسابات السائقين...
            </div>
          ) : selectedDriverSummary ? (
            /* Level 2: Specific Driver Account Statement */
            <div className="p-5 space-y-4">
              {/* Driver Title Card */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                 
                    <h3 className="text-base font-bold text-slate-900">{selectedDriverSummary.driver.name}</h3>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 font-medium">
                    {selectedDriverSummary.vehicle && (
                      <span className="flex items-center gap-1">
                      
                        <span>{selectedDriverSummary.vehicle.name}</span>
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      <span>{formatArabicDate(startDate)} إلى {formatArabicDate(endDate)}</span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handlePrintSingleDriver(selectedDriverSummary)}
                  disabled={isPrinting}
                  className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                  title="طباعة كشف هذا السائق كوصل/ورقة"
                  aria-label="طباعة كشف هذا السائق كوصل/ورقة"
                >
                  <Printer className="w-4 h-4" />
                </button>
              </div>

              {/* Calm Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-right">
                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[11px] text-slate-500 font-medium block">قبض كامل</span>
                  <span className="text-sm font-bold text-slate-900 font-mono mt-0.5 block">
                    {formatCurrency(selectedDriverSummary.totalPay + selectedDriverSummary.totalTolls)}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[11px] text-slate-500 font-medium block">مصاريف من معاه</span>
                  <span className="text-sm font-bold text-slate-700 font-mono mt-0.5 block">
                    {formatCurrency(selectedDriverSummary.totalExpenses)}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[11px] text-slate-500 font-medium block">سلف</span>
                  <span className="text-sm font-bold text-slate-700 font-mono mt-0.5 block">
                    {formatCurrency(selectedDriverSummary.advances)}
                  </span>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[11px] text-slate-600 font-bold block">الصافي</span>
                  <span className="text-sm font-bold text-slate-900 font-mono mt-0.5 block">
                    {formatCurrency(selectedDriverSummary.netDue)}
                  </span>
                </div>
              </div>

              {/* Itemized Lists */}
              <div className="space-y-3 pt-2">
                {/* Operations */}
                <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700"> المشاوير ({selectedDriverSummary.ops.length})</span>
                    <span className="font-mono text-slate-600">{formatCurrency(selectedDriverSummary.totalPay + selectedDriverSummary.totalTolls)}</span>
                  </div>
                  {selectedDriverSummary.ops.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">لا توجد رحلات مسجلة هذا الأسبوع</div>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {selectedDriverSummary.ops.map((op) => (
                        <div key={op.id} className="p-3 flex items-center justify-between hover:bg-slate-50/50">
                          <div>
                            <span className="font-semibold text-slate-800 block">{op.description || 'مشوار'}</span>
                            <span className="text-[11px] text-slate-400 font-mono">{formatArabicDate(op.date)}</span>
                          </div>
                          <div className="text-left font-mono">
                            <span className="font-bold text-slate-800 block">{formatCurrency((op.driver_amount || 0) + (op.toll_amount || 0))}</span>
                            {op.toll_amount ? (
                              <span className="text-[10px] text-slate-400 block">كارتة: {formatCurrency(op.toll_amount)}</span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expenses */}
                {selectedDriverSummary.exps.length > 0 && (
                  <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">مصاريف من معاه ({selectedDriverSummary.exps.length})</span>
                      <span className="font-mono text-slate-600">{formatCurrency(selectedDriverSummary.totalExpenses)}</span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {selectedDriverSummary.exps.map((exp) => (
                        <div key={exp.id} className="p-3 flex items-center justify-between hover:bg-slate-50/50">
                          <div>
                            <span className="font-semibold text-slate-800 block">{exp.category || exp.description || 'مصروف'}</span>
                            <span className="text-[11px] text-slate-400 font-mono">{formatArabicDate(exp.date)}</span>
                          </div>
                          <span className="font-mono font-bold text-slate-800">{formatCurrency(exp.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Advances */}
                {selectedDriverSummary.pays.length > 0 && (
                  <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">سلف({selectedDriverSummary.pays.length})</span>
                      <span className="font-mono text-slate-600">{formatCurrency(selectedDriverSummary.advances)}</span>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {selectedDriverSummary.pays.map((pay) => (
                        <div key={pay.id} className="p-3 flex items-center justify-between hover:bg-slate-50/50">
                          <div>
                            <span className="font-semibold text-slate-800 block">{pay.description || 'سلفة'}</span>
                            <span className="text-[11px] text-slate-400 font-mono">{formatArabicDate(pay.date)}</span>
                          </div>
                          <span className="font-mono font-bold text-slate-800">{formatCurrency(pay.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Action: Open in Weekly Settlements page */}
              {onNavigateToWeekly && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateToWeekly(selectedDriverSummary.driver.id);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-800 font-medium hover:underline transition cursor-pointer"
                  >
                    الانتقال لصفحة الحسابات الأسبوعية الكاملة لهذا السائق ←
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* Level 1: Driver Notifications List */
            <div className="divide-y divide-slate-100">
              <div className="p-3 bg-slate-50/70 border-b border-slate-100 text-xs text-slate-500 font-medium flex items-center justify-between">
                <span> حسابات السائقين</span>
                <span>{drivers.length} سائق</span>
              </div>

              {driverSummaries.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-medium">
                  لا توجد حسابات سائقين مسجلة.
                </div>
              ) : (
                driverSummaries.map((item) => (
                  <div
                    key={item.driver.id}
                    onClick={() => setSelectedDriverId(item.driver.id)}
                    className="px-5 py-3.5 hover:bg-slate-50/80 transition cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 group-hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-xs shrink-0 transition">
                        {item.driver.name.charAt(0)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 group-hover:text-slate-950 transition">
                            {item.driver.name}
                          </span>
                          {item.vehicle && (
                            <span className="text-[11px] text-slate-400 font-normal">
                              ({item.vehicle.name})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">
                          {item.tripsCount > 0 ? `${item.tripsCount} رحلة · ` : ''}
                          اضغط لعرض تفاصيل الحساب
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-left font-mono">
                        <span className="text-xs font-bold text-slate-900 block">
                          {formatCurrency(item.netDue)}
                        </span>
                        <span className="text-[10px] text-slate-400 block font-sans">
                          الصافي 
                        </span>
                      </div>
                      <ChevronLeft className="w-4 h-4 text-slate-300 group-hover:text-slate-600 transition" />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
