import { notifyInfo } from '../services/notify';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  getDrivers,
  getVehicles,
  getOperations,
  getDriverExpenses,
  getMaintenanceRecords,
  getInvoices,
  getWalletTransactions,
  getWalletBalance,
  getDriverPayments,
  getHotelWorkRecords,
  getHotelFuelRecords,
  getHotelVehicleExpenses,
  invalidateCache,
  subscribeDataChanged,
} from '../services/database';
import { getSupabase, isSupabaseConfigured } from '../services/supabase';
import {
  Driver,
  Vehicle,
  Operation,
  DriverExpense,
  MaintenanceRecord,
  Invoice,
  WalletTransaction,
  DriverPayment,
  HotelWorkRecord,
  HotelFuelRecord,
  HotelVehicleExpenseRecord,
} from '../types';
import {
  formatCurrency,
  formatNumber,
  formatDateArabic,
  getArabicDayName,
  getTodayString,
  ARABIC_MONTH_NAMES,
  getMonthDateRange,
  formatOwedAmount,
  parseOilJerricans,
  toArabicDigits,
  isActualOperation,
  isFuelOnlyDay,
  isMaintenanceDay,
} from '../utils/arabic';
import { exportElementToPdf } from '../utils/pdfExport';
import { printOfficialReport, printExactSummaryReport } from '../utils/printReport';
import { getSystemPricing, saveSystemPricing } from '../services/systemPricing';
import MarsiliaLogo from './MarsiliaLogo';
import SignatureAhmed from './icons/SignatureAhmed';
import { Printer } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

const VEHICLE_CHART_COLORS = [
  '#0f172a', // slate-900
  '#2563eb', // blue-600
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#dc2626', // rose-600
  '#7c3aed', // slate-600
  '#0891b2', // cyan-600
  '#db2777', // slate-600
  '#4f46e5', // slate-600
  '#16a34a', // green-600
  '#ea580c', // amber-600
  '#64748b', // slate-500
  '#0284c7', // slate-600
  '#9333ea', // purple-600
];

export type AuditTab = 'vehicles' | 'drivers' | 'maintenance' | 'hotels' | 'wallet' | 'summary';

export interface ReportsViewProps {
  initialTab?: AuditTab;
}

/**
 * الملخص النهائي (تاب «الملخص النهائي» جوه التقارير).
 *
 * متوقف بطلب صاحب الحساب (8 ديسمبر 2026): الكود كله موجود زي ما هو، بس التاب
 * مش بتظهر في البرنامج ومش بتترسم. لرجوعها: خلي القيمة true.
 */
const SHOW_SUMMARY_TAB = false;

