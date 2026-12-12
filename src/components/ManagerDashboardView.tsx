import { useState, useEffect, useMemo } from 'react';
import type { StudentSubscription } from '../types';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Car,
  Wrench,
  User,
} from 'lucide-react';
import {
  getVehicles,
  getDrivers,
  getOperations,
  getStudentSubscriptions,
  getMaintenanceRecords,
  getDriverPayments,
  getDriverExpenses,
} from '../services/database';
import { getSystemPricing } from '../services/systemPricing';
import {
  Vehicle,
  Driver,
  Operation,
  MaintenanceRecord,
  DriverPayment,
  DriverExpense,
} from '../types';
import {
  formatCurrency,
  formatNumber,
  formatDateArabic,
  getArabicDayName,
  ARABIC_MONTH_NAMES,
  getMonthDateRange,
  parseOilJerricans,
} from '../utils/arabic';
import {
  MarseilleOperationsIcon,
  WalletCardsIcon,
  DriversVehiclesIcon,
  MaintenanceBusIcon,
  DriverExpensesIcon,
  WeeklySettlementsIcon,
  HotelsBuildingIcon,
  SystemReportsIcon,
  FuelStationGasIcon,
  ExternalCarsReportIcon,
  StudentDispatchIcon,
  TripBookingIcon,
} from './icons/HomeIllustrations';
import WalletView from './WalletView';
import type { NavSection } from './Sidebar';
import { useAccess } from '../context/AccessContext';
import { isOwnerEmail } from '../services/accessControl';
import {
  buildDashboardAlerts,
  HIGH_COST_MAINTENANCE_THRESHOLD,
  type DashboardAlert,
} from '../utils/dashboardAlerts';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Stat,
  SummaryStrip,
} from './ui/primitives';

interface ManagerDashboardViewProps {
  /** Jump to a full section from the overview shortcuts. */
  onNavigate?: (section: NavSection) => void;
}

type ManagerActiveTab = 'home' | 'operations_summary' | 'wallet' | 'drivers_account';

