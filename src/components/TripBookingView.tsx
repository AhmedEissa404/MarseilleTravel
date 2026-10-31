import React, { useState, useEffect, useMemo } from 'react';
import {
  TripBooking,
  ExternalTripFleet,
  ClientStatementSummary,
  TripBookingStatus,
} from '../types/tripBooking';
import { Driver, Vehicle } from '../types';
import { getDrivers, getVehicles } from '../services/database';
import {
  getTripBookings,
  saveTripBooking,
  deleteTripBooking,
  getExternalTripFleet,
  saveExternalTripFleet,
  deleteExternalTripFleet,
  computeClientStatement,
  formatDateDMY,
  generateDateRange,
  isDateWithinTrip,
  getArabicDayName,
  exportTripBookingsToExcel,
  SUPABASE_TRIP_BOOKINGS_SQL,
} from '../services/tripBookingService';
import {
  printTripBookingsTable,
  printClientStatement,
  printFleetSchedule,
} from '../utils/printTripBookings';
import TripBookingModal from './TripBookingModal';
import { formatCurrency, formatNumber } from '../utils/arabic';
import {
  Car,
  Calendar,
  Search,
  Plus,
  Filter,
  Printer,
  Download,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  UserCheck,
  ChevronRight,
  ChevronLeft,
  Copy,
  Check,
  Database,
  FileSpreadsheet,
  Users,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';

export default function TripBookingView() {
  const [activeTab, setActiveTab] = useState<'bookings' | 'calendar' | 'clients' | 'fleet' | 'sql'>('bookings');

  // Core Data
  const [bookings, setBookings] = useState<TripBooking[]>([]);
  const [externalFleet, setExternalFleet] = useState<ExternalTripFleet[]>([]);
  const [companyDrivers, setCompanyDrivers] = useState<Driver[]>([]);
  const [companyVehicles, setCompanyVehicles] = useState<Vehicle[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters for bookings tab
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingBooking, setEditingBooking] = useState<TripBooking | null>(null);
  const [bookingInitialDate, setBookingInitialDate] = useState<string>('');

  // Calendar Schedule State
  const getTodayISO = () => new Date().toISOString().split('T')[0];
  const [calendarStartDate, setCalendarStartDate] = useState<string>(() => {
    const today = new Date();
    today.setDate(today.getDate() - 3); // show 3 days back to present
    return today.toISOString().split('T')[0];
  });
  const [calendarDaysCount, setCalendarDaysCount] = useState<number>(15);

  // Client Statements State
  const [selectedClient, setSelectedClient] = useState<string>('');

  // SQL Copy State
  const [isSqlCopied, setIsSqlCopied] = useState<boolean>(false);

  // Load Data
  const loadAllData = async () => {
    setIsLoading(true);
    try {
      const [bData, extData, drvs, vehs] = await Promise.all([
        getTripBookings(),
        getExternalTripFleet(),
        getDrivers(),
        getVehicles(),
      ]);
      setBookings(bData);
      setExternalFleet(extData);
      setCompanyDrivers(drvs);
      setCompanyVehicles(vehs);
    } catch (err) {
      console.error('Error loading trips data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();

    const handleDataChange = () => {
      loadAllData();
    };

    window.addEventListener('marsilia-trips-changed', handleDataChange);
    window.addEventListener('marsilia-trip-fleet-changed', handleDataChange);
    return () => {
      window.removeEventListener('marsilia-trips-changed', handleDataChange);
      window.removeEventListener('marsilia-trip-fleet-changed', handleDataChange);
    };
  }, []);

  // Filtered Bookings
  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (selectedMonth && !b.tripStartDate.startsWith(selectedMonth)) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.trim().toLowerCase();
        const inRoute = b.route.toLowerCase().includes(term);
        const inClient = b.clientName.toLowerCase().includes(term);
        const inNotes = (b.notes || '').toLowerCase().includes(term);
        const inVehicles = b.assignedVehicles.some(
          (v) => v.vehicleName.toLowerCase().includes(term) || v.driverName.toLowerCase().includes(term)
        );
        return inRoute || inClient || inNotes || inVehicles;
      }
      return true;
    });
  }, [bookings, statusFilter, selectedMonth, searchTerm]);

  // Statistics
  const stats = useMemo(() => {
    const totalTrips = filteredBookings.length;
    const totalVehiclesCount = filteredBookings.reduce((sum, b) => sum + (b.vehiclesCount || 1), 0);
    const totalAmount = filteredBookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
    const totalDeposit = filteredBookings.reduce((sum, b) => sum + (b.depositAmount || 0), 0);
    const totalRemaining = filteredBookings.reduce((sum, b) => sum + (b.remainingAmount || 0), 0);

    return {
      totalTrips,
      totalVehiclesCount,
      totalAmount,
      totalDeposit,
      totalRemaining,
    };
  }, [filteredBookings]);

  // Distinct clients for statement dropdown
  const clientOptions = useMemo(() => {
    const names = new Set<string>();
    bookings.forEach((b) => {
      if (b.clientName && b.clientName.trim()) {
        names.add(b.clientName.trim());
      }
    });
    return Array.from(names);
  }, [bookings]);

  // Automatically select first client if none selected
  useEffect(() => {
    if (!selectedClient && clientOptions.length > 0) {
      setSelectedClient(clientOptions[0]);
    }
  }, [clientOptions, selectedClient]);

  // Client Statement Data
  const currentClientStatement = useMemo(() => {
    if (!selectedClient) return null;
    return computeClientStatement(selectedClient, bookings);
  }, [selectedClient, bookings]);

  // Combined Fleet for Calendar (Company Vehicles + External Vehicles)
  const allFleetForSchedule = useMemo(() => {
    const list: { id: string; name: string; driverName: string; isExternal: boolean }[] = [];

    // Company vehicles
    companyVehicles.forEach((v) => {
      const driver = companyDrivers.find((d) => d.id === v.driver_id);
      list.push({
        id: v.id,
        name: v.name,
        driverName: driver ? driver.name : '',
        isExternal: false,
      });
    });

    // External fleet
    externalFleet.forEach((ext) => {
      list.push({
        id: ext.id,
        name: ext.vehicleName,
        driverName: ext.driverName,
        isExternal: true,
      });
    });

    return list;
  }, [companyVehicles, companyDrivers, externalFleet]);

  // Calendar dates
  const calendarDates = useMemo(() => {
    return generateDateRange(calendarStartDate, calendarDaysCount);
  }, [calendarStartDate, calendarDaysCount]);

  // Availability matrix: date -> vehicleName -> { isBooked, route, bookingId }
  const availabilityMatrix = useMemo(() => {
    const matrix: Record<string, Record<string, { isBooked: boolean; route?: string; booking?: TripBooking }>> = {};

    calendarDates.forEach((dateStr) => {
      matrix[dateStr] = {};
    });

    bookings.forEach((b) => {
      calendarDates.forEach((dateStr) => {
        if (isDateWithinTrip(dateStr, b.tripStartDate, b.tripEndDate)) {
          b.assignedVehicles.forEach((assigned) => {
            if (assigned.vehicleName) {
              matrix[dateStr][assigned.vehicleName] = {
                isBooked: true,
                route: b.route,
                booking: b,
              };
            }
          });
        }
      });
    });

    return matrix;
  }, [bookings, calendarDates]);

  // Handlers
  const handleOpenAddModal = (initialDate = '') => {
    setEditingBooking(null);
    setBookingInitialDate(initialDate);
    setIsModalOpen(true);
  };

  const handleEditBooking = (b: TripBooking) => {
    setEditingBooking(b);
    setBookingInitialDate('');
    setIsModalOpen(true);
  };

  const handleDeleteBooking = async (id: string) => {
    if (window.confirm('هل أنت متأكد من رغبتك في حذف هذا الحجز؟')) {
      await deleteTripBooking(id);
      await loadAllData();
    }
  };

  const handleSaveBooking = async (booking: TripBooking) => {
    await saveTripBooking(booking);
    await loadAllData();
  };

  const handleAddExternalFleet = async (item: ExternalTripFleet) => {
    await saveExternalTripFleet(item);
    await loadAllData();
  };

  const handleDeleteExternalFleet = async (id: string) => {
    if (window.confirm('هل تريد حذف هذا السائق الخارجي من أسطول الرحلات؟')) {
      await deleteExternalTripFleet(id);
      await loadAllData();
    }
  };

  const handleToggleClientSettlement = async (bookingId: string, currentStatus: string) => {
    const target = bookings.find((b) => b.id === bookingId);
    if (!target) return;
    const newStatus = currentStatus === 'received' ? 'not_received' : 'received';
    await saveTripBooking({
      ...target,
      clientSettlementStatus: newStatus,
    });
    await loadAllData();
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_TRIP_BOOKINGS_SQL);
    setIsSqlCopied(true);
    setTimeout(() => setIsSqlCopied(false), 2500);
  };

  // Shift Calendar Date
  const handleShiftCalendar = (days: number) => {
    const [y, m, d] = calendarStartDate.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + days);
    const yStr = date.getFullYear();
    const mStr = String(date.getMonth() + 1).padStart(2, '0');
    const dStr = String(date.getDate()).padStart(2, '0');
    setCalendarStartDate(`${yStr}-${mStr}-${dStr}`);
  };

  return (
    <div className="max-w-7xl mx-auto py-4 sm:py-6 space-y-6" dir="rtl">
      {/* Top Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-md">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>حجز وتشغيل الرحلات</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold border border-amber-200">
                سياحة ورحلات خاصة
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-medium">
              جدول تشغيل الرحلات اليومية، كشف شغل العربيات، ومطابقات حسابات العملاء والوسطاء
            </p>
          </div>
        </div>

        {/* Quick Main Action */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => handleOpenAddModal()}
            className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>تسجيل حجز رحلة جديدة</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('bookings')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'bookings'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>جدول حجوزات الرحلات</span>
          <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-xs">
            {bookings.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('calendar')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'calendar'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>جدول شغل العربيات (المصفوفة)</span>
        </button>

        <button
          onClick={() => setActiveTab('clients')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'clients'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>كشف حساب العملاء والوسطاء</span>
          {clientOptions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-amber-500 text-slate-950 text-xs font-bold">
              {clientOptions.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('fleet')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'fleet'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>سائقي وسيارات الخارج</span>
          {externalFleet.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-slate-200 text-slate-800 text-xs">
              {externalFleet.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('sql')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'sql'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Database className="w-4 h-4 text-emerald-600" />
          <span>كود SQL لـ Supabase</span>
        </button>
      </div>

      {/* TAB 1: BOOKINGS TABLE */}
      {activeTab === 'bookings' && (
        <div className="space-y-5">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 block">إجمالي الرحلات</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {stats.totalTrips} <span className="text-xs font-normal text-slate-500">رحلة</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 block">العربيات المشغلة</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {stats.totalVehiclesCount} <span className="text-xs font-normal text-slate-500">عربية</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-bold text-slate-500 block">إجمالي التشغيلة</span>
              <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                {formatNumber(stats.totalAmount)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <span className="text-[11px] font-bold text-emerald-600 block">العربون المحصل</span>
              <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-1">
                {formatNumber(stats.totalDeposit)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-rose-600 block">المتبقي للتحصيل</span>
              <div className="text-xl sm:text-2xl font-black text-rose-700 mt-1">
                {formatNumber(stats.totalRemaining)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>
          </div>

          {/* Filters & Actions Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="بحث بخط السير، العميل، السيارة أو السائق..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm bg-slate-50 focus:bg-white focus:outline-none"
              >
                <option value="all">جميع الحالات</option>
                <option value="confirmed">مؤكد</option>
                <option value="pending_deposit">ناقص (عربون جزئي)</option>
                <option value="completed">منتهي</option>
                <option value="cancelled">ملغي</option>
              </select>

              {/* Month Filter */}
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm bg-slate-50 focus:bg-white focus:outline-none"
              />
              {selectedMonth && (
                <button
                  onClick={() => setSelectedMonth('')}
                  className="text-xs text-rose-600 hover:underline"
                >
                  مسح الشهر
                </button>
              )}
            </div>

            {/* Print & Export Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => exportTripBookingsToExcel(filteredBookings)}
                className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="تصدير إلى ملف إكسل"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>إكسل</span>
              </button>

              <button
                onClick={() => printTripBookingsTable(filteredBookings)}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
                title="طباعة كشف الرحلات"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>طباعة الكشف</span>
              </button>
            </div>
          </div>

          {/* Bookings Table */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white border-b border-slate-800 text-[11px]">
                    <th className="py-3 px-3 text-center">م</th>
                    <th className="py-3 px-3">تاريخ الرحلة</th>
                    <th className="py-3 px-3">تاريخ الرجوع</th>
                    <th className="py-3 px-3 text-center">اليوم</th>
                    <th className="py-3 px-3 font-bold">خط السير / الوجهة</th>
                    <th className="py-3 px-3">العميل / الوسيط</th>
                    <th className="py-3 px-3 text-center">عدد العربيات</th>
                    <th className="py-3 px-3">السيارات والسائقين</th>
                    <th className="py-3 px-3 text-center">تشغيلة العربية</th>
                    <th className="py-3 px-3 text-center font-bold">إجمالي التشغيلة</th>
                    <th className="py-3 px-3 text-center text-emerald-400">العربون</th>
                    <th className="py-3 px-3 text-center text-rose-300">المتبقي</th>
                    <th className="py-3 px-3">مستلم العربون</th>
                    <th className="py-3 px-3 text-center">الحالة</th>
                    <th className="py-3 px-3">ملاحظات</th>
                    <th className="py-3 px-3 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="py-12 text-center text-slate-400 font-medium">
                        لا توجد رحلات مسجلة تطابق معايير البحث الحالية. اضغط "تسجيل حجز رحلة جديدة" للبدء.
                      </td>
                    </tr>
                  ) : (
                    filteredBookings.map((b, idx) => {
                      const isOvernight = b.tripEndDate && b.tripEndDate > b.tripStartDate;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3 text-center font-mono text-slate-500 font-bold">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-slate-900">
                            {formatDateDMY(b.tripStartDate)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                            {formatDateDMY(b.tripEndDate)}
                            {isOvernight && (
                              <span className="mr-1 text-[10px] px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-900 font-bold">
                                مبيت
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700">
                            {b.dayName || getArabicDayName(b.tripStartDate)}
                          </td>
                          <td className="py-3 px-3 font-black text-slate-900">
                            {b.route}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800">
                            {b.clientName || 'عميل نقدي'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-900 font-bold font-mono">
                              {b.vehiclesCount}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1 max-w-[280px]">
                              {b.assignedVehicles && b.assignedVehicles.length > 0 ? (
                                b.assignedVehicles.map((v, i) => (
                                  <span
                                    key={i}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      v.isExternal
                                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                        : 'bg-slate-100 text-slate-800 border border-slate-200'
                                    }`}
                                  >
                                    {v.vehicleName} {v.driverName ? `- ${v.driverName}` : ''}
                                  </span>
                                ))
                              ) : (
                                <span className="text-slate-400 text-[11px]">-</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-700">
                            {b.vehicleRate ? formatNumber(b.vehicleRate) : '-'}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-black text-slate-900">
                            {formatNumber(b.totalAmount)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700">
                            {formatNumber(b.depositAmount)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-black text-rose-700">
                            {formatNumber(b.remainingAmount)}
                          </td>
                          <td className="py-3 px-3 text-slate-700 font-medium">
                            {b.depositReceiver || '-'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {b.status === 'confirmed' ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200">
                                مؤكد
                              </span>
                            ) : b.status === 'pending_deposit' ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                                ناقص
                              </span>
                            ) : b.status === 'completed' ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-200">
                                منتهي
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-200">
                                ملغي
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-500 max-w-[200px] truncate" title={b.notes}>
                            {b.notes || '-'}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => handleEditBooking(b)}
                                title="تعديل"
                                className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteBooking(b.id)}
                                title="حذف"
                                className="p-1 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CALENDAR SCHEDULE MATRIX (Matching Pages 9-18 of the PDF) */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                  يبدأ من يوم:
                </label>
                <input
                  type="date"
                  value={calendarStartDate}
                  onChange={(e) => setCalendarStartDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-slate-50 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleShiftCalendar(-7)}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  title="أسبوع للخلف"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCalendarStartDate(getTodayISO())}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                >
                  اليوم
                </button>
                <button
                  onClick={() => handleShiftCalendar(7)}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                  title="أسبوع للأمام"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-700">المدة المعروضة:</label>
                <select
                  value={calendarDaysCount}
                  onChange={(e) => setCalendarDaysCount(parseInt(e.target.value, 10))}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-slate-50"
                >
                  <option value={10}>10 أيام</option>
                  <option value={15}>15 يوم</option>
                  <option value={30}>شهر كامل (30 يوم)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  printFleetSchedule(calendarDates, allFleetForSchedule, availabilityMatrix)
                }
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>طباعة جدول شغل العربيات</span>
              </button>
            </div>
          </div>

          {/* Fleet Availability Matrix Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto max-h-[70vh]">
              <table className="w-full text-right text-xs border-collapse">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-slate-900 text-white text-[11px]">
                    <th className="py-3 px-3 text-center border border-slate-800 w-24 sticky right-0 bg-slate-900 z-30">
                      التاريخ
                    </th>
                    <th className="py-3 px-3 text-center border border-slate-800 w-20">
                      اليوم
                    </th>
                    {allFleetForSchedule.map((veh) => (
                      <th
                        key={veh.id}
                        className="py-3 px-2 text-center border border-slate-800 min-w-[120px]"
                      >
                        <div className="font-bold">{veh.name}</div>
                        {veh.driverName && (
                          <div className="text-[10px] text-amber-300 font-normal">
                            {veh.driverName} {veh.isExternal ? '(خارجي)' : ''}
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {calendarDates.map((dateStr) => {
                    const dayName = getArabicDayName(dateStr);
                    const isFriday = dayName === 'الجمعة';
                    const isThursday = dayName === 'الخميس';
                    const isToday = dateStr === getTodayISO();

                    return (
                      <tr
                        key={dateStr}
                        className={`${
                          isToday
                            ? 'bg-amber-50/70 font-semibold'
                            : isFriday
                            ? 'bg-slate-50/90'
                            : 'hover:bg-slate-50/50'
                        } transition-colors`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900 border border-slate-200 sticky right-0 bg-white shadow-xs z-10 whitespace-nowrap">
                          {formatDateDMY(dateStr)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-center font-bold border border-slate-200 ${
                            isFriday ? 'text-amber-700' : 'text-slate-700'
                          }`}
                        >
                          {dayName}
                        </td>
                        {allFleetForSchedule.map((veh) => {
                          const status = availabilityMatrix[dateStr]?.[veh.name];
                          const isBooked = Boolean(status?.isBooked);

                          return (
                            <td
                              key={`${dateStr}_${veh.id}`}
                              className="py-2 px-2 text-center border border-slate-200 text-xs"
                            >
                              {isBooked ? (
                                <button
                                  type="button"
                                  onClick={() => status?.booking && handleEditBooking(status.booking)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-900 font-bold border border-rose-300 transition text-[11px] block truncate shadow-2xs"
                                  title={`محجوزة لـ: ${status?.route || ''} (اضغط للتعديل)`}
                                >
                                  {status?.route || 'محجوزة'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddModal(dateStr)}
                                  className="w-full px-2 py-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 border border-transparent hover:border-emerald-200 font-semibold transition text-[11px] block"
                                  title={`العربية فاضية يوم ${dayName} ${formatDateDMY(dateStr)} - اضغط للحجز`}
                                >
                                  فاضية
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CLIENT / BROKER STATEMENTS (Matching Pages 24-29 of the PDF) */}
      {activeTab === 'clients' && (
        <div className="space-y-5">
          {/* Client Selector & Print */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                اختر العميل أو الوسيط:
              </label>
              <select
                value={selectedClient}
                onChange={(e) => setSelectedClient(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 min-w-[200px]"
              >
                {clientOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {currentClientStatement && (
              <button
                onClick={() => printClientStatement(currentClientStatement)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>طباعة كشف حساب: {selectedClient}</span>
              </button>
            )}
          </div>

          {currentClientStatement ? (
            <div className="space-y-5">
              {/* Client Ledger Table */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                  <div className="font-black text-sm">
                    كشف حساب رحلات: <span className="text-amber-400">{selectedClient}</span>
                  </div>
                  <div className="text-xs text-slate-300">
                    عدد الرحلات: {currentClientStatement.totalTripsCount}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 border-b border-slate-200 text-[11px] font-bold">
                        <th className="py-3 px-3 text-center w-12">م</th>
                        <th className="py-3 px-3">التاريخ</th>
                        <th className="py-3 px-3 text-center">اليوم</th>
                        <th className="py-3 px-3">العربية والسائق</th>
                        <th className="py-3 px-3 font-bold">الوجهة</th>
                        <th className="py-3 px-3 text-center font-bold">التشغيلة</th>
                        <th className="py-3 px-3 text-center text-slate-600">عهدة السواق</th>
                        <th className="py-3 px-3 text-center font-bold text-slate-900">باقي التشغيلة</th>
                        <th className="py-3 px-3 text-center">الحالة</th>
                        <th className="py-3 px-3">ملاحظات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentClientStatement.items.map((item) => (
                        <tr key={item.index} className="hover:bg-slate-50 transition">
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-500">
                            {item.index}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-slate-900">
                            {formatDateDMY(item.date)}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700">
                            {item.dayName}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-800">
                            {item.vehicleName} {item.driverName ? `- ${item.driverName}` : ''}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-900">
                            {item.route}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-900">
                            {formatNumber(item.operationAmount)} ج.م
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-slate-600">
                            {formatNumber(item.driverAdvance)} ج.م
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-black text-slate-900">
                            {formatNumber(item.remainingOperation)} ج.م
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={() => handleToggleClientSettlement(item.bookingId, item.status)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                                item.status === 'received'
                                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200'
                                  : 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                              }`}
                              title="اضغط لتبديل حالة السداد"
                            >
                              {item.status === 'received' ? 'تم الاستلام' : 'لم يستلم'}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-slate-500 max-w-[200px] truncate">
                            {item.notes || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold border-t border-slate-200 text-xs">
                        <td colSpan={5} className="py-3 px-3 text-center font-bold">
                          الإجمالي
                        </td>
                        <td className="py-3 px-3 text-center font-black">
                          {formatNumber(currentClientStatement.totalOperationAmount)} ج.م
                        </td>
                        <td className="py-3 px-3 text-center font-black">
                          {formatNumber(currentClientStatement.totalDriverAdvance)} ج.م
                        </td>
                        <td className="py-3 px-3 text-center font-black">
                          {formatNumber(
                            currentClientStatement.totalOperationAmount - currentClientStatement.totalDriverAdvance
                          )}{' '}
                          ج.م
                        </td>
                        <td colSpan={2}></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* The Exact Final Settlement Card from Page 26 of the PDF */}
              <div className="max-w-md mr-auto bg-white border-2 border-slate-900 rounded-2xl shadow-md overflow-hidden">
                <div className="bg-slate-900 text-white py-2.5 px-4 text-center font-black text-sm">
                  الحساب النهائي ({selectedClient})
                </div>
                <div className="p-4 space-y-3 text-xs sm:text-sm">
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="font-bold text-slate-700">التشغيلة كلها</span>
                    <span className="font-black text-slate-900">
                      {formatNumber(currentClientStatement.totalOperationAmount)} ج.م
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-100 text-slate-600">
                    <span className="font-bold">عهدة السواق (-)</span>
                    <span className="font-black">
                      - {formatNumber(currentClientStatement.totalDriverAdvance)} ج.م
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-100 text-emerald-700">
                    <span className="font-bold">المستلم منه (-)</span>
                    <span className="font-black">
                      - {formatNumber(currentClientStatement.totalReceived)} ج.م
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 bg-amber-100/90 rounded-xl text-slate-950 font-black text-sm sm:text-base border border-amber-300">
                    <span>المتبقي لينا عنده (=)</span>
                    <span>{formatNumber(currentClientStatement.netRemainingBalance)} ج.م</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
              يرجى اختيار عميل من القائمة أو تسجيل رحلات بأسماء عملاء لعرض كشف الحساب
            </div>
          )}
        </div>
      )}

      {/* TAB 4: EXTERNAL TRIP FLEET */}
      {activeTab === 'fleet' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                سائقي وسيارات الرحلات الخارجية
              </h2>
              <p className="text-xs text-slate-500">
                إضافة سيارات وسائقين من خارج الشركة للعمل في مشاوير السياحة والرحلات الخاصة دون خلطهم بالجامعات
              </p>
            </div>
            <button
              onClick={() => handleOpenAddModal()}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة سائق خارجي</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {externalFleet.length === 0 ? (
              <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-400">
                لم يتم تسجيل أي سيارات خارجية بعد. يمكنك إضافة سائق خارجي بسهولة من خلال نافذة حجز الرحلة أو هذا الزر.
              </div>
            ) : (
              externalFleet.map((ext) => (
                <div
                  key={ext.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 relative hover:border-slate-400 transition"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                        سائق خارجي للرحلات
                      </span>
                      <h3 className="text-base font-black text-slate-900 mt-1">
                        {ext.driverName}
                      </h3>
                      {ext.driverPhone && (
                        <p className="text-xs font-mono text-slate-600 dir-ltr text-right">
                          {ext.driverPhone}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteExternalFleet(ext.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{ext.vehicleName}</span>
                    <span className="font-mono text-slate-500">{ext.plateNumber || 'بدون لوحة'}</span>
                  </div>

                  {ext.notes && (
                    <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-lg">
                      {ext.notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: SUPABASE SQL QUERY (Safe, Non-Destructive) */}
      {activeTab === 'sql' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Database className="w-5 h-5 text-emerald-600" />
                  <span>استعلام SQL مخصص لقسم حجز الرحلات (Supabase Migration)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  هذا الاستعلام آمن تماماً وينشئ جداول قسم الرحلات فقط دون المساس بأي بيانات موجودة مسبقاً
                </p>
              </div>

              <button
                onClick={handleCopySql}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-xs transition cursor-pointer"
              >
                {isSqlCopied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>تم النسخ بنجاح!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-amber-400" />
                    <span>نسخ كود SQL بالكامل</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-1">
              <p className="font-bold">تعليمات سريعة لتشغيل الكود في Supabase:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-[11px]">
                <li>اضغط على زر <strong>"نسخ كود SQL بالكامل"</strong> بالأعلى.</li>
                <li>افتح لوحة تحكم مشروعك في <strong>Supabase</strong> ثم انتقل إلى قسم <strong>SQL Editor</strong>.</li>
                <li>ألصق الكود واضغط <strong>Run</strong>.</li>
                <li>النظام يعمل حالياً بكل كفاءة محلياً (Offline) وسيقوم بالمزامنة تلقائياً بمجرد تشغيل الكود في Supabase.</li>
              </ol>
            </div>

            <pre className="p-4 bg-slate-950 text-emerald-300 font-mono text-xs rounded-xl overflow-x-auto max-h-[450px] leading-relaxed border border-slate-800" dir="ltr">
              {SUPABASE_TRIP_BOOKINGS_SQL}
            </pre>
          </div>
        </div>
      )}

      {/* Booking Modal */}
      <TripBookingModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveBooking}
        initialBooking={editingBooking}
        drivers={companyDrivers}
        vehicles={companyVehicles}
        externalFleet={externalFleet}
        onAddExternalFleet={handleAddExternalFleet}
        initialDate={bookingInitialDate}
      />
    </div>
  );
}