export default function ReportsView({ initialTab }: ReportsViewProps = {}) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-indexed

  // Filters State
  const [showRates, setShowRates] = useState(false);
  const [filterMode, setFilterMode] = useState<'month' | 'custom'>('month');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    return getMonthDateRange(currentYear, currentMonth).startDate;
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => {
    return getMonthDateRange(currentYear, currentMonth).endDate;
  });

  // Active Audit Tab - default to initialTab || 'vehicles'
  const [activeTab, setActiveTab] = useState<AuditTab>(initialTab || 'vehicles');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Specific Selection Filters inside tabs
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('all');
  const [selectedDriverId, setSelectedDriverId] = useState<string>('all');
  const [selectedHotelName, setSelectedHotelName] = useState<string>('بورتو غالب');
  const [chartViewMode, setChartViewMode] = useState<'grouped' | 'breakdown'>('grouped');
  const [chartVehicleFilter, setChartVehicleFilter] = useState<string>('all');

  // Summary Tab Specific State
  const [summaryVehicleId, setSummaryVehicleId] = useState<string>('all');
  // Vehicles where net profit should be split by 2 (default is false / not split)
  const [splitVehicleIds, setSplitVehicleIds] = useState<Record<string, boolean>>({});
  const [summaryChartMetric, setSummaryChartMetric] = useState<'net' | 'revenue'>('net');
  const [vehiclesChartMetric, setVehiclesChartMetric] = useState<'net' | 'revenue'>('net');
  const [pricing, setPricing] = useState(() => getSystemPricing());
  const oilPricePerCan = pricing.oilPriceLargeCan;
  const fuelPricePerLiter = pricing.fuelPricePerLiter;
  const smokePricePerLiter = pricing.smokePricePerLiter;
  const oilPriceSmallCan = pricing.oilPriceSmallCan;

  const handleFuelPriceChange = (val: number) => {
    const num = isNaN(val) ? 0 : val;
    setPricing((prev) => ({ ...prev, fuelPricePerLiter: num }));
    saveSystemPricing({ fuelPricePerLiter: num });
  };

  const handleOilPriceChange = (val: number) => {
    const num = isNaN(val) ? 0 : val;
    setPricing((prev) => ({ ...prev, oilPriceLargeCan: num }));
    saveSystemPricing({ oilPriceLargeCan: num });
  };

  const handleSmallOilPriceChange = (val: number) => {
    const num = isNaN(val) ? 0 : val;
    setPricing((prev) => ({ ...prev, oilPriceSmallCan: num }));
    saveSystemPricing({ oilPriceSmallCan: num });
  };

  const handleSmokePricePerLiterChange = (val: number) => {
    const num = isNaN(val) ? 0 : val;
    setPricing((prev) => ({ ...prev, smokePricePerLiter: num }));
    saveSystemPricing({ smokePricePerLiter: num });
  };

  useEffect(() => {
    const handlePricesUpdated = (e: any) => {
      const p = e.detail || getSystemPricing();
      setPricing(p);
    };
    window.addEventListener('marsilia-prices-updated', handlePricesUpdated);
    window.addEventListener('storage', handlePricesUpdated);
    return () => {
      window.removeEventListener('marsilia-prices-updated', handlePricesUpdated);
      window.removeEventListener('storage', handlePricesUpdated);
    };
  }, []);

  // Raw Database Records
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [driverExpenses, setDriverExpenses] = useState<DriverExpense[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [driverPayments, setDriverPayments] = useState<DriverPayment[]>([]);
  const [hotelWorkRecords, setHotelWorkRecords] = useState<HotelWorkRecord[]>([]);
  const [hotelFuelRecords, setHotelFuelRecords] = useState<HotelFuelRecord[]>([]);
  const [hotelVehicleExpenses, setHotelVehicleExpenses] = useState<HotelVehicleExpenseRecord[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const reportPrintRef = useRef<HTMLDivElement>(null);

  // Load all system data (supports silent background refresh for real-time updates)
  const loadAllData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      invalidateCache();
      const [
        d,
        v,
        ops,
        exp,
        maint,
        inv,
        wal,
        pay,
        hw,
        hf,
        hve,
      ] = await Promise.all([
        getDrivers(),
        getVehicles(),
        getOperations(),
        getDriverExpenses(),
        getMaintenanceRecords(),
        getInvoices(),
        getWalletTransactions(),
        getDriverPayments(),
        getHotelWorkRecords(),
        getHotelFuelRecords(),
        getHotelVehicleExpenses(),
      ]);

      setDrivers(d);
      setVehicles(v);
      setOperations(ops);
      setDriverExpenses(exp);
      setMaintenanceRecords(maint);
      setInvoices(inv);
      setWalletTransactions(wal);
      // One source of truth: the header balance is the last row of the very list the
      // table below prints, instead of a second fetch that could disagree with it.
      setWalletBalance(getWalletBalance(wal));
      setDriverPayments(pay);
      setHotelWorkRecords(hw);
      setHotelFuelRecords(hf);
      setHotelVehicleExpenses(hve);
    } catch (err) {
      console.error('Error loading report data:', err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllData(false);

    // Real-time event listeners when trips, operations, maintenance, or expenses change
    const handleDataChanged = () => {
      loadAllData(true);
    };

    // One save fires several events; the reports read twelve tables, so the reload
    // waits for the burst to finish instead of running once per event.
    const unsubscribeDataChanged = subscribeDataChanged(null, handleDataChanged, { debounceMs: 400 });
    window.addEventListener('marsilia-expenses-changed', handleDataChanged);
    window.addEventListener('storage', handleDataChanged);

    // Optional Supabase Realtime subscription if configured
    let realtimeChannel: any = null;
    const client = getSupabase();
    if (isSupabaseConfigured() && client) {
      try {
        realtimeChannel = client
          .channel('reports-kpi-live-sync')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'operations' }, handleDataChanged)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance' }, handleDataChanged)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_expenses' }, handleDataChanged)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, handleDataChanged)
          .subscribe();
      } catch (e) {
        console.warn('Realtime subscription notice:', e);
      }
    }

    return () => {
      unsubscribeDataChanged();
      window.removeEventListener('marsilia-expenses-changed', handleDataChanged);
      window.removeEventListener('storage', handleDataChanged);
      if (realtimeChannel && client) {
        client.removeChannel(realtimeChannel);
      }
    };
  }, [loadAllData]);

  // Compute effective date range
  const { effectiveStart, effectiveEnd, periodLabel } = useMemo(() => {
    if (filterMode === 'month') {
      const { startDate, endDate } = getMonthDateRange(selectedYear, selectedMonth);
      const monthName = ARABIC_MONTH_NAMES[selectedMonth - 1] || '';
      return {
        effectiveStart: startDate,
        effectiveEnd: endDate,
        periodLabel: `شهر ${monthName} ${selectedYear}`,
      };
    } else {
      return {
        effectiveStart: customStartDate || '1970-01-01',
        effectiveEnd: customEndDate || '2099-12-31',
        periodLabel: `من ${formatDateArabic(customStartDate)} إلى ${formatDateArabic(customEndDate)}`,
      };
    }
  }, [filterMode, selectedYear, selectedMonth, customStartDate, customEndDate]);

  // Helper date checker
  const isDateInRange = (dateStr?: string) => {
    if (!dateStr) return false;
    return dateStr >= effectiveStart && dateStr <= effectiveEnd;
  };

  // Filtered Datasets based on Date Range (sorted ascending from start of month to end)
  const filteredOps = useMemo(
    () =>
      operations
        .filter((o) => isDateInRange(o.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [operations, effectiveStart, effectiveEnd]
  );

  const filteredExpenses = useMemo(
    () =>
      driverExpenses
        .filter((e) => isDateInRange(e.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [driverExpenses, effectiveStart, effectiveEnd]
  );

  const filteredMaintenance = useMemo(
    () =>
      maintenanceRecords
        .filter((m) => isDateInRange(m.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [maintenanceRecords, effectiveStart, effectiveEnd]
  );

  const filteredInvoices = useMemo(
    () =>
      invoices
        .filter((i) => isDateInRange(i.date) || isDateInRange(i.paid_at))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [invoices, effectiveStart, effectiveEnd]
  );

  const filteredWallet = useMemo(
    () =>
      walletTransactions
        .filter((w) => isDateInRange(w.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [walletTransactions, effectiveStart, effectiveEnd]
  );

  const filteredPayments = useMemo(
    () =>
      driverPayments
        .filter((p) => isDateInRange(p.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [driverPayments, effectiveStart, effectiveEnd]
  );

  const filteredHotelWork = useMemo(
    () =>
      hotelWorkRecords
        .filter((h) => isDateInRange(h.start_date) || isDateInRange(h.end_date) || isDateInRange(h.payout_date))
        .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '')),
    [hotelWorkRecords, effectiveStart, effectiveEnd]
  );

  const filteredHotelFuel = useMemo(
    () =>
      hotelFuelRecords
        .filter((f) => isDateInRange(f.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [hotelFuelRecords, effectiveStart, effectiveEnd]
  );

  const filteredHotelExpenses = useMemo(
    () =>
      hotelVehicleExpenses
        .filter((e) => isDateInRange(e.date))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [hotelVehicleExpenses, effectiveStart, effectiveEnd]
  );

  // Filtered trips for external trips audit
  const filteredTripOps = useMemo(
    () => filteredOps.filter((o) => o.operation_type === 'trip'),
    [filteredOps]
  );

  // Hotel filtered datasets based on selected hotel
  const displayedHotelWork = useMemo(() => {
    return filteredHotelWork.filter((h) => {
      if (selectedHotelName === 'all') return true;
      return h.hotel_name === selectedHotelName;
    });
  }, [filteredHotelWork, selectedHotelName]);

  const displayedHotelFuel = useMemo(() => {
    return filteredHotelFuel.filter((f) => {
      if (selectedHotelName === 'all') return true;
      return f.hotel_name === selectedHotelName;
    });
  }, [filteredHotelFuel, selectedHotelName]);

  const displayedHotelExpenses = useMemo(() => {
    return filteredHotelExpenses.filter((e) => {
      if (selectedHotelName === 'all') return true;
      return e.hotel_name === selectedHotelName;
    });
  }, [filteredHotelExpenses, selectedHotelName]);

  const hotelMetrics = useMemo(() => {
    const totalEntitled = displayedHotelWork.reduce((sum, h) => sum + (Number(h.total_amount) || 0), 0);
    const totalPaid = displayedHotelWork.reduce((sum, h) => sum + (Number(h.paid_amount) || 0), 0);
    const totalRemaining = displayedHotelWork.reduce((sum, h) => sum + (Number(h.remaining_amount) || 0), 0);
    const totalFuelLiters = displayedHotelFuel.reduce((sum, f) => sum + (Number(f.fuel_liters) || 0), 0);
    const totalFuelCost = displayedHotelFuel.reduce((sum, f) => sum + (Number(f.total_cost) || 0), 0);
    const totalExpensesCost = displayedHotelExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const grandTotalHotel = totalEntitled + totalFuelCost + totalExpensesCost;

    return {
      totalEntitled,
      totalPaid,
      totalRemaining,
      totalFuelLiters,
      totalFuelCost,
      totalExpensesCost,
      grandTotalHotel,
      workCount: displayedHotelWork.length,
      fuelCount: displayedHotelFuel.length,
      expensesCount: displayedHotelExpenses.length,
    };
  }, [displayedHotelWork, displayedHotelFuel, displayedHotelExpenses]);

  // Mapped Helper Maps
  const driversMap = useMemo(() => {
    const map = new Map<string, Driver>();
    drivers.forEach((d) => map.set(d.id, d));
    return map;
  }, [drivers]);

  const vehiclesMap = useMemo(() => {
    const map = new Map<string, Vehicle>();
    vehicles.forEach((v) => map.set(v.id, v));
    return map;
  }, [vehicles]);

  // Detailed Vehicle Audit Breakdown (حساب كل عربية لوحدها نهاية كل شهر)
  const vehicleAuditList = useMemo(() => {
    return vehicles.map((veh) => {
      // Sort vehicle operations chronologically
      const vehOps = filteredOps
        .filter((o) => o.vehicle_id === veh.id)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

      const vehMaint = filteredMaintenance
        .filter((m) => m.vehicle_id === veh.id)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

      // Drivers who drove this vehicle
      const driverIdSet = new Set<string>();
      vehOps.forEach((op) => {
        if (op.driver_id) driverIdSet.add(op.driver_id);
      });
      const driversWhoDrove = Array.from(driverIdSet).map((dId) => driversMap.get(dId)?.name || 'غير محدد');

      const uniOps = vehOps.filter((o) => o.operation_type === 'university');
      const tripOps = vehOps.filter((o) => o.operation_type === 'trip');

      const totalRevenue = vehOps.reduce((sum, o) => sum + (Number(o.operation_amount) || 0), 0);
      const totalUniRevenue = uniOps.reduce((sum, o) => sum + (Number(o.operation_amount) || 0), 0);
      const totalTripRevenue = tripOps.reduce((sum, o) => sum + (Number(o.operation_amount) || 0), 0);

      const totalDriverPay = vehOps.reduce((sum, o) => sum + (Number(o.driver_amount) || 0), 0);
      const totalTolls = vehOps.reduce((sum, o) => sum + (Number(o.toll_amount) || 0), 0);
      // قبض السائقين والكارتات معاً لأن الكارتة تضاف للقبض اليومي للسائق
      const totalDriverPayWithTolls = totalDriverPay + totalTolls;

      const totalNetOps = totalRevenue - totalDriverPayWithTolls;
      const totalMaintenance = vehMaint.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
      const vehDriverExp = filteredExpenses.filter((e) => e.vehicle_id === veh.id);
      const totalDriverExpenses = vehDriverExp.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

      // حسابات السولار والدخان والزيت لكل سيارة
      let totalFuelLiters = 0;
      let fuelFillsCount = 0;
      let totalFuelCost = 0;
      let totalOilCans = 0;
      let totalOilCost = 0;

      vehOps.forEach((op) => {
        const liters = Number(op.fuel_liters) || 0;
        if (liters > 0) {
          totalFuelLiters += liters;
          fuelFillsCount += 1;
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

      const totalSmokeTips = totalFuelLiters * smokePricePerLiter;
      const totalFuelAndSmoke = totalFuelCost + totalSmokeTips;
      const totalFuelOilSmoke = totalFuelCost + totalOilCost + totalSmokeTips;


      const finalProfit = totalRevenue - (totalDriverPay + totalTolls + totalMaintenance + totalFuelOilSmoke);

      return {
        vehicle: veh,
        driversWhoDrove,
        uniOpsCount: uniOps.length,
        tripOpsCount: tripOps.length,
        totalOpsCount: vehOps.length,
        totalRevenue,
        totalUniRevenue,
        totalTripRevenue,
        totalDriverPay,
        totalTolls,
        totalDriverPayWithTolls,
        totalNetOps,
        totalMaintenance,
        totalDriverExpenses,
        finalProfit,
        fuelLiters: totalFuelLiters,
        fuelFillsCount,
        fuelCost: totalFuelCost,
        smokeTips: totalSmokeTips,
        fuelAndSmokeTotal: totalFuelAndSmoke,
        oilCans: totalOilCans,
        oilCost: totalOilCost,
        fuelOilSmokeTotal: totalFuelOilSmoke,
        operations: vehOps,
        maintenance: vehMaint,
      };
    });
  }, [vehicles, filteredOps, filteredMaintenance, filteredExpenses, driversMap, fuelPricePerLiter, smokePricePerLiter, oilPricePerCan, oilPriceSmallCan]);

  // Filter vehicle audit list by dropdown/selection
  const displayedVehicleAuditList = useMemo(() => {
    if (selectedVehicleId === 'all') {
      return vehicleAuditList;
    }
    return vehicleAuditList.filter((v) => v.vehicle.id === selectedVehicleId);
  }, [vehicleAuditList, selectedVehicleId]);

  // Aggregated totals for Marseille Operations tab when "all" is selected
  const vehiclesTabTotals = useMemo(() => {
    const totalRevenue = vehicleAuditList.reduce((sum, item) => sum + item.totalRevenue, 0);
    const totalDriverPay = vehicleAuditList.reduce((sum, item) => sum + item.totalDriverPay, 0);
    const totalTolls = vehicleAuditList.reduce((sum, item) => sum + item.totalTolls, 0);
    const totalMaintenance = vehicleAuditList.reduce((sum, item) => sum + item.totalMaintenance, 0);
    const totalFuelLiters = vehicleAuditList.reduce((sum, item) => sum + item.fuelLiters, 0);
    const totalFuelCost = vehicleAuditList.reduce((sum, item) => sum + item.fuelCost, 0);
    const totalOilCans = vehicleAuditList.reduce((sum, item) => sum + item.oilCans, 0);
    const totalOilCost = vehicleAuditList.reduce((sum, item) => sum + item.oilCost, 0);
    const totalNetProfit = vehicleAuditList.reduce((sum, item) => sum + item.finalProfit, 0);
    const totalOpsCount = vehicleAuditList.reduce((sum, item) => sum + item.totalOpsCount, 0);

    return {
      totalRevenue,
      totalDriverPay,
      totalTolls,
      totalMaintenance,
      totalFuelLiters,
      totalFuelCost,
      totalOilCans,
      totalOilCost,
      totalNetProfit,
      totalOpsCount,
    };
  }, [vehicleAuditList]);

  // Circular Statistics Chart Data for Marseille Operations when "all" is selected
  const vehiclesCircularChartData = useMemo(() => {
    if (!vehicleAuditList || vehicleAuditList.length === 0) return [];

    const sorted = [...vehicleAuditList].sort((a, b) => b.totalRevenue - a.totalRevenue || a.vehicle.name.localeCompare(b.vehicle.name));

    const metricKey = vehiclesChartMetric === 'net' ? 'finalProfit' : 'totalRevenue';
    const hasPositiveNet = sorted.some((r) => r.finalProfit > 0);
    const activeKey = vehiclesChartMetric === 'net' && !hasPositiveNet ? 'totalRevenue' : metricKey;

    const totalVal = sorted.reduce((sum, r) => {
      const v = r[activeKey] > 0 ? r[activeKey] : 0;
      return sum + v;
    }, 0);

    return sorted.map((item, idx) => {
      const rawVal = item[activeKey] > 0 ? item[activeKey] : 0;
      const pct = totalVal > 0 ? (rawVal / totalVal) * 100 : 0;
      return {
        id: item.vehicle.id,
        name: item.vehicle.name,
        plate: item.vehicle.plate_number || '',
        value: rawVal,
        netProfit: item.finalProfit,
        revenue: item.totalRevenue,
        opsCount: item.totalOpsCount,
        percentage: pct,
        color: VEHICLE_CHART_COLORS[idx % VEHICLE_CHART_COLORS.length],
      };
    });
  }, [vehicleAuditList, vehiclesChartMetric]);

  const totalVehiclesCircularChartValue = useMemo(() => {
    return vehiclesCircularChartData.reduce((sum, d) => sum + d.value, 0);
  }, [vehiclesCircularChartData]);

  // Chart 1 Data: Per-Vehicle Revenue vs Expenses Distribution
  const vehicleChartData = useMemo(() => {
    return vehicleAuditList.map((item) => {
      const totalExpenses = item.totalDriverPay + item.totalTolls + item.totalMaintenance;
      return {
        id: item.vehicle.id,
        name: item.vehicle.name,
        plate: item.vehicle.plate_number || '',
        revenue: item.totalRevenue,
        expenses: totalExpenses,
        driverPay: item.totalDriverPay,
        tolls: item.totalTolls,
        maintenance: item.totalMaintenance,
        netProfit: item.finalProfit,
      };
    });
  }, [vehicleAuditList]);

  // Chart 2 Data: Daily Revenue vs Expenses Progression across the Month (for all vehicles or selected vehicle)
  const monthlyTimelineChartData = useMemo(() => {
    const dateMap = new Map<
      string,
      {
        date: string;
        dayLabel: string;
        revenue: number;
        expenses: number;
        driverPay: number;
        tolls: number;
        maintenance: number;
        netProfit: number;
      }
    >();

    const ensureDateEntry = (dateStr: string) => {
      if (!dateMap.has(dateStr)) {
        const parts = dateStr.split('-');
        const dayNum = parts[2] ? Number(parts[2]) : dateStr;
        const monthIdx = parts[1] ? Number(parts[1]) - 1 : -1;
        const monthName = monthIdx >= 0 && monthIdx < 12 ? ARABIC_MONTH_NAMES[monthIdx] : '';
        dateMap.set(dateStr, {
          date: dateStr,
          dayLabel: `${dayNum} ${monthName}`.trim(),
          revenue: 0,
          expenses: 0,
          driverPay: 0,
          tolls: 0,
          maintenance: 0,
          netProfit: 0,
        });
      }
      return dateMap.get(dateStr)!;
    };

    filteredOps.forEach((op) => {
      if (!op.date) return;
      if (chartVehicleFilter !== 'all' && op.vehicle_id !== chartVehicleFilter) return;
      const entry = ensureDateEntry(op.date);
      const rev = Number(op.operation_amount) || 0;
      const pay = Number(op.driver_amount) || 0;
      const toll = Number(op.toll_amount) || 0;
      entry.revenue += rev;
      entry.driverPay += pay;
      entry.tolls += toll;
      entry.expenses += pay + toll;
      entry.netProfit = entry.revenue - entry.expenses;
    });

    filteredMaintenance.forEach((m) => {
      if (!m.date) return;
      if (chartVehicleFilter !== 'all' && m.vehicle_id !== chartVehicleFilter) return;
      const entry = ensureDateEntry(m.date);
      const maint = Number(m.amount) || 0;
      entry.maintenance += maint;
      entry.expenses += maint;
      entry.netProfit = entry.revenue - entry.expenses;
    });

    return Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredOps, filteredMaintenance, chartVehicleFilter]);

  // The active selected single vehicle object for headers & dedicated exports
  const activeSelectedVehicle = useMemo(() => {
    if (selectedVehicleId === 'all') return null;
    return vehicleAuditList.find((v) => v.vehicle.id === selectedVehicleId) || null;
  }, [vehicleAuditList, selectedVehicleId]);

  // Summary Tab Selected Vehicle (null when 'all' is selected)
  const summaryVehicle = useMemo(() => {
    if (summaryVehicleId && summaryVehicleId !== 'all') {
      const found = vehicles.find((v) => v.id === summaryVehicleId);
      if (found) return found;
    }
    return null;
  }, [vehicles, summaryVehicleId]);

  const summaryData = useMemo(() => {
    const isAll = summaryVehicleId === 'all' || !summaryVehicle;

    const targetOps = isAll
      ? [...filteredOps].sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      : filteredOps
          .filter((o) => o.vehicle_id === summaryVehicle?.id)
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const targetMaint = isAll
      ? [...filteredMaintenance].sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      : filteredMaintenance
          .filter((m) => m.vehicle_id === summaryVehicle?.id)
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const dSet = new Set<string>();
    targetOps.forEach((op) => {
      if (op.driver_id) {
        const dName = driversMap.get(op.driver_id)?.name;
        if (dName) dSet.add(dName);
      }
    });
    const driversList = Array.from(dSet);

    let totalRevenue = 0;
    let totalDriverPay = 0;
    let totalTolls = 0;
    let totalFuelLiters = 0;
    let totalFuelCost = 0;
    let totalOilCans = 0;
    let totalOilCost = 0;

    const processedOps = targetOps.map((op) => {
      const revenue = Number(op.operation_amount) || 0;
      const driverPay = Number(op.driver_amount) || 0;
      const toll = Number(op.toll_amount) || 0;
      const liters = Number(op.fuel_liters) || 0;
      const opBaseFuelPrice = Number(op.fuel_price_per_liter) || fuelPricePerLiter;
      const opSmoke = op.fuel_smoke_per_liter !== undefined && op.fuel_smoke_per_liter !== null
        ? Number(op.fuel_smoke_per_liter)
        : smokePricePerLiter;
      const opFuelPrice = opBaseFuelPrice + (Number(opSmoke) || 0);
      const fuelCost = liters * opFuelPrice;

      const oilCans = parseOilJerricans(op.oil_liters);
      const isSmall = op.oil_size === 'small' || String(op.oil_liters || '').includes('صغير');
      const unitOilPrice = isSmall ? oilPriceSmallCan : oilPricePerCan;
      const oilCost = oilCans * unitOilPrice;

      totalRevenue += revenue;
      totalDriverPay += driverPay;
      totalTolls += toll;
      totalFuelLiters += liters;
      totalFuelCost += fuelCost;
      totalOilCans += oilCans;
      totalOilCost += oilCost;

      return {
        ...op,
        revenue,
        driverPay,
        toll,
        liters,
        opFuelPrice,
        fuelCost,
        oilCans,
        oilCost,
        driverName: driversMap.get(op.driver_id)?.name || '—',
        vehicleName: vehiclesMap.get(op.vehicle_id)?.name || '—',
      };
    });

    const totalMaintenance = targetMaint.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

    // صافي التشغيل المالي (التصفية): إجمالي التشغيل − (القبض + الكارتة + الصيانة + السولار + الزيت)
    const totalDeductions = totalDriverPay + totalTolls + totalMaintenance + totalFuelCost + totalOilCost;
    const profitToSplit = totalRevenue - totalDeductions;

    // ملخص تفصيلي لكل سيارة عند اختيار "كل السيارات"
    const fleetBreakdown = vehicles.map((v) => {
      const vOps = filteredOps.filter((o) => o.vehicle_id === v.id);
      const vMaint = filteredMaintenance.filter((m) => m.vehicle_id === v.id);
      const rev = vOps.reduce((s, o) => s + (Number(o.operation_amount) || 0), 0);
      const dPay = vOps.reduce((s, o) => s + (Number(o.driver_amount) || 0), 0);
      const toll = vOps.reduce((s, o) => s + (Number(o.toll_amount) || 0), 0);
      const maint = vMaint.reduce((s, m) => s + (Number(m.amount) || 0), 0);
      const fuelL = vOps.reduce((s, o) => s + (Number(o.fuel_liters) || 0), 0);
      const vFuelCost = vOps.reduce((s, o) => {
        const liters = Number(o.fuel_liters) || 0;
        const p = Number(o.fuel_price_per_liter) || fuelPricePerLiter;
        const smoke = o.fuel_smoke_per_liter !== undefined && o.fuel_smoke_per_liter !== null
          ? Number(o.fuel_smoke_per_liter)
          : smokePricePerLiter;
        const fullPrice = p + (Number(smoke) || 0);
        return s + (liters * fullPrice);
      }, 0);
      let vOilC = 0;
      let vOilCost = 0;
      vOps.forEach((o) => {
        const cans = parseOilJerricans(o.oil_liters);
        if (cans > 0) {
          const isSmall = o.oil_size === 'small' || String(o.oil_liters || '').includes('صغير');
          const unitPrice = isSmall ? oilPriceSmallCan : oilPricePerCan;
          vOilC += cans;
          vOilCost += cans * unitPrice;
        }
      });
      const net = rev - (dPay + toll + maint + vFuelCost + vOilCost);

      return {
        vehicle: v,
        opsCount: vOps.length,
        revenue: rev,
        driverPay: dPay,
        tolls: toll,
        maintenance: maint,
        fuelLiters: fuelL,
        fuelCost: vFuelCost,
        oilCans: vOilC,
        oilCost: vOilCost,
        netProfit: net,
      };
    }).sort((a, b) => b.revenue - a.revenue || a.vehicle.name.localeCompare(b.vehicle.name));

    return {
      isAll,
      vehicle: summaryVehicle,
      operations: processedOps,
      maintenance: targetMaint,
      totalRevenue,
      totalDriverPay,
      totalTolls,
      totalFuelLiters,
      totalFuelCost,
      totalOilCans,
      totalOilCost,
      totalMaintenance,
      totalDeductions,
      profitToSplit,
      driversList,
      fleetBreakdown,
    };
  }, [summaryVehicleId, summaryVehicle, vehicles, filteredOps, filteredMaintenance, driversMap, vehiclesMap, fuelPricePerLiter, oilPricePerCan, oilPriceSmallCan, smokePricePerLiter]);

  // Circular Statistics Chart Data for Summary All Vehicles
  const summaryChartData = useMemo(() => {
    if (!summaryData.fleetBreakdown || summaryData.fleetBreakdown.length === 0) return [];

    const metricKey = summaryChartMetric === 'net' ? 'netProfit' : 'revenue';
    const hasPositiveNet = summaryData.fleetBreakdown.some((r) => r.netProfit > 0);
    const activeKey = summaryChartMetric === 'net' && !hasPositiveNet ? 'revenue' : metricKey;

    const totalVal = summaryData.fleetBreakdown.reduce((sum, r) => {
      const v = r[activeKey] > 0 ? r[activeKey] : 0;
      return sum + v;
    }, 0);

    return summaryData.fleetBreakdown.map((row, idx) => {
      const rawVal = row[activeKey] > 0 ? row[activeKey] : 0;
      const pct = totalVal > 0 ? (rawVal / totalVal) * 100 : 0;
      return {
        id: row.vehicle.id,
        name: row.vehicle.name,
        plate: row.vehicle.plate_number || '',
        value: rawVal,
        netProfit: row.netProfit,
        revenue: row.revenue,
        opsCount: row.opsCount,
        percentage: pct,
        color: VEHICLE_CHART_COLORS[idx % VEHICLE_CHART_COLORS.length],
      };
    });
  }, [summaryData.fleetBreakdown, summaryChartMetric]);

  const totalChartValue = useMemo(() => {
    return summaryChartData.reduce((sum, d) => sum + d.value, 0);
  }, [summaryChartData]);

  // Detailed Driver Audit List
  const driverAuditList = useMemo(() => {
    return drivers.map((driver) => {
      const dOps = filteredOps
        .filter((o) => o.driver_id === driver.id)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const dExpenses = filteredExpenses.filter((e) => e.driver_id === driver.id);
      const dPayments = filteredPayments.filter((p) => p.driver_id === driver.id);

      // Vehicles this driver drove
      const vehicleIdSet = new Set<string>();
      dOps.forEach((op) => {
        if (op.vehicle_id) vehicleIdSet.add(op.vehicle_id);
      });
      const vehiclesDriven = Array.from(vehicleIdSet).map((vId) => vehiclesMap.get(vId)?.name || 'غير محدد');

      const actualOps = dOps.filter(isActualOperation);
      const actualUniOps = dOps.filter((o) => o.operation_type === 'university' && isActualOperation(o));
      const actualTripOps = dOps.filter((o) => o.operation_type === 'trip' && isActualOperation(o));

      const uniOpsCount = actualUniOps.length;
      const tripOpsCount = actualTripOps.length;
      const totalOpsCount = actualOps.length;

      const totalDriverPay = dOps.reduce((sum, o) => sum + (Number(o.driver_amount) || 0), 0);
      const totalTolls = dOps.reduce((sum, o) => sum + (Number(o.toll_amount) || 0), 0);
      const totalDriverPayWithTolls = totalDriverPay + totalTolls;
      const totalReimbursedExpenses = dExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

      const totalEntitled = totalDriverPayWithTolls + totalReimbursedExpenses;
      const totalAdvancesPaid = dPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const remainingBalance = totalEntitled - totalAdvancesPaid;
      const hasWorked = actualOps.length > 0 || totalDriverPayWithTolls > 0;

      return {
        driver,
        vehiclesDriven,
        uniOpsCount,
        tripOpsCount,
        totalOpsCount,
        hasWorked,
        totalDriverPay,
        totalTolls,
        totalDriverPayWithTolls,
        totalReimbursedExpenses,
        totalEntitled,
        totalAdvancesPaid,
        remainingBalance,
        operations: dOps,
        expenses: dExpenses,
        payments: dPayments,
      };
    }).filter((d) => d.hasWorked || d.totalReimbursedExpenses > 0 || d.totalAdvancesPaid > 0);
  }, [drivers, filteredOps, filteredExpenses, filteredPayments, vehiclesMap]);

  const displayedDriverAuditList = useMemo(() => {
    if (selectedDriverId === 'all') {
      return driverAuditList;
    }
    return driverAuditList.filter((d) => d.driver.id === selectedDriverId);
  }, [driverAuditList, selectedDriverId]);

  // Quick Preset Actions
  const setQuickCurrentMonth = () => {
    setFilterMode('month');
    setSelectedYear(currentYear);
    setSelectedMonth(currentMonth);
  };

  const setQuickPreviousMonth = () => {
    setFilterMode('month');
    if (currentMonth === 1) {
      setSelectedYear(currentYear - 1);
      setSelectedMonth(12);
    } else {
      setSelectedYear(currentYear);
      setSelectedMonth(currentMonth - 1);
    }
  };

  // Handle Clean Vector PDF Export
  const handleExportPdf = async (targetVehId?: string) => {
    setIsExportingPdf(true);
    try {
      if (activeTab === 'hotels') {
        const hotelTitle = selectedHotelName === 'all' ? 'جميع الفنادق' : selectedHotelName;
        await printOfficialReport({
          title: `حساب فندق ${hotelTitle} وتشغيل السيارات والبنزينة`,
          period: periodLabel,
          metaItems: [
            { label: 'الفندق المحدد', value: hotelTitle },
            { label: 'عدد السائقين', value: String(displayedHotelWork.length) },
            { label: 'عدد تفويلات البنزينة', value: String(displayedHotelFuel.length) },
            { label: 'عدد بنود المصاريف والصيانة', value: String(displayedHotelExpenses.length) },
          ],
          summaryCards: [
            { label: 'إجمالي قبض السائقين', value: formatCurrency(hotelMetrics.totalEntitled) },
            { label: 'إجمالي البنزينة', value: formatCurrency(hotelMetrics.totalFuelCost) },
            { label: 'إجمالي المصاريف والصيانة', value: formatCurrency(hotelMetrics.totalExpensesCost) },
            { label: 'الإجمالي الكلي للفندق', value: formatCurrency(hotelMetrics.grandTotalHotel), highlight: true },
          ],
          summaryPosition: 'bottom',
          tables: [
            {
              title: `رواتب سائقين (${hotelTitle})`,
              columns: [
                { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
                { header: 'الاسم', key: 'worker_name', align: 'right' },
                { header: 'الفندق', key: 'hotel_name', align: 'right' },
                { header: 'من تاريخ', key: 'start_date', align: 'center' },
                { header: 'إلى تاريخ', align: 'center', render: (r) => r.end_date || '—' },
                { header: 'عدد الأيام', align: 'center', render: (r) => `${r.days_count} يوم` },
                { header: 'اليومية', align: 'left', render: (r) => formatCurrency(r.daily_rate) },
                { header: 'الإجمالي', align: 'left', render: (r) => formatCurrency(r.total_amount) },
                { header: 'المدفوع', align: 'left', render: (r) => formatCurrency(r.paid_amount) },
                { header: 'المتبقي', align: 'left', render: (r) => formatCurrency(r.remaining_amount) },
              ],
              rows: displayedHotelWork,
              footerCells: [
                { colSpan: 6, content: 'الإجمالي:', align: 'right' },
                { content: '', align: 'center' },
                { content: formatCurrency(hotelMetrics.totalEntitled), align: 'left' },
                { content: formatCurrency(hotelMetrics.totalPaid), align: 'left' },
                { content: formatCurrency(hotelMetrics.totalRemaining), align: 'left' },
              ],
              emptyMessage: 'لا توجد سجلات تشغيل لهذا الفندق في هذه الفترة',
            },
            {
              title: `سجل تفويل الجاز / البنزينة (${hotelTitle})`,
              columns: [
                { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
                { header: 'التاريخ', align: 'center', render: (r) => formatDateArabic(r.date, true) },
                { header: 'الفندق', key: 'hotel_name', align: 'right' },
                { header: 'السائق / المستلم', key: 'worker_name', align: 'right' },
                { header: 'الكمية باللتر', align: 'center', render: (r) => `${formatNumber(r.fuel_liters)} لتر` },
                { header: 'سعر اللتر', align: 'left', render: (r) => (r.fuel_price_per_liter ? `${r.fuel_price_per_liter} ج.م` : '—') },
                { header: 'دخان لكل لتر', align: 'left', render: (r) => (r.fuel_smoke_per_liter ? `${r.fuel_smoke_per_liter} ج.م/ل` : (r.fuel_smoke_amount && r.fuel_liters ? `${(r.fuel_smoke_amount / r.fuel_liters).toFixed(2)} ج.م/ل` : '—')) },
                { header: 'التكلفة الإجمالية', align: 'left', render: (r) => formatCurrency(r.total_cost) },
              ],
              rows: displayedHotelFuel,
              footerCells: [
                { colSpan: 4, content: 'إجمالي البنزينة:', align: 'right' },
                { content: `${formatNumber(hotelMetrics.totalFuelLiters)} لتر`, align: 'center' },
                { content: '', align: 'center' },
                { content: '', align: 'center' },
                { content: formatCurrency(hotelMetrics.totalFuelCost), align: 'left' },
              ],
              emptyMessage: 'لا توجد سجلات تفويل بنزينة لهذا الفندق في هذه الفترة',
            },
            {
              title: `سجل مصاريف وصيانة السيارات والطلبات (${hotelTitle})`,
              columns: [
                { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
                { header: 'التاريخ', align: 'center', render: (r) => formatDateArabic(r.date, true) },
                { header: 'الفندق', key: 'hotel_name', align: 'right' },
                { header: 'السيارة', key: 'vehicle_name', align: 'right' },
                { header: 'السائق / المستلم', align: 'right', render: (r) => r.driver_name || '—' },
                { header: 'نوع المصروف', align: 'center', render: (r) => r.expense_type || 'صيانة / طلبات' },
                { header: 'البيان والتفاصيل', key: 'description', align: 'right' },
                { header: 'طريقة الدفع', align: 'center', render: (r) => r.paid_by || '—' },
                { header: 'المبلغ', align: 'left', render: (r) => formatCurrency(r.amount) },
              ],
              rows: displayedHotelExpenses,
              footerCells: [
                { colSpan: 8, content: 'إجمالي المصاريف والصيانة:', align: 'right' },
                { content: formatCurrency(hotelMetrics.totalExpensesCost), align: 'left' },
              ],
              emptyMessage: 'لا توجد مصاريف أو صيانة لهذا الفندق في هذه الفترة',
            },
          ],
        });
      } else if (activeTab === 'vehicles') {
        if (!targetVehId && selectedVehicleId === 'all') {
          await handlePrintSummary();
          return;
        }
        const vehiclesToPrint = targetVehId
          ? vehicleAuditList.filter((v) => v.vehicle.id === targetVehId)
          : vehicleAuditList.filter((v) => v.vehicle.id === selectedVehicleId);

        if (vehiclesToPrint.length === 0) return;

        const buildVehiclePrintConfig = (item: (typeof vehicleAuditList)[0]) => ({
          title: `كشف حساب سيارة: ${item.vehicle.name} ${item.vehicle.plate_number ? `(${item.vehicle.plate_number})` : ''}`,
          metaItems: [
            { label: 'السيارة', value: `${item.vehicle.name} ${item.vehicle.plate_number ? `(${item.vehicle.plate_number})` : ''}` },
            { label: 'السائقين', value: item.driversWhoDrove.length > 0 ? item.driversWhoDrove.join(' • ') : '—' },
          ],
          summaryPosition: 'bottom' as const,
          summaryCards: [
            {
              label: 'إجمالي التشغيل',
              value: toArabicDigits(formatCurrency(item.totalRevenue)),
              
              centered: true,
              operatorAfter: '−',
            },
            {
              label: 'القبض والكارتة',
              value: '',
              operatorAfter: '−',
              split: {
                label1: 'القبض',
                value1: toArabicDigits(formatCurrency(item.totalDriverPay)),
                label2: 'الكارتة',
                value2: toArabicDigits(formatCurrency(item.totalTolls)),
              },
            },
            {
              label: 'الصيانة',
              value: toArabicDigits(formatCurrency(item.totalMaintenance)),
              subTitle: `${toArabicDigits(item.maintenance.length)}عملية صيانة`,
              centered: true,
              operatorAfter: '−',
            },
            {
              label: 'السولار والزيت',
              value: toArabicDigits(formatCurrency(item.fuelOilSmokeTotal)),
              breakdown: [
                { label: 'السولار', value: `${toArabicDigits(formatCurrency(item.fuelCost))} (${toArabicDigits(formatNumber(item.fuelLiters))} لتر)` },
                ...(item.oilCans > 0
                  ? [{ label: 'الزيت', value: `${toArabicDigits(formatCurrency(item.oilCost))} (${toArabicDigits(item.oilCans)} چركن)` }]
                  : []),
                ...(item.smokeTips > 0
                  ? [{ label: 'الدخان', value: `${toArabicDigits(formatCurrency(item.smokeTips))} (${toArabicDigits(smokePricePerLiter)} ج.م/لتر)` }]
                  : []),
              ],
            },
            {
              label: 'الصافي',
              value: toArabicDigits(formatCurrency(item.finalProfit)),
              netValueBadge: `الداخل: ${toArabicDigits(formatCurrency(item.totalNetOps))}`,
              explanationText: `− السولار والزيت: ${toArabicDigits(formatCurrency(item.fuelOilSmokeTotal))}${item.totalMaintenance > 0 ? ` &nbsp;|&nbsp; − الصيانة: ${toArabicDigits(formatCurrency(item.totalMaintenance))}` : ''}`,
              subValue: splitVehicleIds[item.vehicle.id]
                ? `÷ ٢ = ${toArabicDigits(formatCurrency(item.finalProfit / 2))}`
                : undefined,
              highlight: true,
              fullWidth: true,
            },
          ],
          tables: [
            {
              title: 'جدول تشغيلات السيارة',
              columns: [
                { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => toArabicDigits(i + 1) },
                {
                  header: 'اليوم والتاريخ',
                  align: 'right' as const,
                  render: (op: any) =>
                    `<span style="font-weight: 800; color: #000000;">${getArabicDayName(op.date)}</span> <span style="font-size: 9.5px; font-weight: 600; color: #475569; margin-right: 4px; font-family: monospace;">${toArabicDigits(formatDateArabic(op.date, false))}</span>`,
                },
                { header: 'السائق', align: 'right' as const, render: (op: any) => driversMap.get(op.driver_id)?.name || '—' },
                { header: 'المكان', key: 'description', align: 'right' as const },
                { header: 'سعر التشغيلة', align: 'left' as const, render: (op: any) => toArabicDigits(formatCurrency(op.operation_amount)) },
                { header: 'الكارتة', align: 'left' as const, render: (op: any) => (Number(op.toll_amount) > 0 ? toArabicDigits(formatCurrency(op.toll_amount)) : '—') },
                { header: 'قبض السائق', align: 'left' as const, render: (op: any) => (Number(op.driver_amount) > 0 ? toArabicDigits(formatCurrency(op.driver_amount)) : '—') },
                {
                  header: 'السولار',
                  align: 'center' as const,
                  render: (op: any) => (Number(op.fuel_liters) > 0 ? `${toArabicDigits(formatNumber(op.fuel_liters))} لتر` : '—'),
                },
                {
                  header: 'الزيت',
                  align: 'center' as const,
                  render: (op: any) => {
                    let cans = 0;
                    if (op.oil_liters !== undefined && op.oil_liters !== null && op.oil_liters !== '') {
                      const parsed = parseFloat(String(op.oil_liters).replace(/[^\d.]/g, ''));
                      if (!isNaN(parsed) && parsed > 0) cans = parsed;
                    }
                    return cans > 0 ? `${toArabicDigits(cans)} چركن` : '—';
                  },
                },
              ],
              rows: item.operations,
              footerCells: [
                { colSpan: 4, content: 'الإجمالي:', align: 'right' as const },
                { content: toArabicDigits(formatCurrency(item.totalRevenue)), align: 'left' as const },
                { content: item.totalTolls > 0 ? toArabicDigits(formatCurrency(item.totalTolls)) : '—', align: 'left' as const },
                { content: item.totalDriverPay > 0 ? toArabicDigits(formatCurrency(item.totalDriverPay)) : '—', align: 'left' as const },
                { content: item.fuelLiters > 0 ? `${toArabicDigits(formatNumber(item.fuelLiters))} لتر` : '—', align: 'center' as const },
                { content: item.oilCans > 0 ? `${toArabicDigits(item.oilCans)} چركن` : '—', align: 'center' as const },
              ],
              emptyMessage: 'لا توجد تشغيلات مسجلة لهذه السيارة',
            },
            {
              title: 'جدول صيانة السيارة',
              columns: [
                { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => toArabicDigits(i + 1) },
                { header: 'التاريخ', align: 'center' as const, render: (m: any) => formatDateArabic(m.date, true) },
                { header: 'الصيانة', key: 'description', align: 'right' as const },
                { header: 'المبلغ', align: 'left' as const, render: (m: any) => toArabicDigits(formatCurrency(m.amount)) },
              ],
              rows: item.maintenance,
              footerCells: item.maintenance.length > 0 ? [
                { colSpan: 3, content: 'إجمالي الصيانة:', align: 'right' as const },
                { content: toArabicDigits(formatCurrency(item.totalMaintenance)), align: 'left' as const },
              ] : undefined,
              emptyMessage: 'لا توجد صيانة لهذه السيارة الان',
            },
          ],
        });

        const firstVehicle = vehiclesToPrint[0];
        const firstConfig = buildVehiclePrintConfig(firstVehicle);

        const additionalSections = vehiclesToPrint.slice(1).map((v) => {
          const cfg = buildVehiclePrintConfig(v);
          return {
            title: cfg.title,
            metaItems: cfg.metaItems,
            tables: cfg.tables,
            summaryCards: cfg.summaryCards,
            summaryPosition: 'bottom' as const,
          };
        });

        await printOfficialReport({
          title: firstConfig.title,
          period: periodLabel,
          metaItems: firstConfig.metaItems,
          summaryPosition: 'bottom',
          summaryCards: firstConfig.summaryCards,
          tables: firstConfig.tables,
          additionalSections: additionalSections.length > 0 ? additionalSections : undefined,
        });
      } else if (activeTab === 'drivers') {
        const driversToPrint =
          selectedDriverId === 'all'
            ? displayedDriverAuditList.filter((d) => d.hasWorked)
            : displayedDriverAuditList.filter((d) => d.driver.id === selectedDriverId);

        if (driversToPrint.length === 0) {
          notifyInfo('لا يوجد أي سائقين قاموا بتشغيلات خلال هذه الفترة.');
          return;
        }

        const totalPay = driversToPrint.reduce((s, d) => s + d.totalDriverPayWithTolls, 0);
        const totalExp = driversToPrint.reduce((s, d) => s + d.totalReimbursedExpenses, 0);
        const totalPaid = driversToPrint.reduce((s, d) => s + d.totalAdvancesPaid, 0);
        const totalRem = driversToPrint.reduce((s, d) => s + d.remainingBalance, 0);

        const isSingleDriver = selectedDriverId !== 'all' && driversToPrint.length === 1;
        const singleDriver = isSingleDriver ? driversToPrint[0] : null;

        const tablesToInclude: any[] = [
          {
            title: selectedDriverId === 'all' ? `حسابات السائقين (${driversToPrint.length} سائق)` : 'ملخص الحساب',
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
              { header: 'السائق', align: 'right', render: (d: any) => d.driver.name },
              { header: 'السيارات', align: 'right', render: (d: any) => d.vehiclesDriven.join(' • ') },
              { header: 'عدد التشغيلات', align: 'center', render: (d: any) => `${d.totalOpsCount} تشغيلة` },
              { header: 'القبض (شغل + كارتة)', align: 'left', render: (d: any) => formatCurrency(d.totalDriverPayWithTolls) },
              { header: 'مصاريف', align: 'left', render: (d: any) => formatCurrency(d.totalReimbursedExpenses) },
              { header: 'الإجمالي', align: 'left', render: (d: any) => formatCurrency(d.totalEntitled) },
              { header: 'السلف', align: 'left', render: (d: any) => formatCurrency(d.totalAdvancesPaid) },
              { header: 'المتبقي', align: 'left', render: (d: any) => formatOwedAmount(d.remainingBalance) },
            ],
            rows: driversToPrint,
            footerCells: [
              { colSpan: 4, content: 'الإجمالي:', align: 'right' },
              { content: formatCurrency(totalPay), align: 'left' },
              { content: formatCurrency(totalExp), align: 'left' },
              { content: formatCurrency(totalPay + totalExp), align: 'left' },
              { content: formatCurrency(totalPaid), align: 'left' },
              { content: formatOwedAmount(totalRem), align: 'left' },
            ],
          },
        ];

        if (singleDriver && singleDriver.operations.length > 0) {
          tablesToInclude.push({
            title: `بيان تشغيلات السائق (${singleDriver.totalOpsCount} تشغيلة)`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
              { header: 'اليوم والتاريخ', align: 'center', render: (op: any) => `${getArabicDayName(op.date)} ${op.date}` },
              { header: 'السيارة', align: 'right', render: (op: any) => vehiclesMap.get(op.vehicle_id)?.name || '—' },
              { header: 'النوع', align: 'center', render: (op: any) => (op.operation_type === 'university' ? 'جامعة' : 'مشوار') },
              {
                header: 'المكان / البيان',
                align: 'right',
                render: (op: any) => {
                  if (isMaintenanceDay(op)) return 'صيانة';
                  if (isFuelOnlyDay(op)) return '-';
                  return op.description || (op.operation_type === 'university' ? 'الجامعة' : 'مشوار');
                },
              },
              {
                header: 'قبض السائق',
                align: 'left',
                render: (op: any) =>
                  (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.driver_amount ? '—' : formatCurrency(op.driver_amount),
              },
              {
                header: 'الكارتة',
                align: 'left',
                render: (op: any) =>
                  (isMaintenanceDay(op) || isFuelOnlyDay(op)) && !op.toll_amount ? '—' : formatCurrency(op.toll_amount),
              },
              {
                header: 'الإجمالي',
                align: 'left',
                render: (op: any) => {
                  const tot = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                  return (isMaintenanceDay(op) || isFuelOnlyDay(op)) && tot === 0 ? '—' : formatCurrency(tot);
                },
              },
            ],
            rows: singleDriver.operations,
          });
        }

        await printOfficialReport({
          title:
            selectedDriverId === 'all'
              ? 'كشف حساب السائقين'
              : `كشف حساب السائق: ${driversToPrint[0]?.driver.name || ''}`,
          period: periodLabel,
          metaItems: [
            { label: 'عدد السائقين', value: `${driversToPrint.length} سائق` },
          ],
          summaryCards: [
            { label: 'إجمالي التشغيل والكارتة', value: formatCurrency(totalPay) },
            { label: ' مصاريف السائقين', value: formatCurrency(totalExp) },
            { label: 'إجمالي السلف', value: formatCurrency(totalPaid) },
            { label: 'الصافي', value: formatOwedAmount(totalRem), highlight: true },
          ],
          tables: tablesToInclude,
        });
      } else if (activeTab === 'maintenance') {
        const effectiveVehId = targetVehId || (selectedVehicleId !== 'all' ? selectedVehicleId : null);
        if (effectiveVehId) {
          const item = vehicleAuditList.find((v) => v.vehicle.id === effectiveVehId);
          if (item) {
            const assignedDriver = driversMap.get(item.vehicle.driver_id || '');
            await printOfficialReport({
              title: `كشف صيانة سيارة: ${item.vehicle.name} ${item.vehicle.plate_number ? `(${item.vehicle.plate_number})` : ''}`,
              period: periodLabel,
              metaItems: [
                { label: 'السيارة', value: item.vehicle.name },
                { label: 'السائق', value: assignedDriver ? assignedDriver.name : 'غير محدد' },
                { label: 'عدد عمليات الصيانة', value: `${item.maintenance.length} عملية` },
              ],
              summaryCards: [
                { label: 'إجمالي مصاريف صيانة السيارة', value: formatCurrency(item.totalMaintenance), highlight: true },
              ],
              tables: [
                {
                  title: `سجل صيانة ${item.vehicle.name} (${item.maintenance.length} عملية)`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
                    { header: 'التاريخ', key: 'date', align: 'center' },
                    { header: 'الصيانة والتفاصيل', align: 'right', render: (m) => m.description || m.type || '—' },
                    { header: 'المبلغ', align: 'left', render: (m) => formatCurrency(m.amount) },
                  ],
                  rows: item.maintenance,
                  footerCells: [
                    { colSpan: 3, content: `إجمالي صيانة ${item.vehicle.name}:`, align: 'right' },
                    { content: formatCurrency(item.totalMaintenance), align: 'left' },
                  ],
                  emptyMessage: 'لا توجد صيانات مسجلة لهذه السيارة في هذه الفترة',
                },
              ],
            });
          }
        } else {
          const totalMaint = filteredMaintenance.reduce((s, m) => s + (Number(m.amount) || 0), 0);
          const vehiclesWithMaint = vehicleAuditList.filter((v) => v.maintenance.length > 0);
          const tablesToPrint = (vehiclesWithMaint.length > 0 ? vehiclesWithMaint : vehicleAuditList).map((item) => ({
            title: `سيارة: ${item.vehicle.name} ${item.vehicle.plate_number ? `(${item.vehicle.plate_number})` : ''} — (${item.maintenance.length} عملية)`,
            columns: [
              { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
              { header: 'التاريخ', align: 'center' as const, render: (m: any) => formatDateArabic(m.date, true) },
              { header: 'الصيانة والتفاصيل', align: 'right' as const, render: (m: any) => m.description || m.type || '—' },
              { header: 'المبلغ', align: 'left' as const, render: (m: any) => formatCurrency(m.amount) },
            ],
            rows: item.maintenance,
            footerCells: [
              { colSpan: 3, content: `إجمالي صيانة ${item.vehicle.name}:`, align: 'right' as const },
              { content: formatCurrency(item.totalMaintenance), align: 'left' as const },
            ],
            emptyMessage: 'لا توجد صيانات مسجلة لهذه السيارة في هذه الفترة',
          }));

          await printOfficialReport({
            title: 'كشف صيانة السيارات',
            period: periodLabel,
            metaItems: [{ label: 'إجمالي العمليات', value: `${filteredMaintenance.length} عملية` }],
            summaryCards: [{ label: 'إجمالي مصاريف الصيانة', value: formatCurrency(totalMaint), highlight: true }],
            tables: tablesToPrint,
          });
        }
      } else if (activeTab === 'wallet') {
        const totalIn = filteredWallet
          .filter((w) => w.type === 'إضافة' || w.type === 'in')
          .reduce((s, w) => s + (Number(w.amount) || 0) - (Number(w.service_fee) || 0), 0);
        const totalOut = filteredWallet
          .filter((w) => w.type === 'خصم' || w.type === 'out')
          .reduce((s, w) => s + (Number(w.amount) || 0) + (Number(w.service_fee) || 0), 0);
        const totalFees = filteredWallet
          .reduce((s, w) => s + (Number(w.service_fee) || 0), 0);
        await printOfficialReport({
          title: 'محفظة فودافون كاش - احمد',
          period: periodLabel,
          metaItems: [{ label: 'الرصيد الحالي بالمحفظة', value: formatCurrency(walletBalance) }],
          summaryCards: [
            { label: 'إجمالي الإستلام', value: formatCurrency(totalIn) },
            { label: 'إجمالي التحويل والمصاريف', value: formatCurrency(totalOut) },
            ...(totalFees > 0 ? [{ label: 'إجمالي مصاريف الخدمة', value: formatCurrency(totalFees) }] : []),
            { label: 'الرصيد الحالي بالمحفظة', value: formatCurrency(walletBalance), highlight: true },
          ],
          tables: [
            {
              title: ` عمليات المحفظة (${filteredWallet.length} عملية)`,
              columns: [
                { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
                { header: 'التاريخ', align: 'center', render: (w) => formatDateArabic(w.date, true) },
                { header: 'النوع', align: 'center', render: (w) => (w.type === 'إضافة' || w.type === 'in' ? 'إستلام' : 'تحويل') },
                { header: 'السبب', key: 'description', align: 'right' },
                {
                  header: 'المبلغ',
                  align: 'left',
                  render: (w) =>
                    `${w.type === 'إضافة' || w.type === 'in' ? '+' : '-'}${formatCurrency(w.amount)}`,
                },
                {
                  header: 'مصاريف الخدمة',
                  align: 'left',
                  render: (w) => (w.service_fee && w.service_fee > 0 ? formatCurrency(w.service_fee) : '—'),
                },
                {
                  header: 'رصيد المحفظة',
                  align: 'left',
                  render: (w) => (w.balance_after !== undefined ? formatCurrency(w.balance_after) : '—'),
                },
              ],
              rows: filteredWallet,
            },
          ],
        });
      } else if (activeTab === 'summary') {
        await handlePrintSummary();
      }
    } catch (err) {
      console.error('Print report error:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintSummary = async () => {
    const effectiveTotalFuelPrice = Number((fuelPricePerLiter + smokePricePerLiter).toFixed(2));
    await printExactSummaryReport({
      isAll: summaryData.isAll,
      vehicleName: summaryData.vehicle?.name,
      plateNumber: summaryData.vehicle?.plate_number,
      isSplit: summaryData.isAll ? false : Boolean(splitVehicleIds[summaryData.vehicle?.id || '']),
      splitVehicleIds,
      periodLabel,
      fuelPricePerLiter: effectiveTotalFuelPrice,
      oilPricePerCan,
      oilPriceSmallCan,
      totalRevenue: summaryData.totalRevenue,
      totalDriverPay: summaryData.totalDriverPay,
      totalTolls: summaryData.totalTolls,
      totalMaintenance: summaryData.totalMaintenance,
      totalFuelLiters: summaryData.totalFuelLiters,
      totalFuelCost: summaryData.totalFuelCost,
      totalOilCans: summaryData.totalOilCans,
      totalOilCost: summaryData.totalOilCost,
      profitToSplit: summaryData.profitToSplit,
      operations: summaryData.operations,
      maintenance: summaryData.maintenance,
      fleetBreakdown: summaryData.fleetBreakdown,
    });
  };

  const getExportButtonLabel = () => {
    if (isExportingPdf) return 'جارٍ إعداد الطباعة...';
    if (activeTab === 'hotels') {
      return selectedHotelName === 'all'
        ? 'طباعة (PDF)'
        : `طباعة  ${selectedHotelName} (PDF)`;
    }
    if (activeTab === 'vehicles') {
      return activeSelectedVehicle
        ? `طباعة  ${activeSelectedVehicle.vehicle.name} (PDF)`
        : 'طباعة (PDF)';
    }
    if (activeTab === 'drivers') {
      return selectedDriverId !== 'all'
        ? 'طباعة السائق (PDF)'
        : 'طباعة (PDF)';
    }
    if (activeTab === 'maintenance') return 'طباعة (PDF)';
    if (activeTab === 'wallet') return 'طباعة (PDF)';
    if (activeTab === 'summary') {
      return summaryVehicle
        ? `طباعة ملخص ${summaryVehicle.name} (PDF)`
        : 'طباعة الملخص (PDF)';
    }
    return 'طباعة (PDF)';
  };

  return (
    <div className="space-y-6 pb-12 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            التقارير  
          </h1>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          {activeTab !== 'hotels' && (
            <button
              type="button"
              onClick={() => handleExportPdf()}
              disabled={isExportingPdf || isLoading}
              className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-xl transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
              title={getExportButtonLabel() || "طباعة PDF"}
              aria-label={getExportButtonLabel() || "طباعة PDF"}
            >
              <Printer className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Date Filters Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setFilterMode('month')}
                className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${filterMode === 'month'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                تقرير شهري
              </button>
              <button
                onClick={() => setFilterMode('custom')}
                className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${filterMode === 'custom'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                فترة محددة
              </button>
            </div>

            {filterMode === 'month' ? (
              <div className="flex items-center gap-2">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-hidden"
                >
                  {ARABIC_MONTH_NAMES.map((name, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold font-mono text-slate-800 focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-hidden"
                >
                  {[2024, 2025, 2026, 2027, 2028].map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 font-medium">من:</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-hidden"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-500 font-medium">إلى:</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-hidden"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs Selection Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setActiveTab('vehicles')}
            className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'vehicles'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
          >
            <span>تشغيل مارسيليا</span>
          </button>

          <button
            onClick={() => setActiveTab('drivers')}
            className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'drivers'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
          >
            <span>حسابات السواقين</span>
          </button>

          <button
            onClick={() => setActiveTab('maintenance')}
            className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'maintenance'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
          >
            <span>الصيانة({filteredMaintenance.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('hotels')}
            className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'hotels'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
          >
            <span> الفنادق</span>
          </button>

          <button
            onClick={() => setActiveTab('wallet')}
            className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'wallet'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
          >
            <span> المحفظة </span>
          </button>

          {SHOW_SUMMARY_TAB && (
            <button
              onClick={() => setActiveTab('summary')}
              className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-1.5 ${activeTab === 'summary'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
            >
              <span>الملخص النهائي</span>
            </button>
          )}
        </div>

        
        {/* Driver Filter Dropdown when Drivers Tab is Active */}
        {activeTab === 'drivers' && (
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-bold">تحديد سائق:</span>
            <select
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 text-xs focus:bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900 outline-hidden"
            >
              <option value="all">كل السائقين ({drivers.length})</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: VEHICLES AUDIT (حساب كل سيارة منفصل نهاية الشهر) */}
      {activeTab === 'vehicles' && (
        <div className="space-y-6">
          {/* VEHICLE SELECTOR STRIP: Fast single-click vehicle switching */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
            {/* Vehicle Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setSelectedVehicleId('all')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${selectedVehicleId === 'all'
                  ? 'bg-slate-900 text-slate-700 border-slate-900 shadow-2xs ring-2 ring-slate-900/20'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200'
                  }`}
              >
                كل السيارات ({vehicles.length})
              </button>

              {vehicles.map((v) => {
                const isSelected = selectedVehicleId === v.id;
                return (
                  <button
                    key={v.id}
                    onClick={() => setSelectedVehicleId(v.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 border ${isSelected
                      ? 'bg-slate-900 text-slate-950 border-slate-300 shadow-xs ring-2 border-slate-300/30'
                      : 'bg-white text-slate-800 hover:bg-amber-50/60 border-slate-200 hover:border-slate-300'
                      }`}
                  >
                    <span>{v.name}</span>
                    {v.plate_number && (
                      <span
                        className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-bold ${isSelected ? 'bg-black/15 text-slate-950' : 'bg-slate-100 text-slate-600'
                          }`}
                      >
                        {v.plate_number}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick Rates Input Strip for Solar, Smoke Tip, and Oil */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
              {!showRates ? (
                <button
                  type="button"
                  onClick={() => setShowRates(true)}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="تعديل أسعار السولار والدخان والزيوت"
                >
                  <span className="text-slate-500 font-semibold">الأسعار:</span>
                  <span className="font-mono text-slate-900">{fuelPricePerLiter} + {smokePricePerLiter} = {(fuelPricePerLiter + smokePricePerLiter).toFixed(2)} ج.م/ل</span>
                  <span className="text-slate-300">|</span>
                  <span className="font-mono text-slate-700">جركن {oilPricePerCan}/{oilPriceSmallCan}</span>
                  <span className="text-slate-900 underline underline-offset-2">تعديل</span>
                </button>
              ) : (<>
              <span className="text-slate-500 font-bold">الأسعار :</span>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">  لتر السولار : </span>
                <input
                  type="number"
                  step="0.5"
                  value={fuelPricePerLiter || ''}
                  onChange={(e) => handleFuelPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-14 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">دخان لكل لتر : </span>
                <input
                  type="number"
                  step="0.05"
                  value={smokePricePerLiter || ''}
                  onChange={(e) => handleSmokePricePerLiterChange(parseFloat(e.target.value) || 0)}
                  className="w-14 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

               <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
              {/* <div className="flex items-center gap-1 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 text-3xs font-bold text-amber-900"> */}
                <span>سعر اللتر بالدخان :</span>
                <span className="font-mono text-xs font-black">{(fuelPricePerLiter + smokePricePerLiter).toFixed(2)}</span>
                <span>ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium"> چركن الزيت (20لتر) :</span>
                <input
                  type="number"
                  step="50"
                  value={oilPricePerCan || ''}
                  onChange={(e) => handleOilPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">جركن صغير :</span>
                <input
                  type="number"
                  step="50"
                  value={oilPriceSmallCan || ''}
                  onChange={(e) => handleSmallOilPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>
              <button
                type="button"
                onClick={() => setShowRates(false)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-700 hover:bg-slate-200 transition cursor-pointer"
              >
                إخفاء
              </button>
              </>)}
            </div>
          </div>

          {/* Vehicle Reports Display */}
          {displayedVehicleAuditList.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
             لا توجد بيانات متاحة
            </div>
          ) : selectedVehicleId === 'all' ? (
            <div className="space-y-5">
              {/* 1. الصناديق المالية الأساسية متناسقة ومتوازنة ومحاذاة مركزية */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {/* إجمالي التشغيل */}
                <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
                  <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">إجمالي التشغيل</span>
                  <div className="text-base sm:text-lg font-black font-mono text-slate-900 leading-tight">
                    {formatCurrency(vehiclesTabTotals.totalRevenue)}
                  </div>
                </div>

                {/* قبض السائقين */}
                <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
                  <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">قبض السائقين</span>
                  <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                    -{formatCurrency(vehiclesTabTotals.totalDriverPay)}
                  </div>
                </div>

                {/* الكارتة */}
                <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
                  <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">الكارتة</span>
                  <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                    {vehiclesTabTotals.totalTolls > 0 ? `-${formatCurrency(vehiclesTabTotals.totalTolls)}` : '0 ج.م'}
                  </div>
                </div>

                {/* الصيانة */}
                <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
                  <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">الصيانة</span>
                  <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                    {vehiclesTabTotals.totalMaintenance > 0 ? `-${formatCurrency(vehiclesTabTotals.totalMaintenance)}` : '0 ج.م'}
                  </div>
                </div>

                {/* مربع مقسوم نصفين للسولار والزيت مع الخصم قبل الصافي */}
                <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center min-h-[82px] gap-1">
                  <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-100 text-center items-center">
                    <div className="border-l border-slate-200 pl-1">
                      <div className="text-3xs text-slate-500 font-bold">السولار ({formatNumber(vehiclesTabTotals.totalFuelLiters)} لتر)</div>
                      <div className="text-xs font-mono font-black text-slate-800 mt-0.5">-{formatCurrency(vehiclesTabTotals.totalFuelCost)}</div>
                    </div>
                    <div className="pr-1">
                      <div className="text-3xs text-slate-500 font-bold">الزيت ({vehiclesTabTotals.totalOilCans} جركن)</div>
                      <div className="text-xs font-mono font-black text-slate-800 mt-0.5">-{formatCurrency(vehiclesTabTotals.totalOilCost)}</div>
                    </div>
                  </div>
                </div>

                {/* صافي التشغيل */}
                <div className="col-span-2 md:col-span-1 bg-white text-slate-900 p-3 sm:p-3.5 rounded-xl border-2 border-slate-900 shadow-xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
                  <span className="text-xs font-black text-slate-900 block">صافي التشغيل</span>
                  <div className="text-base sm:text-lg font-black font-mono text-slate-900 leading-tight">
                    {formatCurrency(vehiclesTabTotals.totalNetProfit)}
                  </div>
                </div>
              </div>

              {/* 2. شريط ملخص استهلاك السولار والزيت (باللتر والجركن) */}
              <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-semibold">استهلاك السولار:</span>
                    <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {formatNumber(vehiclesTabTotals.totalFuelLiters)} لتر
                    </span>
                    <span className="text-slate-500 font-mono text-2xs">
                      ({formatCurrency(vehiclesTabTotals.totalFuelCost)})
                    </span>
                  </div>

                  <div className="h-4 w-px bg-slate-300 hidden sm:block" />

                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-semibold">استهلاك الزيت:</span>
                    <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {vehiclesTabTotals.totalOilCans} جركن
                    </span>
                    <span className="text-slate-500 font-mono text-2xs">
                      ({formatCurrency(vehiclesTabTotals.totalOilCost)})
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. جدول مقارنة سيارات الشركة بدون عمود القسمة ÷ 2 وبدون سجلات تفصيلية */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                    تشغيل جميع سيارات مارسيليا
                  </h3>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center font-mono">م</th>
                        <th className="py-2.5 px-3">السيارة</th>
                        <th className="py-2.5 px-3 text-center">اللوحة</th>
                        <th className="py-2.5 px-3 text-center">عدد الرحلات</th>
                        <th className="py-2.5 px-3 font-mono">إجمالي التشغيل</th>
                        <th className="py-2.5 px-3 font-mono">قبض السائق</th>
                        <th className="py-2.5 px-3 font-mono">الكارتة</th>
                        <th className="py-2.5 px-3 font-mono">الصيانة</th>
                        <th className="py-2.5 px-3 font-mono text-center">السولار (لتر)</th>
                        <th className="py-2.5 px-3 font-mono text-center">الزيت (جركن)</th>
                        <th className="py-2.5 px-3 font-mono font-bold bg-slate-100/70 text-slate-950">صافي التشغيل</th>
                        <th className="py-2.5 px-3 text-center">عرض</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                      {vehicleAuditList.map((row, idx) => (
                        <tr key={row.vehicle.id} className="hover:bg-slate-50 transition">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold text-2xs">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {row.vehicle.name}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-600 text-2xs">
                            {row.vehicle.plate_number || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                            {row.totalOpsCount} رحلة
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                            {formatCurrency(row.totalRevenue)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.totalDriverPay > 0 ? formatCurrency(row.totalDriverPay) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.totalTolls > 0 ? formatCurrency(row.totalTolls) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.totalMaintenance > 0 ? formatCurrency(row.totalMaintenance) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-center text-slate-700">
                            {row.fuelLiters > 0 ? `${formatNumber(row.fuelLiters)}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-center text-slate-700">
                            {row.oilCans > 0 ? `${row.oilCans}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold bg-slate-100/70 text-slate-800">
                            {formatCurrency(row.finalProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedVehicleId(row.vehicle.id)}
                              className="text-2xs text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-md cursor-pointer font-bold transition"
                            >
                              عرض
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100/90 font-bold border-t-2 border-slate-300 text-xs whitespace-nowrap">
                      <tr>
                        <td colSpan={4} className="py-3 px-3 text-right text-slate-900 font-bold">
                          الإجمالي لجميع السيارات:
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-950">
                          {formatCurrency(vehiclesTabTotals.totalRevenue)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(vehiclesTabTotals.totalDriverPay)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(vehiclesTabTotals.totalTolls)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(vehiclesTabTotals.totalMaintenance)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                          {formatNumber(vehiclesTabTotals.totalFuelLiters)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                          {vehiclesTabTotals.totalOilCans}
                        </td>
                        <td className="py-3 px-3 font-mono font-black bg-slate-200/80 text-emerald-950">
                          {formatCurrency(vehiclesTabTotals.totalNetProfit)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* 4. الرسمة الإحصائية الدائرية لنسب سيارات الأسطول */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <span>إحصائيات ونسب توزيع سيارات الأسطول</span>
                      <span className="text-2xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-mono font-bold">
                        {vehiclesCircularChartData.length} سيارة
                      </span>
                    </h3>
                                      </div>

                  {/* Toggle between Net Profit and Total Revenue */}
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setVehiclesChartMetric('net')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        vehiclesChartMetric === 'net'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      حسب صافي التشغيل
                    </button>
                    <button
                      type="button"
                      onClick={() => setVehiclesChartMetric('revenue')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        vehiclesChartMetric === 'revenue'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      حسب إجمالي التشغيل
                    </button>
                  </div>
                </div>

                {/* Donut Chart + Legend Grid */}
                <div className="flex flex-col lg:flex-row items-center gap-6 pt-2">
                  {/* Left: Donut Chart with Centered Total */}
                  <div className="relative w-full lg:w-[320px] h-[260px] flex items-center justify-center shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={vehiclesCircularChartData.filter((d) => d.value > 0)}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={65}
                          outerRadius={105}
                          paddingAngle={3}
                          stroke="#ffffff"
                          strokeWidth={2}
                        >
                          {vehiclesCircularChartData.filter((d) => d.value > 0).map((entry) => (
                            <Cell key={`cell-${entry.id}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={({ active, payload }: any) => {
                            if (active && payload && payload.length) {
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-sm border border-slate-800 text-xs text-right font-sans min-w-[150px]">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1 mb-1.5">
                                    <span className="font-bold text-slate-700">{d.name}</span>
                                    {d.plate && <span className="font-mono text-2xs text-slate-300">({d.plate})</span>}
                                  </div>
                                  <div className="flex items-center justify-between gap-3 text-slate-200">
                                    <span>{vehiclesChartMetric === 'net' ? 'الصافي:' : 'التشغيل:'}</span>
                                    <span className="font-mono font-bold text-white">{formatCurrency(d.value)}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-3 text-slate-400 font-bold mt-1">
                                    <span>النسبة:</span>
                                    <span className="font-mono font-bold">{d.percentage.toFixed(1)}%</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>

                    {/* Donut Center Display */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[11px] text-slate-500 font-bold">
                        {vehiclesChartMetric === 'net' ? 'إجمالي الصافي' : 'إجمالي التشغيل'}
                      </span>
                      <span className="text-sm sm:text-base font-black font-mono text-slate-900 mt-0.5">
                        {formatCurrency(totalVehiclesCircularChartValue)}
                      </span>
                      <span className="text-[11px] text-slate-800 font-bold bg-slate-50 px-2 py-0.5 rounded-full mt-1 border border-slate-200">
                        100%
                      </span>
                    </div>
                  </div>

                  {/* Right: Legend Breakdown Cards */}
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {vehiclesCircularChartData.map((d) => (
                      <div
                        key={`legend-${d.id}`}
                        onClick={() => setSelectedVehicleId(d.id)}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition cursor-pointer"
                        title="اضغط لعرض تفاصيل السيارة"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 shadow-2xs"
                            style={{ backgroundColor: d.color }}
                          />
                          <div className="truncate">
                            <span className="font-bold text-xs text-slate-900 block truncate">{d.name}</span>
                            <span className="text-3xs text-slate-500 font-mono">
                              {d.opsCount} رحلة {d.plate ? `• ${d.plate}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="text-left shrink-0 font-mono">
                          <span className="text-xs font-black text-slate-900 block">
                            {formatCurrency(d.value)}
                          </span>
                          <span className="text-2xs font-bold text-slate-500 inline-block bg-slate-100 px-1.5 py-0.2 rounded">
                            {d.percentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            displayedVehicleAuditList.map((item) => (
              <div
                key={item.vehicle.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden"
              >
                {/* 1. Header Bar of this Specific Vehicle */}
                <div className="p-4 sm:p-5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4 border-b border-slate-800">
                  <div className="flex items-center gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base sm:text-lg font-black text-white">
                          كشف حساب وتشغيل: {item.vehicle.name}
                        </h2>
                        {item.vehicle.plate_number && (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-700 font-mono text-xs border border-slate-700 font-bold">
                            {item.vehicle.plate_number}
                          </span>
                        )}
                      </div>
                      <div className="text-2xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                        <span>السائقين:</span>
                        <span className="text-slate-700 font-bold">
                          {item.driversWhoDrove.length > 0 ? item.driversWhoDrove.join(' • ') : 'لم تسجل تشغيلات'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Operations Table with Days */}
                <div className="p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                    
                      <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                        جدول تشغيلات السيارة
                      </h3>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center font-mono">م</th>
                          <th className="py-2.5 px-3">اليوم والتاريخ</th>
                          <th className="py-2.5 px-3">السائق</th>
                          <th className="py-2.5 px-3">المكان</th>
                          <th className="py-2.5 px-3 font-mono">سعر التشغيلة</th>
                          <th className="py-2.5 px-3 font-mono">الكارتة</th>
                          <th className="py-2.5 px-3 font-mono">قبض السائق</th>
                          <th className="py-2.5 px-3 font-mono text-center">السولار</th>
                          <th className="py-2.5 px-3 font-mono text-center">الزيت</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                        {item.operations.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-6 text-center text-slate-400 text-xs">
                             لا توجد تشغيلات مسجلة لهذه السيارة 
                            </td>
                          </tr>
                        ) : (
                          item.operations.map((op, idx) => {
                            const d = driversMap.get(op.driver_id);
                            const dayName = getArabicDayName(op.date);
                            const dateStr = formatDateArabic(op.date, false);
                            const driverPay = Number(op.driver_amount) || 0;
                            const toll = Number(op.toll_amount) || 0;
                            const rev = Number(op.operation_amount) || 0;

                            let oilCans = 0;
                            if (op.oil_liters !== undefined && op.oil_liters !== null && op.oil_liters !== '') {
                              const parsed = parseFloat(String(op.oil_liters).replace(/[^\d.]/g, ''));
                              if (!isNaN(parsed) && parsed > 0) oilCans = parsed;
                            }

                            return (
                              <tr key={op.id} className="hover:bg-slate-50 transition">
                                <td className="py-2 px-3 text-center font-mono text-slate-400 font-bold text-2xs">
                                  {toArabicDigits(idx + 1)}
                                </td>
                                <td className="py-2 px-3 font-mono whitespace-nowrap">
                                  <span className="font-bold text-slate-900">{dayName}</span>
                                  <span className="text-3xs text-slate-500 font-normal mr-1.5">{toArabicDigits(dateStr)}</span>
                                </td>
                                <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                                  {d?.name || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-800 max-w-xs truncate">
                                  {op.description || '—'}
                                </td>
                                <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {toArabicDigits(formatCurrency(rev))}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                                  {toll > 0 ? toArabicDigits(formatCurrency(toll)) : '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                                  {driverPay > 0 ? toArabicDigits(formatCurrency(driverPay)) : '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-center text-slate-700 whitespace-nowrap">
                                  {op.fuel_liters && Number(op.fuel_liters) > 0 ? `${toArabicDigits(formatNumber(op.fuel_liters))} لتر` : '—'}
                                </td>
                                <td className="py-2 px-3 font-mono text-center text-slate-700 whitespace-nowrap">
                                  {oilCans > 0 ? `${toArabicDigits(oilCans)} چركن` : '—'}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>

                      {/* Footer Totals */}
                      {item.operations.length > 0 && (
                        <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900 text-xs whitespace-nowrap">
                          <tr>
                            <td colSpan={4} className="py-2.5 px-3 text-slate-700 font-bold">
                              الإجمالي:
                            </td>
                            <td className="py-2.5 px-3 font-mono font-black text-slate-950">
                              {toArabicDigits(formatCurrency(item.totalRevenue))}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                              {item.totalTolls > 0 ? toArabicDigits(formatCurrency(item.totalTolls)) : '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                              {item.totalDriverPay > 0 ? toArabicDigits(formatCurrency(item.totalDriverPay)) : '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-center text-slate-900">
                              {item.fuelLiters > 0 ? `${toArabicDigits(formatNumber(item.fuelLiters))} لتر` : '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-center text-slate-900">
                              {item.oilCans > 0 ? `${toArabicDigits(item.oilCans)} چركن` : '—'}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>

                {/* 3. Maintenance Table for this Car (if recorded) */}
                {item.maintenance.length > 0 && (
                  <div className="px-4 sm:px-5 pb-5">
                    <div className="p-4 rounded-xl bg-slate-50/40 border border-slate-200/80">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-rose-950 text-xs">
                            مصاريف وصيانات السيارة خلال الشهر ({item.maintenance.length} عملية):
                          </h4>
                        </div>
                        <span className="font-mono font-bold text-slate-800 text-xs">
                          إجمالي الصيانة: {formatCurrency(item.totalMaintenance)}
                        </span>
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-slate-200/60 bg-white">
                        <table className="w-full text-right text-xs">
                          <thead className="bg-slate-50/70 text-rose-900 font-bold border-b border-slate-200">
                            <tr>
                              <th className="py-2 px-3">التاريخ</th>
                              <th className="py-2 px-3"> الصيانة</th>
                              <th className="py-2 px-3 font-mono">المبلغ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rose-100">
                            {item.maintenance.map((m) => (
                              <tr key={m.id} className="hover:bg-slate-100/30">
                                <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">{formatDateArabic(m.date, true)}</td>
                                <td className="py-2.5 px-3 text-slate-800">{m.description}</td>
                                <td className="py-2 px-3 font-mono font-bold text-slate-600">
                                  {formatCurrency(m.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. THE DETAILED CALCULATIONS SECTION UNDER THE TABLE (المطلوب تفصيلياً لكل سيارة) */}
                <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200/80">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                      حساب سيارة ({item.vehicle.name}) هذا الشهر:
                    </h4>
                  </div>

                  {/* 4 Calm Operational Boxes with Math Operators: [إجمالي التشغيل] − [القبض والكارتة] − [الصيانة] − [السولار والزيت] */}
                  <div className="flex flex-col lg:flex-row items-stretch gap-2.5">
                    {/* Box 1: إجمالي التشغيل */}
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-slate-500 text-xs font-semibold mb-1">إجمالي التشغيل</div>
                        <div className="text-lg font-bold font-mono text-slate-900">
                          {toArabicDigits(formatCurrency(item.totalRevenue))}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-2">
                       
                      </div>
                    </div>

                    {/* Math Operator 1: ناقص (−) */}
                    <div className="flex items-center justify-center my-0.5 lg:my-0 lg:px-0.5">
                      <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-black text-sm border border-slate-300 shadow-2xs" title="يطرح منه">
                        −
                      </span>
                    </div>

                    {/* Box 2: القبض والكارتة */}
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-slate-500 text-xs font-semibold mb-1">القبض والكارتة</div>
                        <div className="grid grid-cols-2 gap-2 divide-x divide-x-reverse divide-slate-200">
                          <div>
                            <div className="text-[11px] text-slate-400 font-medium">القبض</div>
                            <div className="text-base font-bold font-mono text-slate-900">
                              {toArabicDigits(formatCurrency(item.totalDriverPay))}
                            </div>
                          </div>
                          <div className="pr-2">
                            <div className="text-[11px] text-slate-400 font-medium">الكارتة</div>
                            <div className="text-base font-bold font-mono text-slate-900">
                              {toArabicDigits(formatCurrency(item.totalTolls))}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 pt-1 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                        <span>الإجمالي :</span>
                        <span className="font-mono font-bold text-slate-800">{toArabicDigits(formatCurrency(item.totalDriverPayWithTolls))}</span>
                      </div>
                    </div>

                    {/* Math Operator 2: ناقص (−) */}
                    <div className="flex items-center justify-center my-0.5 lg:my-0 lg:px-0.5">
                      <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-black text-sm border border-slate-300 shadow-2xs" title="يطرح منه">
                        −
                      </span>
                    </div>

                    {/* Box 3: الصيانة */}
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-slate-500 text-xs font-semibold mb-1">الصيانة</div>
                        <div className="text-lg font-bold font-mono text-slate-900">
                          {toArabicDigits(formatCurrency(item.totalMaintenance))}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-2">
                        {toArabicDigits(item.maintenance.length)} عملية صيانة
                      </div>
                    </div>

                    {/* Math Operator 3: ناقص (−) */}
                    <div className="flex items-center justify-center my-0.5 lg:my-0 lg:px-0.5">
                      <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-black text-sm border border-slate-300 shadow-2xs" title="يطرح منه">
                        −
                      </span>
                    </div>

                    {/* Box 4: السولار والزيت */}
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="text-slate-500 text-xs font-semibold mb-1">السولار والزيت</div>
                        <div className="text-lg font-bold font-mono text-slate-900">
                          {toArabicDigits(formatCurrency(item.fuelOilSmokeTotal))}
                        </div>
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-1">
                        <div className="flex items-center justify-between text-slate-600 gap-2">
                          <span className="whitespace-nowrap">السولار ({toArabicDigits(formatNumber(item.fuelLiters))} لتر):</span>
                          <span className="font-bold font-mono text-slate-900 whitespace-nowrap">{toArabicDigits(formatCurrency(item.fuelCost))}</span>
                        </div>
                        {item.oilCans > 0 && (
                          <div className="flex items-center justify-between text-slate-600 gap-2">
                            <span className="whitespace-nowrap">الزيت ({toArabicDigits(item.oilCans)} چركن):</span>
                            <span className="font-bold font-mono text-slate-900 whitespace-nowrap">{toArabicDigits(formatCurrency(item.oilCost))}</span>
                          </div>
                        )}
                        {item.smokeTips > 0 && (
                          <div className="flex items-center justify-between text-slate-600 gap-2">
                            <span className="whitespace-nowrap">الدخان ({toArabicDigits(smokePricePerLiter)} ج.م/لتر):</span>
                            <span className="font-bold font-mono text-slate-900 whitespace-nowrap">{toArabicDigits(formatCurrency(item.smokeTips))}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                 
                  <div className="mt-3 bg-white p-4 sm:p-4.5 rounded-xl border-2 border-slate-300/90 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-black text-base shadow-xs shrink-0" title="يساوي">
                        =
                      </span>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-slate-900 text-sm font-black">الصافي</span>
                          <span className="text-2xs text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                            الداخل: <strong className="font-mono text-slate-900 font-bold">{toArabicDigits(formatCurrency(item.totalNetOps))}</strong>
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-800 mt-1 flex items-center gap-2 flex-wrap font-mono">
                          <span>− السولار والزيت:  {toArabicDigits(formatCurrency(item.fuelOilSmokeTotal))}</span>
                          {item.totalMaintenance > 0 && (
                            <span> &nbsp;− الصيانة: {toArabicDigits(formatCurrency(item.totalMaintenance))}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:gap-4 shrink-0 justify-between md:justify-end pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                      <div className="text-xl sm:text-2xl font-black font-mono text-slate-900">
                        {toArabicDigits(formatCurrency(item.finalProfit))}
                      </div>
                      {splitVehicleIds[item.vehicle.id] ? (
                        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300/80 px-3 py-1.5 rounded-xl text-xs font-mono font-bold">
                          <span className="text-slate-600 font-bold">÷ ٢ =</span>
                          <span className="text-slate-800 font-black text-sm sm:text-base">{toArabicDigits(formatCurrency(item.finalProfit / 2))}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-200/80 flex items-center justify-between flex-wrap gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none font-bold text-slate-700 hover:text-slate-900">
                      <input
                        type="checkbox"
                        checked={Boolean(splitVehicleIds[item.vehicle.id])}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSplitVehicleIds((prev) => ({
                            ...prev,
                            [item.vehicle.id]: checked,
                          }));
                        }}
                        className="w-4 h-4 rounded text-slate-700 focus:ring-slate-300 border-slate-300 cursor-pointer"
                      />
                      <span>  ÷ 2 </span>
                    </label>
                    {splitVehicleIds[item.vehicle.id]}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: DRIVERS AUDIT */}
      {activeTab === 'drivers' && (
        <div className="space-y-6">
          {displayedDriverAuditList.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-slate-400 text-xs">
              لا توجد حسابات أو تشغيلات مسجلة لهذا السائق في الفترة المحددة
            </div>
          ) : (
            displayedDriverAuditList.map((item) => (
              <div
                key={item.driver.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
              >
                {/* Driver Header Bar */}
                <div className="p-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div>
                      <h3 className="text-base font-black flex items-center gap-2">
                        <span>{item.driver.name}</span>
                        {item.driver.phone && (
                          <span className="text-xs text-slate-400 font-mono">
                            {item.driver.phone}
                          </span>
                        )}
                      </h3>
                      <div className="text-2xs text-slate-400 mt-0.5">
                        السيارات التي اشتغل عليها:{' '}
                        <span className="text-slate-400 font-bold">
                          {item.vehiclesDriven.length > 0 ? item.vehiclesDriven.join(' • ') : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Driver Numbers */}
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
                    <div className="bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400 text-3xs block">القبض والكارتات معاً</span>
                      <span className="font-bold text-slate-700">
                        {formatCurrency(item.totalDriverPayWithTolls)}
                      </span>
                    </div>

                    <div className="bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400 text-3xs block">مصاريف مستردة</span>
                      <span className="font-bold text-slate-200">
                        {formatCurrency(item.totalReimbursedExpenses)}
                      </span>
                    </div>

                    <div className="bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400 text-3xs block">الإجمالي</span>
                      <span className="font-black text-slate-400">
                        {formatCurrency(item.totalEntitled)}
                      </span>
                    </div>

                    <div className="bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400 text-3xs block">السلف والمدفوع</span>
                      <span className="font-bold text-rose-400">
                        {formatCurrency(item.totalAdvancesPaid)}
                      </span>
                    </div>

                    <div className="bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60">
                      <span className="text-slate-400 text-3xs block">
                        {item.remainingBalance < 0 ? 'المطلوب منه' : 'المتبقي'}
                      </span>
                      <span
                        className={`font-black ${item.remainingBalance > 0 ? 'text-slate-400' : 'text-slate-300'
                          }`}
                      >
                        {formatOwedAmount(item.remainingBalance)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Operations Table */}
                <div className="p-4 border-b border-slate-100">
                  <h4 className="font-bold text-slate-800 text-xs mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-slate-700" />
                    <span>تشغيلات السائق ({item.totalOpsCount} تشغيلة):</span>
                  </h4>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">التاريخ</th>
                          <th className="py-2.5 px-3">السيارة</th>
                          <th className="py-2.5 px-3">نوع التشغيلة</th>
                          <th className="py-2.5 px-3">المكان</th>
                          <th className="py-2.5 px-3 font-mono">سعر التشغيلة</th>
                          <th className="py-2.5 px-3 font-mono font-bold text-slate-900 bg-slate-50">
                            قبض السائق والكارتة
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {item.operations.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-3 text-center text-slate-400 text-2xs">
                              لا توجد تشغيلات
                            </td>
                          </tr>
                        ) : (
                          item.operations.map((op) => {
                            const v = vehiclesMap.get(op.vehicle_id);
                            const payWithToll = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                            const isMaint = isMaintenanceDay(op);
                            const isFuelOnly = isFuelOnlyDay(op);
                            return (
                              <tr
                                key={op.id}
                                className={`transition ${
                                  isMaint
                                    ? 'bg-slate-50/70 hover:bg-slate-100/70 text-slate-800'
                                    : isFuelOnly
                                    ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                    : 'hover:bg-slate-50/70'
                                }`}
                              >
                                <td className="py-2.5 px-3 font-mono text-slate-600">{op.date}</td>
                                <td className="py-2.5 px-3 font-bold text-slate-900">{v?.name || '—'}</td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-3xs font-bold border ${
                                      isMaint
                                        ? 'bg-slate-100 text-slate-800 border-slate-300'
                                        : isFuelOnly
                                        ? 'bg-amber-100 text-slate-700 border-slate-300'
                                        : op.operation_type === 'university'
                                        ? 'bg-amber-50 text-slate-700 border border-amber-200'
                                        : 'bg-slate-50 text-slate-800 border border-slate-200'
                                    }`}
                                  >
                                    {isMaint ? 'صيانة' : isFuelOnly ? 'تفويل فقط' : op.operation_type === 'university' ? 'جامعة' : 'مشوار'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-800">
                                  {(() => {
                                    if (isMaint) {
                                      return (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-black text-slate-800 bg-slate-100 border border-slate-300">
                                          صيانة
                                        </span>
                                      );
                                    }
                                    if (isFuelOnly) {
                                      return <span className="font-bold text-slate-500 text-base">-</span>;
                                    }
                                    return op.description || '—';
                                  })()}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-slate-600">
                                  {isFuelOnly ? '—' : isMaint && !op.operation_amount ? '—' : formatCurrency(op.operation_amount)}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold text-slate-900 bg-slate-50/40">
                                  {(isMaint || isFuelOnly) && payWithToll === 0 ? (
                                    <span className="text-slate-400 font-mono text-xs">—</span>
                                  ) : (
                                    <>
                                      <div>{formatCurrency(payWithToll)}</div>
                                      <div className="text-[11px] text-slate-500 font-normal">
                                        قبض: {formatNumber(op.driver_amount)} + كارتة: {formatNumber(op.toll_amount)}
                                      </div>
                                    </>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Expenses & Advances Paid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-100 bg-slate-50/30">
                  {/* Reimbursed Expenses */}
                  <div className="p-4">
                    <h5 className="font-bold text-slate-700 text-xs mb-2">
                      مصاريف السائق المستردة (من جيبه):
                    </h5>
                    {item.expenses.length === 0 ? (
                      <div className="text-2xs text-slate-400">لا توجد مصاريف مدفوعة من السائق</div>
                    ) : (
                      <ul className="space-y-1.5 text-xs">
                        {item.expenses.map((e) => (
                          <li
                            key={e.id}
                            className="flex items-center justify-between bg-white p-2 rounded-xl border border-slate-200"
                          >
                            <div>
                              <span className="font-bold text-slate-800 block">{e.description}</span>
                              <span className="text-3xs text-slate-500 font-mono">{e.date}</span>
                            </div>
                            <span className="font-mono font-bold text-slate-700">
                              {formatCurrency(e.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Advances Paid */}
                  <div className="p-4">
                    <h5 className="font-bold text-slate-700 text-xs mb-2">السلف والمدفوعات للسائق:</h5>
                    {item.payments.length === 0 ? (
                      <div className="text-2xs text-slate-400">لا توجد سلف أو مدفوعات مسجلة</div>
                    ) : (
                      <ul className="space-y-1.5 text-xs">
                        {item.payments.map((p) => (
                          <li
                            key={p.id}
                            className="flex items-center justify-between bg-white p-2 rounded-xl border border-slate-200"
                          >
                            <div>
                              <span className="font-bold text-slate-800 block">
                                {p.description || 'سلفة نقدية'}
                              </span>
                              <span className="text-3xs text-slate-500 font-mono">
                                {p.date} • {p.payment_method || 'نقدي'}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-slate-600">
                              {formatCurrency(p.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: MAINTENANCE ONLY (كل عربية لوحدها) */}
      {activeTab === 'maintenance' && (
        <div className="space-y-6">
          {/* Vehicle Selector Strip */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setSelectedVehicleId('all')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  selectedVehicleId === 'all'
                    ? 'bg-slate-900 text-slate-700 border-slate-900 shadow-2xs ring-2 ring-slate-900/20'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200'
                }`}
              >
                كل السيارات ({vehicles.length})
              </button>

              {vehicles.map((v) => {
                const isSelected = selectedVehicleId === v.id;
                const vehMaintCount = filteredMaintenance.filter((m) => m.vehicle_id === v.id).length;
                return (
                  <button
                    key={v.id}
                    onClick={() => setSelectedVehicleId(v.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 border ${
                      isSelected
                        ? 'bg-slate-900 text-slate-950 border-slate-300 shadow-xs ring-2 border-slate-300/30'
                        : 'bg-white text-slate-800 hover:bg-amber-50/60 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span>{v.name}</span>
                    <span
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-bold ${
                        isSelected ? 'bg-black/15 text-slate-950' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {vehMaintCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Per-Vehicle Maintenance Cards */}
          {displayedVehicleAuditList.map((item) => {
            const assignedDriver = driversMap.get(item.vehicle.driver_id || '');
            return (
              <div
                key={item.vehicle.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
              >
                {/* Vehicle Header */}
                <div className="p-4 sm:p-5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4 border-b border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-white text-base">
                        سجل صيانة سيارة: {item.vehicle.name}
                      </h3>
                      {item.vehicle.plate_number && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-700 font-mono text-xs border border-slate-700 font-bold">
                          {item.vehicle.plate_number}
                        </span>
                      )}
                    </div>
                    <div className="text-2xs text-slate-400 mt-1 flex items-center gap-2">
                      <span>السائق:</span>
                      <span className="text-slate-700 font-bold">
                        {assignedDriver ? assignedDriver.name : 'غير محدد'}
                      </span>
                      <span>•</span>
                      <span>عدد عمليات الصيانة: {item.maintenance.length}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-left font-mono">
                      <span className="text-2xs text-slate-400 block">إجمالي صيانة السيارة</span>
                      <span className="text-sm font-black text-rose-400">
                        {formatCurrency(item.totalMaintenance)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleExportPdf(item.vehicle.id)}
                      disabled={isExportingPdf}
                      className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-xl transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                      title="طباعة صيانة هذه السيارة PDF"
                      aria-label="طباعة صيانة هذه السيارة PDF"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Vehicle Maintenance Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4 w-12 text-center font-mono">م</th>
                        <th className="py-3 px-4">التاريخ</th>
                        <th className="py-3 px-4">الورشة / الفني</th>
                        <th className="py-3 px-4"> الصيانة</th>
                        <th className="py-3 px-4 font-mono font-bold">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {item.maintenance.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400">
                            لا توجد صيانات مسجلة لهذه السيارة في هذه الفترة
                          </td>
                        </tr>
                      ) : (
                        item.maintenance.map((m, idx) => (
                          <tr key={m.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 text-center font-mono text-slate-400 font-bold">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-600">{m.date}</td>
                            <td className="py-3 px-4 text-slate-800">{m.workshop || '—'}</td>
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {m.description || m.type || '—'}
                            </td>
                            <td className="py-3 px-4 font-mono font-bold text-slate-600">
                              {formatCurrency(m.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {item.maintenance.length > 0 && (
                      <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                        <tr>
                          <td colSpan={4} className="py-3 px-4 text-slate-900">
                            إجمالي صيانة {item.vehicle.name} ({item.maintenance.length} عملية):
                          </td>
                          <td className="py-3 px-4 font-mono font-black text-slate-800">
                            {formatCurrency(item.totalMaintenance)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 5: HOTELS & FUEL */}
      {activeTab === 'hotels' && (
        <div className="space-y-6">
          {/* HOTEL SELECTOR & PRINT STRIP */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700">تحديد الفندق:</span>
              <div className="inline-flex p-1 bg-slate-100 rounded-xl gap-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSelectedHotelName('بورتو غالب')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    selectedHotelName === 'بورتو غالب'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <span>بورتو غالب</span>
                  <span
                    className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${
                      selectedHotelName === 'بورتو غالب'
                        ? 'bg-slate-800 text-slate-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {filteredHotelWork.filter((h) => h.hotel_name === 'بورتو غالب').length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedHotelName('بورتو فينو')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    selectedHotelName === 'بورتو فينو'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <span>بورتو فينو</span>
                  <span
                    className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${
                      selectedHotelName === 'بورتو فينو'
                        ? 'bg-slate-800 text-slate-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {filteredHotelWork.filter((h) => h.hotel_name === 'بورتو فينو').length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedHotelName('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    selectedHotelName === 'all'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <span>الكل</span>
                  <span
                    className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${
                      selectedHotelName === 'all'
                        ? 'bg-slate-800 text-slate-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {filteredHotelWork.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportPdf()}
                disabled={isExportingPdf}
                className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-xl transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title={`طباعة ${selectedHotelName === 'all' ? 'الفنادق' : selectedHotelName} PDF`}
                aria-label={`طباعة ${selectedHotelName === 'all' ? 'الفنادق' : selectedHotelName} PDF`}
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Hotel Overall KPI Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 block mb-0.5">رواتب وقبض السائقين</span>
              <span className="font-mono font-black text-slate-900 text-xs sm:text-sm">{formatCurrency(hotelMetrics.totalEntitled)}</span>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 block mb-0.5">استهلاك البنزينة</span>
              <span className="font-mono font-black text-slate-700 text-xs sm:text-sm">{formatCurrency(hotelMetrics.totalFuelCost)}</span>
            </div>
            <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 block mb-0.5">المصاريف والصيانة</span>
              <span className="font-mono font-black text-slate-800 text-xs sm:text-sm">{formatCurrency(hotelMetrics.totalExpensesCost)}</span>
            </div>
            <div className="bg-white p-3 rounded-xl border-2 border-slate-900 text-center shadow-2xs">
              <span className="text-[11px] font-bold text-slate-800 block mb-0.5">الإجمالي الكلي للفندق</span>
              <span className="font-mono font-black text-slate-800 text-xs sm:text-sm">{formatCurrency(hotelMetrics.grandTotalHotel)}</span>
            </div>
          </div>

          {/* Hotel Work */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-sm">
                 رواتب سائقين {selectedHotelName === 'all' ? 'جميع الفنادق' : selectedHotelName}
              </h3>
              <span className="text-xs font-mono font-bold text-slate-700">
                الإجمالي : {formatCurrency(hotelMetrics.totalEntitled)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">اسم</th>
                    <th className="py-3 px-4">الفندق</th>
                    <th className="py-3 px-4 font-mono">من تاريخ</th>
                    <th className="py-3 px-4 font-mono">إلى تاريخ</th>
                    <th className="py-3 px-4 text-center font-mono">عدد الأيام</th>
                    <th className="py-3 px-4 font-mono">اليومية</th>
                    <th className="py-3 px-4 font-mono font-bold">الإجمالي</th>
                    <th className="py-3 px-4 font-mono text-slate-600">المدفوع</th>
                    <th className="py-3 px-4 font-mono text-slate-700">المتبقي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedHotelWork.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 font-medium">
                        لا يوجد       
                      </td>
                    </tr>
                  ) : (
                    displayedHotelWork.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-black text-slate-900">{h.worker_name}</td>
                        <td className="py-3 px-4 font-bold text-slate-800">{h.hotel_name}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{h.start_date}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{h.end_date || '—'}</td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-slate-800">
                          {h.days_count} يوم
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">
                          {formatCurrency(h.daily_rate)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {formatCurrency(h.total_amount)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-600">
                          {formatCurrency(h.paid_amount)}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-slate-700">
                          {formatCurrency(h.remaining_amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {displayedHotelWork.length > 0 && (
                  <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                    <tr>
                      <td colSpan={6} className="py-3 px-4 text-slate-900">
                        الإجمالي:
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-900">
                        {formatCurrency(hotelMetrics.totalEntitled)}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-600">
                        {formatCurrency(hotelMetrics.totalPaid)}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-700">
                        {formatCurrency(hotelMetrics.totalRemaining)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Hotel Fuel */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-sm">
                    البنزينة - {selectedHotelName === 'all' ? 'جميع الفنادق' : selectedHotelName}
              </h3>
              <span className="text-xs font-mono font-bold text-slate-700">
                الإجمالي : {formatCurrency(hotelMetrics.totalFuelCost)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4">الفندق</th>
                    <th className="py-3 px-4">السائق</th>
                    <th className="py-3 px-4 font-mono">الكمية</th>
                    <th className="py-3 px-4 font-mono">سعر اللتر</th>
                    <th className="py-3 px-4 font-mono">دخان لكل لتر</th>
                    <th className="py-3 px-4 font-mono font-bold"> الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedHotelFuel.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                        لا توجد سجلات تفويل بنزينة لهذا الفندق في هذه الفترة
                      </td>
                    </tr>
                  ) : (
                    displayedHotelFuel.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-mono text-slate-600">{f.date}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">{f.hotel_name}</td>
                        <td className="py-3 px-4 text-slate-800">{f.worker_name}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">
                          {formatNumber(f.fuel_liters)} لتر
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700">
                          {f.fuel_price_per_liter ? `${f.fuel_price_per_liter} ج.م` : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 font-semibold">
                          {f.fuel_smoke_per_liter ? `${f.fuel_smoke_per_liter} ج.م/ل` : f.fuel_smoke_amount && f.fuel_liters ? `${(f.fuel_smoke_amount / f.fuel_liters).toFixed(2)} ج.م/ل` : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-slate-700">
                          {formatCurrency(f.total_cost)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {displayedHotelFuel.length > 0 && (
                  <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                    <tr>
                      <td colSpan={3} className="py-3 px-4 text-slate-900">
                        إجمالي البنزينة:
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-900">
                        {formatNumber(hotelMetrics.totalFuelLiters)} لتر
                      </td>
                      <td className="py-3 px-4"></td>
                      <td className="py-3 px-4"></td>
                      <td className="py-3 px-4 font-mono font-black text-slate-700">
                        {formatCurrency(hotelMetrics.totalFuelCost)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Hotel Expenses & Maintenance (مصاريف وصيانة سيارات الفندق) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-sm">
                المصاريف والصيانة والطلبات - {selectedHotelName === 'all' ? 'جميع الفنادق' : selectedHotelName}
              </h3>
              <span className="text-xs font-mono font-bold text-slate-800">
                الإجمالي : {formatCurrency(hotelMetrics.totalExpensesCost)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4">الفندق</th>
                    <th className="py-3 px-4">السيارة</th>
                    <th className="py-3 px-4">السائق / المستلم</th>
                    <th className="py-3 px-4">نوع المصروف</th>
                    <th className="py-3 px-4">البيان والتفاصيل</th>
                    <th className="py-3 px-4">طريقة الدفع</th>
                    <th className="py-3 px-4 font-mono font-bold">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedHotelExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 font-medium">
                        لا توجد مصاريف أو طلبات صيانة لهذا الفندق في هذه الفترة
                      </td>
                    </tr>
                  ) : (
                    displayedHotelExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-mono text-slate-600">{exp.date}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">{exp.hotel_name}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{exp.vehicle_name || '—'}</td>
                        <td className="py-3 px-4 text-slate-700">{exp.driver_name || '—'}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                            {exp.expense_type || 'صيانة / طلبات'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-800 font-medium">{exp.description}</td>
                        <td className="py-3 px-4 text-slate-600">{exp.paid_by || '—'}</td>
                        <td className="py-3 px-4 font-mono font-black text-slate-800">
                          {formatCurrency(exp.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {displayedHotelExpenses.length > 0 && (
                  <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                    <tr>
                      <td colSpan={7} className="py-3 px-4 text-slate-900">
                        إجمالي المصاريف والصيانة:
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-800">
                        {formatCurrency(hotelMetrics.totalExpensesCost)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: WALLET AUDIT */}
      {activeTab === 'wallet' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-black text-slate-900 text-sm">
              عمليات المحفظة            </h3>
            <div className="flex items-center gap-3 font-mono font-bold text-xs">
              <span className="text-slate-800">الرصيد الحالي: {formatCurrency(walletBalance)}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4 text-center">النوع</th>
                  <th className="py-3 px-4">البيان</th>
                  <th className="py-3 px-4 font-mono">المبلغ</th>
                  <th className="py-3 px-4 font-mono">مصاريف الخدمة</th>
                  <th className="py-3 px-4 font-mono">الرصيد الحالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredWallet.map((tx) => {
                  const isDeposit = tx.type === 'إضافة' || tx.type === 'in';
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4 font-mono text-slate-600">{tx.date}</td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-2xs font-bold ${isDeposit
                            ? 'bg-slate-50 text-slate-800 border border-slate-200'
                            : 'bg-slate-50 text-slate-800 border border-slate-200'
                            }`}
                        >
                          {isDeposit ? 'إستلام' : 'تحويل'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-800 font-medium">{tx.description}</td>
                      <td
                        className={`py-3 px-4 font-mono font-bold ${isDeposit ? 'text-slate-600' : 'text-slate-600'
                          }`}
                      >
                        {isDeposit ? '+' : '-'}
                        {formatCurrency(tx.amount)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {tx.service_fee && tx.service_fee > 0 ? (
                          <span className="text-slate-600 font-semibold">{formatCurrency(tx.service_fee)}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {tx.balance_after !== undefined ? formatCurrency(tx.balance_after) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: SUMMARY AUDIT (الملخص النهائي المبسط - لكل السيارات أو لسيارة محددة)
          متوقف: مش بيترسم لأن SHOW_SUMMARY_TAB = false فوق. */}
      {SHOW_SUMMARY_TAB && activeTab === 'summary' && (
        <div className="space-y-5 select-none" dir="rtl">
          {/* 1. الشريط العلوي واختيار السيارات وأسعار المحروقات */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    {summaryData.isAll
                      ? 'الملخص النهائي لجميع سيارات الشركة'
                      : `${summaryData.vehicle?.name || ''}`}
                  </h2>
                  {!summaryData.isAll && summaryData.vehicle?.plate_number && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs border border-slate-200 font-bold">
                      {summaryData.vehicle.plate_number}
                    </span>
                  )}
                </div>
                <p className="text-2xs text-slate-500 mt-0.5">
                  <strong className="text-slate-700">{periodLabel}</strong> 
                </p>
              </div>
            </div>

            {/* Vehicle Selector Pills: "كل السيارات" + single vehicles */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSummaryVehicleId('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border ${
                  summaryVehicleId === 'all'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                }`}
              >
                <span>كل السيارات</span>
                <span
                  className={`text-2xs px-1.5 py-0.2 rounded font-mono font-bold ${
                    summaryVehicleId === 'all' ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {vehicles.length}
                </span>
              </button>

              {vehicles.map((v) => {
                const isSelected = summaryVehicleId === v.id;
                const vOpCount = filteredOps.filter((o) => o.vehicle_id === v.id).length;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSummaryVehicleId(v.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span>{v.name}</span>
                    {v.plate_number && (
                      <span
                        className={`text-[11px] font-mono px-1 py-0.2 rounded font-semibold ${
                          isSelected ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {v.plate_number}
                      </span>
                    )}
                   
                  </button>
                );
              })}
            </div>

            {/* Quick Rates Input Strip for Solar, Smoke Tip, and Oil */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-500 font-bold">الأسعار :</span>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">  لتر السولار : </span>
                <input
                  type="number"
                  step="0.5"
                  value={fuelPricePerLiter || ''}
                  onChange={(e) => handleFuelPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-14 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">دخان لكل لتر : </span>
                <input
                  type="number"
                  step="0.05"
                  value={smokePricePerLiter || ''}
                  onChange={(e) => handleSmokePricePerLiterChange(parseFloat(e.target.value) || 0)}
                  className="w-14 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span>سعر اللتر بالدخان :</span>
                <span className="font-mono text-xs font-black">{(fuelPricePerLiter + smokePricePerLiter).toFixed(2)}</span>
                <span>ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium"> چركن الزيت (20لتر) :</span>
                <input
                  type="number"
                  step="50"
                  value={oilPricePerCan || ''}
                  onChange={(e) => handleOilPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
                <span className="text-slate-600 font-medium">جركن صغير :</span>
                <input
                  type="number"
                  step="50"
                  value={oilPriceSmallCan || ''}
                  onChange={(e) => handleSmallOilPriceChange(parseFloat(e.target.value) || 0)}
                  className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center text-xs font-mono font-bold text-slate-900 outline-hidden"
                />
                <span className="text-3xs text-slate-500">ج.م</span>
              </div>
            </div>

            {/* Vehicle Split Toggle (when single vehicle is selected) */}
            {!summaryData.isAll && summaryVehicle && (
              <div className="pt-2.5 mt-2 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none font-bold text-slate-700 hover:text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl transition hover:bg-slate-100">
                  <input
                    type="checkbox"
                    checked={Boolean(splitVehicleIds[summaryVehicle.id])}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSplitVehicleIds((prev) => ({
                        ...prev,
                        [summaryVehicle.id]: checked,
                      }));
                    }}
                    className="w-4 h-4 rounded text-slate-700 focus:ring-slate-300 border-slate-300 cursor-pointer"
                  />
                  <span>  ÷2 | {summaryVehicle.name}</span>
                </label>
                {splitVehicleIds[summaryVehicle.id] }
              </div>
            )}
          </div>

          {/* 2. الصناديق المالية الأساسية متناسقة ومتوازنة ومحاذاة مركزية */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* إجمالي التشغيل */}
            <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
              <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">إجمالي التشغيل</span>
              <div className="text-base sm:text-lg font-black font-mono text-slate-900 leading-tight">
                {formatCurrency(summaryData.totalRevenue)}
              </div>
            </div>

            {/* قبض السائقين */}
            <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
              <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">قبض السائقين</span>
              <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                -{formatCurrency(summaryData.totalDriverPay)}
              </div>
            </div>

            {/* الكارتة */}
            <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
              <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">الكارتة</span>
              <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                {summaryData.totalTolls > 0 ? `-${formatCurrency(summaryData.totalTolls)}` : '0 ج.م'}
              </div>
            </div>

            {/* الصيانة */}
            <div className="bg-white p-3 sm:p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
              <span className="text-xs font-bold text-slate-600 block whitespace-nowrap">الصيانة</span>
              <div className="text-base sm:text-lg font-black font-mono text-slate-800 leading-tight">
                {summaryData.totalMaintenance > 0 ? `-${formatCurrency(summaryData.totalMaintenance)}` : '0 ج.م'}
              </div>
            </div>

            {/* مربع مقسوم نصفين للسولار والزيت مع الخصم قبل الصافي */}
            <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-center min-h-[82px] gap-1">
             
              <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-100 text-center items-center">
                <div className="border-l border-slate-200 pl-1">
                  <div className="text-3xs text-slate-500 font-bold">السولار ({formatNumber(summaryData.totalFuelLiters)} لتر)</div>
                  <div className="text-xs font-mono font-black text-slate-800 mt-0.5">-{formatCurrency(summaryData.totalFuelCost)}</div>
                </div>
                <div className="pr-1">
                  <div className="text-3xs text-slate-500 font-bold">الزيت ({summaryData.totalOilCans} جركن)</div>
                  <div className="text-xs font-mono font-black text-slate-800 mt-0.5">-{formatCurrency(summaryData.totalOilCost)}</div>
                </div>
              </div>
            </div>

            {/* صافي التشغيل (مربع مميز بإطار أسود عادي وبدون تعبئة داخلية وكتابة خضراء داكنة) */}
            <div className="col-span-2 md:col-span-1 bg-white text-slate-900 p-3 sm:p-3.5 rounded-xl border-2 border-slate-900 shadow-xs flex flex-col justify-center items-center text-center min-h-[82px] gap-1">
              <span className="text-xs font-black text-slate-900 block">صافي التشغيل</span>
              <div className="text-base sm:text-lg font-black font-mono text-slate-900 leading-tight">
                {formatCurrency(summaryData.profitToSplit)}
              </div>
              {Boolean(!summaryData.isAll && summaryVehicle && splitVehicleIds[summaryVehicle.id]) && (
                <div className="text-2xs font-mono font-bold text-slate-900 bg-slate-50 px-2 py-0.5 rounded border border-slate-300 mt-0.5">
                  ÷ 2 = <span className="font-black text-slate-900">{formatCurrency(summaryData.profitToSplit / 2)}</span>
                </div>
              )}
            </div>
          </div>

          {/* 3. شريط ملخص استهلاك السولار والزيت (باللتر والجركن) */}
          <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-semibold">استهلاك السولار:</span>
                <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                  {formatNumber(summaryData.totalFuelLiters)} لتر
                </span>
                <span className="text-slate-500 font-mono text-2xs">
                  ({formatCurrency(summaryData.totalFuelCost)})
                </span>
              </div>

              <div className="h-4 w-px bg-slate-300 hidden sm:block" />

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-semibold">استهلاك الزيت:</span>
                <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                  {summaryData.totalOilCans} جركن
                </span>
                <span className="text-slate-500 font-mono text-2xs">
                  ({formatCurrency(summaryData.totalOilCost)})
                </span>
              </div>
            </div>
          </div>

          {/* 4. عرض المحتوى بحسب التحديد: لكل السيارات أو لسيارة واحدة */}
          {summaryData.isAll ? (

            <div className="space-y-5">
              {/* جدول مقارنة سيارات الشركة */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                         تشغيل جميع سيارات مارسيليا
                    </h3>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center font-mono">م</th>
                        <th className="py-2.5 px-3">السيارة</th>
                        <th className="py-2.5 px-3 text-center">اللوحة</th>
                        <th className="py-2.5 px-3 text-center">عدد الرحلات</th>
                        <th className="py-2.5 px-3 font-mono">إجمالي التشغيل</th>
                        <th className="py-2.5 px-3 font-mono">قبض السائق</th>
                        <th className="py-2.5 px-3 font-mono">الكارتة</th>
                        <th className="py-2.5 px-3 font-mono">الصيانة</th>
                        <th className="py-2.5 px-3 font-mono text-center">السولار (لتر)</th>
                        <th className="py-2.5 px-3 font-mono text-center">الزيت (جركن)</th>
                        <th className="py-2.5 px-3 font-mono font-bold bg-slate-100/70 text-slate-950">صافي التشغيل</th>
                        <th className="py-2.5 px-3 text-center">عرض</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                      {summaryData.fleetBreakdown.map((row, idx) => (
                        <tr key={row.vehicle.id} className="hover:bg-slate-50 transition">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold text-2xs">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            {row.vehicle.name}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-600 text-2xs">
                            {row.vehicle.plate_number || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-700">
                            {row.opsCount} رحلة
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                            {formatCurrency(row.revenue)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.driverPay > 0 ? formatCurrency(row.driverPay) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.tolls > 0 ? formatCurrency(row.tolls) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {row.maintenance > 0 ? formatCurrency(row.maintenance) : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-center text-slate-700">
                            {row.fuelLiters > 0 ? `${formatNumber(row.fuelLiters)}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-center text-slate-700">
                            {row.oilCans > 0 ? `${row.oilCans}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold bg-slate-100/70 text-slate-800">
                            {formatCurrency(row.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => setSummaryVehicleId(row.vehicle.id)}
                              className="text-2xs text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-md cursor-pointer font-bold transition"
                            >
                              عرض
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100/90 font-bold border-t-2 border-slate-300 text-xs whitespace-nowrap">
                      <tr>
                        <td colSpan={4} className="py-3 px-3 text-right text-slate-900 font-bold">
                          الإجمالي لجميع السيارات:
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-950">
                          {formatCurrency(summaryData.totalRevenue)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(summaryData.totalDriverPay)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(summaryData.totalTolls)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-slate-900">
                          {formatCurrency(summaryData.totalMaintenance)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                          {formatNumber(summaryData.totalFuelLiters)}
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                          {summaryData.totalOilCans}
                        </td>
                        <td className="py-3 px-3 font-mono font-black bg-slate-200/80 text-emerald-950">
                          {formatCurrency(summaryData.profitToSplit)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* الرسمة الإحصائية الدائرية لنسب سيارات الأسطول */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <span>إحصائيات ونسب توزيع سيارات الأسطول</span>
                      <span className="text-2xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-mono font-bold">
                        {summaryChartData.length} سيارة
                      </span>
                    </h3>
                                      </div>

                  {/* Toggle between Net Profit and Total Revenue */}
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setSummaryChartMetric('net')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        summaryChartMetric === 'net'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      حسب صافي التشغيل
                    </button>
                    <button
                      type="button"
                      onClick={() => setSummaryChartMetric('revenue')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        summaryChartMetric === 'revenue'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      حسب إجمالي التشغيل
                    </button>
                  </div>
                </div>

                {/* Donut Chart + Legend Grid */}
                <div className="flex flex-col lg:flex-row items-center gap-6 pt-2">
                  {/* Left: Donut Chart with Centered Total */}
                  <div className="relative w-full lg:w-[320px] h-[260px] flex items-center justify-center shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={summaryChartData.filter((d) => d.value > 0)}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={65}
                          outerRadius={105}
                          paddingAngle={3}
                          stroke="#ffffff"
                          strokeWidth={2}
                        >
                          {summaryChartData.filter((d) => d.value > 0).map((entry) => (
                            <Cell key={`cell-${entry.id}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={({ active, payload }: any) => {
                            if (active && payload && payload.length) {
                              const d = payload[0].payload;
                              return (
                                <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-sm border border-slate-800 text-xs text-right font-sans min-w-[150px]">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1 mb-1.5">
                                    <span className="font-bold text-slate-700">{d.name}</span>
                                    {d.plate && <span className="font-mono text-2xs text-slate-300">({d.plate})</span>}
                                  </div>
                                  <div className="flex items-center justify-between gap-3 text-slate-200">
                                    <span>{summaryChartMetric === 'net' ? 'الصافي:' : 'التشغيل:'}</span>
                                    <span className="font-mono font-bold text-white">{formatCurrency(d.value)}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-3 text-slate-400 font-bold mt-1">
                                    <span>النسبة:</span>
                                    <span className="font-mono font-bold">{d.percentage.toFixed(1)}%</span>
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>

                    {/* Donut Center Display */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[11px] text-slate-500 font-bold">
                        {summaryChartMetric === 'net' ? 'إجمالي الصافي' : 'إجمالي التشغيل'}
                      </span>
                      <span className="text-xs sm:text-sm font-mono font-black text-slate-900 mt-0.5">
                        {formatCurrency(totalChartValue)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Colored Cars Grid with Percentages & Values */}
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 flex-1">
                    {summaryChartData.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => setSummaryVehicleId(item.id)}
                        className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-slate-400 hover:shadow-2xs transition-all cursor-pointer flex items-center justify-between gap-2 group"
                        title="اضغط لعرض تقرير هذه السيارة"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow-xs"
                            style={{ backgroundColor: item.color }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 group-hover:text-slate-950 truncate">
                              {item.name}
                            </div>
                            {item.plate && (
                              <div className="text-[11px] text-slate-500 font-mono truncate">
                                {item.plate}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-left shrink-0 flex flex-col items-end">
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-[11px] font-mono font-black text-white shadow-2xs"
                            style={{ backgroundColor: item.color }}
                          >
                            {item.percentage.toFixed(1)}%
                          </span>
                          <span className="text-[11px] font-mono font-bold text-slate-700 mt-0.5">
                            {formatCurrency(item.value)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ========================================================================= */
            /* عرض سيارة محددة: جدول تشغيلاتها وصيانتها وبيان الحساب المالي البسيط */
            /* ========================================================================= */
            <div className="space-y-5">
              {/* جدول رحلات وتشغيلات السيارة المحددة */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                {summaryData.vehicle?.name} 
                  </h3>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center font-mono">م</th>
                        <th className="py-2.5 px-3">اليوم والتاريخ</th>
                        <th className="py-2.5 px-3">السائق</th>
                        <th className="py-2.5 px-3">المكان</th>
                        <th className="py-2.5 px-3 font-mono">سعر التشغيلة</th>
                        <th className="py-2.5 px-3 font-mono">الكارتة</th>
                        <th className="py-2.5 px-3 font-mono">قبض السائق</th>
                        <th className="py-2.5 px-3 font-mono text-center">السولار</th>
                        <th className="py-2.5 px-3 font-mono text-center">الزيت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                      {summaryData.operations.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                       مفيش تشغيلات في الفترة دي
                          </td>
                        </tr>
                      ) : (
                        summaryData.operations.map((op, idx) => (
                          <tr key={op.id} className="hover:bg-slate-50 transition">
                            <td className="py-2 px-3 text-center font-mono text-slate-400 font-bold text-2xs">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap">
                              <span className="font-bold text-slate-900">{getArabicDayName(op.date)}</span>
                              <span className="text-3xs text-slate-500 font-normal mr-1.5">{formatDateArabic(op.date, false)}</span>
                            </td>
                            <td className="py-2 px-3 font-bold text-slate-900 whitespace-nowrap">
                              {op.driverName}
                            </td>
                            <td className="py-2 px-3 text-slate-800 max-w-xs truncate">
                              {op.description || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(op.revenue)}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {op.toll > 0 ? formatCurrency(op.toll) : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                              {op.driverPay > 0 ? formatCurrency(op.driverPay) : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-center text-slate-700 whitespace-nowrap">
                              {op.liters > 0 ? `${formatNumber(op.liters)} لتر` : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-center text-slate-700 whitespace-nowrap">
                              {op.oilCans > 0 ? `${op.oilCans} جركن` : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {summaryData.operations.length > 0 && (
                      <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-300 text-xs whitespace-nowrap">
                        <tr>
                          <td colSpan={4} className="py-3 px-3 text-right text-slate-900">
                            الإجمالي:
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-slate-950">
                            {formatCurrency(summaryData.totalRevenue)}
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-slate-800">
                            {formatCurrency(summaryData.totalTolls)}
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-slate-800">
                            {formatCurrency(summaryData.totalDriverPay)}
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                            {formatNumber(summaryData.totalFuelLiters)} لتر
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-center text-slate-900">
                            {summaryData.totalOilCans} جركن
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* جدول صيانة السيارة إن وجدت */}
              {summaryData.maintenance.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                  <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">
                      جدول صيانة السيارة ({summaryData.maintenance.length} عملية)
                    </h3>
                    <span className="text-xs font-mono font-bold text-slate-800">
                      إجمالي الصيانة: {formatCurrency(summaryData.totalMaintenance)}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 whitespace-nowrap">
                        <tr>
                          <th className="py-2 px-3 w-10 text-center font-mono">م</th>
                          <th className="py-2 px-3">التاريخ</th>
                          <th className="py-2 px-3"> الصيانة</th>
                          <th className="py-2 px-3 font-mono">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                        {summaryData.maintenance.map((m, idx) => (
                          <tr key={m.id} className="hover:bg-slate-50 transition">
                            <td className="py-2 px-3 text-center font-mono text-slate-400 text-2xs">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-800">
                              {formatDateArabic(m.date, true)}
                            </td>
                            <td className="py-2 px-3 text-slate-800">
                              {m.description}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-900">
                              {formatCurrency(m.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* بيان الحساب المالي البسيط للسيارة */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">
                   صافي الحساب
                  </h3>

                </div>

                <div className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-700">1. إجمالي تشغيلة السيارة</span>
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(summaryData.totalRevenue)}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-600">2. قبض السائقين</span>
                    <span className="font-mono text-slate-800">- {formatCurrency(summaryData.totalDriverPay)}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-600">3. الكارتة</span>
                    <span className="font-mono text-slate-800">- {formatCurrency(summaryData.totalTolls)}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-600">4. مصاريف الصيانة</span>
                    <span className="font-mono text-slate-800">- {formatCurrency(summaryData.totalMaintenance)}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-600">5. تكلفة السولار ({formatNumber(summaryData.totalFuelLiters)} لتر)</span>
                    <span className="font-mono text-slate-800">- {formatCurrency(summaryData.totalFuelCost)}</span>
                  </div>
                  <div className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-600">6. تكلفة الزيت ({summaryData.totalOilCans} چركن)</span>
                    <span className="font-mono text-slate-800">- {formatCurrency(summaryData.totalOilCost)}</span>
                  </div>
                  <div className="flex items-center justify-between py-3 bg-slate-50 px-3 rounded-xl font-bold">
                    <div>
                      <span className="text-slate-900 font-extrabold text-sm block"><strong>الصافي</strong></span>
                     
                    </div>
                    <div className="text-left font-mono">
                      <span className="font-black text-slate-950 text-base block">{formatCurrency(summaryData.profitToSplit)}</span>
                      {Boolean(!summaryData.isAll && summaryVehicle && splitVehicleIds[summaryVehicle.id]) && (
                        <span className="text-xs font-bold text-slate-800">÷ 2 = {formatCurrency(summaryData.profitToSplit / 2)}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PRINTABLE AUDIT SHEET FOR PDF (التقرير المطبوع: جدول الأيام وتحته الحسابات التفصيلية للسيارة) */}
      <div
        style={{
          position: 'fixed',
          right: 0,
          top: 0,
          width: '820px',
          maxHeight: '0px',
          overflow: 'hidden',
          zIndex: -9999,
          pointerEvents: 'none',
          opacity: 0,
          visibility: 'hidden',
        }}
        aria-hidden="true"
      >
        <div
          ref={reportPrintRef}
          className="bg-white text-slate-900 p-8 font-sans"
          style={{ width: '820px', minHeight: '1123px', boxSizing: 'border-box' }}
          dir="rtl"
        >
          {displayedVehicleAuditList.map((item, vIdx) => (
            <div key={item.vehicle.id} className={vIdx > 0 ? 'mt-8 pt-8 border-t-2 border-slate-300' : ''}>
              {/* Official Header */}
              <div className="border-b-2 border-slate-900 pb-4 mb-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <MarsiliaLogo size="md" />
                  <div>
                    <h1 className="text-xl font-black text-slate-950">
                       مارسيليا تراڤيل - Marseille Travel
                    </h1>
                    <p className="text-xs font-bold text-slate-700">
                      كشف حساب وتشغيل سيارة: {item.vehicle.name}{' '}
                      {item.vehicle.plate_number ? `(${item.vehicle.plate_number})` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-left text-xs">
                  <div className="font-bold text-slate-900">الفترة: {periodLabel}</div>
                  <div className="text-2xs text-slate-500 font-mono mt-0.5">
                    التاريخ: {formatDateArabic(getTodayString())}
                  </div>
                </div>
              </div>

              {/* Vehicle Sub-info */}
              <div className="mb-4 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-700">السائقين الذين عملوا عليها: </span>
                  <span className="font-bold text-slate-900">
                    {item.driversWhoDrove.length > 0 ? item.driversWhoDrove.join(' • ') : '—'}
                  </span>
                </div>
              </div>

              {/* 1. جدول الأيام والتشغيلات */}
              <div className="mb-4">
                <h2 className="text-xs font-black text-slate-900 mb-1.5 border-r-4 border-slate-300 pr-2">
                  جدول تشغيلات السيارة:
                </h2>
                <table className="w-full text-right text-3xs border border-slate-300 border-collapse">
                  <thead>
                    <tr className="bg-slate-100 font-bold border-b border-slate-300">
                      <th className="p-1 border-l border-slate-300 text-center w-6 font-mono">م</th>
                      <th className="p-1 border-l border-slate-300">اليوم والتاريخ</th>
                      <th className="p-1 border-l border-slate-300">السائق</th>
                      <th className="p-1 border-l border-slate-300">نوع التشغيلة</th>
                      <th className="p-1 border-l border-slate-300">خط السير / البيان</th>
                      <th className="p-1 border-l border-slate-300 font-mono">سعر التشغيلة</th>
                      <th className="p-1 border-l border-slate-300 font-mono bg-slate-50">
                        قبض السائق والكارتة
                      </th>
                      <th className="p-1 font-mono font-bold text-emerald-900">الصافي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.operations.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-3 text-center text-slate-400">
                          لا توجد تشغيلات 
                        </td>
                      </tr>
                    ) : (
                      item.operations.map((op, idx) => {
                        const d = driversMap.get(op.driver_id);
                        const payWithToll = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                        return (
                          <tr key={op.id} className="border-b border-slate-200">
                            <td className="p-1 border-l border-slate-300 text-center font-mono">
                              {toArabicDigits(idx + 1)}
                            </td>
                            <td className="p-1 border-l border-slate-300 font-mono">
                              {toArabicDigits(formatDateArabic(op.date, true))}
                            </td>
                            <td className="p-1 border-l border-slate-300 font-bold">{d?.name || '—'}</td>
                            <td className="p-1 border-l border-slate-300">
                              {op.operation_type === 'university' ? 'جامعة' : 'مشوار'}
                            </td>
                            <td className="p-1 border-l border-slate-300">{op.description || '—'}</td>
                            <td className="p-1 border-l border-slate-300 font-mono">
                              {toArabicDigits(formatCurrency(op.operation_amount))}
                            </td>
                            <td className="p-1 border-l border-slate-300 font-mono font-bold bg-slate-50/50">
                              {toArabicDigits(formatCurrency(payWithToll))}
                              <span className="text-[10px] text-slate-500 font-normal mr-1">
                                (قبض: {toArabicDigits(formatNumber(op.driver_amount))} + كارتة: {toArabicDigits(formatNumber(op.toll_amount))})
                              </span>
                            </td>
                            <td className="p-1 font-mono font-bold text-slate-800">
                              {toArabicDigits(formatCurrency(op.net_operation))}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {item.operations.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                        <td colSpan={5} className="p-1.5 border-l border-slate-300">
                          الإجمالي:
                        </td>
                        <td className="p-1.5 border-l border-slate-300 font-mono font-black">
                          {toArabicDigits(formatCurrency(item.totalRevenue))}
                        </td>
                        <td className="p-1.5 border-l border-slate-300 font-mono font-black bg-slate-100/50">
                          {toArabicDigits(formatCurrency(item.totalDriverPayWithTolls))}
                        </td>
                        <td className="p-1.5 font-mono font-black text-slate-800">
                          {toArabicDigits(formatCurrency(item.totalNetOps))}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* جدول الصيانة إن وجد */}
              {item.maintenance.length > 0 && (
                <div className="mb-4">
                  <h2 className="text-xs font-black text-rose-900 mb-1 border-r-4 border-slate-200 pr-2">
                    صيانات السيارة خلال الشهر:
                  </h2>
                  <table className="w-full text-right text-3xs border border-slate-300 border-collapse">
                    <thead>
                      <tr className="bg-slate-50 font-bold border-b border-slate-300">
                        <th className="p-1 border-l border-slate-300">التاريخ</th>
                        <th className="p-1 border-l border-slate-300"> الصيانة</th>
                        <th className="p-1 font-mono">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {item.maintenance.map((m) => (
                        <tr key={m.id} className="border-b border-slate-200">
                          <td className="p-1 border-l border-slate-300 font-mono">{toArabicDigits(formatDateArabic(m.date, true))}</td>
                          <td className="p-1 border-l border-slate-300">{m.description}</td>
                          <td className="p-1 font-mono font-bold text-slate-800">
                            {toArabicDigits(formatCurrency(m.amount))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 font-bold border-t border-slate-300">
                        <td colSpan={2} className="p-1 border-l border-slate-300">
                          إجمالي الصيانة:
                        </td>
                        <td className="p-1 font-mono font-black text-slate-800">
                          {toArabicDigits(formatCurrency(item.totalMaintenance))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* 2. الحسابات التفصيلية الخاصة بالسيارة نهاية الشهر تحت الجدول */}
              <div className="mb-6 bg-slate-50 p-3 rounded-xl border border-slate-300">
                <h2 className="text-xs font-black text-slate-900 mb-2 border-r-4 border-slate-900 pr-2">
                  الحسابات التفصيلية للسيارة نهاية الشهر ({item.vehicle.name}):
                </h2>
                <table className="w-full text-right text-2xs border border-slate-300 border-collapse">
                  <tbody>
                    <tr className="border-b border-slate-300">
                      <td className="p-1.5 border-l border-slate-300 font-bold">1. إجمالي سعر التشغيل</td>
                      <td className="p-1.5 font-mono font-black text-slate-900">
                        {toArabicDigits(formatCurrency(item.totalRevenue))}
                      </td>
                      <td className="p-1.5 text-slate-600 text-3xs">
                        دخل كافة رحلات وتشغيلات السيارة
                      </td>
                    </tr>

                    <tr className="border-b border-slate-300 bg-slate-50/40">
                      <td className="p-1.5 border-l border-slate-300 font-bold text-amber-950">
                        2. إجمالي قبض السائقين والكارتات 
                      </td>
                      <td className="p-1.5 font-mono font-black text-amber-950">
                        {toArabicDigits(formatCurrency(item.totalDriverPayWithTolls))}
                      </td>
                      <td className="p-1.5 text-slate-600 text-3xs">
                        القبض: {toArabicDigits(formatCurrency(item.totalDriverPay))} + الكارتات:{' '}
                        {toArabicDigits(formatCurrency(item.totalTolls))} (الكارتة مضافة للقبض اليومي)
                      </td>
                    </tr>

                    <tr className="border-b border-slate-300 bg-slate-50/30">
                      <td className="p-1.5 border-l border-slate-300 font-bold text-emerald-900">
                        3. الداخل
                      </td>
                      <td className="p-1.5 font-mono font-black text-slate-800">
                        {toArabicDigits(formatCurrency(item.totalNetOps))}
                      </td>
                      <td className="p-1.5 text-slate-600 text-3xs">سعر التشغيل − (القبض + الكارتة)</td>
                    </tr>

                    <tr className="border-b border-slate-300">
                      <td className="p-1.5 border-l border-slate-300 font-bold text-rose-900">
                        4. مصاريف صيانة السيارة
                      </td>
                      <td className="p-1.5 font-mono font-black text-slate-800">
                        {toArabicDigits(formatCurrency(item.totalMaintenance))}
                      </td>
                      <td className="p-1.5 text-slate-600 text-3xs">
                        {toArabicDigits(item.maintenance.length)} فواتير صيانة
                      </td>
                    </tr>

                    <tr className="border-b border-slate-300">
                      <td className="p-1.5 border-l border-slate-300 font-bold text-rose-900">
                        5. تكلفة السولار والزيت والدخان
                      </td>
                      <td className="p-1.5 font-mono font-black text-slate-800">
                        {toArabicDigits(formatCurrency(item.fuelOilSmokeTotal))}
                      </td>
                      <td className="p-1.5 text-slate-600 text-3xs">
                        {toArabicDigits(formatNumber(item.fuelLiters))} لتر سولار {item.oilCans > 0 ? `+ ${toArabicDigits(item.oilCans)} چركن زيت` : ''} {item.smokeTips > 0 ? `+ دخان ${toArabicDigits(formatCurrency(item.smokeTips))}` : ''}
                      </td>
                    </tr>

                    <tr className="bg-slate-200 font-black">
                      <td className="p-2 border-l border-slate-300 text-slate-900">
                        {splitVehicleIds[item.vehicle.id] ? '6. الصافي ÷ 2' : '6. الصافي (كامل)'}
                      </td>
                      <td className="p-2 font-mono text-sm text-slate-950">
                        {toArabicDigits(formatCurrency(item.finalProfit))}
                        {splitVehicleIds[item.vehicle.id] && (
                          <span className="text-xs text-slate-800 mr-2 font-bold">
                            (÷ ٢ = {toArabicDigits(formatCurrency(item.finalProfit / 2))})
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-slate-700 text-3xs">الداخل − (الصيانة + السولار + الزيت + الدخان)</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Signatures */}
              <div className="pt-4 border-t border-slate-300 grid grid-cols-2 gap-8 text-xs text-center font-normal">
                {/* 1. يمين التقرير: الاعتماد والتوقيع لأحمد فوق النقط مباشرة */}
                <div className="flex flex-col items-center">
                  <span className="block text-slate-800 mb-1.5 font-normal">الاعتماد والتوقيع</span>
                  <div className="relative flex flex-col items-center justify-end w-44 h-12 pb-1">
                    {/* SVG Signature overlapping the dotted line */}
                    <div className="absolute -bottom-1 w-36 h-12 pointer-events-none select-none z-10 transition-transform duration-200 hover:scale-105">
                      <SignatureAhmed className="w-full h-full text-slate-950" />
                    </div>
                    {/* Dotted line (النقط) */}
                    <div className="w-40 border-b-2 border-dotted border-slate-400 z-0"></div>
                  </div>
                </div>

                {/* 2. يسار التقرير (الناحية الثانية): الإدارة وتكون فاضية على النقط */}
                <div className="flex flex-col items-center">
                  <span className="block text-slate-800 mb-1.5 font-normal">الإدارة</span>
                  <div className="relative flex flex-col items-center justify-end w-44 h-12 pb-1">
                    <div className="w-40 border-b-2 border-dotted border-slate-400"></div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}