export default function ManagerDashboardView({ onNavigate }: ManagerDashboardViewProps) {
  const access = useAccess();
  // The student ledger is the owner's alone: subscription figures and the
  // subscription alert are shown only for the owner's email, even though
  // other admins open this dashboard. Loading is unchanged.
  const isOwner = isOwnerEmail(access.email);
  const [activeTab, setActiveTab] = useState<ManagerActiveTab>('home');

  // Month & Year state
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);

  // Selected vehicle id for detail view (null means showing the list of vehicle cards)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);

  // Selected driver id for detail view (null means showing the list of driver cards)
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  // Data states
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceRecord[]>([]);
  const [driverPayments, setDriverPayments] = useState<DriverPayment[]>([]);
  const [driverExpenses, setDriverExpenses] = useState<DriverExpense[]>([]);
  const [subscriptions, setSubscriptions] = useState<StudentSubscription[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Load database entities
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      try {
        setIsLoading(true);
        setLoadError(false);
        const [vehs, drvs, ops, maints, pmts, exps] = await Promise.all([
          getVehicles(),
          getDrivers(),
          getOperations(),
          getMaintenanceRecords(),
          getDriverPayments(),
          getDriverExpenses(),
        ]);
        if (!isMounted) return;
        setVehicles(vehs || []);
        setDrivers(drvs || []);
        setOperations(ops || []);
        setMaintenance(maints || []);
        setDriverPayments(pmts || []);
        setDriverExpenses(exps || []);

        // The student ledger lives in Supabase only, so a dashboard that cannot
        // reach it still opens, without the subscription numbers.
        try {
          const subs = await getStudentSubscriptions();
          if (isMounted) setSubscriptions(subs);
        } catch {
          if (isMounted) setSubscriptions([]);
        }
      } catch (err) {
        console.error('Error fetching data for Manager Dashboard:', err);
        if (isMounted) setLoadError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  // Date range for the selected month
  const { startDate, endDate } = useMemo(() => {
    return getMonthDateRange(selectedYear, selectedMonth);
  }, [selectedYear, selectedMonth]);

  // The same four prices every other screen uses, so the manager sees his numbers.
  const {
    fuelPricePerLiter,
    smokePricePerLiter,
    oilPriceLargeCan: oilPricePerCan,
    oilPriceSmallCan,
  } = getSystemPricing();

  // Filter operations for selected month
  const monthOps = useMemo(() => {
    return operations.filter((op) => {
      if (!op.date) return false;
      return op.date >= startDate && op.date <= endDate;
    });
  }, [operations, startDate, endDate]);

  // Filter maintenance for selected month
  const monthMaint = useMemo(() => {
    return maintenance.filter((m) => {
      if (!m.date) return false;
      return m.date >= startDate && m.date <= endDate;
    });
  }, [maintenance, startDate, endDate]);

  // Filter driver payments for selected month
  const monthPayments = useMemo(() => {
    return driverPayments.filter((p) => {
      if (!p.date) return false;
      return p.date >= startDate && p.date <= endDate;
    });
  }, [driverPayments, startDate, endDate]);

  // Filter driver expenses for selected month
  const monthExpenses = useMemo(() => {
    return driverExpenses.filter((e) => {
      if (!e.date) return false;
      return e.date >= startDate && e.date <= endDate;
    });
  }, [driverExpenses, startDate, endDate]);

  // The month's student subscriptions: what was owed, what came in, what is left.
  const monthSubscriptions = useMemo(() => {
    const rows = subscriptions.filter((row) => row.date >= startDate && row.date <= endDate);
    let price = 0;
    let paid = 0;
    for (const row of rows) {
      price += Number(row.amount) || 0;
      paid += Number(row.paid_amount) || 0;
    }
    return {
      count: rows.length,
      price: Math.round(price * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      remaining: Math.round((price - paid) * 100) / 100,
    };
  }, [subscriptions, startDate, endDate]);

  // Drivers lookup map
  const driversMap = useMemo(() => {
    const map = new Map<string, Driver>();
    drivers.forEach((d) => map.set(d.id, d));
    return map;
  }, [drivers]);

  // Vehicles lookup map
  const vehiclesMap = useMemo(() => {
    const map = new Map<string, Vehicle>();
    vehicles.forEach((v) => map.set(v.id, v));
    return map;
  }, [vehicles]);

  // Navigate months
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  // Compute calculations for the selected vehicle
  const selectedVehicleSummary = useMemo(() => {
    if (!selectedVehicleId) return null;
    const vehicle = vehicles.find((v) => v.id === selectedVehicleId);
    if (!vehicle) return null;

    const vehOps = monthOps
      .filter((o) => o.vehicle_id === vehicle.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const vehMaint = monthMaint
      .filter((m) => m.vehicle_id === vehicle.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const totalRevenue = vehOps.reduce((sum, o) => sum + (Number(o.operation_amount) || 0), 0);
    const totalDriverPay = vehOps.reduce((sum, o) => sum + (Number(o.driver_amount) || 0), 0);
    const totalTolls = vehOps.reduce((sum, o) => sum + (Number(o.toll_amount) || 0), 0);
    const totalMaintenanceCost = vehMaint.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

    let totalFuelLiters = 0;
    let totalFuelCost = 0;
    let totalOilCans = 0;
    let totalOilCost = 0;

    vehOps.forEach((op) => {
      const liters = Number(op.fuel_liters) || 0;
      if (liters > 0) {
        totalFuelLiters += liters;
        const opFuelPrice = Number(op.fuel_price_per_liter) || fuelPricePerLiter;
        totalFuelCost += liters * opFuelPrice;
      }

      if (op.oil_liters !== undefined && op.oil_liters !== null && op.oil_liters !== '') {
        const parsed = parseFloat(String(op.oil_liters).replace(/[^\d.]/g, ''));
        if (!isNaN(parsed) && parsed > 0) {
          totalOilCans += parsed;
          const isSmall = op.oil_size === 'small' || String(op.oil_liters || '').includes('صغير');
          const unitPrice = isSmall ? oilPriceSmallCan : oilPricePerCan;
          totalOilCost += parsed * unitPrice;
        }
      }
    });

    const totalSmoke = totalFuelLiters * smokePricePerLiter;
    const totalFuelOilSmoke = totalFuelCost + totalOilCost + totalSmoke;
    const totalExpenses = totalDriverPay + totalTolls + totalMaintenanceCost + totalFuelOilSmoke;
    const netProfit = totalRevenue - totalExpenses;
    const profitHalf = Math.round(netProfit / 2);

    const assignedDriver = vehicle.driver_id ? driversMap.get(vehicle.driver_id) : undefined;

    return {
      vehicle,
      assignedDriver,
      operations: vehOps,
      maintenance: vehMaint,
      opsCount: vehOps.length,
      maintCount: vehMaint.length,
      totalRevenue,
      totalDriverPay,
      totalTolls,
      totalMaintenanceCost,
      totalFuelLiters,
      totalFuelCost,
      totalOilCans,
      totalOilCost,
      totalSmoke,
      totalFuelOilSmoke,
      totalExpenses,
      netProfit,
      profitHalf,
    };
  }, [
    selectedVehicleId,
    vehicles,
    monthOps,
    monthMaint,
    driversMap,
    fuelPricePerLiter,
    smokePricePerLiter,
    oilPricePerCan,
    oilPriceSmallCan,
  ]);

  // Compute calculations for the selected driver
  const selectedDriverSummary = useMemo(() => {
    if (!selectedDriverId) return null;
    const driver = drivers.find((d) => d.id === selectedDriverId);
    if (!driver) return null;

    const drvOps = monthOps
      .filter((o) => o.driver_id === driver.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const drvPmts = monthPayments
      .filter((p) => p.driver_id === driver.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const drvExps = monthExpenses
      .filter((e) => e.driver_id === driver.id)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    // Driver earnings from operations
    const totalOpsDriverPay = drvOps.reduce((sum, o) => sum + (Number(o.driver_amount) || 0), 0);
    const totalOpsTolls = drvOps.reduce((sum, o) => sum + (Number(o.toll_amount) || 0), 0);

    // Driver approved expenses (owed to driver)
    const totalExpensesOwed = drvExps.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    // Payments / advances already given to the driver
    const totalPaymentsReceived = drvPmts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    // Net: (Earnings + Expenses) - Payments
    const totalEarned = totalOpsDriverPay + totalExpensesOwed;
    const netBalance = totalEarned - totalPaymentsReceived;

    return {
      driver,
      operations: drvOps,
      payments: drvPmts,
      expenses: drvExps,
      totalOpsDriverPay,
      totalOpsTolls,
      totalExpensesOwed,
      totalPaymentsReceived,
      totalEarned,
      netBalance,
    };
  }, [selectedDriverId, drivers, monthOps, monthPayments, monthExpenses]);

  const monthTotals = useMemo(
    () => ({
      ops: monthOps.length,
      revenue: monthOps.reduce((sum, o) => sum + (Number(o.operation_amount) || 0), 0),
      driverPay: monthOps.reduce((sum, o) => sum + (Number(o.driver_amount) || 0), 0),
      maintenance: monthMaint.reduce((sum, m) => sum + (Number(m.amount) || 0), 0),
    }),
    [monthOps, monthMaint]
  );

  // Calm overview alerts from data already loaded; zero-count ones are
  // omitted by buildDashboardAlerts, so a quiet day renders no strip at all.
  const dashboardAlerts = useMemo(
    () =>
      buildDashboardAlerts({
        expenses: driverExpenses,
        operations,
        maintenance,
        subscriptions,
        isOwner,
      }),
    [driverExpenses, operations, maintenance, subscriptions, isOwner]
  );

  const alertText = (alert: DashboardAlert): string => {
    switch (alert.id) {
      case 'pending_expenses':
        return `مصاريف سائقين بانتظار الاعتماد أو السداد — إجمالي ${formatCurrency(alert.total)}`;
      case 'unsettled_operations':
        return 'تشغيلات غير مقفولة في أسبوع التسوية الحالي (السبت–الخميس)';
      case 'high_cost_maintenance':
        return `صيانة عالية التكلفة آخر ٣٠ يومًا (${formatCurrency(HIGH_COST_MAINTENANCE_THRESHOLD)} فأكثر للفاتورة) — إجمالي ${formatCurrency(alert.total)}`;
      case 'subscription_balances':
        return `أرصدة اشتراكات طلاب متبقية — إجمالي ${formatCurrency(alert.total)}`;
    }
  };

  const monthSelector = (
    <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-1">
      <button
        type="button"
        onClick={handlePrevMonth}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink"
        aria-label="الشهر السابق"
        title="الشهر السابق"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      <span className="num min-w-28 text-center text-sm font-semibold text-ink">
        {ARABIC_MONTH_NAMES[selectedMonth - 1]} {selectedYear}
      </span>
      <button
        type="button"
        onClick={handleNextMonth}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink"
        aria-label="الشهر التالي"
        title="الشهر التالي"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
    </div>
  );

  return (
    <div dir="rtl">
      <PageHeader
        title="الصفحة الرئيسية"
        subtitle="ملخص التشغيل والحسابات الشهرية لكل سيارة وسائق."
        actions={monthSelector}
      />
      {loadError ? (
        <Card>
          <ErrorState
            hint="اتأكد من الاتصال وحاول تاني. البيانات المحفوظة على الجهاز لم تتغير."
            onRetry={() => setReloadKey((k) => k + 1)}
          />
        </Card>
      ) : isLoading ? (
        <LoadingState label="جاري تحميل ملخص الشهر…" />
      ) : (
        <>
          <SummaryStrip>
            <Stat label="عمليات الشهر" value={formatNumber(monthTotals.ops)} />
            <Stat label="إجمالي التشغيل" value={formatCurrency(monthTotals.revenue)} />
            <Stat label="قبض السائقين" value={formatCurrency(monthTotals.driverPay)} />
            {isOwner ? (
              <Stat
                label="باقي اشتراكات الطلاب"
                value={formatCurrency(monthSubscriptions.remaining)}
                hint={monthSubscriptions.count > 0 ? `${formatNumber(monthSubscriptions.count)} اشتراك هذا الشهر` : 'لا اشتراكات هذا الشهر'}
              />
            ) : (
              <Stat label="صيانة الشهر" value={formatCurrency(monthTotals.maintenance)} />
            )}
          </SummaryStrip>
        {/* ========================================================================= */}
        {/* 1. HOME: THREE CLEAN CARDS (Icon + Title Only)                            */}
        {/* ========================================================================= */}
        {activeTab === 'home' && (
          <>
          {dashboardAlerts.length > 0 ? (
            <Card className="mb-3 overflow-hidden">
              <ul className="divide-y divide-line">
                {dashboardAlerts.map((alert) => {
                  const row = (
                    <>
                      <span className="h-8 w-1 shrink-0 rounded-full bg-accent-400" aria-hidden />
                      <Badge tone="brand">{formatNumber(alert.count)}</Badge>
                      <span className="min-w-0 flex-1 text-sm font-medium leading-snug text-ink">
                        {alertText(alert)}
                      </span>
                      {onNavigate ? (
                        <ChevronLeft className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                      ) : null}
                    </>
                  );
                  return (
                    <li key={alert.id}>
                      {onNavigate ? (
                        <button
                          type="button"
                          onClick={() => onNavigate(alert.section as NavSection)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-canvas"
                        >
                          {row}
                        </button>
                      ) : (
                        <div className="flex items-center gap-3 px-4 py-3">{row}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
            {[
              { id: 'universities' as NavSection, title: 'تشغيل مارسيليا', Icon: MarseilleOperationsIcon },
              { id: 'trip_booking' as NavSection, title: 'حجز الرحلات', Icon: TripBookingIcon },
              { id: 'student_dispatch' as NavSection, title: 'حجز وتشغيل الطلاب', Icon: StudentDispatchIcon },
              { id: 'external_weekly' as NavSection, title: 'سيارات الخارج', Icon: ExternalCarsReportIcon },
              { id: 'driver_expenses' as NavSection, title: 'مصاريف السائقين', Icon: DriverExpensesIcon },
              { id: 'weekly_settlements' as NavSection, title: 'الحسابات الأسبوعية', Icon: WeeklySettlementsIcon },
              { id: 'wallet' as NavSection, title: 'المحفظة', Icon: WalletCardsIcon },
              { id: 'fuel_station' as NavSection, title: 'حساب البنزينة', Icon: FuelStationGasIcon },
              { id: 'hotels' as NavSection, title: 'الفنادق', Icon: HotelsBuildingIcon },
              { id: 'reports' as NavSection, title: 'التقارير', Icon: SystemReportsIcon },
              { id: 'maintenance' as NavSection, title: 'الصيانة', Icon: MaintenanceBusIcon },
              { id: 'drivers' as NavSection, title: 'السائقين والسيارات', Icon: DriversVehiclesIcon },
            ]
              .filter((tile) => access.can(tile.id))
              .map(({ id, title, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigate?.(id)}
                  className="group relative flex flex-col items-center justify-center rounded-2xl border border-line bg-surface p-4 text-center shadow-card transition-all duration-200 hover:border-brand-300 hover:bg-canvas/70 focus:border-brand-300 focus:outline-none sm:p-5"
                >
                  <span className="mb-2.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-canvas/70 p-1.5 transition-all duration-200 group-hover:scale-105 group-hover:bg-canvas sm:h-16 sm:w-16 sm:p-2">
                    <Icon className="h-full w-full" />
                  </span>
                  <span className="text-xs font-bold text-ink sm:text-sm">{title}</span>
                </button>
              ))}
          </div>
          <Card className="mt-3 flex flex-wrap items-center gap-2 p-4">
            <span className="me-1 text-sm font-semibold text-ink">الملخص الشهري:</span>
            <Button
              size="sm"
              onClick={() => {
                setSelectedVehicleId(null);
                setActiveTab('operations_summary');
              }}
            >
              تشغيل وحسابات مارسيليا
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setSelectedDriverId(null);
                setActiveTab('drivers_account');
              }}
            >
              حساب السائقين
            </Button>
            <Button size="sm" onClick={() => setActiveTab('wallet')}>
              المحفظة
            </Button>
          </Card>
          </>
        )}

        {/* ========================================================================= */}
        {/* 2. OPERATIONS & ACCOUNTS (تشغيل وحسابات مارسيليا)                         */}
        {/* ========================================================================= */}
        {activeTab === 'operations_summary' && (
          <div className="space-y-5">
            {selectedVehicleId ? (
              <Button size="sm" onClick={() => setSelectedVehicleId(null)}>
                <ArrowRight className="h-4 w-4" /> قائمة السيارات
              </Button>
            ) : (
              <Button size="sm" onClick={() => setActiveTab('home')}>
                <ArrowRight className="h-4 w-4" /> الصفحة الرئيسية
              </Button>
            )}

            {/* اشتراكات الطلبة لهذا الشهر، من كشف الاشتراكات */}
            {isOwner && monthSubscriptions.count > 0 && (
              <div className="bg-surface rounded-xl border border-line p-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-ink-soft">
                  اشتراكات الطلبة هذا الشهر ({monthSubscriptions.count})
                </span>
                <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
                  <span className="text-muted">
                    إجمالي <b className="text-ink">{monthSubscriptions.price.toLocaleString('en-US')}</b>
                  </span>
                  <span className="text-ink-soft">
                    متحصّل <b>{monthSubscriptions.paid.toLocaleString('en-US')}</b>
                  </span>
                  <span className="text-ink">
                    باقي <b>{monthSubscriptions.remaining.toLocaleString('en-US')}</b>
                  </span>
                </div>
              </div>
            )}

            {/* VIEW A: LIST OF VEHICLES (كروت بأسماء العربيات مستطيل تحت بعضهم) */}
            {!selectedVehicleId && (
              <div className="space-y-3">
                <div className="px-1 text-xs font-bold text-muted">
                  اختر السيارة لعرض التشغيل والصيانة والحسابات:
                </div>

                {vehicles.length === 0 ? (
                  <Card>
                    <EmptyState title="لا توجد سيارات مسجلة" hint="أضف السيارات من قسم السائقين والسيارات." />
                  </Card>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {vehicles.map((veh) => {
                      const vehOpsCount = monthOps.filter((o) => o.vehicle_id === veh.id).length;
                      const assignedDriver = veh.driver_id ? driversMap.get(veh.driver_id) : undefined;
                      return (
                        <button
                          key={veh.id}
                          type="button"
                          onClick={() => setSelectedVehicleId(veh.id)}
                          className="w-full bg-surface rounded-xl border border-line p-4 sm:p-5 hover:border-brand-300 hover:bg-canvas/50 transition-all cursor-pointer flex items-center justify-between text-right shadow-card group"
                        >
                          <div className="flex items-center gap-3">
                            {/* <div className="w-10 h-10 rounded-xl bg-canvas group-hover:bg-slate-200 text-ink-soft flex items-center justify-center shrink-0 transition">
                              <Car className="w-5 h-5" />
                            </div> */}
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm sm:text-base text-ink group-hover:text-ink">
                                  {veh.name}
                                </span>
                                {veh.plate_number && (
                                  <span className="text-[11px] font-mono font-medium text-muted bg-canvas px-2 py-0.5 rounded-md border border-line">
                                    {veh.plate_number}
                                  </span>
                                )}
                              </div>
                              {assignedDriver && (
                                <span className="text-xs text-muted block mt-0.5">
                                  السائق: {assignedDriver.name}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted font-mono">
                              {vehOpsCount} تشغيلة
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW B: SELECTED VEHICLE DETAILS (جدول التشغيل وتحته الصيانة والملخص تحت) */}
            {selectedVehicleId && selectedVehicleSummary && (
              <div className="space-y-6">
                {/* Vehicle Header Card */}
                <div className="bg-surface rounded-xl border border-line p-4 flex flex-wrap items-center justify-between gap-3 shadow-card">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-base sm:text-lg text-ink">
                        {selectedVehicleSummary.vehicle.name}
                      </h2>
                      {selectedVehicleSummary.vehicle.plate_number && (
                        <span className="text-xs font-mono font-semibold text-muted bg-canvas px-2 py-0.5 rounded-md border border-line">
                          {selectedVehicleSummary.vehicle.plate_number}
                        </span>
                      )}
                    </div>
                    {selectedVehicleSummary.assignedDriver && (
                      <span className="text-xs text-muted block mt-0.5">
                        السائق: {selectedVehicleSummary.assignedDriver.name}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedVehicleId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-canvas hover:bg-canvas-deep text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer border border-line"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>تغيير السيارة</span>
                  </button>
                </div>

                {/* 1. جدول التشغيل بتاعها */}
                <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="font-bold text-sm text-ink">
                      <span>جدول التشغيل</span>
                    </h3>
                    <span className="text-xs text-muted font-mono">
                      ({selectedVehicleSummary.operations.length} رحلة)
                    </span>
                  </div>

                  {selectedVehicleSummary.operations.length === 0 ? (
                    <div className="py-8 text-center text-xs text-faint">
                      لا توجد رحلات مسجلة لهذه السيارة في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-canvas text-ink-soft font-bold border-b border-line">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">اليوم والتاريخ</th>
                            <th className="p-2.5">البيان</th>
                            <th className="p-2.5">السائق</th>
                            <th className="p-2.5">قيمة التشغيل</th>
                            <th className="p-2.5">قبض السائق</th>
                            <th className="p-2.5">الكارتة</th>
                            <th className="p-2.5">السولار</th>
                            <th className="p-2.5">الزيت</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedVehicleSummary.operations.map((op, idx) => {
                            const driver = driversMap.get(op.driver_id || '');
                            const dayName = getArabicDayName(op.date);
                            const oilCans = parseOilJerricans(op.oil_liters);
                            return (
                              <tr key={op.id} className="hover:bg-canvas/60 transition">
                                <td className="p-2.5 font-mono text-faint">{idx + 1}</td>
                                <td className="p-2.5 font-medium whitespace-nowrap">
                                  {dayName} • {formatDateArabic(op.date, false)}
                                </td>
                                <td className="p-2.5 text-ink-soft">{op.description || '-'}</td>
                                <td className="p-2.5 text-ink-soft">{driver?.name || '-'}</td>
                                <td className="p-2.5 font-bold font-mono text-ink">
                                  {formatCurrency(op.operation_amount)}
                                </td>
                                <td className="p-2.5 font-mono text-ink-soft">
                                  {Number(op.driver_amount) > 0 ? formatCurrency(op.driver_amount) : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-ink-soft">
                                  {Number(op.toll_amount) > 0 ? formatCurrency(op.toll_amount) : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-ink-soft">
                                  {Number(op.fuel_liters) > 0 ? `${op.fuel_liters} لتر` : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-ink-soft">
                                  {oilCans > 0 ? `${oilCans} جركن` : '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 2. وتحته الصيانة */}
                <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="font-bold text-sm text-ink">
                      <span>سجلات الصيانة</span>
                    </h3>
                    <span className="text-xs text-muted font-mono">
                      ({selectedVehicleSummary.maintenance.length} عملية)
                    </span>
                  </div>

                  {selectedVehicleSummary.maintenance.length === 0 ? (
                    <div className="py-6 text-center text-xs text-faint">
                      لا توجد عمليات صيانة مسجلة لهذه السيارة في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-canvas text-ink-soft font-bold border-b border-line">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">بيان الصيانة</th>
                            <th className="p-2.5">الورشة</th>
                            <th className="p-2.5">التكلفة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedVehicleSummary.maintenance.map((m, idx) => (
                            <tr key={m.id} className="hover:bg-canvas/60 transition">
                              <td className="p-2.5 font-mono text-faint">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{m.date}</td>
                              <td className="p-2.5 font-medium text-ink">
                                {m.description || m.type || 'صيانة'}
                              </td>
                              <td className="p-2.5 text-muted">{m.workshop || '-'}</td>
                              <td className="p-2.5 font-bold font-mono text-ink">
                                {formatCurrency(m.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 3. ويبقي الملخص تحت بتاع الحسابات بتاعة كل عربية */}
                <div className="bg-surface rounded-xl border border-line p-5 shadow-card space-y-4">
                  <h3 className="font-bold text-sm text-ink border-b border-line pb-2">
                    ملخص حسابات السيارة
                  </h3>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">إجمالي التشغيل</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalRevenue)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">قبض السائقين</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalDriverPay)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">الكارتات</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalTolls)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">تكلفة الصيانة</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalMaintenanceCost)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">
                        السولار ({formatNumber(selectedVehicleSummary.totalFuelLiters)} لتر)
                      </span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalFuelCost)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">
                        الزيت ({selectedVehicleSummary.totalOilCans} جركن)
                      </span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalOilCost)}
                      </span>
                    </div>

                    {selectedVehicleSummary.totalSmoke > 0 && (
                      <div className="bg-canvas p-3 rounded-xl border border-line/80">
                        <span className="text-2xs font-bold text-muted block whitespace-nowrap">الدخان</span>
                        <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                          {formatCurrency(selectedVehicleSummary.totalSmoke)}
                        </span>
                      </div>
                    )}

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">إجمالي المصاريف</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalExpenses)}
                      </span>
                    </div>
                  </div>

                
                  <div className="bg-brand-800 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 mt-2">
                    <div>
                      <span className="text-xs text-faint block font-medium">صافي التصفية (التشغيل - المصاريف)</span>
                      <span className="text-lg sm:text-xl font-bold font-mono text-white mt-0.5 block">
                        {formatCurrency(selectedVehicleSummary.netProfit)}
                      </span>
                    </div>

                    <div className="text-left font-mono">
                      <span className="text-xs text-faint block font-medium">النصف (÷ 2)</span>
                      <span className="text-lg sm:text-xl font-bold text-slate-100 mt-0.5 block">
                        {formatCurrency(selectedVehicleSummary.profitHalf)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* 3. DRIVERS ACCOUNT (حساب السائقين) - Read-Only View                        */}
        {/* ========================================================================= */}
        {activeTab === 'drivers_account' && (
          <div className="space-y-5">
            {selectedDriverId ? (
              <Button size="sm" onClick={() => setSelectedDriverId(null)}>
                <ArrowRight className="h-4 w-4" /> قائمة السائقين
              </Button>
            ) : (
              <Button size="sm" onClick={() => setActiveTab('home')}>
                <ArrowRight className="h-4 w-4" /> الصفحة الرئيسية
              </Button>
            )}

            {/* VIEW A: LIST OF DRIVERS (كروت بأسماء السواقين مستطيل تحت بعضهم) */}
            {!selectedDriverId && (
              <div className="space-y-3">
                <div className="px-1 text-xs font-bold text-muted">
                  اختر السائق لعرض حساباته وتشغيلاته:
                </div>

                {drivers.length === 0 ? (
                  <Card>
                    <EmptyState title="لا يوجد سائقين مسجلين" hint="أضف السائقين من قسم السائقين والسيارات." />
                  </Card>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {drivers.map((drv) => {
                      const drvOpsCount = monthOps.filter((o) => o.driver_id === drv.id).length;
                      const assignedVeh = drv.default_vehicle_id ? vehiclesMap.get(drv.default_vehicle_id) : undefined;
                      return (
                        <button
                          key={drv.id}
                          type="button"
                          onClick={() => setSelectedDriverId(drv.id)}
                          className="w-full bg-surface rounded-xl border border-line p-4 sm:p-5 hover:border-brand-300 hover:bg-canvas/50 transition-all cursor-pointer flex items-center justify-between text-right shadow-card group"
                        >
                          <div className="flex items-center gap-3">
                            <div>
                              <span className="font-bold text-sm sm:text-base text-ink group-hover:text-ink block">
                                {drv.name}
                              </span>
                              <div className="flex items-center gap-2 mt-0.5">
                                {drv.phone && (
                                  <span className="text-xs text-muted font-mono" dir="ltr">
                                    {drv.phone}
                                  </span>
                                )}
                                {assignedVeh && (
                                  <span className="text-[11px] text-muted bg-canvas px-2 py-0.2 rounded border border-line">
                                    {assignedVeh.name}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted font-mono">
                              {drvOpsCount} رحلة
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* VIEW B: SELECTED DRIVER DETAILS (رحلات وتشغيل السائق، الدفعات، والملخص ليه إيه وعليه إيه) */}
            {selectedDriverId && selectedDriverSummary && (
              <div className="space-y-6">
                {/* Driver Header Card */}
                <div className="bg-surface rounded-xl border border-line p-4 flex flex-wrap items-center justify-between gap-3 shadow-card">
                  <div>
                    <h2 className="font-bold text-base sm:text-lg text-ink">
                      {selectedDriverSummary.driver.name}
                    </h2>
                    {selectedDriverSummary.driver.phone && (
                      <span className="text-xs text-muted font-mono block mt-0.5" dir="ltr">
                        {selectedDriverSummary.driver.phone}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDriverId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-canvas hover:bg-canvas-deep text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer border border-line"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>تغيير السائق</span>
                  </button>
                </div>

                {/* 1. رحلات وتشغيل السائق في هذا الشهر */}
                <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="font-bold text-sm text-ink flex items-center gap-2">
                     
                      <span>مشاوير وتشغيل السائق</span>
                    </h3>
                    <span className="text-xs text-muted font-mono">
                      ({selectedDriverSummary.operations.length} مشوار)
                    </span>
                  </div>

                  {selectedDriverSummary.operations.length === 0 ? (
                    <div className="py-6 text-center text-xs text-faint">
                      لا توجد رحلات مسجلة لهذا السائق في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-canvas text-ink-soft font-bold border-b border-line">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">اليوم والتاريخ</th>
                            <th className="p-2.5">السيارة</th>
                            <th className="p-2.5">المكان</th>
                            <th className="p-2.5">قيمة التشغيل</th>
                            <th className="p-2.5">قبض السائق</th>
                            <th className="p-2.5">الكارتة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDriverSummary.operations.map((op, idx) => {
                            const veh = vehiclesMap.get(op.vehicle_id || '');
                            const dayName = getArabicDayName(op.date);
                            return (
                              <tr key={op.id} className="hover:bg-canvas/60 transition">
                                <td className="p-2.5 font-mono text-faint">{idx + 1}</td>
                                <td className="p-2.5 font-medium whitespace-nowrap">
                                  {dayName} • {formatDateArabic(op.date, false)}
                                </td>
                                <td className="p-2.5 text-ink-soft">{veh?.name || '-'}</td>
                                <td className="p-2.5 text-ink-soft">{op.description || '-'}</td>
                                <td className="p-2.5 font-mono text-ink">
                                  {formatCurrency(op.operation_amount)}
                                </td>
                                <td className="p-2.5 font-bold font-mono text-ink">
                                  {formatCurrency(op.driver_amount)}
                                </td>
                                <td className="p-2.5 font-mono text-ink-soft">
                                  {Number(op.toll_amount) > 0 ? formatCurrency(op.toll_amount) : '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

             
                <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <h3 className="font-bold text-sm text-ink flex items-center gap-2">
                      <span>السلف المسلمة له</span>
                    </h3>
                    <span className="text-xs text-muted font-mono">
                      ({selectedDriverSummary.payments.length} دفعة)
                    </span>
                  </div>

                  {selectedDriverSummary.payments.length === 0 ? (
                    <div className="py-6 text-center text-xs text-faint">
                      لا توجد دفعات أو سلف مسجلة لهذا السائق في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-canvas text-ink-soft font-bold border-b border-line">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">المبلغ</th>
                            <th className="p-2.5"> الدفع</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDriverSummary.payments.map((p, idx) => (
                            <tr key={p.id} className="hover:bg-canvas/60 transition">
                              <td className="p-2.5 font-mono text-faint">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{p.date}</td>
                              <td className="p-2.5 font-bold font-mono text-ink">
                                {formatCurrency(p.amount)}
                              </td>
                              <td className="p-2.5 text-ink-soft">
                                {p.payment_method || p.description || 'تحويل'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 3. مصاريف السائق إن وجدت */}
                {selectedDriverSummary.expenses.length > 0 && (
                  <div className="bg-surface rounded-xl border border-line p-4 sm:p-5 shadow-card space-y-3">
                    <div className="flex items-center justify-between border-b border-line pb-2">
                      <h3 className="font-bold text-sm text-ink">
                        مصاريف السائق
                      </h3>
                      <span className="text-xs text-muted font-mono">
                        ({selectedDriverSummary.expenses.length})
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-canvas text-ink-soft font-bold border-b border-line">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">المصاريف</th>
                            <th className="p-2.5">المبلغ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDriverSummary.expenses.map((e, idx) => (
                            <tr key={e.id} className="hover:bg-canvas/60 transition">
                              <td className="p-2.5 font-mono text-faint">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{e.date}</td>
                              <td className="p-2.5 text-ink-soft">{e.description || e.category || 'مصروف'}</td>
                              <td className="p-2.5 font-bold font-mono text-ink">
                                {formatCurrency(e.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* 4. الملخص المالي: السواق ليه إيه وعليه إيه */}
                <div className="bg-surface rounded-xl border border-line p-5 shadow-card space-y-4">
                  <h3 className="font-bold text-sm text-ink border-b border-line pb-2">
                   حساب السائق
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">قبض السائق</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalOpsDriverPay)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">مصاريف السائق</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalExpensesOwed)}
                      </span>
                    </div>

                    <div className="bg-canvas p-3 rounded-xl border border-line/80">
                      <span className="text-2xs font-bold text-muted block whitespace-nowrap">السلف المسلمة له</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-ink mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalPaymentsReceived)}
                      </span>
                    </div>
                  </div>

                  {/* صافي المستحق: له أم عليه */}
                  <div className="bg-brand-800 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 mt-2">
                    <div>
                      <span className="text-xs text-faint block font-medium"> الحساب</span>
                      <span className="text-base sm:text-lg font-bold text-white mt-0.5 block">
                        {selectedDriverSummary.netBalance > 0
                          ? 'الصافي للسائق'
                          : selectedDriverSummary.netBalance < 0
                          ? 'الصافي علي السائق'
                          : 'الحساب خالص'}
                      </span>
                    </div>

                    <div className="text-left font-mono">
                      <span className="text-xs text-faint block font-medium">المبلغ النهائي</span>
                      <span
                        className={`text-lg sm:text-xl font-bold mt-0.5 block ${
                          selectedDriverSummary.netBalance > 0
                            ? 'text-faint'
                            : selectedDriverSummary.netBalance < 0
                            ? 'text-rose-400'
                            : 'text-slate-100'
                        }`}
                      >
                        {formatCurrency(Math.abs(selectedDriverSummary.netBalance))}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* 4. WALLET (المحفظة) - Read-Only View                                      */}
        {/* ========================================================================= */}
        {activeTab === 'wallet' && (
          <div className="space-y-4">
            <Button size="sm" onClick={() => setActiveTab('home')}>
              <ArrowRight className="h-4 w-4" /> الصفحة الرئيسية
            </Button>
            <div className="bg-surface rounded-xl border border-line p-3 sm:p-5 shadow-card">
              <WalletView readOnly={true} />
            </div>
          </div>
        )}
        </>
      )}
    </div>
  );
}
