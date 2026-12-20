import { usePager } from '../services/usePager';
import Pager from './Pager';
import { confirmDialog } from '../services/dialog';
import React, { useState, useEffect, useMemo } from 'react';
import { toNumber } from '../utils/numbers';
import { toLocalDateString } from '../utils/dates';
import {
  TripBooking,
  ExternalTripFleet,
  ClientStatementSummary,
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
  isDateWithinTrip,
  getArabicDayName,
  exportTripBookingsToExcel,
} from '../services/tripBookingService';
import {
  printTripBookingsTable,
  printClientStatement,
  printFleetSchedule,
} from '../utils/printTripBookings';
import TripBookingModal from './TripBookingModal';
import { formatNumber } from '../utils/arabic';
import {
  Car,
  Calendar,
  Search,
  Plus,
  Printer,
  Download,
  Trash2,
  Edit2,
  FileSpreadsheet,
  Users,
} from 'lucide-react';
import { notifyError, arabicSaveError } from '../services/notify';

export default function TripBookingView() {
  const [activeTab, setActiveTab] = useState<'bookings' | 'calendar' | 'clients' | 'fleet'>('bookings');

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

  // Calendar Schedule State - Default to full current month
  const getCurrentMonthStr = () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  };

  const getMonthDateRange = (monthStr: string) => {
    const [yStr, mStr] = monthStr.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const lastDay = new Date(year, month, 0).getDate();
    return {
      start: `${year}-${String(month).padStart(2, '0')}-01`,
      end: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  };

  const currentMonthStr = getCurrentMonthStr();
  const initialMonthRange = getMonthDateRange(currentMonthStr);
  const [scheduleMonth, setScheduleMonth] = useState<string>(currentMonthStr);
  const [scheduleStartDate, setScheduleStartDate] = useState<string>(initialMonthRange.start);
  const [scheduleEndDate, setScheduleEndDate] = useState<string>(initialMonthRange.end);
  const [scheduleVehicleFilter, setScheduleVehicleFilter] = useState<string>('all');

  // Client Statements State
  const [selectedClient, setSelectedClient] = useState<string>('');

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
      notifyError('تعذر تحميل حجوزات الرحلات');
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
        const inVehicles = b.assignedVehicles.some(
          (v) => v.vehicleName.toLowerCase().includes(term) || v.driverName.toLowerCase().includes(term)
        );
        return inRoute || inClient || inVehicles;
      }
      return true;
    });
  }, [bookings, statusFilter, selectedMonth, searchTerm]);
  const bookingPager = usePager(filteredBookings);

  // Statistics
  const stats = useMemo(() => {
    const activeBookings = filteredBookings.filter((b) => b.status !== 'cancelled');
    const totalTrips = activeBookings.length;
    const totalVehiclesCount = activeBookings.reduce((sum, b) => sum + (b.vehiclesCount || 1), 0);
    const totalAmount = activeBookings.reduce((sum, b) => sum + toNumber(b.totalAmount), 0);
    const totalDeposit = activeBookings.reduce((sum, b) => sum + toNumber(b.depositAmount), 0);
    const totalRemaining = activeBookings.reduce((sum, b) => sum + Math.max(0, toNumber(b.totalAmount) - toNumber(b.depositAmount)), 0);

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

  // Calendar dates based on scheduleStartDate and scheduleEndDate
  const calendarDates = useMemo(() => {
    if (!scheduleStartDate || !scheduleEndDate || scheduleStartDate > scheduleEndDate) {
      return [];
    }
    const dates: string[] = [];
    const [sy, sm, sd] = scheduleStartDate.split('-').map(Number);
    const [ey, em, ed] = scheduleEndDate.split('-').map(Number);
    const current = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);

    while (current <= end) {
      const yStr = current.getFullYear();
      const mStr = String(current.getMonth() + 1).padStart(2, '0');
      const dStr = String(current.getDate()).padStart(2, '0');
      dates.push(`${yStr}-${mStr}-${dStr}`);
      current.setDate(current.getDate() + 1);
    }
    return dates;
  }, [scheduleStartDate, scheduleEndDate]);

  // Filtered fleet for schedule
  const displayedFleetForSchedule = useMemo(() => {
    if (scheduleVehicleFilter === 'all') return allFleetForSchedule;
    return allFleetForSchedule.filter(
      (v) => v.id === scheduleVehicleFilter || v.name === scheduleVehicleFilter
    );
  }, [allFleetForSchedule, scheduleVehicleFilter]);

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
    if (await confirmDialog({ title: 'حذف الحجز', message: 'هيتحذف الحجز ده.', confirmText: 'حذف' })) {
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
    if (await confirmDialog({ title: 'حذف سائق خارجي', message: 'هيتحذف من أسطول الرحلات.', confirmText: 'حذف' })) {
      await deleteExternalTripFleet(id);
      await loadAllData();
    }
  };

  const handleScheduleMonthChange = (monthStr: string) => {
    setScheduleMonth(monthStr);
    if (monthStr) {
      const range = getMonthDateRange(monthStr);
      setScheduleStartDate(range.start);
      setScheduleEndDate(range.end);
    }
  };

  const handleResetToCurrentMonth = () => {
    const currentM = getCurrentMonthStr();
    setScheduleMonth(currentM);
    const range = getMonthDateRange(currentM);
    setScheduleStartDate(range.start);
    setScheduleEndDate(range.end);
  };

  return (
    <div className="trip-bookings max-w-7xl mx-auto py-4 sm:py-6 space-y-4 sm:space-y-6" dir="rtl">
      {/* Top Header */}
      <div className="bg-white border border-line rounded-xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink sm:text-2xl">
              حجز الرحلات
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => handleOpenAddModal()}
            className="flex-1 sm:flex-none px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-card transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>حجز رحلة جديدة</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
        <button
          onClick={() => setActiveTab('bookings')}
          className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'bookings'
              ? 'bg-brand-800 text-white shadow-card'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-line'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>حجوزات الرحلات</span>
        </button>

        <button
          onClick={() => setActiveTab('calendar')}
          className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'calendar'
              ? 'bg-brand-800 text-white shadow-card'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-line'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>جدول شغل العربيات</span>
        </button>

        <button
          onClick={() => setActiveTab('clients')}
          className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'clients'
              ? 'bg-brand-800 text-white shadow-card'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-line'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>كشف حساب العملاء</span>
          {clientOptions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-brand-800 text-white text-xs font-bold">
              {clientOptions.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('fleet')}
          className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
            activeTab === 'fleet'
              ? 'bg-brand-800 text-white shadow-card'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-line'
          }`}
        >
          <Car className="w-4 h-4" />
          <span>سائقي وسيارات الخارج</span>
          {externalFleet.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-slate-200 text-slate-800 text-xs">
              {externalFleet.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: BOOKINGS TABLE */}
      {activeTab === 'bookings' && (
        <div className="space-y-5">
          {/* Filters & Actions Bar */}
          <div className="trip-filter-bar bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Search */}
              <div className="relative min-w-0 flex-1 basis-full sm:basis-auto">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input placeholder="بحث..."
                  type="text"
                  value={searchTerm} aria-label="بحث"
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-3 pr-9 py-2 border border-line rounded-xl text-xs sm:text-sm bg-canvas focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                aria-label="الحالة"
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none px-3 py-2 border border-line rounded-xl text-xs sm:text-sm bg-canvas focus:bg-white focus:outline-none"
              >
                <option value="all">جميع الحالات</option>
                <option value="confirmed">مؤكد</option>
                <option value="pending_deposit">ناقص</option>
                <option value="completed">منتهي</option>
                <option value="cancelled">ملغي</option>
              </select>

              {/* Month Filter */}
              <input
                type="month"
                value={selectedMonth}
                aria-label="الشهر"
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none px-3 py-2 border border-line rounded-xl text-xs sm:text-sm bg-canvas focus:bg-white focus:outline-none"
              />
              {selectedMonth && (
                <button
                  onClick={() => setSelectedMonth('')}
                  className="text-xs text-slate-600 hover:underline"
                >
                  مسح الشهر
                </button>
              )}
            </div>

            {/* Print & Export Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  void exportTripBookingsToExcel(filteredBookings).catch(() =>
                    notifyError('مش عارف أنزّل ملف الإكسل. حاول تاني.')
                  )
                }
                className="download-action flex-1 sm:flex-none justify-center px-3 py-2 hover:bg-slate-100 text-slate-800 border border-line rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="إكسل"
              >
                <Download className="w-3.5 h-3.5 text-slate-800" />
                <span>إكسل</span>
              </button>

              <button
                onClick={() => printTripBookingsTable(filteredBookings)}
                className="flex-1 sm:flex-none justify-center px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-card cursor-pointer"
                title="طباعة"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة الكشف</span>
              </button>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="min-w-0 bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block">إجمالي الرحلات</span>
              <div className="break-words tabular-nums text-lg sm:text-2xl font-bold text-ink mt-1">
                {stats.totalTrips} <span className="text-xs font-normal text-slate-500">رحلة</span>
              </div>
            </div>


            <div className="min-w-0 bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block">إجمالي التشغيلة</span>
              <div className="break-words tabular-nums text-lg sm:text-2xl font-bold text-ink mt-1">
                {formatNumber(stats.totalAmount)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>

            <div className="min-w-0 bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block">العربون المحصل</span>
              <div className="break-words tabular-nums text-lg sm:text-2xl font-bold text-ink mt-1">
                {formatNumber(stats.totalDeposit)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>

            <div className="min-w-0 bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block">المتبقي للتحصيل</span>
              <div className="break-words tabular-nums text-lg sm:text-2xl font-bold text-ink mt-1">
                {formatNumber(stats.totalRemaining)} <span className="text-xs font-normal text-slate-500">ج.م</span>
              </div>
            </div>
          </div>

          {/* Bookings Table */}
          <div className="bg-white border border-line rounded-xl shadow-card overflow-hidden">
            <div className="hidden sm:block max-w-full overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-brand-800 text-white border-b border-slate-800 text-[11px]">
                    <th className="py-3 px-3 text-center">م</th>
                    <th className="py-3 px-3">تاريخ الرحلة</th>
                    <th className="py-3 px-3">تاريخ الرجوع</th>
                    <th className="py-3 px-3 font-bold">خط السير / الوجهة</th>
                    <th className="py-3 px-3">العميل / الوسيط</th>
                    <th className="py-3 px-3">السيارات والسائقين</th>
                    <th className="py-3 px-3 text-center font-bold">إجمالي التشغيلة</th>
                    <th className="py-3 px-3 text-center text-white">العربون</th>
                    <th className="py-3 px-3 text-center text-white">المتبقي</th>
                    <th className="py-3 px-3 text-center text-white">الحالة</th>
                    <th className="py-3 px-3 text-center text-white">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-slate-400 font-medium">
                        لا توجد رحلات
                      </td>
                    </tr>
                  ) : (
                    bookingPager.items.map((b, idx) => {
                      const isOvernight = b.tripEndDate && b.tripEndDate > b.tripStartDate;
                      return (
                        <tr key={b.id} className="hover:bg-canvas/80 transition-colors">
                          <td className="py-3 px-3 text-center font-mono text-slate-500 font-bold">
                            {bookingPager.offset + idx + 1}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-ink">
                            {formatDateDMY(b.tripStartDate)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                            {formatDateDMY(b.tripEndDate)}
                            {isOvernight && (
                              <span className="mr-1 text-[11px] px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-900 font-bold">
                                مبيت
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-bold text-ink">
                            {b.route}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800">
                            {b.clientName || '-'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1 max-w-[280px]">
                              {b.assignedVehicles?.some((v) => v.vehicleName || v.driverName) ? (
                                b.assignedVehicles.filter((v) => v.vehicleName || v.driverName).map((v, i) => (
                                  <span
                                    key={i}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                      v.isExternal
                                        ? 'bg-amber-100 text-amber-900 border border-slate-300'
                                        : 'bg-slate-100 text-slate-800 border border-line'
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
                          <td className="py-3 px-3 text-center font-mono font-bold text-ink">
                            {formatNumber(b.totalAmount)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-800">
                            {formatNumber(b.depositAmount)}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-800">
                            {formatNumber(b.remainingAmount)}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {b.status === 'confirmed' ? (
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-line">
                                مؤكد
                              </span>
                            ) : b.status === 'pending_deposit' ? (
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                                ناقص
                              </span>
                            ) : b.status === 'completed' ? (
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-ink border border-line">
                                منتهي
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-line">
                                ملغي
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => handleEditBooking(b)}
                                title="تعديل"
                                className="p-1 rounded-xl text-slate-600 hover:text-ink hover:bg-slate-100 transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteBooking(b.id)}
                                title="حذف"
                                className="p-1 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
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

            {/* Mobile: the same booking as a card, nothing needs sideways scrolling */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredBookings.length === 0 ? (
                <div className="py-10 text-center text-slate-400 font-medium text-xs">
                  لا توجد رحلات
                </div>
              ) : (
                bookingPager.items.map((b) => {
                  const isOvernight = b.tripEndDate && b.tripEndDate > b.tripStartDate;
                  return (
                    <div key={b.id} className="py-3 px-2 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words font-bold text-ink text-xs">{b.route}</span>
                        {b.status === 'confirmed' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-line shrink-0">مؤكد</span>
                        ) : b.status === 'pending_deposit' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200 shrink-0">ناقص</span>
                        ) : b.status === 'completed' ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-ink border border-line shrink-0">منتهي</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-line shrink-0">ملغي</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 font-mono">
                        {formatDateDMY(b.tripStartDate)} ← {formatDateDMY(b.tripEndDate)}
                        {isOvernight && (
                          <span className="mr-1 px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-900 font-bold">مبيت</span>
                        )}
                        <span className="text-slate-500"> · {b.dayName || getArabicDayName(b.tripStartDate)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        العميل / الوسيط:{' '}
                        <span className="text-slate-800 font-semibold">{b.clientName || '-'}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {b.assignedVehicles?.some((v) => v.vehicleName || v.driverName) ? (
                          b.assignedVehicles.filter((v) => v.vehicleName || v.driverName).map((v, i) => (
                            <span
                              key={i}
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                v.isExternal
                                  ? 'bg-amber-100 text-amber-900 border border-slate-300'
                                  : 'bg-slate-100 text-slate-800 border border-line'
                              }`}
                            >
                              {v.vehicleName} {v.driverName ? `- ${v.driverName}` : ''}
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-400 text-[11px]">-</span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">إجمالي التشغيلة</span>
                          <span className="font-mono font-bold text-ink">{formatNumber(b.totalAmount)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">العربون</span>
                          <span className="font-mono text-slate-800">{formatNumber(b.depositAmount)}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">المتبقي</span>
                          <span className="font-mono font-bold text-ink">{formatNumber(b.remainingAmount)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          onClick={() => handleEditBooking(b)}
                          className="px-2 py-1 rounded-xl text-[11px] font-semibold text-slate-600 bg-canvas transition"
                        >
                          تعديل
                        </button>
                        <button
                          onClick={() => handleDeleteBooking(b.id)}
                          className="px-2 py-1 rounded-xl text-[11px] font-semibold text-slate-600 bg-canvas transition"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <Pager pager={bookingPager} />
          </div>
        </div>
      )}

      {/* TAB 2: CALENDAR SCHEDULE MATRIX */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          <div className="trip-filter-bar bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-3">
              {/* Month Filter - Defaults to Current Month */}
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                  الشهر:
                </label>
                <input
                  type="month"
                  value={scheduleMonth}
                  onChange={(e) => handleScheduleMonthChange(e.target.value)}
                  className="min-w-0 flex-1 sm:flex-none px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-canvas focus:bg-white focus:outline-none"
                />
              </div>

              {/* Reset to Current Month */}
              <button
                type="button"
                onClick={handleResetToCurrentMonth}
                className="px-3 py-1.5 text-xs font-bold rounded-xl border border-line hover:bg-slate-100 text-slate-700 transition cursor-pointer"
              >
                الشهر الحالي
              </button>

              {/* Custom Date Range */}
              <div className="flex min-w-0 flex-1 basis-full items-center gap-1.5 sm:basis-auto">
                <span className="text-xs text-slate-500 font-bold">من:</span>
                <input
                  type="date"
                  value={scheduleStartDate}
                  onChange={(e) => {
                    setScheduleStartDate(e.target.value);
                    setScheduleMonth('');
                  }}
                  className="min-w-0 flex-1 sm:flex-none px-2 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-canvas focus:bg-white"
                />
                <span className="text-xs text-slate-500 font-bold">إلى:</span>
                <input
                  type="date"
                  value={scheduleEndDate}
                  onChange={(e) => {
                    setScheduleEndDate(e.target.value);
                    setScheduleMonth('');
                  }}
                  className="min-w-0 flex-1 sm:flex-none px-2 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-canvas focus:bg-white"
                />
              </div>

              {/* Vehicle Filter */}
              <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
                <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                  السيارة:
                </label>
                <select
                  value={scheduleVehicleFilter}
                  onChange={(e) => setScheduleVehicleFilter(e.target.value)}
                  className="min-w-0 flex-1 sm:flex-none px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-canvas focus:bg-white focus:outline-none"
                >
                  <option value="all">جميع السيارات ({allFleetForSchedule.length})</option>
                  {allFleetForSchedule.map((veh) => (
                    <option key={veh.id} value={veh.id}>
                      {veh.name} {veh.driverName ? `(${veh.driverName})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  printFleetSchedule(calendarDates, displayedFleetForSchedule, availabilityMatrix)
                }
                className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-card cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة جدول شغل العربيات</span>
              </button>
            </div>
          </div>

          {/* Fleet Availability Matrix Grid */}
          <div className="bg-white border border-line rounded-xl shadow-card overflow-hidden">
            <div className="max-w-full overflow-x-auto max-h-[70vh]">
              <table className="w-full text-right text-xs border-collapse">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-brand-800 text-white text-[11px]">
                    <th className="py-3 px-3 text-center border border-slate-800 w-24 sticky right-0 bg-brand-800 z-30">
                      التاريخ
                    </th>
                    <th className="py-3 px-3 text-center border border-slate-800 w-20">
                      اليوم
                    </th>
                    {displayedFleetForSchedule.map((veh) => (
                      <th
                        key={veh.id}
                        className="py-3 px-2 text-center border border-slate-800 min-w-[120px]"
                      >
                        <div className="font-bold">{veh.name}</div>
                        {veh.driverName && (
                          <div className="text-[11px] text-brand-100 font-normal">
                            {veh.driverName} {veh.isExternal ? '(خارجي)' : ''}
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {calendarDates.length === 0 ? (
                    <tr>
                      <td colSpan={displayedFleetForSchedule.length + 2} className="py-8 text-center text-slate-400 font-bold">
                        لا توجد بيانات
                      </td>
                    </tr>
                  ) : (
                    calendarDates.map((dateStr) => {
                      const dayName = getArabicDayName(dateStr);
                      const isFriday = dayName === 'الجمعة';
                      const isToday = dateStr === toLocalDateString();

                      return (
                        <tr
                          key={dateStr}
                          className={`${
                            isToday
                              ? 'bg-amber-50/70 font-semibold'
                              : isFriday
                              ? 'bg-canvas/90'
                              : 'hover:bg-canvas/50'
                          } transition-colors`}
                        >
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-ink border border-line sticky right-0 bg-white shadow-card z-10 whitespace-nowrap">
                            {formatDateDMY(dateStr)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-center font-bold border border-line ${
                              isFriday ? 'text-slate-700' : 'text-slate-700'
                            }`}
                          >
                            {dayName}
                          </td>
                          {displayedFleetForSchedule.map((veh) => {
                            const status = availabilityMatrix[dateStr]?.[veh.name];
                            const isBooked = Boolean(status?.isBooked);

                            return (
                              <td
                                key={`${dateStr}_${veh.id}`}
                                className="py-2 px-2 text-center border border-line text-xs"
                              >
                                {isBooked ? (
                                  <button
                                    type="button"
                                    onClick={() => status?.booking && handleEditBooking(status.booking)}
                                    className="w-full px-2 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-100 text-rose-900 font-bold border border-slate-300 transition text-[11px] block truncate shadow-card cursor-pointer"
                                  >
                                    {status?.route || 'محجوزة'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAddModal(dateStr)}
                                    className="w-full px-2 py-1.5 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 border border-transparent hover:border-line font-semibold transition text-[11px] block cursor-pointer"
                                  >
                                    فاضية
                                  </button>
                                )}
                              </td>
                            );
                          })}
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

      {/* TAB 3: CLIENT / BROKER STATEMENTS (Matching Pages 24-29 of the PDF) */}
      {activeTab === 'clients' && (
        <div className="space-y-5">
          {/* Client Selector & Print */}
          <div className="bg-white border border-line rounded-xl p-4 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                العميل:
              </label>
              <select
                value={selectedClient}
                onChange={(e) => setSelectedClient(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 sm:min-w-[200px]"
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
                className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-card cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة</span>
              </button>
            )}
          </div>

          {currentClientStatement ? (
            <div className="space-y-5">
              {/* Client Ledger Table */}
              <div className="bg-white border border-line rounded-xl shadow-card overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 bg-brand-800 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm">
                    كشف حساب رحلات: <span className="text-white">{selectedClient}</span>
                  </div>
                  <div className="text-xs text-slate-300">
                    عدد الرحلات: {currentClientStatement.totalTripsCount}
                  </div>
                </div>

                <div className="max-w-full overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-brand-800 text-white border-b border-brand-800 text-[11px] font-bold">
                        <th className="py-3 px-3 text-center w-12">م</th>
                        <th className="py-3 px-3">التاريخ</th>
                        <th className="py-3 px-3 text-center">اليوم</th>
                        <th className="py-3 px-3">العربية والسائق</th>
                        <th className="py-3 px-3 font-bold">الوجهة</th>
                        <th className="py-3 px-3 text-center font-bold">التشغيلة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {currentClientStatement.items.map((item) => (
                        <tr key={item.index} className="hover:bg-canvas transition">
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-500">
                            {item.index}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-bold text-ink">
                            {formatDateDMY(item.date)}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700">
                            {item.dayName}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-800">
                            {item.vehicleName} {item.driverName ? `- ${item.driverName}` : ''}
                          </td>
                          <td className="py-3 px-3 font-bold text-ink">
                            {item.route}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-ink">
                            {formatNumber(item.operationAmount)} ج.م
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 font-bold border-t border-line text-xs">
                        <td colSpan={5} className="py-3 px-3 text-center font-bold">
                          الإجمالي
                        </td>
                        <td className="py-3 px-3 text-center font-bold">
                          {formatNumber(currentClientStatement.totalOperationAmount)} ج.م
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* The Exact Final Settlement Card from Page 26 of the PDF */}
              <div className="max-w-md mr-auto bg-white border-2 border-brand-700 rounded-xl shadow-card overflow-hidden">
                <div className="bg-brand-800 text-white py-2.5 px-4 text-center font-bold text-sm">
                  الحساب النهائي ({selectedClient})
                </div>
                <div className="p-4 space-y-3 text-xs sm:text-sm">
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="font-bold text-slate-700">إجمالي التشغيلة</span>
                    <span className="font-bold text-ink">
                      {formatNumber(currentClientStatement.totalOperationAmount)} ج.م
                    </span>
                  </div>


                  <div className="flex items-center justify-between py-1 border-b border-slate-100 text-slate-800">
                    <span className="font-bold">العربون (-)</span>
                    <span className="font-bold">
                      - {formatNumber(currentClientStatement.totalDepositAmount)} ج.م
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 bg-slate-100/90 rounded-xl text-ink font-bold text-sm sm:text-base border border-slate-300">
                    <span>المتبقي</span>
                    <span>{formatNumber(currentClientStatement.netRemainingBalance)} ج.م</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-line rounded-xl p-12 text-center text-slate-400">
              اختر عميل
            </div>
          )}
        </div>
      )}

      {/* TAB 4: EXTERNAL TRIP FLEET */}
      {activeTab === 'fleet' && (
        <div className="space-y-4">
          <div className="bg-white border border-line rounded-xl p-4 shadow-card flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">
              سائقين خارجيين
            </h2>
            <button
              onClick={() => handleOpenAddModal()}
              className="px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-card transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة سائق خارجي</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {externalFleet.length === 0 ? (
              <div className="col-span-full bg-white border border-line rounded-xl p-8 text-center text-slate-400 font-medium">
                لا توجد سيارات خارجية
              </div>
            ) : (
              externalFleet.map((ext) => (
                <div
                  key={ext.id}
                  className="min-w-0 bg-white border border-line rounded-xl p-4 shadow-card space-y-2 relative hover:border-slate-400 transition"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="break-words text-base font-bold text-ink">
                        {ext.driverName}
                      </h3>
                    </div>
                    <button
                      onClick={() => handleDeleteExternalFleet(ext.id)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{ext.vehicleName}</span>
                  </div>
                </div>
              ))
            )}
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
