import { usePager } from '../services/usePager';
import { LoadingState } from './ui/primitives';
import Pager from './Pager';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  HotelWorkRecord,
  HotelFuelRecord,
  HotelVehicleExpenseRecord,
  HotelDriverAdvance,
  Vehicle,
} from '../types';
import {
  getHotelWorkRecords,
  createHotelWorkRecord,
  updateHotelWorkRecord,
  deleteHotelWorkRecord,
  getHotelFuelRecords,
  createHotelFuelRecord,
  updateHotelFuelRecord,
  deleteHotelFuelRecord,
  getHotelVehicleExpenses,
  createHotelVehicleExpense,
  updateHotelVehicleExpense,
  deleteHotelVehicleExpense,
  getHotelDriverAdvances,
  createHotelDriverAdvance,
  updateHotelDriverAdvance,
  deleteHotelDriverAdvance,
  getVehicles,
  restoreRowById,
} from '../services/database';
import { getSystemPricing } from '../services/systemPricing';
import { allocateHotelAdvances } from '../utils/hotelAdvances';
import {
  formatCurrency,
  formatArabicDate,
  formatNumber,
  getTodayString,
  getArabicDayName,
  ARABIC_MONTH_NAMES,
  getMonthDateRange,
} from '../utils/arabic';
import { exportElementToPdf } from '../utils/pdfExport';
import { printOfficialReport } from '../utils/printReport';
import { notifyError, notifyInfo, notifyUndo, arabicSaveError } from '../services/notify';
import { confirmDialog } from '../services/dialog';
import ConfirmModal from './ConfirmModal';
import { X, Printer, RotateCcw, Plus } from 'lucide-react';

