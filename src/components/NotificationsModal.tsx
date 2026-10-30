import React, { useState, useEffect } from 'react';
import {
  Bell,
  X,
  Printer,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Car,
} from 'lucide-react';
import {
  getOperations,
  getMaintenanceRecords,
  getDrivers,
  getVehicles,
  getFuelStationSettings,
  getFuelStationOilEntries,
} from '../services/database';
import {
  formatCurrency,
  formatDateArabic,
  getTodayString,
  getMonthNameArabic,
  formatNumber,
  parseOilJerricans,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenThursdaySettlement: () => void;
}

export interface VehicleSettlement {
  vehicleId: string;
  vehicleName: string;
  opsCount: number;
  totalRevenue: number;
  driverPay: number;
  tolls: number;
  maintenance: number;
  solarLiters?: number;
  solarCost?: number;
  smokeCost?: number;
  fuelTotal?: number;
  oilJerricans?: number;
  oilCost?: number;
  totalDeductions: number; // driverPay + tolls + maintenance + fuelTotal + oilCost
  netSettlement: number; // totalRevenue - totalDeductions
  halfShare: number; // netSettlement / 2
}

interface MonthlyFinancialSummary {
  monthKey: string;
  monthName: string;
  year: number;
  startDate: string;
  endDate: string;
  // Marseille operations
  operationsCount: number;
  totalRevenue: number;
  totalDriverPay: number;
  totalTolls: number;
  totalDriverPayWithTolls: number;
  // Maintenance
  maintenanceTotal: number;
  maintenanceCount: number;
  // Fuel & Oil (السولار بالدخان بتاعه والزيت)
  totalSolarLiters?: number;
  totalSolarCost?: number;
  totalSmokeCost?: number;
  totalFuelCost?: number;
  totalOilJerricans?: number;
  totalOilCost?: number;
  totalFuelAndOilCost?: number;
  // Combined Deductions & Final Net
  totalDeductions: number; // driverPay + tolls + maintenance + fuel + oil
  netSettlement: number; // totalRevenue - totalDeductions
  halfShare?: number; // netSettlement / 2
  // Counts
  activeDriversCount: number;
  activeVehiclesCount: number;
  // Per vehicle liquidations
  vehicleSettlements: VehicleSettlement[];
}

