import { useState, useEffect, useMemo } from 'react';
import {
  ArrowRight,
  LogOut,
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
  getMaintenanceRecords,
  getDriverPayments,
  getDriverExpenses,
} from '../services/database';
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
import { marsiliaLogo } from '../assets/images';
import {
  MarseilleOperationsIcon,
  WalletCardsIcon,
  DriversVehiclesIcon,
} from './icons/HomeIllustrations';
import WalletView from './WalletView';

interface ManagerDashboardViewProps {
  onLogout: () => void;
}

type ManagerActiveTab = 'home' | 'operations_summary' | 'wallet' | 'drivers_account';

export default function ManagerDashboardView({ onLogout }: ManagerDashboardViewProps) {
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
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Load database entities
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      try {
        setIsLoading(true);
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
      } catch (err) {
        console.error('Error fetching data for Manager Dashboard:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Date range for the selected month
  const { startDate, endDate } = useMemo(() => {
    return getMonthDateRange(selectedYear, selectedMonth);
  }, [selectedYear, selectedMonth]);

  // Pricing constants (defaults with localStorage override)
  const fuelPricePerLiter = Number(localStorage.getItem('marsilia_fuel_price')) || 20.5;
  const smokePricePerLiter = Number(localStorage.getItem('marsilia_smoke_per_liter')) || 0.20;
  const oilPricePerCan = Number(localStorage.getItem('marsilia_oil_can_price')) || 1500;
  const oilPriceSmallCan = Number(localStorage.getItem('marsilia_oil_can_price_small')) || 350;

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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans select-none flex flex-col antialiased" dir="rtl">
      {/* Top Header - Clean Brand & Simple Logout */}
      <header className="bg-white border-b border-slate-200/90 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {/* Brand Info */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={marsiliaLogo}
                alt="Marseille Travel Logo"
                className="w-full h-full object-cover rounded-full"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/icon.svg';
                }}
              />
            </div>
            <div>
              <span className="font-extrabold text-sm sm:text-base text-slate-800 block leading-tight">
                مارسيليا ترافيل
              </span>
              <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                أيمن عطية
              </span>
            </div>
          </div>

          {/* Logout Button */}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition text-xs font-bold cursor-pointer"
            title="تسجيل الخروج"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-600" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-5xl mx-auto w-full px-4 py-6 sm:py-8 flex-1 flex flex-col">
        {/* ========================================================================= */}
        {/* 1. HOME: THREE CLEAN CARDS (Icon + Title Only)                            */}
        {/* ========================================================================= */}
        {activeTab === 'home' && (
          <div className="w-full my-auto py-8 max-w-sm sm:max-w-md mx-auto space-y-4">
            {/* Card 1: تشغيل وحسابات مارسيليا */}
            <button
              type="button"
              onClick={() => {
                setSelectedVehicleId(null);
                setActiveTab('operations_summary');
              }}
              className="w-full relative flex flex-col items-center justify-center py-6 px-4 rounded-2xl border border-slate-200 hover:border-slate-800 focus:border-slate-800 focus:outline-none bg-white hover:bg-slate-50/70 transition-all duration-200 cursor-pointer group text-center shadow-xs hover:shadow-md"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50/70 group-hover:bg-slate-100/80 p-2 sm:p-2.5 flex items-center justify-center mb-3 transition-all duration-200 group-hover:scale-105">
                <MarseilleOperationsIcon className="w-full h-full" />
              </div>
              <span className="text-base sm:text-lg font-bold text-slate-800 group-hover:text-slate-900 transition-colors">
                تشغيل وحسابات مارسيليا
              </span>
            </button>

            {/* Card 2: المحفظة */}
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="w-full relative flex flex-col items-center justify-center py-6 px-4 rounded-2xl border border-slate-200 hover:border-slate-800 focus:border-slate-800 focus:outline-none bg-white hover:bg-slate-50/70 transition-all duration-200 cursor-pointer group text-center shadow-xs hover:shadow-md"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50/70 group-hover:bg-slate-100/80 p-2 sm:p-2.5 flex items-center justify-center mb-3 transition-all duration-200 group-hover:scale-105">
                <WalletCardsIcon className="w-full h-full" />
              </div>
              <span className="text-base sm:text-lg font-bold text-slate-800 group-hover:text-slate-900 transition-colors">
                المحفظة
              </span>
            </button>

            {/* Card 3: حساب السائقين */}
            <button
              type="button"
              onClick={() => {
                setSelectedDriverId(null);
                setActiveTab('drivers_account');
              }}
              className="w-full relative flex flex-col items-center justify-center py-6 px-4 rounded-2xl border border-slate-200 hover:border-slate-800 focus:border-slate-800 focus:outline-none bg-white hover:bg-slate-50/70 transition-all duration-200 cursor-pointer group text-center shadow-xs hover:shadow-md"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50/70 group-hover:bg-slate-100/80 p-2 sm:p-2.5 flex items-center justify-center mb-3 transition-all duration-200 group-hover:scale-105">
                <DriversVehiclesIcon className="w-full h-full" />
              </div>
              <span className="text-base sm:text-lg font-bold text-slate-800 group-hover:text-slate-900 transition-colors">
                حساب السائقين
              </span>
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 2. OPERATIONS & ACCOUNTS (تشغيل وحسابات مارسيليا)                         */}
        {/* ========================================================================= */}
        {activeTab === 'operations_summary' && (
          <div className="space-y-5">
            {/* Top Bar: Back to Home & Month Selector */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (selectedVehicleId) {
                    setSelectedVehicleId(null);
                  } else {
                    setActiveTab('home');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>{selectedVehicleId ? 'قائمة السيارات' : 'الرئيسية'}</span>
              </button>

              {/* Month Selector */}
              <div className="flex items-center gap-2 bg-slate-100 px-2.5 py-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-800">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1 hover:bg-white rounded-lg transition cursor-pointer text-slate-600"
                  title="الشهر السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="font-bold px-1.5">
                  {ARABIC_MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1 hover:bg-white rounded-lg transition cursor-pointer text-slate-600"
                  title="الشهر التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* VIEW A: LIST OF VEHICLES (كروت بأسماء العربيات مستطيل تحت بعضهم) */}
            {!selectedVehicleId && (
              <div className="space-y-3">
                <div className="px-1 text-xs font-bold text-slate-600">
                  اختر السيارة لعرض التشغيل والصيانة والحسابات:
                </div>

                {isLoading ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    جاري تحميل السيارات...
                  </div>
                ) : vehicles.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                    لا توجد سيارات مسجلة بالنظام
                  </div>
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
                          className="w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-800 hover:bg-slate-50/50 transition-all cursor-pointer flex items-center justify-between text-right shadow-2xs group"
                        >
                          <div className="flex items-center gap-3">
                            {/* <div className="w-10 h-10 rounded-xl bg-slate-100 group-hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition">
                              <Car className="w-5 h-5" />
                            </div> */}
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-slate-950">
                                  {veh.name}
                                </span>
                                {veh.plate_number && (
                                  <span className="text-[11px] font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                    {veh.plate_number}
                                  </span>
                                )}
                              </div>
                              {assignedDriver && (
                                <span className="text-xs text-slate-500 block mt-0.5">
                                  السائق: {assignedDriver.name}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-500 font-mono">
                              {vehOpsCount} تشغيلة
                            </span>
                            <div className="w-7 h-7 rounded-lg bg-slate-100 group-hover:bg-slate-900 group-hover:text-white text-slate-600 flex items-center justify-center transition">
                              <ChevronLeft className="w-4 h-4" />
                            </div>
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
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-base sm:text-lg text-slate-900">
                        {selectedVehicleSummary.vehicle.name}
                      </h2>
                      {selectedVehicleSummary.vehicle.plate_number && (
                        <span className="text-xs font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                          {selectedVehicleSummary.vehicle.plate_number}
                        </span>
                      )}
                    </div>
                    {selectedVehicleSummary.assignedDriver && (
                      <span className="text-xs text-slate-500 block mt-0.5">
                        السائق: {selectedVehicleSummary.assignedDriver.name}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedVehicleId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer border border-slate-200"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>تغيير السيارة</span>
                  </button>
                </div>

                {/* 1. جدول التشغيل بتاعها */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Car className="w-4 h-4 text-slate-600" />
                      <span>جدول التشغيل</span>
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      ({selectedVehicleSummary.operations.length} رحلة)
                    </span>
                  </div>

                  {selectedVehicleSummary.operations.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      لا توجد رحلات مسجلة لهذه السيارة في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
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
                              <tr key={op.id} className="hover:bg-slate-50/60 transition">
                                <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                                <td className="p-2.5 font-medium whitespace-nowrap">
                                  {dayName} • {formatDateArabic(op.date, false)}
                                </td>
                                <td className="p-2.5 text-slate-700">{op.description || '-'}</td>
                                <td className="p-2.5 text-slate-700">{driver?.name || '-'}</td>
                                <td className="p-2.5 font-bold font-mono text-slate-900">
                                  {formatCurrency(op.operation_amount)}
                                </td>
                                <td className="p-2.5 font-mono text-slate-700">
                                  {Number(op.driver_amount) > 0 ? formatCurrency(op.driver_amount) : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-slate-700">
                                  {Number(op.toll_amount) > 0 ? formatCurrency(op.toll_amount) : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-slate-700">
                                  {Number(op.fuel_liters) > 0 ? `${op.fuel_liters} لتر` : '-'}
                                </td>
                                <td className="p-2.5 font-mono text-slate-700">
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
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-slate-600" />
                      <span>سجلات الصيانة</span>
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      ({selectedVehicleSummary.maintenance.length} عملية)
                    </span>
                  </div>

                  {selectedVehicleSummary.maintenance.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      لا توجد عمليات صيانة مسجلة لهذه السيارة في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">بيان الصيانة</th>
                            <th className="p-2.5">الورشة</th>
                            <th className="p-2.5">التكلفة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedVehicleSummary.maintenance.map((m, idx) => (
                            <tr key={m.id} className="hover:bg-slate-50/60 transition">
                              <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{m.date}</td>
                              <td className="p-2.5 font-medium text-slate-800">
                                {m.description || m.type || 'صيانة'}
                              </td>
                              <td className="p-2.5 text-slate-600">{m.workshop || '-'}</td>
                              <td className="p-2.5 font-bold font-mono text-slate-900">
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
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
                  <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">
                    ملخص حسابات السيارة
                  </h3>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">إجمالي التشغيل</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-900 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalRevenue)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">قبض السائقين</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalDriverPay)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">الكارتات</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalTolls)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">تكلفة الصيانة</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalMaintenanceCost)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">
                        السولار ({formatNumber(selectedVehicleSummary.totalFuelLiters)} لتر)
                      </span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalFuelCost)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">
                        الزيت ({selectedVehicleSummary.totalOilCans} جركن)
                      </span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalOilCost)}
                      </span>
                    </div>

                    {selectedVehicleSummary.totalSmoke > 0 && (
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                        <span className="text-2xs font-bold text-slate-500 block">الدخان</span>
                        <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                          {formatCurrency(selectedVehicleSummary.totalSmoke)}
                        </span>
                      </div>
                    )}

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">إجمالي المصاريف</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-800 mt-1 block">
                        {formatCurrency(selectedVehicleSummary.totalExpenses)}
                      </span>
                    </div>
                  </div>

                
                  <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 mt-2">
                    <div>
                      <span className="text-xs text-slate-400 block font-medium">صافي التصفية (التشغيل - المصاريف)</span>
                      <span className="text-lg sm:text-xl font-bold font-mono text-white mt-0.5 block">
                        {formatCurrency(selectedVehicleSummary.netProfit)}
                      </span>
                    </div>

                    <div className="text-left font-mono">
                      <span className="text-xs text-slate-400 block font-medium">النصف (÷ 2)</span>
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
            {/* Top Bar: Back to Home & Month Selector */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (selectedDriverId) {
                    setSelectedDriverId(null);
                  } else {
                    setActiveTab('home');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>{selectedDriverId ? 'قائمة السائقين' : 'الرئيسية'}</span>
              </button>

              {/* Month Selector */}
              <div className="flex items-center gap-2 bg-slate-100 px-2.5 py-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-800">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1 hover:bg-white rounded-lg transition cursor-pointer text-slate-600"
                  title="الشهر السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="font-bold px-1.5">
                  {ARABIC_MONTH_NAMES[selectedMonth - 1]} {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1 hover:bg-white rounded-lg transition cursor-pointer text-slate-600"
                  title="الشهر التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* VIEW A: LIST OF DRIVERS (كروت بأسماء السواقين مستطيل تحت بعضهم) */}
            {!selectedDriverId && (
              <div className="space-y-3">
                <div className="px-1 text-xs font-bold text-slate-600">
                  اختر السائق لعرض حساباته وتشغيلاته:
                </div>

                {isLoading ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    جاري تحميل السائقين...
                  </div>
                ) : drivers.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                    لا يوجد سائقين مسجلين بالنظام
                  </div>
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
                          className="w-full bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-800 hover:bg-slate-50/50 transition-all cursor-pointer flex items-center justify-between text-right shadow-2xs group"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-slate-100 group-hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition">
                              <User className="w-5 h-5" />
                            </div>
                            <div>
                              <span className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-slate-950 block">
                                {drv.name}
                              </span>
                              <div className="flex items-center gap-2 mt-0.5">
                                {drv.phone && (
                                  <span className="text-xs text-slate-500 font-mono" dir="ltr">
                                    {drv.phone}
                                  </span>
                                )}
                                {assignedVeh && (
                                  <span className="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.2 rounded border border-slate-200">
                                    {assignedVeh.name}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-500 font-mono">
                              {drvOpsCount} رحلة
                            </span>
                            <div className="w-7 h-7 rounded-lg bg-slate-100 group-hover:bg-slate-900 group-hover:text-white text-slate-600 flex items-center justify-center transition">
                              <ChevronLeft className="w-4 h-4" />
                            </div>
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
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                  <div>
                    <h2 className="font-bold text-base sm:text-lg text-slate-900">
                      {selectedDriverSummary.driver.name}
                    </h2>
                    {selectedDriverSummary.driver.phone && (
                      <span className="text-xs text-slate-500 font-mono block mt-0.5" dir="ltr">
                        {selectedDriverSummary.driver.phone}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDriverId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer border border-slate-200"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>تغيير السائق</span>
                  </button>
                </div>

                {/* 1. رحلات وتشغيل السائق في هذا الشهر */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                     
                      <span>مشاوير وتشغيل السائق</span>
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      ({selectedDriverSummary.operations.length} مشوار)
                    </span>
                  </div>

                  {selectedDriverSummary.operations.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      لا توجد رحلات مسجلة لهذا السائق في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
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
                              <tr key={op.id} className="hover:bg-slate-50/60 transition">
                                <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                                <td className="p-2.5 font-medium whitespace-nowrap">
                                  {dayName} • {formatDateArabic(op.date, false)}
                                </td>
                                <td className="p-2.5 text-slate-700">{veh?.name || '-'}</td>
                                <td className="p-2.5 text-slate-700">{op.description || '-'}</td>
                                <td className="p-2.5 font-mono text-slate-800">
                                  {formatCurrency(op.operation_amount)}
                                </td>
                                <td className="p-2.5 font-bold font-mono text-slate-900">
                                  {formatCurrency(op.driver_amount)}
                                </td>
                                <td className="p-2.5 font-mono text-slate-700">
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

             
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <span>السلف المسلمة له</span>
                    </h3>
                    <span className="text-xs text-slate-500 font-mono">
                      ({selectedDriverSummary.payments.length} دفعة)
                    </span>
                  </div>

                  {selectedDriverSummary.payments.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      لا توجد دفعات أو سلف مسجلة لهذا السائق في هذا الشهر
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">المبلغ</th>
                            <th className="p-2.5"> الدفع</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDriverSummary.payments.map((p, idx) => (
                            <tr key={p.id} className="hover:bg-slate-50/60 transition">
                              <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{p.date}</td>
                              <td className="p-2.5 font-bold font-mono text-slate-900">
                                {formatCurrency(p.amount)}
                              </td>
                              <td className="p-2.5 text-slate-700">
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
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h3 className="font-bold text-sm text-slate-900">
                        مصاريف السائق
                      </h3>
                      <span className="text-xs text-slate-500 font-mono">
                        ({selectedDriverSummary.expenses.length})
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5">م</th>
                            <th className="p-2.5">التاريخ</th>
                            <th className="p-2.5">المصاريف</th>
                            <th className="p-2.5">المبلغ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDriverSummary.expenses.map((e, idx) => (
                            <tr key={e.id} className="hover:bg-slate-50/60 transition">
                              <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">{e.date}</td>
                              <td className="p-2.5 text-slate-700">{e.description || e.category || 'مصروف'}</td>
                              <td className="p-2.5 font-bold font-mono text-slate-900">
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
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
                  <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">
                   حساب السائق
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">قبض السائق</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-900 mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalOpsDriverPay)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">مصاريف السائق</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-900 mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalExpensesOwed)}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                      <span className="text-2xs font-bold text-slate-500 block">السلف المسلمة له</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-900 mt-1 block">
                        {formatCurrency(selectedDriverSummary.totalPaymentsReceived)}
                      </span>
                    </div>
                  </div>

                  {/* صافي المستحق: له أم عليه */}
                  <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 mt-2">
                    <div>
                      <span className="text-xs text-slate-400 block font-medium"> الحساب</span>
                      <span className="text-base sm:text-lg font-bold text-white mt-0.5 block">
                        {selectedDriverSummary.netBalance > 0
                          ? 'الصافي للسائق'
                          : selectedDriverSummary.netBalance < 0
                          ? 'الصافي علي السائق'
                          : 'الحساب خالص'}
                      </span>
                    </div>

                    <div className="text-left font-mono">
                      <span className="text-xs text-slate-400 block font-medium">المبلغ النهائي</span>
                      <span
                        className={`text-lg sm:text-xl font-bold mt-0.5 block ${
                          selectedDriverSummary.netBalance > 0
                            ? 'text-emerald-400'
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
            <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-start gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>الرئيسية</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-5 shadow-2xs">
              <WalletView readOnly={true} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}




// import { useState } from 'react';
// import { ArrowRight, LogOut, Calendar } from 'lucide-react';
// import ReportsView from './ReportsView';
// import { formatDateArabic, getTodayString } from '../utils/arabic';
// import { marsiliaLogo } from '../assets/images';
// import { MarseilleOperationsIcon } from './icons/HomeIllustrations';

// interface ManagerDashboardViewProps {
//   onLogout: () => void;
// }

// export default function ManagerDashboardView({ onLogout }: ManagerDashboardViewProps) {
//   const [isOpen, setIsOpen] = useState(false);

//   const todayFormatted = formatDateArabic(getTodayString());

//   return (
//     <div className="min-h-screen bg-slate-50 text-slate-900 font-sans select-none flex flex-col" dir="rtl">
//       {/* Top Header */}
//       <header className="bg-white border-b border-slate-200/90 shadow-2xs sticky top-0 z-30">
//         <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
//           {/* Brand Info (Clean, no eye icon next to logo) */}
//           <div className="flex items-center gap-3">
//             <div className="w-10 h-10 rounded-full bg-slate-900 p-0.5 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
//               <img
//                 src={marsiliaLogo}
//                 alt="Marseille Travel Logo"
//                 className="w-full h-full object-cover rounded-full"
//                 onError={(e) => {
//                   (e.target as HTMLImageElement).src = '/icon.svg';
//                 }}
//               />
//             </div>
//             <div>
//               <span className="font-black text-base text-slate-900 block leading-tight">مارسيليا ترافيل</span>
//               <p className="text-[11px] text-slate-500 font-medium">أيمن عطية</p>
//             </div>
//           </div>

//           {/* Date & Logout Button */}
//           <div className="flex items-center gap-3">
//             <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 font-bold bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
//               <Calendar className="w-3.5 h-3.5 text-slate-500" />
//               <span>{todayFormatted}</span>
//             </div>

//             <button
//               type="button"
//               onClick={onLogout}
//               className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition text-xs font-bold cursor-pointer"
//               title="تسجيل الخروج والعودة لشاشة الدخول"
//             >
//               <LogOut className="w-3.5 h-3.5 text-slate-600" />
//               <span>تسجيل خروج</span>
//             </button>
//           </div>
//         </div>
//       </header>

//       {/* Main Content Area */}
//       <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 flex-1 flex flex-col">
//         {!isOpen ? (
//           /* Cards View: Single clean card for تشغيل وحسابات مارسيليا without extra text, spans, or arrows */
//           <div className="max-w-md mx-auto w-full my-auto py-10 sm:py-16">
//             <button
//               type="button"
//               onClick={() => setIsOpen(true)}
//               className="w-full bg-white rounded-2xl p-8 sm:p-10 border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center gap-5 group"
//             >
//               <div className="w-24 h-24 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center p-3.5 shadow-2xs group-hover:bg-slate-100 transition">
//                 <MarseilleOperationsIcon className="w-18 h-18" />
//               </div>
//               <span className="font-extrabold text-slate-900 text-xl group-hover:text-slate-800 transition">
//                 تشغيل وحسابات مارسيليا
//               </span>
//             </button>
//           </div>
//         ) : (
//           /* Detail View with Calm Navigation Bar */
//           <div className="space-y-4">
//             {/* Top Navigation Bar */}
//             <div className="bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-4">
//               <button
//                 type="button"
//                 onClick={() => setIsOpen(false)}
//                 className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition shadow-2xs cursor-pointer"
//               >
//                 <ArrowRight className="w-4 h-4" />
//               </button>

              
//             </div>

//             {/* View Container */}
//             <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-2xs">
//               <ReportsView />
//             </div>
//           </div>
//         )}
//       </main>
//     </div>
//   );
// }