export default function HotelsView() {
  const [workRecords, setWorkRecords] = useState<HotelWorkRecord[]>([]);
  const [fuelRecords, setFuelRecords] = useState<HotelFuelRecord[]>([]);
  const [advances, setAdvances] = useState<HotelDriverAdvance[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleExpenses, setVehicleExpenses] = useState<HotelVehicleExpenseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingFuelPdf, setIsExportingFuelPdf] = useState(false);
  const [isExportingVehiclePdf, setIsExportingVehiclePdf] = useState(false);
  const [isExportingAdvancesPdf, setIsExportingAdvancesPdf] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const fuelReportRef = useRef<HTMLDivElement>(null);

  // View Mode: Active Tab ('work' | 'advances' | 'vehicle_expenses' | 'fuel')
  const [activeMainTab, setActiveMainTab] = useState<'work' | 'advances' | 'vehicle_expenses' | 'fuel'>('work');
  const [showFuelSection, setShowFuelSection] = useState(false);

  // Active Hotel (defaults to Porto Ghalib as requested)
  const [selectedHotel, setSelectedHotel] = useState<string>('بورتو غالب');
  const [searchWorker, setSearchWorker] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid' | 'vacation'>('all');

  // Active hotel name helper
  const activeHotelName = useMemo(() => {
    return selectedHotel !== 'all' ? selectedHotel : 'بورتو غالب';
  }, [selectedHotel]);

  // -------------------------------------------------------------------------
  // 1. HOTEL RATES (فارغة افتراضياً ويملأها المستخدم عند المحاسبة أو الحساب التلقائي)
  // -------------------------------------------------------------------------
  const [hotelMonthlySalary, setHotelMonthlySalary] = useState<number | ''>(() => {
    const saved = localStorage.getItem(`marsilia_hotel_month_${activeHotelName}`);
    return saved ? Number(saved) : '';
  });
  const [hotelDailyRate, setHotelDailyRate] = useState<number | ''>(() => {
    const saved = localStorage.getItem(`marsilia_hotel_day_${activeHotelName}`);
    return saved ? Number(saved) : '';
  });

  // When hotel changes, reload saved rates or keep empty
  useEffect(() => {
    const savedMonth = localStorage.getItem(`marsilia_hotel_month_${activeHotelName}`);
    const savedDay = localStorage.getItem(`marsilia_hotel_day_${activeHotelName}`);
    setHotelMonthlySalary(savedMonth ? Number(savedMonth) : '');
    setHotelDailyRate(savedDay ? Number(savedDay) : '');
  }, [activeHotelName]);

  // Handle month rate change from the main screen
  const handleMainMonthlyChange = (val: number | '') => {
    setHotelMonthlySalary(val);
    if (val === '' || val <= 0) {
      setHotelDailyRate('');
      try {
        localStorage.removeItem(`marsilia_hotel_month_${activeHotelName}`);
        localStorage.removeItem(`marsilia_hotel_day_${activeHotelName}`);
      } catch (e) {
        console.warn('Could not clear rates:', e);
      }
      return;
    }
    const daily = Math.round((Number(val) / 30) * 100) / 100;
    setHotelDailyRate(daily);
    try {
      localStorage.setItem(`marsilia_hotel_month_${activeHotelName}`, String(val));
      localStorage.setItem(`marsilia_hotel_day_${activeHotelName}`, String(daily));
    } catch (e) {
      console.warn('Could not save hotel rates:', e);
    }
  };

  // Handle day rate change from the main screen
  const handleMainDailyChange = (val: number | '') => {
    setHotelDailyRate(val);
    if (val === '' || val <= 0) {
      setHotelMonthlySalary('');
      try {
        localStorage.removeItem(`marsilia_hotel_month_${activeHotelName}`);
        localStorage.removeItem(`marsilia_hotel_day_${activeHotelName}`);
      } catch (e) {
        console.warn('Could not clear rates:', e);
      }
      return;
    }
    const monthly = Math.round(Number(val) * 30);
    setHotelMonthlySalary(monthly);
    try {
      localStorage.setItem(`marsilia_hotel_day_${activeHotelName}`, String(val));
      localStorage.setItem(`marsilia_hotel_month_${activeHotelName}`, String(monthly));
    } catch (e) {
      console.warn('Could not save hotel rates:', e);
    }
  };

  // -------------------------------------------------------------------------
  // 2. MODAL: REGISTER WORKER (Light, Direct, Zero Clutter)
  // -------------------------------------------------------------------------
  const [isWorkModalOpen, setIsWorkModalOpen] = useState(false);
  const [editingWorkRecord, setEditingWorkRecord] = useState<HotelWorkRecord | null>(null);
  const [workWorkerName, setWorkWorkerName] = useState('');
  const [workDriverId, setWorkDriverId] = useState('');
  const [workStartDate, setWorkStartDate] = useState(getTodayString());
  const [workFormError, setWorkFormError] = useState('');
  const [isSavingWork, setIsSavingWork] = useState(false);

  // -------------------------------------------------------------------------
  // 3. MODAL: PAYOUT MODAL (التقبيض: تحديد اليوم اللي احنا فيه وإدخال التسعيرة مباشرة)
  // -------------------------------------------------------------------------
  const [payoutRecord, setPayoutRecord] = useState<HotelWorkRecord | null>(null);
  const [payoutDate, setPayoutDate] = useState<string>(getTodayString());
  const [payoutCustomDailyRate, setPayoutCustomDailyRate] = useState<number | ''>('');
  const [payoutCustomMonthlyRate, setPayoutCustomMonthlyRate] = useState<number | ''>('');
  const [isSavingPayout, setIsSavingPayout] = useState(false);

  // -------------------------------------------------------------------------
  // 4. MODAL: VACATION & RETURN (تنظيم الإجازة والرجوع بشكل سليم وواضح)
  // -------------------------------------------------------------------------
  const [vacationModalRecord, setVacationModalRecord] = useState<HotelWorkRecord | null>(null);
  const [vacationStopDate, setVacationStopDate] = useState<string>(getTodayString());
  const [vacationMarkPaid, setVacationMarkPaid] = useState<boolean>(false);
  const [isSavingVacation, setIsSavingVacation] = useState<boolean>(false);

  const [returnModalRecord, setReturnModalRecord] = useState<HotelWorkRecord | null>(null);
  const [returnStartDate, setReturnStartDate] = useState<string>(getTodayString());
  const [returnMode, setReturnMode] = useState<'new_period' | 'resume_same'>('new_period');
  const [isSavingReturn, setIsSavingReturn] = useState<boolean>(false);

  // Fuel Modal State (No hotel selection needed, No notes)
  const [isFuelModalOpen, setIsFuelModalOpen] = useState(false);
  const [editingFuelRecord, setEditingFuelRecord] = useState<HotelFuelRecord | null>(null);
  const [fuelDate, setFuelDate] = useState(getTodayString());
  const [fuelWorkerName, setFuelWorkerName] = useState('');
  const [fuelVehicleName, setFuelVehicleName] = useState('');
  const [fuelLiters, setFuelLiters] = useState<number | ''>(40);
  const [fuelPricePerLiter, setFuelPricePerLiter] = useState<number | ''>(() => getSystemPricing().fuelPricePerLiter);
  const [fuelSmokeAmount, setFuelSmokeAmount] = useState<number | ''>(0);
  const [fuelTotalCost, setFuelTotalCost] = useState<number | ''>(820);
  const [fuelFormError, setFuelFormError] = useState('');
  const [isSavingFuel, setIsSavingFuel] = useState(false);

  // -------------------------------------------------------------------------
  // 5. MODAL & STATE: VEHICLE EXPENSES (جدول مصاريف وطلبات السيارات لكل فندق)
  // -------------------------------------------------------------------------
  const [isVehicleExpenseModalOpen, setIsVehicleExpenseModalOpen] = useState(false);
  const [editingVehicleExpense, setEditingVehicleExpense] = useState<HotelVehicleExpenseRecord | null>(null);
  const [expenseDate, setExpenseDate] = useState(getTodayString());
  const [expenseVehicleName, setExpenseVehicleName] = useState('');
  const [expenseVehicleId, setExpenseVehicleId] = useState('');
  const [expenseDriverName, setExpenseDriverName] = useState('');
  const [expenseDriverId, setExpenseDriverId] = useState('');
  const [expenseType, setExpenseType] = useState('صيانة طارئة');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState<number | ''>('');
  const [expenseFormError, setExpenseFormError] = useState('');
  const [isSavingVehicleExpense, setIsSavingVehicleExpense] = useState(false);

  // Period Filter for vehicle expenses (defaults to current month)
  const nowDate = new Date();
  const currentYear = nowDate.getFullYear();
  const currentMonth = nowDate.getMonth() + 1;
  const [expenseFilterMode, setExpenseFilterMode] = useState<'month' | 'custom'>('month');
  const [expenseMonth, setExpenseMonth] = useState<number>(currentMonth);
  const [expenseYear, setExpenseYear] = useState<number>(currentYear);
  const [expenseStartDate, setExpenseStartDate] = useState<string>(
    () => getMonthDateRange(currentYear, currentMonth).startDate
  );
  const [expenseEndDate, setExpenseEndDate] = useState<string>(
    () => getMonthDateRange(currentYear, currentMonth).endDate
  );

  // -------------------------------------------------------------------------
  // 6. MODAL & STATE: HOTEL DRIVER ADVANCES (سلف سائقي وعمال الفنادق)
  // -------------------------------------------------------------------------
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState<HotelDriverAdvance | null>(null);
  const [advanceWorkerName, setAdvanceWorkerName] = useState('');
  const [advanceDate, setAdvanceDate] = useState(getTodayString());
  const [advanceAmount, setAdvanceAmount] = useState<number | ''>('');
  const [advanceFormError, setAdvanceFormError] = useState('');
  const [isSavingAdvance, setIsSavingAdvance] = useState(false);

  // Delete State
  const [itemToDelete, setItemToDelete] = useState<{
    type: 'work' | 'fuel' | 'vehicle_expense' | 'advance';
    id: string;
    label: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Auto calculate days between two dates
  const computeDays = (start: string, end: string) => {
    if (!start || !end) return 1;
    const s = new Date(start);
    const e = new Date(end);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const diffMs = e.getTime() - s.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
    return diffDays > 0 ? diffDays : 1;
  };

  // Load Data
  const loadData = async () => {
    setIsLoading(true);
    try {
      const [works, fuels, advs, vehs, vexps] = await Promise.all([
        getHotelWorkRecords(),
        getHotelFuelRecords(),
        getHotelDriverAdvances(),
        getVehicles(),
        getHotelVehicleExpenses(),
      ]);
      setWorkRecords(works);
      setFuelRecords(fuels);
      setAdvances(advs);
      setVehicles(vehs);
      setVehicleExpenses(vexps);
    } catch (err) {
      console.error('Error loading hotel data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // قائمة أسماء سائقي وعمال الفنادق حصراً (مفصولة تماماً عن سائقي أسطول الشركة العاديين)
  const hotelDriversList = useMemo(() => {
    const names = new Set<string>();
    workRecords.forEach((w) => {
      if (w.worker_name && w.worker_name.trim()) names.add(w.worker_name.trim());
    });
    advances.forEach((a) => {
      if (a.worker_name && a.worker_name.trim()) names.add(a.worker_name.trim());
    });
    fuelRecords.forEach((f) => {
      if (f.worker_name && f.worker_name.trim()) names.add(f.worker_name.trim());
    });
    vehicleExpenses.forEach((v) => {
      if (v.driver_name && v.driver_name.trim()) names.add(v.driver_name.trim());
    });
    try {
      const saved = localStorage.getItem('marsilia_hotel_drivers');
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          arr.forEach((n) => {
            if (typeof n === 'string' && n.trim()) names.add(n.trim());
          });
        }
      }
    } catch {}
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [workRecords, advances, fuelRecords, vehicleExpenses]);

  // Open modal to add or edit work record
  const openWorkModal = (rec?: HotelWorkRecord) => {
    setWorkFormError('');
    if (rec) {
      setEditingWorkRecord(rec);
      setWorkWorkerName(rec.worker_name);
      setWorkDriverId(rec.driver_id || '');
      setWorkStartDate(rec.start_date || getTodayString());
    } else {
      setEditingWorkRecord(null);
      setWorkWorkerName('');
      setWorkDriverId('');
      setWorkStartDate(getTodayString());
    }
    setIsWorkModalOpen(true);
  };

  // Quick Action: Register Return from Vacation / New Work Period
  const openReturnFromVacation = (workerName: string) => {
    setEditingWorkRecord(null);
    setWorkWorkerName(workerName);
    setWorkDriverId('');
    setWorkStartDate(getTodayString());
    setIsWorkModalOpen(true);
  };

  // Open modal for hotel driver advance
  const openAdvanceModal = (workerName?: string, adv?: HotelDriverAdvance) => {
    setAdvanceFormError('');
    if (adv) {
      setEditingAdvance(adv);
      setAdvanceWorkerName(adv.worker_name);
      setAdvanceDate(adv.date);
      setAdvanceAmount(adv.amount);
    } else {
      setEditingAdvance(null);
      setAdvanceWorkerName(workerName || '');
      setAdvanceDate(getTodayString());
      setAdvanceAmount('');
    }
    setIsAdvanceModalOpen(true);
  };

  // Save Hotel Driver Advance
  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advanceWorkerName.trim()) {
      setAdvanceFormError('يرجى إدخال أو اختيار اسم السائق');
      return;
    }
    if (advanceAmount === '' || Number(advanceAmount) <= 0) {
      setAdvanceFormError('يرجى إدخال مبلغ سلفة صحيح أكبر من صفر');
      return;
    }

    setIsSavingAdvance(true);
    setAdvanceFormError('');

    try {
      const payload = {
        worker_name: advanceWorkerName.trim(),
        hotel_name: activeHotelName,
        date: advanceDate || getTodayString(),
        amount: Number(advanceAmount),
      };

      if (editingAdvance) {
        await updateHotelDriverAdvance(editingAdvance.id, payload);
      } else {
        await createHotelDriverAdvance(payload);
      }

      // Memorize in hotel drivers list
      try {
        const saved = localStorage.getItem('marsilia_hotel_drivers');
        const list = saved ? JSON.parse(saved) : [];
        if (Array.isArray(list) && !list.includes(advanceWorkerName.trim())) {
          list.push(advanceWorkerName.trim());
          localStorage.setItem('marsilia_hotel_drivers', JSON.stringify(list));
        }
      } catch {}

      setIsAdvanceModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Error saving advance:', err);
      setAdvanceFormError('حدث خطأ أثناء حفظ السلفة');
    } finally {
      setIsSavingAdvance(false);
    }
  };

  // Export Work to PDF (يشمل جدول مصاريف سيارات الفندق فقط إذا وجدت مصاريف فعلية)
  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const tables: any[] = [
        {
          title: `رواتب سائقين (${activeHotelName})`,
          columns: [
            { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
            { header: 'الاسم', key: 'worker_name', align: 'right' },
            { header: 'من تاريخ', key: 'start_date', align: 'center' },
            { header: 'إلى تاريخ', align: 'center', render: (r: any) => r.end_date || 'مستمر' },
            { header: 'الأيام', align: 'center', render: (r: any) => `${daysForRecord(r)} يوم` },
            { header: 'اليومية', align: 'left', render: (r: any) => formatCurrency(r.daily_rate) },
            { header: 'المستحق', align: 'left', render: (r: any) => formatCurrency(grossForRecord(r)) },
            { header: 'السلف', align: 'left', render: (r: any) => formatCurrency(allocatedAdvancesFor(r)) },
            { header: 'الصافي / المدفوع', align: 'left', render: (r: any) => formatCurrency(Math.max(0, grossForRecord(r) - allocatedAdvancesFor(r))) },
            { header: 'الحالة', align: 'center', render: (r: any) => (r.status === 'paid' ? 'تمت المحاسبة' : 'معلق') },
          ],
          rows: filteredWorkRecords,
          footerCells: [
            { colSpan: 5, content: 'الإجمالي:', align: 'right' },
            { content: '', align: 'center' },
            { content: formatCurrency(metrics.totalEntitled), align: 'left' },
            { content: formatCurrency(metrics.totalAdvancesDeducted), align: 'left' },
            { content: formatCurrency(metrics.totalPaid > 0 ? metrics.totalPaid : metrics.totalUnpaid), align: 'left' },
            { content: '', align: 'center' },
          ],
          emptyMessage: 'لا توجد سجلات لهذا الفندق',
        },
      ];

      // شرط المستخدم الصريح: جدول مصاريف السيارات يطبع فقط إذا وجدت مصاريف ويحتوي فقط على (البيان والمبلغ والسواق)
      if (filteredVehicleExpenses.length > 0) {
        tables.push({
          title: `مصاريف وطلبات سيارات الفندق (${activeHotelName})`,
          columns: [
            { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
            { header: 'الصيانة', align: 'right', render: (r: any) => r.description || '—' },
            { header: 'السواق', align: 'right', render: (r: any) => r.driver_name || r.vehicle_name || '—' },
            { header: 'المبلغ', align: 'left', render: (r: any) => formatCurrency(r.amount) },
          ],
          rows: filteredVehicleExpenses,
          footerCells: [
            { colSpan: 3, content: 'الإجمالي:', align: 'right' },
            { content: formatCurrency(totalVehicleExpensesCost), align: 'left' },
          ],
        });
      }

      await printOfficialReport({
        title: `رواتب سائقين ${activeHotelName}`,
        period: `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        metaItems: [
          { label: 'الفندق', value: activeHotelName },
          { label: 'عدد السائقين', value: `${filteredWorkRecords.length} عامل وسائق` },
          ...(filteredVehicleExpenses.length > 0
            ? [{ label: 'مصاريف السيارات المسجلة', value: `${filteredVehicleExpenses.length} طلب/مصروف` }]
            : []),
        ],
        summaryCards: [
          { label: 'إجمالي المستحق', value: formatCurrency(metrics.totalEntitled) },
          { label: 'إجمالي السلف المخصومة', value: formatCurrency(metrics.totalAdvancesDeducted), highlight: metrics.totalAdvancesDeducted > 0 },
          { label: 'صافي المدفوع للسائقين', value: formatCurrency(metrics.totalPaid) },
          { label: 'صافي المتبقي', value: formatCurrency(metrics.totalUnpaid), highlight: metrics.totalUnpaid > 0 },
          ...(filteredVehicleExpenses.length > 0
            ? [{ label: 'مصاريف سيارات الفندق', value: formatCurrency(totalVehicleExpensesCost), highlight: true }]
            : []),
        ],
        tables,
      });
    } catch (err) {
      console.error('PDF export error:', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Export Vehicle Expenses to PDF (منفرد عند الحاجة لطباعة كشف السيارات فقط)
  const handleExportVehicleExpensesPdf = async () => {
    setIsExportingVehiclePdf(true);
    try {
      await printOfficialReport({
        title: `كشف مصاريف وطلبات سيارات — ${activeHotelName}`,
        period: `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        metaItems: [
          { label: 'الفندق', value: activeHotelName },
          { label: 'عدد الطلبات والمصاريف', value: `${filteredVehicleExpenses.length} عملية/طلب` },
        ],
        summaryCards: [
          { label: 'إجمالي مصاريف سيارات الفندق', value: formatCurrency(totalVehicleExpensesCost), highlight: true },
          { label: 'عدد الطلبات', value: `${filteredVehicleExpenses.length}` },
        ],
        tables: [
          {
            title: `سجل مصاريف وطلبات سيارات (${activeHotelName})`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
              { header: 'البيان', align: 'right', render: (r: any) => r.description || '—' },
              { header: 'السواق', align: 'right', render: (r: any) => r.driver_name || r.vehicle_name || '—' },
              { header: 'المبلغ', align: 'left', render: (r: any) => formatCurrency(r.amount) },
            ],
            rows: filteredVehicleExpenses,
            footerCells: [
              { colSpan: 3, content: 'الإجمالي :', align: 'right' },
              { content: formatCurrency(totalVehicleExpensesCost), align: 'left' },
            ],
            emptyMessage: 'لا توجد مصاريف أو طلبات مسجلة لسيارات هذا الفندق',
          },
        ],
      });
    } catch (err) {
      console.error('Vehicle expenses PDF export error:', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingVehiclePdf(false);
    }
  };

  // Export Fuel to PDF
  const handleExportFuelPdf = async () => {
    setIsExportingFuelPdf(true);
    try {
      const totalCost = filteredFuelRecords.reduce((sum, f) => sum + (Number(f.total_cost) || 0), 0);
      const totalLiters = filteredFuelRecords.reduce((sum, f) => sum + (Number(f.fuel_liters) || 0), 0);

      await printOfficialReport({
        title: `البنزينة - ${activeHotelName}`,
        period: `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        metaItems: [
          { label: 'الفندق', value: activeHotelName },
          { label: 'عدد التفويلات', value: `${filteredFuelRecords.length} تفويلة` },
        ],
        summaryCards: [
          { label: 'إجمالي تكلفة البنزينة', value: formatCurrency(totalCost), highlight: true },
          { label: 'إجمالي الكمية المسحوبة', value: `${formatNumber(totalLiters)} لتر` },
        ],
        tables: [
          {
            title: ` تفويلات الجاز والسيارات (${activeHotelName})`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'التاريخ', key: 'date', align: 'center' },
              { header: 'السائق', key: 'worker_name', align: 'right' },
              { header: 'السيارة', align: 'right', render: (r) => r.vehicle_name || '—' },
              { header: 'الكمية', align: 'center', render: (r) => `${formatNumber(r.fuel_liters)} لتر` },
              { header: 'سعر اللتر', align: 'left', render: (r) => `${r.fuel_price_per_liter || 20.5} ج.م` },
              { header: 'الدخان (مبلغ)', align: 'center', render: (r) => formatCurrency(r.fuel_smoke_amount !== undefined ? r.fuel_smoke_amount : (r.fuel_smoke_per_liter && r.fuel_liters ? Math.round(r.fuel_smoke_per_liter * r.fuel_liters) : 0)) },
              { header: 'الإجمالي', align: 'left', render: (r) => formatCurrency(r.total_cost) },
            ],
            rows: filteredFuelRecords,
            footerCells: [
              { colSpan: 4, content: 'الإجمالي:', align: 'right' },
              { content: `${formatNumber(totalLiters)} لتر`, align: 'center' },
              { content: '', align: 'center' },
              { content: formatCurrency(filteredFuelRecords.reduce((sum, f) => sum + (f.fuel_smoke_amount !== undefined ? Number(f.fuel_smoke_amount) : (Number(f.fuel_liters) * (Number(f.fuel_smoke_per_liter) || 0))), 0)), align: 'center' },
              { content: formatCurrency(totalCost), align: 'left' },
            ],
            emptyMessage: 'لا توجد تفويلات بنزينة لهذا الفندق',
          },
        ],
      });
    } catch (err) {
      console.error('Fuel PDF export error:', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingFuelPdf(false);
    }
  };

  // Save Work Record (Worker + Start Date, Rate taken from main screen, Status = Pending)
  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workWorkerName.trim()) {
      setWorkFormError(' إدخال اسم السائق');
      return;
    }
    if (!workStartDate) {
      setWorkFormError(' تحديد تاريخ بداية الشغل');
      return;
    }

    setIsSavingWork(true);
    setWorkFormError('');

    try {
      const dailyRate = Number(hotelDailyRate) || 400;
      const monthlySalary = Number(hotelMonthlySalary) || 12000;
      const initialDays = 1;
      const total = initialDays * dailyRate;

      if (editingWorkRecord) {
        // If editing an existing record, preserve its status or keep intact
        await updateHotelWorkRecord(editingWorkRecord.id, {
          worker_name: workWorkerName.trim(),
          driver_id: workDriverId || undefined,
          start_date: workStartDate,
          hotel_name: editingWorkRecord.hotel_name || activeHotelName,
        });
      } else {
        // New record: automatically preset as "لسة" (pending) with no notes needed
        await createHotelWorkRecord({
          worker_name: workWorkerName.trim(),
          driver_id: workDriverId || undefined,
          hotel_name: activeHotelName,
          start_date: workStartDate,
          end_date: workStartDate,
          days_count: initialDays,
          daily_rate: dailyRate,
          monthly_salary: monthlySalary,
          calculation_mode: 'monthly',
          payout_date: undefined,
          paid_amount: 0,
          status: 'pending',
          is_vacation: false,
        });
      }

      setIsWorkModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Error saving hotel work:', err);
      setWorkFormError('حدث خطأ أثناء الحفظ');
    } finally {
      setIsSavingWork(false);
    }
  };

  // Advances allocation: one FIFO pool per worker + hotel, consumed once
  // (see utils/hotelAdvances). Allocation always runs over the full
  // history, never the filtered rows, so filters cannot re-deduct.
  const isVacationRecord = (rec: HotelWorkRecord) =>
    Boolean(rec.is_vacation || rec.notes?.includes('إجازة'));
  const effectiveEndForRecord = (rec: HotelWorkRecord) =>
    rec.status === 'paid'
      ? rec.payout_date || rec.end_date || getTodayString()
      : isVacationRecord(rec) && rec.end_date
        ? rec.end_date
        : getTodayString();
  const daysForRecord = (rec: HotelWorkRecord) =>
    rec.status === 'paid'
      ? Number(rec.days_count) || 1
      : computeDays(rec.start_date, effectiveEndForRecord(rec));
  const grossForRecord = (rec: HotelWorkRecord) => {
    const rate = Number(rec.daily_rate) || Number(hotelDailyRate) || 400;
    return rec.status === 'paid'
      ? Number(rec.total_amount) || daysForRecord(rec) * rate
      : daysForRecord(rec) * rate;
  };
  const periodInputForRecord = (rec: HotelWorkRecord) => ({
    id: rec.id,
    worker_name: rec.worker_name,
    hotel_name: rec.hotel_name,
    start_date: rec.start_date,
    effectiveEndDate: effectiveEndForRecord(rec),
    status: rec.status,
    grossTotal: grossForRecord(rec),
    advances_amount: rec.advances_amount,
  });

  const advanceAllocations = useMemo(
    () => allocateHotelAdvances(workRecords.map(periodInputForRecord), advances).byPeriodId,
    // periodInputForRecord reads hotelDailyRate via grossForRecord
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workRecords, advances, hotelDailyRate]
  );
  const allocatedAdvancesFor = (rec: HotelWorkRecord) =>
    advanceAllocations.get(rec.id)?.allocated || 0;

  // Allocation if this period were paid now at the given gross/date:
  // the target is priced as pending, which also frees any consumption it
  // locked in when previously paid, so re-paying never stacks deductions.
  const allocatedAdvancesForPayout = (rec: HotelWorkRecord, grossTotal: number, payDate: string) => {
    const periods = workRecords.map((r) =>
      r.id === rec.id
        ? {
            ...periodInputForRecord(r),
            status: 'pending',
            grossTotal,
            effectiveEndDate: payDate,
            advances_amount: 0,
          }
        : periodInputForRecord(r)
    );
    if (!periods.some((r) => r.id === rec.id)) {
      periods.push({
        ...periodInputForRecord(rec),
        status: 'pending',
        grossTotal,
        effectiveEndDate: payDate,
        advances_amount: 0,
      });
    }
    return allocateHotelAdvances(periods, advances).byPeriodId.get(rec.id)?.allocated || 0;
  };

  // Open Payout Modal
  const openPayoutModal = (rec: HotelWorkRecord) => {
    setPayoutRecord(rec);
    setPayoutDate(rec.payout_date || getTodayString());
    const initialDaily = rec.daily_rate || (hotelDailyRate !== '' ? Number(hotelDailyRate) : '') || '';
    setPayoutCustomDailyRate(initialDaily);
    setPayoutCustomMonthlyRate(initialDaily !== '' && Number(initialDaily) > 0 ? Math.round(Number(initialDaily) * 30) : '');
  };

  // Calculate payout values for the modal (خصم السلف تلقائياً من إجمالي المستحق)
  const payoutCalculation = useMemo(() => {
    if (!payoutRecord) {
      return { days: 1, dailyRate: 0, total: 0, advances: 0, netTotal: 0 };
    }
    const days = computeDays(payoutRecord.start_date, payoutDate);
    const dailyRate = Number(payoutCustomDailyRate) || Number(payoutRecord.daily_rate) || Number(hotelDailyRate) || 0;
    const total = days * dailyRate;
    const advancesAmt = allocatedAdvancesForPayout(payoutRecord, total, payoutDate);
    const netTotal = Math.max(0, total - advancesAmt);
    return { days, dailyRate, total, advances: advancesAmt, netTotal };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payoutRecord, payoutDate, payoutCustomDailyRate, hotelDailyRate, workRecords, advances]);

  // Confirm Payout (يحسب تلقائياً ويخصم السلف ويقفل الحالة كـ قبض)
  const handleConfirmPayout = async () => {
    if (!payoutRecord) return;
    setIsSavingPayout(true);
    try {
      const { days, dailyRate, total, advances: advancesAmt, netTotal } = payoutCalculation;
      await updateHotelWorkRecord(payoutRecord.id, {
        end_date: payoutDate,
        payout_date: payoutDate,
        days_count: days,
        daily_rate: dailyRate,
        total_amount: total,
        advances_amount: advancesAmt,
        paid_amount: netTotal,
        remaining_amount: 0,
        status: 'paid',
      });
      setPayoutRecord(null);
      await loadData();
    } catch (err) {
      console.error('Error confirming payout:', err);
      notifyError(arabicSaveError(err, 'تعذر تأكيد القبض'));
    } finally {
      setIsSavingPayout(false);
    }
  };

  // Revert Payout to Pending ("إرجاع إلى لسة")
  const handleRevertPayout = async () => {
    if (!payoutRecord) return;
    setIsSavingPayout(true);
    try {
      const gross =
        Number(payoutRecord.total_amount) ||
        (Number(payoutRecord.days_count) || 1) * (Number(payoutRecord.daily_rate) || 400);
      const advancesAmt = allocatedAdvancesForPayout(payoutRecord, gross, getTodayString());
      await updateHotelWorkRecord(payoutRecord.id, {
        payout_date: undefined,
        paid_amount: 0,
        advances_amount: 0,
        remaining_amount: Math.max(0, gross - advancesAmt),
        status: 'pending',
      });
      setPayoutRecord(null);
      await loadData();
    } catch (err) {
      console.error('Error reverting payout:', err);
      notifyError(arabicSaveError(err, 'تعذر الرجوع عن القبض'));
    } finally {
      setIsSavingPayout(false);
    }
  };

  // Quick Checkbox Toggle for Paid Status (علامة صح على القبض)
  const handleTogglePaidCheckbox = async (rec: HotelWorkRecord) => {
    try {
      const isCurrentlyPaid = rec.status === 'paid';
      const isVacation = Boolean(rec.is_vacation || rec.notes?.includes('إجازة'));
      const rate = Number(rec.daily_rate) || Number(hotelDailyRate) || 400;

      if (isCurrentlyPaid) {
        // Uncheck: return to unpaid (لم يقبض)
        const effectiveEnd = isVacation && rec.end_date ? rec.end_date : getTodayString();
        const days = computeDays(rec.start_date, effectiveEnd);
        const total = days * rate;
        const advancesAmt = allocatedAdvancesForPayout(rec, total, effectiveEnd);
        await updateHotelWorkRecord(rec.id, {
          payout_date: undefined,
          paid_amount: 0,
          advances_amount: 0,
          remaining_amount: Math.max(0, total - advancesAmt),
          status: 'pending',
        });
      } else {
        // Check: mark as paid (قبض) up to today (or up to vacation stop date if on vacation)
        const effectiveEnd = isVacation && rec.end_date ? rec.end_date : getTodayString();
        const days = computeDays(rec.start_date, effectiveEnd);
        const total = days * rate;
        const advancesAmt = allocatedAdvancesForPayout(rec, total, effectiveEnd);
        await updateHotelWorkRecord(rec.id, {
          end_date: effectiveEnd,
          payout_date: effectiveEnd,
          days_count: days,
          daily_rate: rate,
          total_amount: total,
          advances_amount: advancesAmt,
          paid_amount: Math.max(0, total - advancesAmt),
          remaining_amount: 0,
          status: 'paid',
        });
      }
      await loadData();
    } catch (err) {
      console.error('Error toggling paid status checkbox:', err);
      notifyError(arabicSaveError(err, 'تعذر تغيير حالة الدفع'));
    }
  };

  // Open Vacation Modal (نزول إجازة مع إيقاف عداد الأيام عند تاريخ الإجازة)
  const openVacationModal = (rec: HotelWorkRecord) => {
    setVacationModalRecord(rec);
    setVacationStopDate(getTodayString());
    setVacationMarkPaid(rec.status === 'paid');
  };

  const handleConfirmVacation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vacationModalRecord) return;
    setIsSavingVacation(true);
    try {
      const stopDate = vacationStopDate || getTodayString();
      const days = computeDays(vacationModalRecord.start_date, stopDate);
      const rate = Number(vacationModalRecord.daily_rate) || Number(hotelDailyRate) || 400;
      const total = days * rate;
      const advancesAmt = allocatedAdvancesForPayout(
        vacationModalRecord,
        total,
        vacationMarkPaid ? vacationModalRecord.payout_date || stopDate : stopDate
      );

      await updateHotelWorkRecord(vacationModalRecord.id, {
        is_vacation: true,
        notes: 'في إجازة',
        end_date: stopDate,
        days_count: days,
        daily_rate: rate,
        total_amount: total,
        ...(vacationMarkPaid
          ? {
            status: 'paid' as const,
            payout_date: vacationModalRecord.payout_date || stopDate,
            advances_amount: advancesAmt,
            paid_amount: Math.max(0, total - advancesAmt),
            remaining_amount: 0,
          }
          : vacationModalRecord.status === 'paid'
            ? {
              // Unchecking قبض here unpays the period and frees its advances.
              status: 'pending' as const,
              payout_date: undefined,
              paid_amount: 0,
              advances_amount: 0,
              remaining_amount: Math.max(0, total - advancesAmt),
            }
            : { advances_amount: 0 }),
      });
      setVacationModalRecord(null);
      await loadData();
    } catch (err) {
      console.error('Error confirming vacation:', err);
      notifyError(arabicSaveError(err, 'تعذر تسجيل الأجازة'));
    } finally {
      setIsSavingVacation(false);
    }
  };

  // Open Return from Vacation Modal (رجوع من الإجازة: إما بدء فترة جديدة وإغلاق الإجازة القديمة، أو استكمال نفس الفترة)
  const openReturnModal = (rec: HotelWorkRecord) => {
    setReturnModalRecord(rec);
    setReturnStartDate(getTodayString());
    setReturnMode('new_period');
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModalRecord) return;
    setIsSavingReturn(true);
    try {
      const retDate = returnStartDate || getTodayString();
      const dailyRate = Number(returnModalRecord.daily_rate) || Number(hotelDailyRate) || 400;
      const monthlySalary = Number(returnModalRecord.monthly_salary) || Number(hotelMonthlySalary) || 12000;

      if (returnMode === 'resume_same') {
        // إلغاء الإجازة واستكمال نفس الفترة الحالية
        await updateHotelWorkRecord(returnModalRecord.id, {
          is_vacation: false,
          notes: undefined,
        });
      } else {
        // 1. إنهاء حالة "في إجازة" من السجل السابق حتى لا يظل معلقاً في فلتر الإجازات
        await updateHotelWorkRecord(returnModalRecord.id, {
          is_vacation: false,
          notes: 'فترة سابقة قبل الإجازة',
        });

        // 2. تسجيل فترة عمل جديدة تبدأ من تاريخ الرجوع
        await createHotelWorkRecord({
          worker_name: returnModalRecord.worker_name,
          driver_id: returnModalRecord.driver_id || undefined,
          hotel_name: returnModalRecord.hotel_name || activeHotelName,
          start_date: retDate,
          end_date: retDate,
          days_count: 1,
          daily_rate: dailyRate,
          monthly_salary: monthlySalary,
          calculation_mode: 'monthly',
          payout_date: undefined,
          paid_amount: 0,
          status: 'pending',
          is_vacation: false,
        });
      }

      setReturnModalRecord(null);
      await loadData();
    } catch (err) {
      console.error('Error confirming return from vacation:', err);
      notifyError(arabicSaveError(err, 'تعذر تسجيل العودة من الأجازة'));
    } finally {
      setIsSavingReturn(false);
    }
  };

  // Open Fuel Modal (Hotel is taken automatically, no notes)
  const openFuelModal = (rec?: HotelFuelRecord) => {
    setFuelFormError('');
    if (rec) {
      setEditingFuelRecord(rec);
      setFuelDate(rec.date);
      setFuelWorkerName(rec.worker_name);
      setFuelVehicleName(rec.vehicle_name || '');
      setFuelLiters(rec.fuel_liters);
      setFuelPricePerLiter(rec.fuel_price_per_liter || 20.5);
      const smokeAmt = rec.fuel_smoke_amount !== undefined
        ? rec.fuel_smoke_amount
        : (rec.fuel_smoke_per_liter && rec.fuel_liters ? Math.round(rec.fuel_smoke_per_liter * rec.fuel_liters) : 0);
      setFuelSmokeAmount(smokeAmt);
      setFuelTotalCost(rec.total_cost);
    } else {
      setEditingFuelRecord(null);
      setFuelDate(getTodayString());
      setFuelWorkerName('');
      setFuelVehicleName('');
      setFuelLiters(40);
      // A new hotel fuel record starts from the price he set, not a hardcoded one.
      const systemFuelPrice = getSystemPricing().fuelPricePerLiter;
      setFuelPricePerLiter(systemFuelPrice);
      setFuelSmokeAmount(0);
      setFuelTotalCost(Math.round(40 * systemFuelPrice));
    }
    setIsFuelModalOpen(true);
  };

  // Save Fuel Record
  const handleSaveFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelWorkerName.trim()) {
      setFuelFormError('ادخل الاسم');
      return;
    }
    if (!fuelDate) {
      setFuelFormError('تاريخ التفويل');
      return;
    }
    if (Number(fuelLiters) <= 0) {
      setFuelFormError('كمية الجاز');
      return;
    }
    if (fuelTotalCost === '' || Number(fuelTotalCost) <= 0) {
      setFuelFormError('اجمالي التكلفة');
      return;
    }

    setIsSavingFuel(true);
    try {
      const litersNum = Number(fuelLiters);
      const priceNum = Number(fuelPricePerLiter) || 0;
      const smokeAmt = fuelSmokeAmount === '' ? 0 : Number(fuelSmokeAmount);
      const totalNum = Number(fuelTotalCost);

      const payload = {
        date: fuelDate,
        worker_name: fuelWorkerName.trim(),
        hotel_name: activeHotelName,
        vehicle_name: fuelVehicleName.trim() || undefined,
        fuel_liters: litersNum,
        fuel_price_per_liter: priceNum,
        fuel_smoke_amount: smokeAmt,
        fuel_smoke_per_liter: litersNum > 0 ? Number((smokeAmt / litersNum).toFixed(3)) : 0,
        total_cost: totalNum,
      };

      if (editingFuelRecord) {
        await updateHotelFuelRecord(editingFuelRecord.id, payload);
      } else {
        await createHotelFuelRecord(payload);
      }

      setIsFuelModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Error saving fuel record:', err);
      setFuelFormError('حدث خطأ أثناء حفظ الجاز');
    } finally {
      setIsSavingFuel(false);
    }
  };

  // Open Vehicle Expense Modal
  const openVehicleExpenseModal = (rec?: HotelVehicleExpenseRecord) => {
    setExpenseFormError('');
    if (rec) {
      setEditingVehicleExpense(rec);
      setExpenseDate(rec.date);
      setExpenseVehicleName(rec.vehicle_name || '');
      setExpenseVehicleId(rec.vehicle_id || '');
      setExpenseDriverName(rec.driver_name || '');
      setExpenseDriverId(rec.driver_id || '');
      setExpenseType(rec.expense_type || 'صيانة طارئة');
      setExpenseDescription(rec.description || '');
      setExpenseAmount(rec.amount);
    } else {
      setEditingVehicleExpense(null);
      setExpenseDate(getTodayString());
      setExpenseVehicleName('');
      setExpenseVehicleId('');
      setExpenseDriverName('');
      setExpenseDriverId('');
      setExpenseType('صيانة طارئة');
      setExpenseDescription('');
      setExpenseAmount('');
    }
    setIsVehicleExpenseModalOpen(true);
  };

  // Save Vehicle Expense Record
  const handleSaveVehicleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseFormError('');
    if (!expenseVehicleName.trim()) {
      setExpenseFormError('يرجى تحديد أو كتابة اسم السيارة');
      return;
    }
    if (!expenseDescription.trim()) {
      setExpenseFormError('يرجى كتابة تفاصيل المصروف أو الطلب');
      return;
    }
    if (expenseAmount === '' || Number(expenseAmount) <= 0) {
      setExpenseFormError('يرجى إدخال مبلغ صحيح');
      return;
    }

    setIsSavingVehicleExpense(true);
    try {
      const payload = {
        date: expenseDate,
        hotel_name: activeHotelName,
        vehicle_name: expenseVehicleName.trim(),
        vehicle_id: expenseVehicleId || undefined,
        driver_name: expenseDriverName.trim() || undefined,
        driver_id: expenseDriverId || undefined,
        expense_type: expenseType.trim() || 'صيانة طارئة',
        description: expenseDescription.trim(),
        amount: Number(expenseAmount),
      };

      if (editingVehicleExpense) {
        await updateHotelVehicleExpense(editingVehicleExpense.id, payload);
      } else {
        await createHotelVehicleExpense(payload);
      }

      setIsVehicleExpenseModalOpen(false);
      await loadData();
    } catch (err: any) {
      console.error('Error saving vehicle expense:', err);
      setExpenseFormError('حدث خطأ أثناء حفظ المصروف');
    } finally {
      setIsSavingVehicleExpense(false);
    }
  };

  // «تسديد» a hotel advance: it drops out of his account and disappears
  // from the advances list, totals and print. The row stays, marked repaid.
  const handleRepayAdvance = async (adv: HotelDriverAdvance) => {
    const ok = await confirmDialog({
      title: 'تسديد سلفة',
      message: `سلفة ${adv.worker_name} بمبلغ ${formatCurrency(adv.amount)} هتتسدد وتسقط من حسابه ومش هتظهر في السلف.`,
      confirmText: 'تسديد',
      destructive: false,
    });
    if (!ok) return;
    try {
      await updateHotelDriverAdvance(adv.id, { is_repaid: true });
      setAdvances((prev) => prev.map((row) => (row.id === adv.id ? { ...row, is_repaid: true } : row)));
      notifyInfo('اتسددت السلفة وسقطت من حسابه.');
    } catch (err) {
      notifyError(arabicSaveError(err, 'تعذر تسديد السلفة'));
    }
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    const delType = itemToDelete.type;
    const delId = itemToDelete.id;
    const undoMap: Record<string, { table: string; rows: any[] }> = {
      work: { table: 'hotel_work', rows: workRecords },
      fuel: { table: 'hotel_fuel', rows: fuelRecords },
      vehicle_expense: { table: 'hotel_vehicle_expenses', rows: vehicleExpenses },
      advance: { table: 'hotel_driver_advances', rows: advances },
    };
    const undoInfo = undoMap[delType];
    const removedRow = undoInfo?.rows.find((x: any) => x.id === delId);
    try {
      if (itemToDelete.type === 'work') {
        await deleteHotelWorkRecord(itemToDelete.id);
      } else if (itemToDelete.type === 'fuel') {
        await deleteHotelFuelRecord(itemToDelete.id);
      } else if (itemToDelete.type === 'vehicle_expense') {
        await deleteHotelVehicleExpense(itemToDelete.id);
      } else if (itemToDelete.type === 'advance') {
        await deleteHotelDriverAdvance(itemToDelete.id);
      }
      setItemToDelete(null);
      await loadData();
      if (undoInfo && removedRow) {
        notifyUndo('اتحذف السجل', async () => {
          const result = await restoreRowById(undoInfo.table, removedRow);
          if (result.ok) notifyInfo('رجع زي ما كان');
          else notifyError(result.message);
          await loadData();
        });
      }
    } catch (err) {
      console.error('Error deleting record:', err);
      notifyError(arabicSaveError(err, 'تعذر الحذف'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered Hotel Driver Advances
  const filteredAdvances = useMemo(() => {
    return advances.filter((adv) => {
      if (adv.is_repaid) return false;
      if (selectedHotel !== 'all' && adv.hotel_name !== selectedHotel) {
        return false;
      }
      if (searchWorker.trim()) {
        const query = searchWorker.toLowerCase().trim();
        const matchName = adv.worker_name.toLowerCase().includes(query);
        const matchNotes = adv.notes?.toLowerCase().includes(query);
        if (!matchName && !matchNotes) return false;
      }
      return true;
    });
  }, [advances, selectedHotel, searchWorker]);
  const advPager = usePager(filteredAdvances);

  const totalAdvancesAmount = useMemo(() => {
    return filteredAdvances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  }, [filteredAdvances]);

  // Export Advances to PDF
  const handleExportAdvancesPdf = async () => {
    setIsExportingAdvancesPdf(true);
    try {
      await printOfficialReport({
        title: `كشف سلف سائقي وعمال — ${activeHotelName}`,
        period: `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        metaItems: [
          { label: 'الفندق', value: activeHotelName },
          { label: 'عدد السلف المسجلة', value: `${filteredAdvances.length} سلفة` },
        ],
        summaryCards: [
          { label: 'إجمالي السلف', value: formatCurrency(totalAdvancesAmount), highlight: true },
          { label: 'عدد السلف', value: `${filteredAdvances.length}` },
        ],
        tables: [
          {
            title: `سجل سلف السائقين (${activeHotelName})`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_: any, i: number) => String(i + 1) },
              { header: 'التاريخ', key: 'date', align: 'center' },
              { header: 'السائق / العامل', key: 'worker_name', align: 'right' },
              { header: 'المبلغ', align: 'left', render: (r: any) => formatCurrency(r.amount) },
            ],
            rows: filteredAdvances,
            footerCells: [
              { colSpan: 3, content: 'إجمالي السلف:', align: 'right' },
              { content: formatCurrency(totalAdvancesAmount), align: 'left' },
            ],
            emptyMessage: 'لا توجد سلف مسجلة لهذا الفندق',
          },
        ],
      });
    } catch (err) {
      console.error('Advances PDF export error:', err);
    } finally {
      setIsExportingAdvancesPdf(false);
    }
  };

  // Filtered Work Records
  const filteredWorkRecords = useMemo(() => {
    return workRecords.filter((rec) => {
      if (selectedHotel !== 'all' && rec.hotel_name !== selectedHotel) {
        return false;
      }
      if (searchWorker.trim()) {
        const query = searchWorker.toLowerCase().trim();
        const matchesName = rec.worker_name.toLowerCase().includes(query);
        const matchesNotes = rec.notes?.toLowerCase().includes(query);
        if (!matchesName && !matchesNotes) return false;
      }
      const isPaid = rec.status === 'paid';
      const isVacation = Boolean(rec.is_vacation || rec.notes?.includes('إجازة'));

      if (statusFilter === 'paid' && !isPaid) return false;
      if (statusFilter === 'unpaid' && isPaid) return false;
      if (statusFilter === 'vacation' && !isVacation) return false;

      return true;
    });
  }, [workRecords, selectedHotel, searchWorker, statusFilter]);
  const workPager = usePager(filteredWorkRecords);

  // Metrics (Computes live entitled for unpaid workers up to today or up to vacation stop date, deducting advances)
  const metrics = useMemo(() => {
    let totalEntitled = 0;
    let totalPaid = 0;
    let totalUnpaid = 0;
    let totalAdvancesDeducted = 0;
    let countPaid = 0;
    let countUnpaid = 0;
    let countVacation = 0;

    const todayStr = getTodayString();

    filteredWorkRecords.forEach((r) => {
      const isPaid = r.status === 'paid';
      const isVacation = Boolean(r.is_vacation || r.notes?.includes('إجازة'));
      const rate = Number(r.daily_rate) || Number(hotelDailyRate) || 400;
      const advAmt = allocatedAdvancesFor(r);
      totalAdvancesDeducted += advAmt;

      if (isPaid) {
        const amt = Number(r.total_amount) || (Number(r.days_count) || 1) * rate;
        totalEntitled += amt;
        totalPaid += Math.max(0, amt - advAmt);
        countPaid += 1;
      } else {
        // Unpaid: dynamic days from start date up to vacation stop date (if on vacation) or today
        const effectiveEnd = isVacation && r.end_date ? r.end_date : todayStr;
        const daysSoFar = computeDays(r.start_date, effectiveEnd);
        const amt = daysSoFar * rate;
        totalEntitled += amt;
        const netUnpaid = Math.max(0, amt - advAmt);
        totalUnpaid += netUnpaid;
        countUnpaid += 1;
      }

      if (isVacation) countVacation += 1;
    });

    return {
      totalEntitled,
      totalPaid,
      totalUnpaid,
      totalAdvancesDeducted,
      countPaid,
      countUnpaid,
      countVacation,
      totalCount: filteredWorkRecords.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredWorkRecords, hotelDailyRate, advanceAllocations]);

  // Filtered Fuel Records
  const filteredFuelRecords = useMemo(() => {
    return fuelRecords.filter((f) => {
      if (selectedHotel !== 'all' && f.hotel_name !== selectedHotel) {
        return false;
      }
      if (searchWorker.trim()) {
        return f.worker_name.toLowerCase().includes(searchWorker.toLowerCase().trim());
      }
      return true;
    });
  }, [fuelRecords, selectedHotel, searchWorker]);
  const fuelPager = usePager(filteredFuelRecords);

  const totalFuelCost = useMemo(() => {
    return filteredFuelRecords.reduce((sum, f) => sum + (Number(f.total_cost) || 0), 0);
  }, [filteredFuelRecords]);

  // Filtered Hotel Vehicle Expenses (مصاريف وطلبات سيارات الفندق حسب الفندق والفترة المحددة)
  const expensePeriodRange = useMemo(() => {
    if (expenseFilterMode === 'month') {
      return getMonthDateRange(expenseYear, expenseMonth);
    }
    return {
      startDate: expenseStartDate || '1970-01-01',
      endDate: expenseEndDate || '2099-12-31',
    };
  }, [expenseFilterMode, expenseYear, expenseMonth, expenseStartDate, expenseEndDate]);

  const filteredVehicleExpenses = useMemo(() => {
    return vehicleExpenses.filter((e) => {
      if (selectedHotel !== 'all' && e.hotel_name !== selectedHotel) {
        return false;
      }
      if (e.date && (e.date < expensePeriodRange.startDate || e.date > expensePeriodRange.endDate)) {
        return false;
      }
      return true;
    });
  }, [vehicleExpenses, selectedHotel, expensePeriodRange]);
  const vexpPager = usePager(filteredVehicleExpenses);

  const totalVehicleExpensesCost = useMemo(() => {
    return filteredVehicleExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [filteredVehicleExpenses]);

  return (
    <div className="hotels-view space-y-4" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">
            الفنادق
          </h1>
        </div>
      </div>

      {/* Main Tab Switcher: Work vs Advances vs Vehicle Expenses vs Fuel Records */}
      <div className="bg-white p-2 rounded-xl border border-line flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveMainTab('work')}
            className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${activeMainTab === 'work'
                ? 'bg-brand-800 text-white shadow-card'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
              }`}
          >
            <span>سواقين الفنادق</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeMainTab === 'work' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {filteredWorkRecords.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMainTab('advances')}
            className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${activeMainTab === 'advances'
                ? 'bg-brand-800 text-white shadow-card'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
              }`}
          >
            <span>سلف السائقين</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeMainTab === 'advances' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {filteredAdvances.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMainTab('vehicle_expenses')}
            className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${activeMainTab === 'vehicle_expenses'
                ? 'bg-brand-800 text-white shadow-card'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
              }`}
          >
            <span>مصاريف الصيانة</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeMainTab === 'vehicle_expenses' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {filteredVehicleExpenses.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMainTab('fuel')}
            className={`flex-1 sm:flex-none justify-center whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${activeMainTab === 'fuel'
                ? 'bg-brand-800 text-white shadow-card'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
              }`}
          >
            <span>البنزينة</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeMainTab === 'fuel' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {filteredFuelRecords.length}
            </span>
          </button>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <span className="text-xs font-bold text-slate-500">الفندق:</span>
          <div className="flex min-w-0 flex-1 p-0.5 bg-slate-100 rounded-md gap-1 sm:inline-flex sm:flex-none">
            <button
              type="button"
              onClick={() => setSelectedHotel('بورتو غالب')}
              className={`flex-1 sm:flex-none whitespace-nowrap px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${selectedHotel === 'بورتو غالب'
                  ? 'bg-white text-ink font-bold shadow-card'
                  : 'text-slate-600 hover:text-ink'
                }`}
            >
              <span>بورتو غالب</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedHotel('بورتو فينو')}
              className={`flex-1 sm:flex-none whitespace-nowrap px-3 py-1.5 rounded text-xs font-medium transition cursor-pointer ${selectedHotel === 'بورتو فينو'
                  ? 'bg-white text-ink font-bold shadow-card'
                  : 'text-slate-600 hover:text-ink'
                }`}
            >
              <span>بورتو فينو</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedHotel('all')}
              className={`flex-1 sm:flex-none whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${selectedHotel === 'all'
                  ? 'bg-white text-ink shadow-card'
                  : 'text-slate-600 hover:text-ink hover:bg-white/60'
                }`}
            >
              <span>الكل</span>
            </button>
          </div>
        </div>
      </div>

      {/* Simple Rate Box: الشهر بكام ويحسب اليومية تلقائياً */}
      {activeMainTab === 'work' && (
        <div className="bg-white p-3 rounded-xl border border-line flex flex-wrap items-center gap-3 text-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
            <label className="font-semibold text-slate-700 whitespace-nowrap">
              الشهر بكام؟
            </label>
            <div className="relative min-w-0 flex-1 sm:w-32 sm:flex-none">
              <input
                type="number"
                min="0"
                step="100"
                value={hotelMonthlySalary}
                onChange={(e) =>
                  handleMainMonthlyChange(
                    e.target.value === '' ? '' : Number(e.target.value)
                  )
                }
                className="w-full pl-7 pr-2.5 py-1.5 bg-canvas border border-line rounded-md text-xs font-bold text-ink font-mono focus:bg-white focus:border-slate-300 outline-hidden"
              />
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 font-bold pointer-events-none">
                ج.م
              </span>
            </div>
          </div>

          <div className="text-slate-300 hidden sm:block">|</div>

          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700 whitespace-nowrap">
              اليوم:
            </span>
            <div className="px-3 py-1 bg-canvas border border-line rounded-md text-xs font-mono font-bold text-ink">
              {hotelDailyRate ? `${hotelDailyRate} ج.م` : '—'}
            </div>
          </div>
        </div>
      )}

      {activeMainTab === 'work' && (
        <>
          {/* Search & Tabs */}
          <div className="bg-white rounded-xl p-2.5 border border-line shadow-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="relative min-w-0 flex-1">
              <input placeholder="بحث..."
                type="text"
                value={searchWorker} aria-label="بحث"
                onChange={(e) => setSearchWorker(e.target.value)}
                className="w-full pr-3 pl-3 py-1.5 bg-canvas hover:bg-white focus:bg-white border border-line rounded-xl text-xs sm:text-sm font-medium focus:border-slate-400 transition outline-hidden"
              />
              {searchWorker && (
                <button
                  onClick={() => setSearchWorker('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-600"
                >
                  مسح
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold sm:shrink-0">
              <button
                onClick={() => setStatusFilter('all')}
                className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md transition cursor-pointer sm:flex-none ${statusFilter === 'all'
                    ? 'bg-white text-ink shadow-card'
                    : 'text-slate-600 hover:text-ink'
                  }`}
              >
                الكل ({filteredWorkRecords.length})
              </button>

              <button
                onClick={() => setStatusFilter('unpaid')}
                className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md transition cursor-pointer sm:flex-none ${statusFilter === 'unpaid'
                    ? 'bg-white text-ink shadow-card'
                    : 'text-slate-600 hover:text-ink'
                  }`}
              >
                <span>لم يقبض ({metrics.countUnpaid})</span>
              </button>

              <button
                onClick={() => setStatusFilter('paid')}
                className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md transition cursor-pointer sm:flex-none ${statusFilter === 'paid'
                    ? 'bg-white text-ink shadow-card'
                    : 'text-slate-600 hover:text-ink'
                  }`}
              >
                <span>قبض ({metrics.countPaid})</span>
              </button>

              <button
                onClick={() => setStatusFilter('vacation')}
                className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md transition cursor-pointer sm:flex-none ${statusFilter === 'vacation'
                    ? 'bg-white text-ink shadow-card'
                    : 'text-slate-600 hover:text-ink'
                  }`}
              >
                <span>إجازة ({metrics.countVacation})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 no-print shrink-0">
              <button
                type="button"
                onClick={() => openWorkModal()}
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-bold transition cursor-pointer shadow-card"
                title="تسجيل جديد"
                aria-label="تسجيل جديد"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={isExportingPdf || filteredWorkRecords.length === 0}
                className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف الشغل الرسمي"
                aria-label="طباعة"
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'إجمالي المستحق', value: formatCurrency(metrics.totalEntitled) },
              { label: 'قبض', value: formatCurrency(metrics.totalPaid) },
              { label: 'لم يقبض', value: formatCurrency(metrics.totalUnpaid) },
              { label: 'السلف المخصومة', value: formatCurrency(metrics.totalAdvancesDeducted) },
            ].map((item) => (
              <div key={item.label} className="min-w-0 bg-white border border-line rounded-xl px-3 sm:px-4 py-3 shadow-card">
                <div className="text-[11px] font-bold text-slate-500">{item.label}</div>
                <div className="mt-1 break-words tabular-nums font-mono text-base sm:text-lg font-bold text-ink">{item.value}</div>
              </div>
            ))}
          </div>

          {/* Main Table */}
          <div ref={reportRef} className="bg-white rounded-xl border border-line shadow-card overflow-hidden">
            {isLoading ? (
              <LoadingState compact />
            ) : (
              <>
              <div className="hidden sm:block max-w-full overflow-x-auto">
                <table className="w-full text-right text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-brand-800 border-b border-brand-800 text-white font-bold text-xs">
                      <th className="py-3 px-4">الاسم</th>
                      <th className="py-3 px-3">بادئ شغل يوم</th>
                      <th className="py-3 px-3">يوم القبض</th>
                      <th className="py-3 px-3 text-center">الأيام</th>
                      <th className="py-3 px-3 text-center">اليومية</th>
                      <th className="py-3 px-3 text-center">المستحق</th>
                      <th className="py-3 px-3 text-center">السلف</th>
                      <th className="py-3 px-3 text-center">صافي القبض</th>
                      <th className="py-3 px-3 text-center no-print">الحالة</th>
                      <th className="py-3 px-3 text-center no-print">الإجازة والرجوع</th>
                      <th className="py-3 px-3 text-center no-print">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-150">
                    {workPager.items.map((rec) => {
                      const isPaid = rec.status === 'paid';
                      const isVacation = Boolean(rec.is_vacation || rec.notes?.includes('إجازة'));

                      // If paid: use recorded days. If pending: calculate days up to vacation stop date (if on vacation) or today!
                      const effectiveEndDate = isVacation && rec.end_date ? rec.end_date : getTodayString();
                      const daysSoFar = isPaid
                        ? Number(rec.days_count) || 1
                        : computeDays(rec.start_date, effectiveEndDate);

                      const rate = Number(rec.daily_rate) || Number(hotelDailyRate) || 400;
                      const currentTotal = isPaid
                        ? Number(rec.total_amount) || daysSoFar * rate
                        : daysSoFar * rate;

                      const driverAdvances = allocatedAdvancesFor(rec);
                      const netPayable = Math.max(0, currentTotal - driverAdvances);

                      return (
                        <tr
                          key={rec.id}
                          className={`hover:bg-canvas/80 transition ${isVacation ? 'bg-canvas/60' : ''
                            }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="min-w-0 break-words font-bold text-ink text-sm">
                                {rec.worker_name}
                              </span>
                              {isVacation && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-slate-200 text-slate-700">
                                  <span>إجازة</span>
                                </span>
                              )}
                            </div>
                            {rec.vehicle_name && (
                              <div className="text-2xs text-slate-500 mt-0.5">
                                <span>{rec.vehicle_name}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-bold text-ink font-mono text-xs">
                              {formatArabicDate(rec.start_date)}
                            </div>
                            <span className="text-2xs text-slate-400">
                              {getArabicDayName(rec.start_date)}
                            </span>
                          </td>

                          {/* يوم القبض / التوقف */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isPaid ? (
                              <button
                                type="button"
                                onClick={() => openPayoutModal(rec)}
                                className="text-right group cursor-pointer"
                                title="تعديل القبض"
                              >
                                <div className="font-bold text-ink group-hover:underline font-mono text-xs">
                                  {formatArabicDate(rec.payout_date || rec.end_date)}
                                </div>
                                <span className="text-2xs text-slate-500">
                                  {getArabicDayName(rec.payout_date || rec.end_date)}
                                </span>
                              </button>
                            ) : isVacation && rec.end_date ? (
                              <div>
                                <div className="font-bold text-slate-700 font-mono text-xs">
                                  {formatArabicDate(rec.end_date)}
                                </div>
                                <span className="text-2xs text-slate-500">
                                  توقف للإجازة ({getArabicDayName(rec.end_date)})
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openPayoutModal(rec)}
                                className="text-xs text-slate-500 hover:text-ink font-medium cursor-pointer hover:underline"
                                title="تاريخ القبض"
                              >
                                مستمر حتى اليوم
                              </button>
                            )}
                          </td>

                          {/* عدد الأيام */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-xs font-mono bg-slate-100 text-slate-800 border border-line">
                              {daysSoFar} يوم
                            </span>
                          </td>

                          {/* اليومية */}
                          <td className="py-3 px-3 text-center whitespace-nowrap font-mono font-bold text-slate-700 text-xs">
                            {formatCurrency(rate)}
                          </td>

                          {/* المستحق الإجمالي */}
                          <td className="py-3 px-3 text-center whitespace-nowrap font-mono font-bold text-xs text-slate-700">
                            {formatCurrency(currentTotal)}
                          </td>

                          {/* السلف المسجلة على السائق */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1">
                              {driverAdvances > 0 ? (
                                <span className="font-mono font-bold text-slate-600 text-xs px-2 py-0.5 rounded-md bg-canvas border border-line">
                                  {formatCurrency(driverAdvances)}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono text-xs">—</span>
                              )}
                              <button
                                type="button"
                                onClick={() => openAdvanceModal(rec.worker_name)}
                                className="p-1 rounded-md text-slate-400 hover:text-ink hover:bg-slate-100 transition cursor-pointer no-print"
                                title={`تسجيل سلفة لـ ${rec.worker_name}`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>

                          {/* صافي القبض / المتبقي بعد خصم السلف */}
                          <td className="py-3 px-3 text-center whitespace-nowrap font-mono font-bold text-sm text-ink">
                            {formatCurrency(netPayable)}
                          </td>

                          {/* الحالة (القبض): مربع اختيار بعلامة صح باللون الطبيعي الهادئ للموقع */}
                          <td className="py-3 px-3 text-center whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-1.5">
                              <label
                                className={`inline-flex items-center gap-2 px-3 py-1 rounded-md border text-xs font-bold cursor-pointer select-none transition ${isPaid
                                    ? 'bg-slate-100 border-slate-300 text-ink'
                                    : 'bg-white border-slate-300 hover:bg-canvas text-slate-600'
                                  }`}
                                title={
                                  isPaid
                                    ? 'قبض'
                                    : 'تعليم قبض'
                                }
                              >
                                <input
                                  type="checkbox"
                                  checked={isPaid}
                                  onChange={() => handleTogglePaidCheckbox(rec)}
                                  className="w-4 h-4 accent-slate-900 rounded border-slate-300 cursor-pointer"
                                />
                                <span>قبض</span>
                              </label>
                            </div>
                          </td>

                          {/* الإجازة والرجوع: تحكم واضح ومباشر بدون تكرار أو تعليق */}
                          <td className="py-3 px-3 text-center whitespace-nowrap no-print">
                            {!isVacation ? (
                              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-line text-xs font-semibold">
                                <span className="px-2.5 py-0.5 rounded bg-white text-ink font-bold shadow-card">
                                  شغال
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openVacationModal(rec)}
                                  className="px-2.5 py-0.5 rounded text-slate-600 hover:text-ink transition cursor-pointer"
                                  title="نزول إجازة"
                                >
                                  إجازة
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-300 text-xs font-semibold">
                                <button
                                  type="button"
                                  onClick={() => openReturnModal(rec)}
                                  className="px-2.5 py-0.5 rounded text-slate-700 hover:text-ink hover:bg-white transition cursor-pointer font-bold"
                                  title="تسجيل رجوع من الإجازة"
                                >
                                  رجوع للشغل
                                </button>
                                <span className="px-2.5 py-0.5 rounded bg-slate-800 text-white font-bold shadow-card">
                                  في إجازة
                                </span>
                              </div>
                            )}
                          </td>

                          {/* الإجراءات */}
                          <td className="py-3 px-3 text-center whitespace-nowrap no-print">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => openWorkModal(rec)}
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded-md transition cursor-pointer"
                                title="تعديل"
                              >
                                تعديل
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setItemToDelete({
                                    type: 'work',
                                    id: rec.id,
                                    label: `سجل عمل ${rec.worker_name}`,
                                  })
                                }
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded-md transition cursor-pointer"
                                title="حذف"
                              >
                                حذف
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile: each person as a card, every figure and control kept */}
              <div className="sm:hidden divide-y divide-slate-100">
                {workPager.items.map((rec) => {
                  const isPaid = rec.status === 'paid';
                  const isVacation = Boolean(rec.is_vacation || rec.notes?.includes('إجازة'));
                  const effectiveEndDate = isVacation && rec.end_date ? rec.end_date : getTodayString();
                  const daysSoFar = isPaid ? Number(rec.days_count) || 1 : computeDays(rec.start_date, effectiveEndDate);
                  const rate = Number(rec.daily_rate) || Number(hotelDailyRate) || 400;
                  const currentTotal = isPaid ? Number(rec.total_amount) || daysSoFar * rate : daysSoFar * rate;
                  const driverAdvances = allocatedAdvancesFor(rec);
                  const netPayable = Math.max(0, currentTotal - driverAdvances);
                  return (
                    <div key={rec.id} className={`p-3 space-y-2 text-xs ${isVacation ? 'bg-canvas/60' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-ink text-sm">{rec.worker_name}</span>
                          {isVacation && (
                            <span className="mr-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-slate-200 text-slate-700">
                              إجازة
                            </span>
                          )}
                          {rec.vehicle_name && <div className="text-2xs text-slate-500 mt-0.5">{rec.vehicle_name}</div>}
                        </div>
                        <span className="text-left whitespace-nowrap">
                          <span className="block text-[10px] text-slate-500">صافي القبض</span>
                          <span className="font-mono font-bold text-ink text-sm">{formatCurrency(netPayable)}</span>
                        </span>
                      </div>
                      <div className="text-slate-600">
                        بادئ شغل يوم{' '}
                        <span className="font-mono text-ink font-bold">{formatArabicDate(rec.start_date)}</span>{' '}
                        <span className="text-slate-400">{getArabicDayName(rec.start_date)}</span>
                      </div>
                      <div className="text-slate-600">
                        {isPaid ? (
                          <button type="button" onClick={() => openPayoutModal(rec)} className="text-right cursor-pointer">
                            يوم القبض:{' '}
                            <span className="font-mono font-bold text-ink">{formatArabicDate(rec.payout_date || rec.end_date)}</span>
                          </button>
                        ) : isVacation && rec.end_date ? (
                          <span>
                            توقف للإجازة:{' '}
                            <span className="font-mono font-bold text-slate-700">{formatArabicDate(rec.end_date)}</span>
                          </span>
                        ) : (
                          <button type="button" onClick={() => openPayoutModal(rec)} className="text-slate-500 hover:underline cursor-pointer">
                            مستمر حتى اليوم
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 font-mono text-center bg-canvas rounded-lg py-1.5 [&>div]:min-w-0 [&>div]:break-words">
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">الأيام</div>
                          <div className="text-slate-800">{daysSoFar}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">اليومية</div>
                          <div className="text-slate-800">{formatCurrency(rate)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">المستحق</div>
                          <div className="text-slate-800">{formatCurrency(currentTotal)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 font-sans">السلف</div>
                          <div className="text-slate-800">{driverAdvances > 0 ? formatCurrency(driverAdvances) : '—'}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 no-print">
                        <label
                          className={`inline-flex items-center gap-2 px-3 py-1 rounded-md border text-xs font-bold cursor-pointer select-none ${
                            isPaid ? 'bg-slate-100 border-slate-300 text-ink' : 'bg-white border-slate-300 text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isPaid}
                            onChange={() => handleTogglePaidCheckbox(rec)}
                            className="w-4 h-4 accent-slate-900 rounded border-slate-300 cursor-pointer"
                          />
                          <span>قبض</span>
                        </label>
                        {!isVacation ? (
                          <button type="button" onClick={() => openVacationModal(rec)} className="px-3 py-1 rounded-md border border-slate-300 text-slate-700 font-semibold cursor-pointer">
                            إجازة
                          </button>
                        ) : (
                          <button type="button" onClick={() => openReturnModal(rec)} className="px-3 py-1 rounded-md border border-slate-300 text-slate-800 font-bold cursor-pointer">
                            رجوع للشغل
                          </button>
                        )}
                        <button type="button" onClick={() => openAdvanceModal(rec.worker_name)} className="px-3 py-1 rounded-md border border-slate-300 text-slate-700 font-semibold cursor-pointer">
                          سلفة +
                        </button>
                        <span className="flex-1" />
                        <button type="button" onClick={() => openWorkModal(rec)} className="px-2 py-1 text-slate-600 font-semibold cursor-pointer">
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete({ type: 'work', id: rec.id, label: `سجل عمل ${rec.worker_name}` })}
                          className="px-2 py-1 text-slate-600 font-semibold cursor-pointer"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <Pager pager={workPager} />
              </>
            )}
          </div>
        </>
      )}

      {/* =========================================================================
          TAB 2: HOTEL DRIVER ADVANCES (سلف ومسحوبات سائقي الفنادق)
          ========================================================================= */}
      {activeMainTab === 'advances' && (
        <div className="bg-white rounded-xl border border-line shadow-card p-4 sm:p-5 space-y-4">
          {/* Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-150">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <div className="min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-line shadow-card">
                <span className="text-2xs text-slate-500 block font-medium">إجمالي السلف</span>
                <span className="break-words tabular-nums text-sm sm:text-base font-bold font-mono text-ink">
                  {formatCurrency(totalAdvancesAmount)}
                </span>
              </div>
              <div className="min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-line shadow-card">
                <span className="text-2xs text-slate-500 block font-medium">عدد السلف المسجلة</span>
                <span className="text-sm sm:text-base font-bold font-mono text-slate-700">
                  {filteredAdvances.length} سلفة
                </span>
              </div>
            </div>

            <div className="flex w-full items-center gap-2 no-print sm:w-auto sm:shrink-0">
              <button
                type="button"
                onClick={() => openAdvanceModal()}
                className="flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-card"
                title="تسجيل سلفة"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>تسجيل سلفة جديدة</span>
              </button>

              <button
                type="button"
                onClick={handleExportAdvancesPdf}
                disabled={isExportingAdvancesPdf || filteredAdvances.length === 0}
                className="download-action p-2 bg-slate-800 hover:bg-brand-800 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف السلف"
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Table */}
          {filteredAdvances.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-xs font-medium">
              لا توجد سلف
            </div>
          ) : (
            <div className="max-w-full overflow-x-auto">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead>
                  <tr className="bg-brand-800 border-b border-brand-800 text-white font-bold text-xs">
                    <th className="py-3 px-3 w-12 text-center">م</th>
                    <th className="py-3 px-3">التاريخ</th>
                    <th className="py-3 px-4">السائق / العامل</th>
                    <th className="py-3 px-3">الفندق</th>
                    <th className="py-3 px-3 text-center">المبلغ</th>
                    <th className="py-3 px-3 text-center no-print">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-150">
                  {advPager.items.map((adv, idx) => (
                    <tr key={adv.id} className="hover:bg-canvas transition">
                      <td className="py-3 px-3 text-center font-mono text-slate-500 text-xs">
                        {advPager.offset + idx + 1}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-bold text-ink font-mono text-xs">
                          {formatArabicDate(adv.date)}
                        </div>
                        <span className="text-2xs text-slate-400">
                          {getArabicDayName(adv.date)}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-ink break-words">
                        {adv.worker_name}
                      </td>
                      <td className="py-3 px-3 text-slate-600 text-xs">
                        {adv.hotel_name}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-600 text-sm">
                        {formatCurrency(adv.amount)}
                      </td>
                      <td className="py-3 px-3 text-center no-print whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRepayAdvance(adv)}
                            className="px-2 py-1 text-xs font-bold text-brand-800 hover:bg-brand-50 rounded-md transition cursor-pointer"
                          >
                            تسديد
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdvanceModal(undefined, adv)}
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded-md transition cursor-pointer"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                type: 'advance',
                                id: adv.id,
                                label: `سلفة ${adv.worker_name} بمبلغ ${formatCurrency(adv.amount)}`,
                              })
                            }
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded-md transition cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager pager={advPager} />
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 3: DEDICATED VEHICLE EXPENSES SECTION (جدول مصاريف وطلبات سيارات الفندق)
          ========================================================================= */}
      {activeMainTab === 'vehicle_expenses' && (
        <div className="bg-white rounded-xl border border-line shadow-card p-4 sm:p-5 space-y-4">
          {/* Period Filter Bar Only */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-150 text-xs">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="flex w-full bg-slate-100 p-1 rounded-xl border border-line sm:w-auto">
                <button
                  type="button"
                  onClick={() => setExpenseFilterMode('month')}
                  className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md font-bold transition cursor-pointer sm:flex-none ${expenseFilterMode === 'month'
                      ? 'bg-white text-ink shadow-card'
                      : 'text-slate-600 hover:text-ink'
                    }`}
                >
                  بالشهر
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseFilterMode('custom')}
                  className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md font-bold transition cursor-pointer sm:flex-none ${expenseFilterMode === 'custom'
                      ? 'bg-white text-ink shadow-card'
                      : 'text-slate-600 hover:text-ink'
                    }`}
                >
                  فترة محددة
                </button>
              </div>

              {expenseFilterMode === 'month' ? (
                <div className="flex items-center gap-2">
                  <select
                    value={expenseMonth}
                    onChange={(e) => setExpenseMonth(Number(e.target.value))}
                    className="min-w-0 flex-1 sm:flex-none px-3 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-slate-400 outline-hidden"
                  >
                    {ARABIC_MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={expenseYear}
                    onChange={(e) => setExpenseYear(Number(e.target.value))}
                    className="min-w-0 flex-1 sm:flex-none px-3 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold font-mono text-slate-800 focus:bg-white focus:border-slate-400 outline-hidden"
                  >
                    {[2024, 2025, 2026, 2027, 2028].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">من:</span>
                    <input
                      type="date"
                      value={expenseStartDate}
                      onChange={(e) => setExpenseStartDate(e.target.value)}
                      className="min-w-0 flex-1 sm:flex-none px-2.5 py-1.5 bg-canvas border border-line rounded-xl text-xs font-mono font-medium focus:bg-white focus:border-slate-400 outline-hidden"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">إلى:</span>
                    <input
                      type="date"
                      value={expenseEndDate}
                      onChange={(e) => setExpenseEndDate(e.target.value)}
                      className="min-w-0 flex-1 sm:flex-none px-2.5 py-1.5 bg-canvas border border-line rounded-xl text-xs font-mono font-medium focus:bg-white focus:border-slate-400 outline-hidden"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 no-print shrink-0">
              <button
                type="button"
                onClick={() => openVehicleExpenseModal()}
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-bold transition cursor-pointer shadow-card"
                title="إضافة مصروف / طلب سيارة"
                aria-label="إضافة مصروف / طلب سيارة"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>

              <button
                type="button"
                onClick={handleExportVehicleExpensesPdf}
                disabled={isExportingVehiclePdf || filteredVehicleExpenses.length === 0}
                className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف مصاريف السيارات"
                aria-label="طباعة كشف مصاريف السيارات"
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'إجمالي مصاريف سيارات الفندق', value: formatCurrency(totalVehicleExpensesCost) },
              { label: 'عدد السجلات', value: String(filteredVehicleExpenses.length) },
            ].map((item) => (
              <div key={item.label} className="min-w-0 bg-white border border-line rounded-xl px-3 sm:px-4 py-3 shadow-card">
                <div className="text-[11px] font-bold text-slate-500">{item.label}</div>
                <div className="mt-1 break-words tabular-nums font-mono text-base sm:text-lg font-bold text-ink">{item.value}</div>
              </div>
            ))}
          </div>

          {/* Vehicle Expenses Table */}
          <div className="max-w-full overflow-x-auto border border-line rounded-xl">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-brand-800 border-b border-brand-800 text-white font-bold">
                  <th className="py-2.5 px-3 text-center w-12">م</th>
                  <th className="py-2.5 px-3">التاريخ</th>
                  <th className="py-2.5 px-3">الصيانة</th>
                  <th className="py-2.5 px-3">السواق</th>
                  <th className="py-2.5 px-3 text-center">المبلغ</th>
                  <th className="py-2.5 px-3 text-center no-print w-28">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVehicleExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                      لا يوجد
                    </td>
                  </tr>
                ) : (
                  vexpPager.items.map((exp, idx) => (
                    <tr key={exp.id} className="hover:bg-canvas/80 transition">
                      <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-xs">
                        {vexpPager.offset + idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {formatArabicDate(exp.date)}
                      </td>
                      <td className="py-2.5 px-3 text-ink font-medium">
                        <div className="break-words font-semibold text-ink">{exp.description}</div>
                        {exp.vehicle_name && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {exp.vehicle_name}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                        {exp.driver_name || exp.vehicle_name || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-ink font-mono text-xs whitespace-nowrap">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-center no-print whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openVehicleExpenseModal(exp)}
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                            title="تعديل"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                type: 'vehicle_expense',
                                id: exp.id,
                                label: `مصروف (${exp.description}) بقيمة ${exp.amount} ج.م`,
                              })
                            }
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                            title="حذف"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredVehicleExpenses.length > 0 && (
                <tfoot>
                  <tr className="bg-canvas border-t border-line font-bold text-ink">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      الإجمالي:
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-ink text-sm">
                      {formatCurrency(totalVehicleExpensesCost)}
                    </td>
                    <td className="no-print"></td>
                  </tr>
                </tfoot>
              )}
            </table>
            <Pager pager={vexpPager} />
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 3: DEDICATED FUEL SECTION (سجلات الجاز والبنزين لكل فندق على حدة)
          ========================================================================= */}
      {activeMainTab === 'fuel' && (
        <div ref={fuelReportRef} className="bg-white rounded-xl border border-line shadow-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-150 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-ink text-sm sm:text-base">
                {activeHotelName !== 'all' ? `${activeHotelName}` : 'كل الفنادق'}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2 no-print">
              {/* Add Fuel: Icon only (+) on the right */}
              <button
                type="button"
                onClick={() => openFuelModal()}
                className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-bold transition cursor-pointer shadow-card"
                title="إضافة تفويل جديد"
                aria-label="إضافة تفويل جديد"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </button>

              {/* Export Fuel PDF: to the left of Add */}
              <button
                type="button"
                onClick={handleExportFuelPdf}
                disabled={isExportingFuelPdf || filteredFuelRecords.length === 0}
                className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف الجاز"
                aria-label="طباعة كشف الجاز"
              >
                <Printer className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Fuel Summary Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 bg-white rounded-xl p-3 sm:p-4 border border-line shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block mb-0.5">إجمالي تكلفة الجاز</span>
              <div className="break-words tabular-nums text-base sm:text-xl font-bold text-ink font-mono">
                {formatCurrency(totalFuelCost)}
              </div>
            </div>

            <div className="min-w-0 bg-white rounded-xl p-3 sm:p-4 border border-line shadow-card">
              <span className="text-[11px] font-bold text-slate-500 block mb-0.5">الإجمالي</span>
              <div className="break-words tabular-nums text-base sm:text-xl font-bold text-ink font-mono">
                {filteredFuelRecords.reduce((sum, f) => sum + (Number(f.fuel_liters) || 0), 0)} لتر
              </div>
            </div>
          </div>

          {filteredFuelRecords.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs bg-canvas rounded-xl border border-dashed border-line">
              لا يوجد
            </div>
          ) : (
            <div className="max-w-full overflow-x-auto border border-line rounded-xl">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-brand-800 border-b border-brand-800 text-white font-bold">
                    <th className="py-2.5 px-3">التاريخ</th>
                    <th className="py-2.5 px-3">السائق</th>
                    <th className="py-2.5 px-3">السيارة</th>
                    <th className="py-2.5 px-3 text-center">كمية الجاز</th>
                    <th className="py-2.5 px-3 text-center">سعر اللتر</th>
                    <th className="py-2.5 px-3 text-center">الدخان (مبلغ)</th>
                    <th className="py-2.5 px-3 text-center">الإجمالي</th>
                    <th className="py-2.5 px-3 text-center no-print">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fuelPager.items.map((fuel) => (
                    <tr key={fuel.id} className="hover:bg-canvas/80">
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {formatArabicDate(fuel.date)}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-ink">
                        {fuel.worker_name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 font-medium">
                        {fuel.vehicle_name || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-ink">
                        {fuel.fuel_liters} لتر
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                        {fuel.fuel_price_per_liter ? `${fuel.fuel_price_per_liter} ج.م` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-700 font-bold">
                        {fuel.fuel_smoke_amount !== undefined
                          ? formatCurrency(fuel.fuel_smoke_amount)
                          : (fuel.fuel_smoke_per_liter && fuel.fuel_liters ? formatCurrency(Math.round(fuel.fuel_smoke_per_liter * fuel.fuel_liters)) : '0 ج.م')}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-800 font-mono">
                        {formatCurrency(fuel.total_cost)}
                      </td>
                      <td className="py-2.5 px-3 text-center no-print">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openFuelModal(fuel)}
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-700 hover:bg-canvas rounded transition cursor-pointer"
                            title="تعديل"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                type: 'fuel',
                                id: fuel.id,
                                label: `تفويلة جاز لـ ${fuel.worker_name} بمبلغ ${fuel.total_cost} ج.م`,
                              })
                            }
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                            title="حذف"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager pager={fuelPager} />
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          MODAL 1: REGISTER WORKER (الشخص وبادئ من يوم كام وأنه لسة مقبضش، بدون ملاحظات)
          ========================================================================= */}
      {isWorkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-sm border border-line animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-medium text-ink">
                  {editingWorkRecord ? 'تعديل شغل شخص' : 'تسجيل جديد'}
                </h3>
                <span className="text-2xs text-slate-700 font-normal block">
                  فندق {activeHotelName}
                </span>
              </div>
              <button
                onClick={() => setIsWorkModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWork} className="space-y-4 mt-4">
              {workFormError && (
                <div className="p-2.5 rounded-xl bg-canvas border border-line text-slate-800 text-xs font-normal">
                  {workFormError}
                </div>
              )}

              {/* 1. Worker Name */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1.5">
                  اسم السائق <span className="text-slate-500"></span>
                </label>
                <input
                  type="text"
                  value={workWorkerName}
                  onChange={(e) => setWorkWorkerName(e.target.value)}
                  list="hotel-work-drivers-list"
                  className="w-full px-3.5 py-2.5 bg-canvas border border-line rounded-xl text-sm font-normal text-ink focus:bg-white focus:ring-2 focus:ring-slate-200 focus:border-slate-300 transition outline-hidden"
                  required
                  autoFocus
                />
                <datalist id="hotel-work-drivers-list">
                  {hotelDriversList.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              {/* 2. Start Date */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1.5">
                  بادئ شغل يوم <span className="text-slate-500">*</span>
                </label>
                <input
                  type="date"
                  value={workStartDate}
                  onChange={(e) => setWorkStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-canvas border border-line rounded-xl text-xs sm:text-sm font-normal text-ink focus:bg-white focus:ring-2 focus:ring-slate-200 focus:border-slate-300 outline-hidden"
                  required
                />
                <span className="text-2xs text-slate-500 font-normal mt-1 block">
                  اليوم: {getArabicDayName(workStartDate)}
                </span>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-150">
                <button
                  type="button"
                  onClick={() => setIsWorkModalOpen(false)}
                  className="px-4 py-2 text-xs font-normal text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingWork}
                  className="px-5 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-normal shadow-card transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingWork ? 'جاري الحفظ...' : editingWorkRecord ? 'حفظ التعديلات' : 'تسجيل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {payoutRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-sm border border-line animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-medium text-ink">
                  تخليص حساب
                </h3>
                <span className="text-2xs text-slate-500 font-normal block">
                  {payoutRecord.worker_name} ({payoutRecord.hotel_name})
                </span>
              </div>
              <button
                onClick={() => setPayoutRecord(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              {/* Information Card: Start Date */}
              <div className="p-3 bg-canvas rounded-xl border border-line flex items-center justify-between">
                <div>
                  <span className="text-2xs font-normal text-slate-500 block">
                    بادئ شغل من يوم:
                  </span>
                  <div className="text-sm font-normal text-ink font-mono">
                    {formatArabicDate(payoutRecord.start_date)}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md text-2xs font-normal bg-white text-slate-700 border border-line">
                  {getArabicDayName(payoutRecord.start_date)}
                </span>
              </div>

              {/* Payout Date: "اليوم اللي إحنا فيه" */}
              <div>
                <label className="block text-xs font-normal text-slate-800 mb-1.5">
                  تاريخ القبض : <span className="text-slate-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-canvas border border-line rounded-xl text-sm font-normal text-ink focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-line outline-hidden"
                    required
                  />
                </div>
                <div className="flex items-center justify-between text-2xs font-normal text-slate-500 mt-1">
                  <span>اليوم: {getArabicDayName(payoutDate)}</span>
                </div>
              </div>

              {/* Editable Live Rates for this Payout */}
              <div className="p-3 bg-canvas rounded-xl border border-line space-y-2">
                <div className="flex items-center justify-between">
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-2xs text-slate-500 font-normal block mb-1">قبض الشهر</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={payoutCustomMonthlyRate}
                      onChange={(e) => {
                        const val = e.target.value === '' ? '' : Number(e.target.value);
                        setPayoutCustomMonthlyRate(val);
                        if (val !== '' && Number(val) > 0) {
                          setPayoutCustomDailyRate(Math.round((Number(val) / 30) * 100) / 100);
                        } else {
                          setPayoutCustomDailyRate('');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-normal font-mono outline-hidden focus:border-line"
                    />
                  </div>

                  <div>
                    <span className="text-2xs text-slate-500 font-normal block mb-1">اليوم</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={payoutCustomDailyRate}
                      onChange={(e) => {
                        const val = e.target.value === '' ? '' : Number(e.target.value);
                        setPayoutCustomDailyRate(val);
                        if (val !== '' && Number(val) > 0) {
                          setPayoutCustomMonthlyRate(Math.round(Number(val) * 30));
                        } else {
                          setPayoutCustomMonthlyRate('');
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-normal font-mono outline-hidden focus:border-line"
                    />
                  </div>
                </div>
              </div>

              {/* Automatic Live Calculation Box */}
              <div className="p-4 bg-canvas/70 border border-line rounded-xl space-y-3">
                <div className="grid grid-cols-2 gap-2 text-center pb-2.5 border-b border-line/80">
                  <div>
                    <span className="text-2xs font-normal text-slate-600 block mb-0.5">
                      عدد الأيام
                    </span>
                    <span className="text-base sm:text-lg font-bold text-emerald-900 font-mono">
                      {payoutCalculation.days} يوم
                    </span>
                  </div>

                  <div>
                    <span className="text-2xs font-normal text-slate-600 block mb-0.5">
                      اليومية
                    </span>
                    <span className="text-base sm:text-lg font-bold text-ink font-mono">
                      {formatCurrency(payoutCalculation.dailyRate)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center pb-2 border-b border-line/80">
                  <div>
                    <span className="text-2xs font-medium text-slate-600 block mb-0.5">
                      المستحق الإجمالي
                    </span>
                    <span className="text-sm sm:text-base font-bold text-ink font-mono">
                      {formatCurrency(payoutCalculation.total)}
                    </span>
                  </div>

                  <div>
                    <span className="text-2xs font-bold text-slate-600 block mb-0.5">
                      (-) السلف المسجلة
                    </span>
                    <span className="text-sm sm:text-base font-bold text-slate-600 font-mono">
                      {formatCurrency(payoutCalculation.advances)}
                    </span>
                  </div>
                </div>

                <div className="text-center pt-0.5">
                  <span className="text-xs font-bold text-emerald-900 block mb-1">
                    صافي القبض النهائي
                  </span>
                  <div className="text-2xl sm:text-3xl font-bold text-slate-800 font-mono">
                    {formatCurrency(payoutCalculation.netTotal)}
                  </div>
                  {payoutCalculation.advances > 0 && (
                    <span className="text-2xs text-slate-500 font-normal block mt-1">
                      (تم خصم {formatCurrency(payoutCalculation.advances)} سلف من إجمالي المستحق)
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2 border-t border-slate-150">
                <button
                  type="button"
                  onClick={handleConfirmPayout}
                  disabled={isSavingPayout}
                  className="w-full py-2.5 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-sm font-normal shadow-card transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>{isSavingPayout ? 'جاري التأكيد...' : 'تخليص حساب'}</span>
                </button>

                {payoutRecord.status === 'paid' && (
                  <button
                    type="button"
                    onClick={handleRevertPayout}
                    disabled={isSavingPayout}
                    className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-slate-300 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>إلغاء القبض</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPayoutRecord(null)}
                  className="w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: VACATION (تسجيل نزول إجازة وإيقاف عداد الأيام)
          ========================================================================= */}
      {vacationModalRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/50 backdrop-blur-xs"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div>
                <h3 className="text-base font-bold text-ink">
                  تسجيل نزول إجازة
                </h3>
                <span className="text-xs text-slate-500 font-medium block mt-0.5">
                  {vacationModalRecord.worker_name} ({vacationModalRecord.hotel_name})
                </span>
              </div>
              <button
                onClick={() => setVacationModalRecord(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmVacation} className="space-y-4 mt-4">
              <div className="p-3 bg-canvas rounded-xl border border-line flex items-center justify-between text-xs">
                <span className="text-slate-600 font-normal">بادئ شغل من يوم:</span>
                <span className="font-normal text-slate-800 font-mono">
                  {formatArabicDate(vacationModalRecord.start_date)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1.5">
                  تاريخ نزول الإجازة:
                </label>
                <input
                  type="date"
                  value={vacationStopDate}
                  onChange={(e) => setVacationStopDate(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-slate-300 rounded-xl text-xs font-normal text-ink font-mono focus:bg-white focus:border-slate-500 outline-hidden"
                  required
                />
                <span className="text-[11px] text-slate-500 mt-1 block">
                  إجمالي أيام الشغل حتى الإجازة:{' '}
                  <span className="text-ink font-mono font-normal">
                    {computeDays(vacationModalRecord.start_date, vacationStopDate)} يوم
                  </span>
                </span>
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-line bg-canvas hover:bg-slate-100/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={vacationMarkPaid}
                  onChange={(e) => setVacationMarkPaid(e.target.checked)}
                  className="w-4 h-4 accent-slate-900 rounded border-slate-300 cursor-pointer"
                />
                <span className="text-xs font-normal text-slate-800">
                  قبض حساب الفترة دي قبل نزول الإجازة
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setVacationModalRecord(null)}
                  className="px-3.5 py-2 text-xs font-normal text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingVacation}
                  className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-normal transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingVacation ? 'جاري الحفظ...' : 'تأكيد الإجازة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: RETURN FROM VACATION (تسجيل رجوع من الإجازة)
          ========================================================================= */}
      {returnModalRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/50 backdrop-blur-xs"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-sm w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div>
                <h3 className="text-base font-medium text-ink">
                  تسجيل رجوع للشغل
                </h3>
                <span className="text-xs text-slate-500 font-normal block mt-0.5">
                  {returnModalRecord.worker_name} ({returnModalRecord.hotel_name})
                </span>
              </div>
              <button
                onClick={() => setReturnModalRecord(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReturn} className="space-y-4 mt-4">
              <div className="space-y-2">
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${returnMode === 'new_period'
                      ? 'bg-slate-100 border-slate-400 text-ink'
                      : 'bg-white border-line text-slate-700 hover:bg-canvas'
                    }`}
                >
                  <input
                    type="radio"
                    name="returnMode"
                    checked={returnMode === 'new_period'}
                    onChange={() => setReturnMode('new_period')}
                    className="mt-0.5 accent-slate-900 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-normal block">بداية فترة شغل جديدة</span>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${returnMode === 'resume_same'
                      ? 'bg-slate-100 border-slate-400 text-ink'
                      : 'bg-white border-line text-slate-700 hover:bg-canvas'
                    }`}
                >
                  <input
                    type="radio"
                    name="returnMode"
                    checked={returnMode === 'resume_same'}
                    onChange={() => setReturnMode('resume_same')}
                    className="mt-0.5 accent-slate-900 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-normal block">استكمال نفس الفترة الحالية</span>
                  </div>
                </label>
              </div>

              {returnMode === 'new_period' && (
                <div>
                  <label className="block text-xs font-normal text-slate-700 mb-1.5">
                    تاريخ الرجوع وبداية الشغل:
                  </label>
                  <input
                    type="date"
                    value={returnStartDate}
                    onChange={(e) => setReturnStartDate(e.target.value)}
                    className="w-full px-3 py-2 bg-canvas border border-slate-300 rounded-xl text-xs font-normal text-ink font-mono focus:bg-white focus:border-slate-500 outline-hidden"
                    required
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    اليوم: {getArabicDayName(returnStartDate)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setReturnModalRecord(null)}
                  className="px-3.5 py-2 text-xs font-normal text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingReturn}
                  className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-normal transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingReturn ? 'جاري الحفظ...' : 'تأكيد الرجوع'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isFuelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-medium text-ink">
                  {editingFuelRecord ? 'تعديل تفويل جاز' : 'تفويل جاز'}
                </h3>
                <span className="text-2xs text-slate-500 font-normal">
                  فندق: {activeHotelName}
                </span>
              </div>
              <button
                onClick={() => setIsFuelModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFuel} className="space-y-3 mt-3.5">
              {fuelFormError && (
                <div className="p-2.5 rounded-xl bg-canvas border border-line text-slate-800 text-xs font-normal">
                  {fuelFormError}
                </div>
              )}

              {/* 1. Date */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  تاريخ التفويل <span className="text-slate-500">*</span>
                </label>
                <input
                  type="date"
                  value={fuelDate}
                  onChange={(e) => setFuelDate(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-normal focus:bg-white focus:ring-2 focus:ring-slate-200 outline-hidden"
                  required
                />
              </div>

              {/* 2. Worker Name */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  الاسم<span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  value={fuelWorkerName}
                  onChange={(e) => setFuelWorkerName(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-sm font-normal focus:bg-white focus:ring-2 focus:ring-slate-200 outline-hidden"
                  required
                />
              </div>

              {/* 3. Liters, Price, Smoke Amount, Total */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-canvas/50 rounded-xl border border-slate-300">
                <div>
                  <label className="block text-2xs font-normal text-slate-700 mb-1">
                    اللترات
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={fuelLiters}
                    onChange={(e) => {
                      const l = e.target.value === '' ? '' : Number(e.target.value);
                      setFuelLiters(l);
                      if (l !== '' && fuelPricePerLiter !== '') {
                        const smokeAmt = fuelSmokeAmount === '' ? 0 : Number(fuelSmokeAmount);
                        setFuelTotalCost(Math.round(Number(l) * Number(fuelPricePerLiter) + smokeAmt));
                      }
                    }}
                    className="w-full px-2 py-1.5 bg-white border border-line rounded-xl text-xs font-normal text-ink font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="block text-2xs font-normal text-slate-700 mb-1">
                    سعر اللتر
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.05"
                    value={fuelPricePerLiter}
                    onChange={(e) => {
                      const p = e.target.value === '' ? '' : Number(e.target.value);
                      setFuelPricePerLiter(p);
                      if (fuelLiters !== '' && p !== '') {
                        const smokeAmt = fuelSmokeAmount === '' ? 0 : Number(fuelSmokeAmount);
                        setFuelTotalCost(Math.round(Number(fuelLiters) * Number(p) + smokeAmt));
                      }
                    }}
                    className="w-full px-2 py-1.5 bg-white border border-line rounded-xl text-xs font-normal text-ink font-mono"
                  />
                </div>

                <div>
                  <label className="block text-2xs font-normal text-slate-700 mb-1">
                    مبلغ الدخان
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={fuelSmokeAmount}
                    onChange={(e) => {
                      const s = e.target.value === '' ? '' : Number(e.target.value);
                      setFuelSmokeAmount(s);
                      if (fuelLiters !== '' && fuelPricePerLiter !== '') {
                        const smokeAmt = s === '' ? 0 : Number(s);
                        setFuelTotalCost(Math.round(Number(fuelLiters) * Number(fuelPricePerLiter) + smokeAmt));
                      }
                    }}
                    className="w-full px-2 py-1.5 bg-white border border-line rounded-xl text-xs font-normal text-ink font-mono"
                  />
                </div>

                <div>
                  <label className="block text-2xs font-normal text-slate-700 mb-1">
                    الإجمالي
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={fuelTotalCost}
                    onChange={(e) => setFuelTotalCost(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-2 py-1.5 bg-white border border-line rounded-xl text-xs font-normal text-slate-800 font-mono"
                    required
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-150">
                <button
                  type="button"
                  onClick={() => setIsFuelModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-normal text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingFuel}
                  className="px-5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-normal transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingFuel ? 'جاري الحفظ...' : editingFuelRecord ? 'حفظ التعديلات' : 'حفظ '}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: VEHICLE EXPENSES (تسجيل وتعديل مصاريف وطلبات سيارات الفندق)
          ========================================================================= */}
      {isVehicleExpenseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-150">
              <div>
                <h3 className="text-base font-medium text-ink">
                  {editingVehicleExpense ? 'تعديل مصروف أو طلب سيارة' : 'مصاريف سيارات'}
                </h3>
                <span className="text-2xs text-slate-500 font-normal block">
                  {activeHotelName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsVehicleExpenseModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicleExpense} className="space-y-3.5 mt-3.5">
              {expenseFormError && (
                <div className="p-2.5 rounded-xl bg-canvas border border-line text-slate-800 text-xs font-normal">
                  {expenseFormError}
                </div>
              )}

              {/* 1. Date */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  التاريخ <span className="text-slate-500">*</span>
                </label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-normal focus:bg-white focus:border-slate-400 outline-hidden"
                  required
                />
                <span className="text-[11px] text-slate-500 font-normal block mt-0.5">
                  اليوم: {getArabicDayName(expenseDate)}
                </span>
              </div>

              {/* 2. Vehicle Name */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  السيارة <span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  value={expenseVehicleName}
                  onChange={(e) => {
                    setExpenseVehicleName(e.target.value);
                    const match = vehicles.find((v) => v.name.trim() === e.target.value.trim());
                    if (match) setExpenseVehicleId(match.id);
                  }}
                  list="hotel-cars-list"

                  className="w-full px-3.5 py-2 bg-canvas border border-line rounded-xl text-xs font-normal text-ink focus:bg-white focus:ring-2 focus:ring-slate-200 outline-hidden"
                  required
                />
                <datalist id="hotel-cars-list">
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.name} />
                  ))}
                </datalist>
              </div>

              {/* 3. Driver / Recipient */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-normal text-slate-700 mb-1">
                    السائق
                  </label>
                  <input
                    type="text"
                    value={expenseDriverName}
                    onChange={(e) => setExpenseDriverName(e.target.value)}
                    list="hotel-drivers-expense-list"
                    className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-normal focus:bg-white focus:ring-2 focus:ring-slate-200 outline-hidden"
                  />
                  <datalist id="hotel-drivers-expense-list">
                    {hotelDriversList.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                {/* Amount */}
                <div>
                  <label className="block text-xs font-normal text-slate-700 mb-1">
                    المبلغ (ج.م) <span className="text-slate-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-normal text-ink font-mono focus:bg-white focus:border-slate-400 outline-hidden"
                    required
                  />
                </div>
              </div>

              {/* 4. Description (تفاصيل المصروف أو الطلب) */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  تفاصيل<span className="text-slate-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}

                  className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-normal focus:bg-white focus:ring-2 focus:ring-slate-200 outline-hidden resize-none"
                  required
                />
              </div>



              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-150">
                <button
                  type="button"
                  onClick={() => setIsVehicleExpenseModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-normal text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingVehicleExpense}
                  className="px-5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-normal shadow-card transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingVehicleExpense ? 'جاري الحفظ...' : editingVehicleExpense ? 'حفظ التعديلات' : 'تسجيل '}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: RECORD ADVANCE (تسجيل سلفة لسائق فندق)
          ========================================================================= */}
      {isAdvanceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-md w-full p-5 sm:p-6 shadow-sm border border-line space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-150">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-ink">
                  {editingAdvance ? 'تعديل سلفة سائق فندق' : 'تسجيل سلفة'}
                </h3>
                <span className="text-2xs text-slate-500 font-medium block mt-0.5">
                  فندق: {activeHotelName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsAdvanceModalOpen(false)}
                className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 transition cursor-pointer"
                title="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdvance} className="space-y-4">
              {advanceFormError && (
                <div className="p-2.5 rounded-xl bg-canvas border border-line text-slate-800 text-xs font-bold">
                  {advanceFormError}
                </div>
              )}

              {/* Driver Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم سائق الفندق <span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  value={advanceWorkerName}
                  onChange={(e) => setAdvanceWorkerName(e.target.value)}
                  list="hotel-advance-workers-list"
                  className="w-full px-3.5 py-2.5 bg-canvas border border-line rounded-xl text-sm font-semibold text-ink focus:bg-white focus:border-slate-400 outline-hidden"
                  required
                  autoFocus
                />
                <datalist id="hotel-advance-workers-list">
                  {hotelDriversList.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
               
              </div>

              {/* Date & Amount */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ السلفة <span className="text-slate-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={advanceDate}
                    onChange={(e) => setAdvanceDate(e.target.value)}
                    className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-mono font-bold focus:bg-white focus:border-slate-400 outline-hidden"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    مبلغ السلفة <span className="text-slate-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="10"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-sm font-mono font-bold text-ink focus:bg-white focus:border-slate-400 outline-hidden"
                    required
                  />
                </div>
              </div>



              <div className="flex items-center gap-2 pt-3 border-t border-slate-150">
                <button
                  type="submit"
                  disabled={isSavingAdvance}
                  className="flex-1 py-2.5 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingAdvance ? 'جاري الحفظ...' : editingAdvance ? 'حفظ التعديل' : 'تسجيل السلفة'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAdvanceModalOpen(false)}
                  className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(itemToDelete)}
        title="تأكيد الحذف"
        message={`هل أنت متأكد من حذف ${itemToDelete?.label || ''}؟`}
        confirmText="نعم"
        cancelText="إلغاء"
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
}