export default function NotificationsModal({
  isOpen,
  onClose,
  onOpenThursdaySettlement,
}: NotificationsModalProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('marsilia_read_notifications');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [isLoading, setIsLoading] = useState(false);
  const [monthlyData, setMonthlyData] = useState<MonthlyFinancialSummary | null>(null);
  const [isReportExpanded, setIsReportExpanded] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  // Month calculation (current month)
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1; // 1-12
  const monthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
  const endOfMonthNotificationId = `end-of-month-${monthKey}`;
  const thursdaySettlementNotificationId = `thursday-settlement-current`;

  // Save read status to localStorage
  const markAsRead = (id: string) => {
    if (!readNotificationIds.includes(id)) {
      const updated = [...readNotificationIds, id];
      setReadNotificationIds(updated);
      try {
        localStorage.setItem('marsilia_read_notifications', JSON.stringify(updated));
        window.dispatchEvent(new Event('marsilia-notifications-changed'));
      } catch (err) {
        console.error(err);
      }
    }
  };

  const toggleReadStatus = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    let updated: string[];
    if (readNotificationIds.includes(id)) {
      updated = readNotificationIds.filter((item) => item !== id);
    } else {
      updated = [...readNotificationIds, id];
    }
    setReadNotificationIds(updated);
    try {
      localStorage.setItem('marsilia_read_notifications', JSON.stringify(updated));
      window.dispatchEvent(new Event('marsilia-notifications-changed'));
    } catch (err) {
      console.error(err);
    }
  };

  // Fetch full month aggregated data
  useEffect(() => {
    if (!isOpen) return;

    const fetchMonthlyFinancials = async () => {
      setIsLoading(true);
      try {
        const firstDay = `${monthKey}-01`;
        const lastDayObj = new Date(currentYear, currentMonth, 0);
        const lastDay = `${monthKey}-${String(lastDayObj.getDate()).padStart(2, '0')}`;

        const [operations, maintenance, drivers, vehicles, fuelSettings] = await Promise.all([
          getOperations({ startDate: firstDay, endDate: lastDay }),
          getMaintenanceRecords({ startDate: firstDay, endDate: lastDay }),
          getDrivers(),
          getVehicles(),
          getFuelStationSettings(),
        ]);

        // Overall Marseille operations totals
        const operationsCount = operations.length;
        const totalRevenue = operations.reduce(
          (sum, o) => sum + (Number(o.operation_amount) || 0),
          0
        );
        const totalDriverPay = operations.reduce(
          (sum, o) => sum + (Number(o.driver_amount) || 0),
          0
        );
        const totalTolls = operations.reduce(
          (sum, o) => sum + (Number(o.toll_amount) || 0),
          0
        );
        const totalDriverPayWithTolls = totalDriverPay + totalTolls;

        const maintenanceTotal = maintenance.reduce(
          (sum, m) => sum + (Number(m.amount) || 0),
          0
        );
        const maintenanceCount = maintenance.length;

        // Pricing for Fuel, Smoke, and Oil (large vs small)
        const fuelPricePerLiter = Number(fuelSettings?.fuel_price_per_liter) || Number(localStorage.getItem('marsilia_fuel_price')) || 20.5;
        const smokePricePerLiter = fuelSettings?.smoke_price_per_liter !== undefined
          ? Number(fuelSettings.smoke_price_per_liter)
          : (Number(localStorage.getItem('marsilia_smoke_per_liter')) || 0.20);
        const oilPricePerCan = Number(fuelSettings?.oil_price_per_jerrican) || Number(localStorage.getItem('marsilia_oil_can_price')) || 1500;
        const smallOilPricePerCan = Number(fuelSettings?.oil_price_small_jerrican) || Number(localStorage.getItem('marsilia_oil_small_price')) || Math.round(oilPricePerCan * 0.7) || 1000;

        let totalSolarLitersAll = 0;
        let totalSolarCostAll = 0;
        let totalSmokeCostAll = 0;
        let totalOilJerricansAll = 0;
        let totalOilCostAll = 0;

        operations.forEach((o) => {
          const liters = Number(o.fuel_liters) || 0;
          const p = Number(o.fuel_price_per_liter) || fuelPricePerLiter;
          const smoke = o.fuel_smoke_per_liter !== undefined ? Number(o.fuel_smoke_per_liter) : smokePricePerLiter;
          
          totalSolarLitersAll += liters;
          totalSolarCostAll += (liters * p);
          totalSmokeCostAll += (liters * smoke);

          const cans = parseOilJerricans(o.oil_liters);
          if (cans > 0) {
            const isSmall = o.oil_size === 'small' || String(o.oil_liters || '').includes('صغير');
            const unitPrice = isSmall ? smallOilPricePerCan : oilPricePerCan;
            totalOilJerricansAll += cans;
            totalOilCostAll += (cans * unitPrice);
          }
        });

        const totalFuelCostWithSmokeAll = totalSolarCostAll + totalSmokeCostAll;
        const totalFuelAndOilCostAll = totalFuelCostWithSmokeAll + totalOilCostAll;

        // صافي التشغيلات والتصفية الشاملة = التشغيلات − (القبض + الكارتة + الصيانة + السولار بالدخان + الزيت)
        const totalDeductions = totalDriverPayWithTolls + maintenanceTotal + totalFuelAndOilCostAll;
        const netSettlement = totalRevenue - totalDeductions;
        const halfShare = Math.round((netSettlement / 2) * 100) / 100;

        // حساب تصفية نهائية لكل عربية لوحدها بالتفصيل (شاملة السولار والدخان والزيت)
        const allVehicleSettlements: VehicleSettlement[] = vehicles.map((v) => {
          const vOps = operations.filter((op) => op.vehicle_id === v.id);
          const vMaint = maintenance.filter((m) => m.vehicle_id === v.id);

          const vRevenue = vOps.reduce(
            (sum, o) => sum + (Number(o.operation_amount) || 0),
            0
          );
          const vPay = vOps.reduce(
            (sum, o) => sum + (Number(o.driver_amount) || 0),
            0
          );
          const vTolls = vOps.reduce(
            (sum, o) => sum + (Number(o.toll_amount) || 0),
            0
          );
          const vMaintTotal = vMaint.reduce(
            (sum, m) => sum + (Number(m.amount) || 0),
            0
          );

          let vSolarLiters = 0;
          let vSolarCost = 0;
          let vSmokeCost = 0;
          let vOilJerricans = 0;
          let vOilCost = 0;

          vOps.forEach((o) => {
            const liters = Number(o.fuel_liters) || 0;
            const p = Number(o.fuel_price_per_liter) || fuelPricePerLiter;
            const smoke = o.fuel_smoke_per_liter !== undefined ? Number(o.fuel_smoke_per_liter) : smokePricePerLiter;
            vSolarLiters += liters;
            vSolarCost += (liters * p);
            vSmokeCost += (liters * smoke);

            const cans = parseOilJerricans(o.oil_liters);
            if (cans > 0) {
              const isSmall = o.oil_size === 'small' || String(o.oil_liters || '').includes('صغير');
              const unitPrice = isSmall ? smallOilPricePerCan : oilPricePerCan;
              vOilJerricans += cans;
              vOilCost += (cans * unitPrice);
            }
          });

          const vFuelTotal = vSolarCost + vSmokeCost;
          const vDeductions = vPay + vTolls + vMaintTotal + vFuelTotal + vOilCost;
          const vNet = vRevenue - vDeductions;
          const vHalfShare = Math.round((vNet / 2) * 100) / 100;

          return {
            vehicleId: v.id,
            vehicleName: v.name,
            opsCount: vOps.length,
            totalRevenue: vRevenue,
            driverPay: vPay,
            tolls: vTolls,
            maintenance: vMaintTotal,
            solarLiters: vSolarLiters,
            solarCost: vSolarCost,
            smokeCost: vSmokeCost,
            fuelTotal: vFuelTotal,
            oilJerricans: vOilJerricans,
            oilCost: vOilCost,
            totalDeductions: vDeductions,
            netSettlement: vNet,
            halfShare: vHalfShare,
          };
        });

        // Vehicles that have work or expenses in this period, fallback to all vehicles if none
        const activeVehicles = allVehicleSettlements.filter(
          (v) => v.opsCount > 0 || v.maintenance > 0 || v.totalRevenue > 0
        );
        const finalVehicles = activeVehicles.length > 0 ? activeVehicles : allVehicleSettlements;

        setMonthlyData({
          monthKey,
          monthName: getMonthNameArabic(currentMonth),
          year: currentYear,
          startDate: firstDay,
          endDate: lastDay,
          operationsCount,
          totalRevenue,
          totalDriverPay,
          totalTolls,
          totalDriverPayWithTolls,
          maintenanceTotal,
          maintenanceCount,
          totalSolarLiters: totalSolarLitersAll,
          totalSolarCost: totalSolarCostAll,
          totalSmokeCost: totalSmokeCostAll,
          totalFuelCost: totalFuelCostWithSmokeAll,
          totalOilJerricans: totalOilJerricansAll,
          totalOilCost: totalOilCostAll,
          totalFuelAndOilCost: totalFuelAndOilCostAll,
          totalDeductions,
          netSettlement,
          halfShare,
          activeDriversCount: drivers.length,
          activeVehiclesCount: vehicles.length,
          vehicleSettlements: finalVehicles,
        });
      } catch (err) {
        console.error('Failed to load end of month financials:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchMonthlyFinancials();
  }, [isOpen, monthKey, currentYear, currentMonth]);

  // Print End of Month Financial Report
  const handlePrintMonthlyReport = async () => {
    if (!monthlyData) return;
    setIsPrinting(true);
    markAsRead(endOfMonthNotificationId);

    try {
      await printOfficialReport({
        title: `  تقرير تشغيل مارسيليا - شهر ${monthlyData.monthName} ${monthlyData.year}`,
        period: `من ${formatDateArabic(monthlyData.startDate)} إلى ${formatDateArabic(monthlyData.endDate)}`,
        metaItems: [
          { label: 'عدد التشغيلات', value: `${monthlyData.operationsCount} تشغيلة` },
          { label: 'عدد السيارات', value: `${monthlyData.vehicleSettlements.length} سيارة` },
        ],
        summaryCards: [
          {
            label: 'إجمالي تشغيل مارسيليا',
            value: formatCurrency(monthlyData.totalRevenue),
          },
          {
            label: 'إجمالي القبض والكارتة',
            value: formatCurrency(monthlyData.totalDriverPayWithTolls),
          },
          {
            label: 'إجمالي الصيانة',
            value: formatCurrency(monthlyData.maintenanceTotal),
          },
          {
            label: 'إجمالي السولار والدخان والزيت',
            value: formatCurrency(monthlyData.totalFuelAndOilCost || 0),
          },
          {
            label: 'الصافي',
            value: formatCurrency(monthlyData.netSettlement),
            highlight: true,
          },
        ],
        tables: [
          {
            title: `صافي تشغيل كل سيارات مارسيليا  |  ${monthlyData.vehicleSettlements.length} سيارات`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'السيارة', align: 'right', render: (row: VehicleSettlement) => row.vehicleName },
              {
                header: 'عدد التشغيلات',
                align: 'center',
                render: (row: VehicleSettlement) => `${row.opsCount} تشغيلة`,
              },
              {
                header: 'إجمالي التشغيلة',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.totalRevenue),
              },
              {
                header: 'القبض',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.driverPay),
              },
              {
                header: 'الكارتة',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.tolls),
              },
              {
                header: 'الصيانة',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.maintenance),
              },
              {
                header: 'السولار بالدخان',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.fuelTotal || 0),
              },
              {
                header: 'الزيت',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.oilCost || 0),
              },
              {
                header: 'الصافي',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.netSettlement),
              },
              {
                header: '÷ 2',
                align: 'left',
                render: (row: VehicleSettlement) => formatCurrency(row.halfShare),
              },
            ],
            rows: monthlyData.vehicleSettlements,
            footerCells: [
              { content: 'الإجمالي:', colSpan: 3, align: 'right' },
              { content: formatCurrency(monthlyData.totalRevenue), align: 'left' },
              { content: formatCurrency(monthlyData.totalDriverPay), align: 'left' },
              { content: formatCurrency(monthlyData.totalTolls), align: 'left' },
              { content: formatCurrency(monthlyData.maintenanceTotal), align: 'left' },
              { content: formatCurrency(monthlyData.totalFuelCost || 0), align: 'left' },
              { content: formatCurrency(monthlyData.totalOilCost || 0), align: 'left' },
              { content: formatCurrency(monthlyData.netSettlement), align: 'left' },
              { content: formatCurrency(monthlyData.netSettlement / 2), align: 'left' },
            ],
          },
        ],
      });
    } catch (err) {
      console.error('Error printing monthly report:', err);
    } finally {
      setIsPrinting(false);
    }
  };

  if (!isOpen) return null;

  const isEndOfMonthRead = readNotificationIds.includes(endOfMonthNotificationId);
  const isThursdayRead = readNotificationIds.includes(thursdaySettlementNotificationId);

  const totalUnreadCount = (!isEndOfMonthRead ? 1 : 0) + (!isThursdayRead ? 1 : 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150"
      dir="rtl"
    >
      <div className="bg-slate-50 rounded-xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>الإشعارات</span>
              {totalUnreadCount > 0 && (
                <span className="min-w-4 h-4 px-1 rounded-full text-[10px] font-bold bg-slate-900 text-white flex items-center justify-center leading-none">
                  {totalUnreadCount}
                </span>
              )}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 text-xs font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-2.5 py-1 rounded transition cursor-pointer ${
              filter === 'all'
                ? 'bg-slate-800 text-white font-semibold'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            الكل
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-2.5 py-1 rounded transition cursor-pointer ${
              filter === 'unread'
                ? 'bg-slate-800 text-white font-semibold'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            غير المقروءة ({totalUnreadCount})
          </button>
        </div>

        {/* Notifications List Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Notification 1: END OF MONTH FINANCIAL REPORT */}
          {!(filter === 'unread' && isEndOfMonthRead) && (
            <div
              className={`rounded-lg border transition-all ${
                isEndOfMonthRead
                  ? 'bg-white border-slate-200'
                  : 'bg-white border-slate-900 ring-1 ring-slate-800'
              }`}
            >
              {/* Card Header */}
              <div className="p-3 flex items-center justify-between gap-3 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                     الصافي و التقرير المالي | {monthlyData ? ` ${monthlyData.monthName} ${monthlyData.year}` : 'نهاية الشهر'}
                    </span>
                    {!isEndOfMonthRead && (
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-900 shrink-0" title="إشعار غير مقروء" />
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Print Button: Icon only */}
                  <button
                    type="button"
                    onClick={handlePrintMonthlyReport}
                    disabled={isPrinting || !monthlyData}
                    className="p-2 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                    title="طباعة التقرير المالي والتصفية"
                    aria-label="طباعة"
                  >
                    <Printer className="w-4 h-4" />
                  </button>

                  {/* Toggle Read/Unread */}
                  <button
                    type="button"
                    onClick={(e) => toggleReadStatus(endOfMonthNotificationId, e)}
                    className={`p-1.5 rounded transition cursor-pointer border ${
                      isEndOfMonthRead
                        ? 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100 hover:text-slate-600'
                        : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                    }`}
                    title={isEndOfMonthRead ? 'تحديد كغير مقروء' : 'تمييز كمقروء'}
                    aria-label="تمييز كمقروء"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  {/* Expand / Collapse */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsReportExpanded(!isReportExpanded);
                      markAsRead(endOfMonthNotificationId);
                    }}
                    className="p-1.5 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                    title={isReportExpanded ? 'طي التقرير' : 'عرض التفاصيل'}
                  >
                    {isReportExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Expandable Simple Report Content */}
              {isReportExpanded && (
                <div className="p-3.5 bg-slate-50/70 rounded-b-lg space-y-4">
                  {isLoading ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      جاري تجميع بيانات التشغيل والتصفية...
                    </div>
                  ) : monthlyData ? (
                    <>
                      {/* Overview KPI Cards: Top 4 Columns */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {/* 1. تشغيل مارسيليا */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
                          <div className="text-[11px] font-bold text-slate-600 mb-0.5">
                            تشغيل مارسيليا ({monthlyData.operationsCount})
                          </div>
                          <div className="text-xs sm:text-sm font-mono font-black text-slate-900">
                            {formatCurrency(monthlyData.totalRevenue)}
                          </div>
                        </div>

                        {/* 2. القبض والكارتة */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
                          <div className="text-[11px] font-bold text-slate-600 mb-0.5">
                            القبض والكارتة
                          </div>
                          <div className="text-xs sm:text-sm font-mono font-black text-slate-800">
                            {formatCurrency(monthlyData.totalDriverPayWithTolls)}
                          </div>
                          <div className="text-[9px] text-slate-400 mt-0.5">
                            قبض: {formatNumber(monthlyData.totalDriverPay)} + كارتة: {formatNumber(monthlyData.totalTolls)}
                          </div>
                        </div>

                        {/* 3. الصيانة */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
                          <div className="text-[11px] font-bold text-slate-600 mb-0.5">
                            الصيانة ({monthlyData.maintenanceCount})
                          </div>
                          <div className="text-xs sm:text-sm font-mono font-black text-rose-700">
                            {formatCurrency(monthlyData.maintenanceTotal)}
                          </div>
                        </div>

                        {/* 4. السولار بالدخان والزيت */}
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center shadow-2xs">
                          <div className="text-[11px] font-bold text-slate-600 mb-0.5">
                            السولار بالدخان والزيت
                          </div>
                          <div className="text-xs sm:text-sm font-mono font-black text-amber-700">
                            {formatCurrency(monthlyData.totalFuelAndOilCost || 0)}
                          </div>
                          <div className="text-[9px] text-slate-500 mt-0.5">
                            سولار: {formatNumber(monthlyData.totalSolarLiters || 0)}ل + زيت: {monthlyData.totalOilJerricans || 0}جركن
                          </div>
                        </div>
                      </div>

                      {/* 5. كارد التصفية العامة الشاملة تحت بالعرض */}
                      <div className="bg-white p-3.5 sm:p-4 rounded-xl border-2 border-slate-900 shadow-xs">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-2.5 mb-2.5 border-b border-slate-200">
                          <div>
                            <div className="text-xs font-black text-slate-900 flex items-center gap-2">
                              <span>التصفية النهائية</span>
                              {/* <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                                الصافي النهائي
                              </span> */}
                            </div>
                           
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block font-bold">الصافي الكلي</span>
                              <div
                                className={`text-base sm:text-xl font-mono font-black ${
                                  monthlyData.netSettlement >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {formatCurrency(monthlyData.netSettlement)}
                              </div>
                            </div>

                            <div className="h-8 w-px bg-slate-200" />

                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 block font-bold"> ÷ 2</span>
                              <div className="text-sm sm:text-lg font-mono font-black text-slate-800">
                                {formatCurrency(monthlyData.halfShare || monthlyData.netSettlement / 2)}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Breakdown math strip */}
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-center text-xs">
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block font-medium">إجمالي التشغيل</span>
                            <span className="font-mono font-bold text-slate-900 text-xs">
                              {formatCurrency(monthlyData.totalRevenue)}
                            </span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block font-medium">− القبض والكارتة</span>
                            <span className="font-mono font-bold text-slate-700 text-xs">
                              {formatCurrency(monthlyData.totalDriverPayWithTolls)}
                            </span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block font-medium">− الصيانة</span>
                            <span className="font-mono font-bold text-rose-700 text-xs">
                              {formatCurrency(monthlyData.maintenanceTotal)}
                            </span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block font-medium">− السولار بالدخان</span>
                            <span className="font-mono font-bold text-amber-700 text-xs">
                              {formatCurrency(monthlyData.totalFuelCost || 0)}
                            </span>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-500 block font-medium">− الزيت</span>
                            <span className="font-mono font-bold text-amber-900 text-xs">
                              {formatCurrency(monthlyData.totalOilCost || 0)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Section: تصفية كل عربية لوحدها */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between px-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                           
                            <span>الصافي لكل عربية</span>
                          </div>
                          <span className="text-[11px] text-slate-500 font-medium">
                            {monthlyData.vehicleSettlements.length} سيارات
                          </span>
                        </div>

                        {monthlyData.vehicleSettlements.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
                            لا توجد سيارات مسجلة أو تشغيلات في هذه الفترة
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {monthlyData.vehicleSettlements.map((v) => (
                              <div
                                key={v.vehicleId}
                                className="bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs transition hover:border-slate-300"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
                                  <div className="flex items-center gap-2">
                                    <span className="font-black text-xs text-slate-900">
                                      {v.vehicleName}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 font-medium text-slate-600">
                                      {v.opsCount} تشغيلة
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-medium text-slate-500">
                                     الصافي
                                    </span>
                                    <span
                                      className={`text-xs font-mono font-black px-2.5 py-0.5 rounded-lg border ${
                                        v.netSettlement >= 0
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}
                                    >
                                      {formatCurrency(v.netSettlement)}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                                       ÷ 2 : {formatCurrency(v.halfShare)}
                                    </span>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center text-xs">
                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">إجمالي التشغيلة</span>
                                    <span className="font-mono font-bold text-slate-800">
                                      {formatCurrency(v.totalRevenue)}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">قبض السائق</span>
                                    <span className="font-mono font-bold text-slate-700">
                                      {formatCurrency(v.driverPay)}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">الكارتة</span>
                                    <span className="font-mono font-bold text-slate-700">
                                      {formatCurrency(v.tolls)}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">الصيانة</span>
                                    <span className="font-mono font-bold text-rose-700">
                                      {formatCurrency(v.maintenance)}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">السولار بالدخان</span>
                                    <span className="font-mono font-bold text-amber-700">
                                      {formatCurrency(v.fuelTotal || 0)}
                                    </span>
                                  </div>

                                  <div className="bg-slate-50/70 p-1.5 rounded-lg border border-slate-100">
                                    <span className="text-[10px] text-slate-500 block">الزيت</span>
                                    <span className="font-mono font-bold text-amber-900">
                                      {formatCurrency(v.oilCost || 0)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {/* Notification 2: THURSDAY DRIVER SETTLEMENT */}
          {!(filter === 'unread' && isThursdayRead) && (
            <div
              className={`rounded-lg border transition-all p-3 flex items-center justify-between gap-3 ${
                isThursdayRead
                  ? 'bg-white border-slate-200'
                  : 'bg-white border-slate-900 ring-1 ring-slate-800'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900 truncate">
                     حسابات السائقين الاسبوعية
                  </span>
                  {!isThursdayRead && (
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-900 shrink-0" title="إشعار غير مقروء" />
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    markAsRead(thursdaySettlementNotificationId);
                    onOpenThursdaySettlement();
                  }}
                  className="px-2.5 py-1.5 rounded text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 transition cursor-pointer flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>عرض الكشوفات</span>
                </button>

                {/* Mark as read */}
                <button
                  type="button"
                  onClick={(e) => toggleReadStatus(thursdaySettlementNotificationId, e)}
                  className={`p-1.5 rounded transition cursor-pointer border ${
                    isThursdayRead
                      ? 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100 hover:text-slate-600'
                      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                  }`}
                  title={isThursdayRead ? 'تحديد كغير مقروء' : 'تمييز كمقروء'}
                  aria-label="تمييز كمقروء"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Empty state if all read in filter */}
          {filter === 'unread' && totalUnreadCount === 0 && (
            <div className="py-8 text-center text-slate-400 text-xs bg-white rounded-lg border border-slate-200">
              لا توجد إشعارات غير مقروءة حالياً.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-slate-200 px-4 py-2 text-3xs text-slate-400 flex items-center justify-between">
          <span>مارسيليا تراڤيل  Marseille Travel © {currentYear}</span>
          
        </div>
      </div>
    </div>
  );
}
