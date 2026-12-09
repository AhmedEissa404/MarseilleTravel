import React, { useState, useEffect, useMemo } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  Printer,
  Plus,
  Calendar,
  Archive,
  CheckCircle2,
  Trash2,
  Car as CarIcon,
  X,
  Edit2,
  FileText,
  RotateCcw,
  Sparkles,
  ChevronDown,
  Building2,
  Receipt,
  DollarSign,
  AlertCircle,
  Clock,
  Layers,
  ArrowRight,
  PenLine,
  CalendarRange,
  Filter,
  CheckSquare,
  Square,
  History,
} from 'lucide-react';
import { notifyError, arabicSaveError } from '../services/notify';
import {
  DynamicExternalWeeklyData,
  DynamicExternalOwner,
  DynamicCar,
  DynamicExpenseItem,
  DynamicExpenseEntry,
  DynamicMeetingEntry,
  DayDefinition,
  SavedWeekArchiveItem,
  ConsolidatedWeeklySummary,
} from '../types/externalWeeklySettlement';
import {
  getStoredDynamicExternalWeeklyData,
  saveStoredDynamicExternalWeeklyData,
  saveDynamicExternalWeeklyDataToSupabase,
  calculateOwnerTotals,
  calculateDynamicExternalSummary,
  convertDynamicToExternalWeeklyData,
  DEFAULT_WEEK_DAYS,
  fetchDynamicExternalWeeklyDataFromSupabase,
  buildWeekDaysFromStartDate,
  generateWeekPeriodTitle,
  getSavedWeeksArchive,
  saveCurrentWeekToArchive,
  groupSavedWeeksByRange,
  formatDateRangeLabel,
  deleteWeekFromArchive,
  getDeletedWeeksArchive,
  restoreWeekFromArchive,
  deleteExternalWeeklySettlementFromSupabase,
  DeletedWeekArchiveItem,
  createNewEmptyWeek,
  getMarsiliaCarsFromData,
  setMarsiliaCarsInData,
  calculateMarsiliaMatrixSummary,
  saveRateToCatalog,
  getStoredRatesCatalog,
  updateStartDateForWeek,
  createNewWeekWithPreviousContractors,
  fetchAllExternalWeeklySettlementsFromSupabase,
  consolidateWeeks,
} from '../services/dynamicExternalWeeklyService';
import {
  syncMatrixToDiscreteEntries,
  convertDiscreteEntriesToMatrix,
} from '../services/weeklyExpensesExcelService';
import {
  printPage1MasterWithCardsReport,
  printPage2SideBySideContractorsReport,
  printContractorIndividualStatement,
  printMarsiliaFleetReport,
  printMarsiliaMatrixReport,
  printConsolidatedMonthlyReport,
} from '../utils/printExternalWeekly';
import ConfirmModal from './ConfirmModal';
import { toArabicDigits, formatCurrency } from '../utils/arabic';

type ActiveTab = 'dashboard' | 'external_and_expenses' | 'marsilia_fleet';
type ViewMode = 'single_week' | 'consolidated_month';

export default function ExternalWeeklySettlementView() {
  const [data, setData] = useState<DynamicExternalWeeklyData>(() =>
    getStoredDynamicExternalWeeklyData()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [viewMode, setViewMode] = useState<ViewMode>('single_week');
  const [consolidatedMonthTab, setConsolidatedMonthTab] = useState<'contractors' | 'expenses_and_meetings' | 'marsilia'>('contractors');
  const [openOwners, setOpenOwners] = useState<Record<string, boolean>>({});
  const [isPrinting, setIsPrinting] = useState(false);

  // Archive & Week Switcher state
  const [savedWeeks, setSavedWeeks] = useState<SavedWeekArchiveItem[]>(() => getSavedWeeksArchive());
  const [deletedWeeks, setDeletedWeeks] = useState<DeletedWeekArchiveItem[]>(() => getDeletedWeeksArchive());
  const [showDeletedWeeks, setShowDeletedWeeks] = useState(false);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);
  const [selectedWeekId, setSelectedWeekId] = useState<string>('current');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedConsolidatedWeekIds, setSelectedConsolidatedWeekIds] = useState<string[]>([]);
  const [newWeekToast, setNewWeekToast] = useState<string | null>(null);

  // New Week Setup Modal State
  const [isNewWeekModalOpen, setIsNewWeekModalOpen] = useState(false);
  const [newWeekStartDate, setNewWeekStartDate] = useState<string>(() => {
    const today = new Date();
    const day = today.getDay(); // 0 Sun, 6 Sat
    const daysUntilNextSat = (6 - day + 7) % 7 || 7;
    const nextSat = new Date(today);
    nextSat.setDate(today.getDate() + daysUntilNextSat);
    return toLocalDateString(nextSat);
  });
  const [newWeekMode, setNewWeekMode] = useState<'copy' | 'empty'>('copy');

  // Contractor Add/Edit Modal
  const [isOwnerModalOpen, setIsOwnerModalOpen] = useState(false);
  const [editingOwnerId, setEditingOwnerId] = useState<string | null>(null);
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formDefaultRate, setFormDefaultRate] = useState<number>(1500);
  const [formNotes, setFormNotes] = useState('');
  const [formCars, setFormCars] = useState<
    { id: string; name: string; ratePerDay?: number; activeDays: string[] }[]
  >([]);

  // Expenses & Meetings Inline/Modal Form State
  const [entryType, setEntryType] = useState<'expense' | 'meeting'>('expense');
  const [entryDayName, setEntryDayName] = useState('السبت');
  const [entryDescription, setEntryDescription] = useState('');
  const [entryAmount, setEntryAmount] = useState<number | ''>('');

  // Delete Confirmations
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    type: 'owner' | 'marsilia' | 'car' | 'expense' | 'meeting' | 'archive';
    id: string;
    ownerId?: string;
    title: string;
  } | null>(null);

  // Cloud sync status indicator
  const [cloudStatus, setCloudStatus] = useState<'saved' | 'saving'>('saved');
  const [weekConflict, setWeekConflict] = useState<{ remoteUpdatedAt: string } | null>(null);

  // Load from Supabase on mount
  useEffect(() => {
    const stored = getStoredDynamicExternalWeeklyData();
    setData(stored);
    setSavedWeeks(getSavedWeeksArchive());

    fetchDynamicExternalWeeklyDataFromSupabase().then((remote) => {
      if (remote && remote.owners && remote.owners.length > 0) {
        setData(remote);
      }
    });

    fetchAllExternalWeeklySettlementsFromSupabase().then((allRemote) => {
      if (Array.isArray(allRemote) && allRemote.length > 0) {
        setSavedWeeks(allRemote);
      }
    });
    setDeletedWeeks(getDeletedWeeksArchive());

    const handleExternalChanged = () => {
      setData(getStoredDynamicExternalWeeklyData());
      setSavedWeeks(getSavedWeeksArchive());
      setDeletedWeeks(getDeletedWeeksArchive());
    };
    // Someone else saved this week after it was opened here. The save was
    // refused so their work survives; say so and let him choose.
    const handleConflict = (event: Event) => {
      const detail = (event as CustomEvent).detail as { remoteUpdatedAt?: string } | undefined;
      setWeekConflict({ remoteUpdatedAt: detail?.remoteUpdatedAt || '' });
      setCloudStatus('saved');
    };
    window.addEventListener('marsilia-external-weekly-changed', handleExternalChanged);
    window.addEventListener('marsilia-external-archive-changed', handleExternalChanged);
    window.addEventListener('marsilia-external-weekly-conflict', handleConflict);
    return () => {
      window.removeEventListener('marsilia-external-weekly-changed', handleExternalChanged);
      window.removeEventListener('marsilia-external-archive-changed', handleExternalChanged);
      window.removeEventListener('marsilia-external-weekly-conflict', handleConflict);
    };
  }, []);

  const handleUseCloudWeek = async () => {
    const remote = await fetchDynamicExternalWeeklyDataFromSupabase();
    if (remote) setData(remote);
    setWeekConflict(null);
  };

  const handleOverwriteCloudWeek = async () => {
    const weekId = data.id && data.id !== 'current_week' ? data.id : 'current_week';
    const res = await saveDynamicExternalWeeklyDataToSupabase(data, weekId, { force: true });
    if (res.success) {
      setWeekConflict(null);
      setCloudStatus('saved');
    }
  };

  // Central auto-save wrapper: immediately updates React state and saves to localStorage/Supabase
  const updateDataAndAutoSave = (newData: DynamicExternalWeeklyData) => {
    setData(newData);
    setCloudStatus('saving');
    saveStoredDynamicExternalWeeklyData(newData);
    setTimeout(() => {
      setCloudStatus('saved');
    }, 600);
  };

  // Calculations for Single Week
  const summary = useMemo(() => {
    return calculateDynamicExternalSummary(data);
  }, [data]);

  const days = data.days || DEFAULT_WEEK_DAYS;

  // External owners vs company fleet
  const isMarsiliaOwnerCheck = (o: DynamicExternalOwner) => {
    const n = (o.ownerName || '').trim().toLowerCase();
    return Boolean(o.isMarsilia) || n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia');
  };

  const externalContractors = (data.owners || []).filter((o) => !isMarsiliaOwnerCheck(o));
  const marsiliaCars = useMemo(() => {
    return getMarsiliaCarsFromData(data);
  }, [data]);

  const marsiliaMatrixSummary = useMemo(() => {
    return calculateMarsiliaMatrixSummary(marsiliaCars, days);
  }, [marsiliaCars, days]);

  const [dayNoteModal, setDayNoteModal] = useState<{
    isOpen: boolean;
    carId: string;
    dayKey: string;
    dayName: string;
    carName: string;
    noteText: string;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // ALL WEEKS & CONSOLIDATED MONTH CALCULATION
  // ---------------------------------------------------------------------------
  const allAvailableWeeks = useMemo<SavedWeekArchiveItem[]>(() => {
    const currentWeekData = getStoredDynamicExternalWeeklyData();
    const currentCalc = calculateDynamicExternalSummary(currentWeekData);
    const currentItem: SavedWeekArchiveItem = {
      id: 'current',
      title: currentWeekData.title || 'الأسبوع الحالي (النشط)',
      period: currentWeekData.period || 'الأسبوع الحالي',
      startDate: currentWeekData.startDate,
      savedAt: currentWeekData.updated_at || new Date().toISOString(),
      totalOwners: currentCalc.totalOwners,
      totalCars: currentCalc.totalCars,
      totalDays: currentCalc.totalDays,
      grandTotal: currentCalc.grandTotalWithExpenses,
      data: currentWeekData,
    };

    const archivedWithoutCurrent = savedWeeks.filter((w) => w.id !== 'current');
    return [currentItem, ...archivedWithoutCurrent];
  }, [savedWeeks, data]);

  // One chip per saved week, newest first. Duplicate saves of the same week
  // collapse into one entry; nothing is deleted.
  const savedWeekGroups = useMemo(() => groupSavedWeeksByRange(savedWeeks), [savedWeeks]);

  // Extract list of months available across all weeks (e.g. 2026-10)
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    allAvailableWeeks.forEach((w) => {
      const dateStr = w.startDate || w.savedAt;
      if (dateStr && dateStr.length >= 7) {
        monthSet.add(dateStr.slice(0, 7));
      }
    });
    return Array.from(monthSet).sort().reverse();
  }, [allAvailableWeeks]);

  // Filter weeks by month or select all
  const filteredWeeksByMonth = useMemo(() => {
    if (selectedMonth === 'all') return allAvailableWeeks;
    return allAvailableWeeks.filter((w) => {
      const dateStr = w.startDate || w.savedAt;
      return dateStr && dateStr.startsWith(selectedMonth);
    });
  }, [allAvailableWeeks, selectedMonth]);

  // Auto-initialize selected consolidated week IDs when switching months or when empty
  useEffect(() => {
    if (selectedConsolidatedWeekIds.length === 0 && filteredWeeksByMonth.length > 0) {
      setSelectedConsolidatedWeekIds(filteredWeeksByMonth.map((w) => w.id));
    }
  }, [filteredWeeksByMonth, selectedConsolidatedWeekIds.length]);

  const toggleConsolidatedWeek = (weekId: string) => {
    setSelectedConsolidatedWeekIds((prev) =>
      prev.includes(weekId) ? prev.filter((id) => id !== weekId) : [...prev, weekId]
    );
  };

  const handleSelectAllFilteredWeeks = () => {
    if (selectedConsolidatedWeekIds.length === filteredWeeksByMonth.length) {
      setSelectedConsolidatedWeekIds([]);
    } else {
      setSelectedConsolidatedWeekIds(filteredWeeksByMonth.map((w) => w.id));
    }
  };

  // Chosen weeks to consolidate
  const consolidatedWeeksData = useMemo(() => {
    return allAvailableWeeks
      .filter((w) => selectedConsolidatedWeekIds.includes(w.id))
      .map((w) => w.data);
  }, [allAvailableWeeks, selectedConsolidatedWeekIds]);

  // Consolidated monthly calculation summary
  const consolidatedSummary = useMemo<ConsolidatedWeeklySummary>(() => {
    const monthTitle =
      selectedMonth !== 'all'
        ? `شهر ${selectedMonth}`
        : `الفترة المحددة (${consolidatedWeeksData.length} أسابيع)`;
    return consolidateWeeks(consolidatedWeeksData, `كشف حساب وتشغيل سيارات الخارج المجمع - ${monthTitle}`);
  }, [consolidatedWeeksData, selectedMonth]);

  // ---------------------------------------------------------------------------
  // ARCHIVE & NEW WEEK HANDLERS
  // ---------------------------------------------------------------------------
  const handleStartDateChange = (newDateStr: string) => {
    if (!newDateStr) return;
    const updated = updateStartDateForWeek(data, newDateStr);
    updateDataAndAutoSave(updated);
  };

  const handleOpenNewWeekModal = () => {
    // Propose date 7 days after current week start date, or next Saturday
    if (data.startDate) {
      const parts = data.startDate.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        d.setDate(d.getDate() + 7);
        setNewWeekStartDate(toLocalDateString(d));
      }
    }
    setIsNewWeekModalOpen(true);
  };

  const handleConfirmStartNewWeek = async () => {
    try {
      // 1. Auto-archive the current active week
      await saveCurrentWeekToArchive(data);
      // 2. Create clean new week with chosen start date and copy mode
      const nextWeek =
        newWeekMode === 'copy'
          ? createNewWeekWithPreviousContractors(data, newWeekStartDate)
          : createNewEmptyWeek(newWeekStartDate);

      setSelectedWeekId('current');
      updateDataAndAutoSave(nextWeek);
      setSavedWeeks(getSavedWeeksArchive());
      setIsNewWeekModalOpen(false);
      setNewWeekToast(`تم حفظ وأرشفة الأسبوع السابق بنجاح، وبدء أسبوع جديد (${nextWeek.period})!`);
      setTimeout(() => setNewWeekToast(null), 5000);
    } catch (err: any) {
      console.error('Failed to start new week:', err);
      notifyError(arabicSaveError(err, 'تعذر بدء أسبوع جديد'));
    }
  };

  const handleSelectArchivedWeek = (weekId: string) => {
    setSelectedWeekId(weekId);
    if (weekId === 'current') {
      const current = getStoredDynamicExternalWeeklyData();
      setData(current);
      return;
    }
    const found = savedWeeks.find((w) => w.id === weekId);
    if (found && found.data) {
      setData({ ...found.data, id: weekId });
    }
  };

  // ---------------------------------------------------------------------------
  // CONTRACTOR ACTIONS
  // ---------------------------------------------------------------------------
  const handleOpenAddOwner = () => {
    setEditingOwnerId(null);
    setFormOwnerName('');
    setFormDefaultRate(1500);
    setFormNotes('');
    setFormCars([
      {
        id: `car_${Date.now()}_1`,
        name: 'سيارة 1',
        ratePerDay: 1500,
        activeDays: [], // Default to NOT attended (user selects days)
      },
    ]);
    setIsOwnerModalOpen(true);
  };

  const handleOpenEditOwner = (owner: DynamicExternalOwner) => {
    setEditingOwnerId(owner.id);
    setFormOwnerName(owner.ownerName);
    const effectiveRate = owner.ratePerDay || 1500;
    setFormDefaultRate(effectiveRate);
    setFormNotes(owner.notes || '');
    setFormCars(
      owner.cars.map((c) => ({
        id: c.id,
        name: c.name,
        ratePerDay: c.ratePerDay || effectiveRate,
        activeDays: [...(c.activeDays || [])],
      }))
    );
    setIsOwnerModalOpen(true);
  };

  const handleSaveOwnerModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formOwnerName.trim()) return;

    const rate = Number(formDefaultRate) || 0;

    const formattedCars: DynamicCar[] = formCars
      .filter((c) => c.name.trim() !== '')
      .map((c) => ({
        id: c.id,
        name: c.name.trim(),
        // Always respect user-entered rate so owner rate takes effect across its cars
        ratePerDay: rate > 0 ? rate : (Number(c.ratePerDay) || 0),
        activeDays: c.activeDays || [],
      }));

    let updatedOwners = [...(data.owners || [])];
    if (editingOwnerId) {
      updatedOwners = updatedOwners.map((o) =>
        o.id === editingOwnerId
          ? {
              ...o,
              ownerName: formOwnerName.trim(),
              ratePerDay: rate,
              notes: formNotes.trim(),
              cars: formattedCars,
            }
          : o
      );
    } else {
      const newOwner: DynamicExternalOwner = {
        id: `owner_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        ownerName: formOwnerName.trim(),
        ratePerDay: rate,
        notes: formNotes.trim(),
        cars: formattedCars,
      };
      updatedOwners.push(newOwner);
    }

    saveRateToCatalog(formOwnerName.trim(), rate);
    formattedCars.forEach((c) => {
      if (c.ratePerDay) saveRateToCatalog(c.name, c.ratePerDay);
    });

    updateDataAndAutoSave({ ...data, owners: updatedOwners });
    setIsOwnerModalOpen(false);
  };

  // Direct inline rate updates
  const handleUpdateOwnerRate = (ownerId: string, newRate: number) => {
    const rate = isNaN(newRate) || newRate < 0 ? 0 : newRate;
    let targetOwnerName = '';
    const updatedOwners = (data.owners || []).map((o) => {
      if (o.id !== ownerId) return o;
      targetOwnerName = o.ownerName;
      const updatedCars = (o.cars || []).map((c) => ({
        ...c,
        ratePerDay: rate,
      }));
      return { ...o, ratePerDay: rate, cars: updatedCars };
    });
    if (targetOwnerName) {
      saveRateToCatalog(targetOwnerName, rate);
    }
    updateDataAndAutoSave({ ...data, owners: updatedOwners });
  };

  const handleUpdateCarRate = (ownerId: string, carId: string, newRate: number) => {
    const rate = isNaN(newRate) || newRate < 0 ? 0 : newRate;
    let targetCarName = '';
    const updatedOwners = (data.owners || []).map((o) => {
      if (o.id !== ownerId) return o;
      const updatedCars = (o.cars || []).map((c) => {
        if (c.id !== carId) return c;
        targetCarName = c.name;
        return { ...c, ratePerDay: rate };
      });
      return { ...o, cars: updatedCars };
    });
    if (targetCarName) {
      saveRateToCatalog(targetCarName, rate);
    }
    updateDataAndAutoSave({ ...data, owners: updatedOwners });
  };

  // Quick toggle a car's active day directly from the table/cards
  const handleToggleCarDay = (ownerId: string, carId: string, dayKey: string) => {
    const updatedOwners = (data.owners || []).map((o) => {
      if (o.id !== ownerId) return o;
      const updatedCars = o.cars.map((c) => {
        if (c.id !== carId) return c;
        const currentDays = c.activeDays || [];
        const nextDays = currentDays.includes(dayKey)
          ? currentDays.filter((d) => d !== dayKey)
          : [...currentDays, dayKey];
        return { ...c, activeDays: nextDays };
      });
      return { ...o, cars: updatedCars };
    });

    updateDataAndAutoSave({ ...data, owners: updatedOwners });
  };

  // Add another car directly to an existing contractor (defaults to NOT attended)
  const handleAddCarToContractor = (ownerId: string) => {
    const updatedOwners = (data.owners || []).map((o) => {
      if (o.id !== ownerId) return o;
      const nextNum = o.cars.length + 1;
      const newCar: DynamicCar = {
        id: `car_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        name: `سيارة ${nextNum}`,
        ratePerDay: o.ratePerDay || 1500,
        activeDays: [], // Default to NOT attended
      };
      return { ...o, cars: [...o.cars, newCar] };
    });
    updateDataAndAutoSave({ ...data, owners: updatedOwners });
  };

  // ---------------------------------------------------------------------------
  // MARSEILLE FLEET MATRIX HANDLERS (حساب وجدول أسطول مارسيليا)
  // ---------------------------------------------------------------------------
  const handleToggleMarsiliaCarDay = (carId: string, dayKey: string) => {
    const updated = marsiliaCars.map((c) => {
      if (c.id !== carId) return c;
      const current = c.activeDays || [];
      const nextDays = current.includes(dayKey)
        ? current.filter((d) => d !== dayKey)
        : [...current, dayKey];
      return { ...c, activeDays: nextDays };
    });
    const nextData = setMarsiliaCarsInData(data, updated);
    updateDataAndAutoSave(nextData);
  };

  const handleUpdateMarsiliaCarField = (
    carId: string,
    field: 'name' | 'driverName' | 'ratePerDay',
    value: any
  ) => {
    const updated = marsiliaCars.map((c) => {
      if (c.id !== carId) return c;
      return { ...c, [field]: value };
    });
    const nextData = setMarsiliaCarsInData(data, updated);
    updateDataAndAutoSave(nextData);
  };

  const handleOpenDayNoteModal = (carId: string, dayKey: string, dayName: string, carName: string) => {
    const car = marsiliaCars.find((c) => c.id === carId);
    const currentNote = car?.dayNotes?.[dayKey] || '';
    setDayNoteModal({
      isOpen: true,
      carId,
      dayKey,
      dayName,
      carName,
      noteText: currentNote,
    });
  };

  const handleSaveDayNoteModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayNoteModal) return;
    const { carId, dayKey, noteText } = dayNoteModal;
    const updated = marsiliaCars.map((c) => {
      if (c.id !== carId) return c;
      const notes = { ...(c.dayNotes || {}) };
      let nextActiveDays = [...(c.activeDays || [])];
      if (noteText.trim()) {
        notes[dayKey] = noteText.trim();
        if (!nextActiveDays.includes(dayKey)) {
          nextActiveDays.push(dayKey);
        }
      } else {
        delete notes[dayKey];
      }
      return { ...c, dayNotes: notes, activeDays: nextActiveDays };
    });
    const nextData = setMarsiliaCarsInData(data, updated);
    updateDataAndAutoSave(nextData);
    setDayNoteModal(null);
  };

  const handleAddMarsiliaCar = () => {
    const newCar: DynamicCar = {
      id: `mcar_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      name: `سيارة جديدة ${marsiliaCars.length + 1}`,
      driverName: 'سائق',
      ratePerDay: 5500,
      activeDays: [],
    };
    const updated = [...marsiliaCars, newCar];
    const nextData = setMarsiliaCarsInData(data, updated);
    updateDataAndAutoSave(nextData);
  };

  const handleDeleteMarsiliaCar = (carId: string) => {
    const targetCar = marsiliaCars.find((c) => c.id === carId);
    setDeleteItemTarget({
      type: 'marsilia',
      id: carId,
      title: `سيارة مارسيليا: ${targetCar?.name || 'سيارة'}`,
    });
  };

  // ---------------------------------------------------------------------------
  // INTERACTIVE MATRIX EXPENSES & MEETINGS HANDLERS (جدول المصاريف والمقابلات المباشر)
  // ---------------------------------------------------------------------------
  const matrixItems = useMemo<DynamicExpenseItem[]>(() => {
    if (data.expenses && data.expenses.length > 0) {
      return data.expenses;
    }
    return convertDiscreteEntriesToMatrix(
      data.expensesList || [],
      data.meetingsList || [],
      days
    );
  }, [data.expenses, data.expensesList, data.meetingsList, days]);

  const dayExpenseSums = useMemo(() => {
    const sums: Record<string, number> = {};
    days.forEach((d) => {
      sums[d.key] = matrixItems
        .filter((item) => !item.isMeeting)
        .reduce((acc, item) => acc + (Number(item.dailyAmounts?.[d.key]) || 0), 0);
    });
    return sums;
  }, [matrixItems, days]);

  const dayMeetingSums = useMemo(() => {
    const sums: Record<string, number> = {};
    days.forEach((d) => {
      sums[d.key] = matrixItems
        .filter((item) => item.isMeeting)
        .reduce((acc, item) => acc + (Number(item.dailyAmounts?.[d.key]) || 0), 0);
    });
    return sums;
  }, [matrixItems, days]);

  const dayGrandSums = useMemo(() => {
    const sums: Record<string, number> = {};
    days.forEach((d) => {
      sums[d.key] = (dayExpenseSums[d.key] || 0) + (dayMeetingSums[d.key] || 0);
    });
    return sums;
  }, [dayExpenseSums, dayMeetingSums, days]);

  const handleUpdateMatrixCell = (itemId: string, dayKey: string, rawAmount: number) => {
    const amount = isNaN(rawAmount) || rawAmount < 0 ? 0 : rawAmount;
    const nextMatrix = matrixItems.map((item) => {
      if (item.id !== itemId) return item;
      const nextDaily = { ...(item.dailyAmounts || {}), [dayKey]: amount };
      const nextTotal = Object.values(nextDaily).reduce((a, b) => a + (Number(b) || 0), 0);
      return { ...item, dailyAmounts: nextDaily, totalAmount: nextTotal };
    });

    const synced = syncMatrixToDiscreteEntries(nextMatrix, days);
    updateDataAndAutoSave({
      ...data,
      expenses: nextMatrix,
      expensesList: synced.expensesList,
      meetingsList: synced.meetingsList,
    });
  };

  const handleUpdateMatrixDescription = (itemId: string, description: string) => {
    const nextMatrix = matrixItems.map((item) =>
      item.id === itemId ? { ...item, description } : item
    );
    const synced = syncMatrixToDiscreteEntries(nextMatrix, days);
    updateDataAndAutoSave({
      ...data,
      expenses: nextMatrix,
      expensesList: synced.expensesList,
      meetingsList: synced.meetingsList,
    });
  };

  const handleToggleMatrixType = (itemId: string) => {
    const nextMatrix = matrixItems.map((item) =>
      item.id === itemId ? { ...item, isMeeting: !item.isMeeting } : item
    );
    const synced = syncMatrixToDiscreteEntries(nextMatrix, days);
    updateDataAndAutoSave({
      ...data,
      expenses: nextMatrix,
      expensesList: synced.expensesList,
      meetingsList: synced.meetingsList,
    });
  };

  const handleAddMatrixRow = (type: 'expense' | 'meeting' = 'expense', customDesc: string = '') => {
    const defaultDaily: Record<string, number> = {};
    days.forEach((d) => (defaultDaily[d.key] = 0));
    const newRow: DynamicExpenseItem = {
      id: `exp_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      description: customDesc || (type === 'meeting' ? 'مقابلة' : 'مصاريف'),
      dailyAmounts: defaultDaily,
      totalAmount: 0,
      isMeeting: type === 'meeting',
    };
    const nextMatrix = [...matrixItems, newRow];
    const synced = syncMatrixToDiscreteEntries(nextMatrix, days);
    updateDataAndAutoSave({
      ...data,
      expenses: nextMatrix,
      expensesList: synced.expensesList,
      meetingsList: synced.meetingsList,
    });
  };

  const handleDeleteMatrixRow = (itemId: string) => {
    const nextMatrix = matrixItems.filter((item) => item.id !== itemId);
    const synced = syncMatrixToDiscreteEntries(nextMatrix, days);
    updateDataAndAutoSave({
      ...data,
      expenses: nextMatrix,
      expensesList: synced.expensesList,
      meetingsList: synced.meetingsList,
    });
  };

  // ---------------------------------------------------------------------------
  // PRINT ACTIONS
  // ---------------------------------------------------------------------------
  const handlePrintFullReport = async () => {
    setIsPrinting(true);
    try {
      const reportData = convertDynamicToExternalWeeklyData(data);
      await printPage1MasterWithCardsReport(reportData);
    } catch (err) {
      console.error('Print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintStatementsReport = async () => {
    setIsPrinting(true);
    try {
      const reportData = convertDynamicToExternalWeeklyData(data);
      await printPage2SideBySideContractorsReport(reportData);
    } catch (err) {
      console.error('Statements print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintSingleContractor = async (owner: DynamicExternalOwner) => {
    setIsPrinting(true);
    try {
      const reportData = convertDynamicToExternalWeeklyData(data);
      const ownerSummary = reportData.externalOwners.find((o) => o.ownerName === owner.ownerName);
      if (ownerSummary) {
        await printContractorIndividualStatement(ownerSummary, reportData);
      }
    } catch (err) {
      console.error('Single contractor print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintMarsiliaFleet = async () => {
    setIsPrinting(true);
    try {
      await printMarsiliaMatrixReport(marsiliaCars, days, data.period);
    } catch (err) {
      console.error('Fleet print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintConsolidatedMonth = async () => {
    if (!consolidatedSummary) return;
    setIsPrinting(true);
    try {
      await printConsolidatedMonthlyReport(consolidatedSummary);
    } catch (err) {
      console.error('Consolidated print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  // Delete modal executor
  const handleConfirmDelete = async () => {
    if (!deleteItemTarget) return;
    const { type, id, ownerId } = deleteItemTarget;

    if (type === 'owner') {
      const updated = (data.owners || []).filter((o) => o.id !== id);
      updateDataAndAutoSave({ ...data, owners: updated });
    } else if (type === 'car' && ownerId) {
      const updated = (data.owners || []).map((o) => {
        if (o.id !== ownerId) return o;
        return { ...o, cars: o.cars.filter((c) => c.id !== id) };
      });
      updateDataAndAutoSave({ ...data, owners: updated });
    } else if (type === 'marsilia') {
      const updated = marsiliaCars.filter((c) => c.id !== id);
      const nextData = setMarsiliaCarsInData(data, updated);
      updateDataAndAutoSave(nextData);
    } else if (type === 'expense' || type === 'meeting') {
      handleDeleteMatrixRow(id);
    } else if (type === 'archive') {
      const label = formatDateRangeLabel(
        savedWeeks.find((w) => w.id === id)?.startDate,
        savedWeeks.find((w) => w.id === id)?.endDate
      );
      const removed = deleteWeekFromArchive(id);
      setSavedWeeks(getSavedWeeksArchive());
      setDeletedWeeks(getDeletedWeeksArchive());
      if (selectedWeekId === id) handleSelectArchivedWeek('current');
      if (removed) {
        setIsDeletingTarget(true);
        const cloud = await deleteExternalWeeklySettlementFromSupabase(id);
        setIsDeletingTarget(false);
        setNewWeekToast(
          `اتحذف أسبوع ${label || deleteItemTarget.title} من الأرشيف. ${cloud.message}. تقدر ترجّعه من «الأسابيع المحذوفة».`
        );
        setTimeout(() => setNewWeekToast(null), 6000);
      }
    }

    setDeleteItemTarget(null);
  };

  const handleRestoreWeek = (weekId: string) => {
    const target = deletedWeeks.find((w) => w.id === weekId);
    if (!restoreWeekFromArchive(weekId)) return;
    setSavedWeeks(getSavedWeeksArchive());
    setDeletedWeeks(getDeletedWeeksArchive());
    if (target?.data) {
      saveDynamicExternalWeeklyDataToSupabase(target.data, weekId, { force: true }).catch(() => {});
    }
    setNewWeekToast('الأسبوع رجع للأرشيف.');
    setTimeout(() => setNewWeekToast(null), 4000);
  };

  return (
    <div className="w-full space-y-6 pb-12 select-none" dir="rtl">
      {weekConflict && (
        <div className="rounded-2xl border border-slate-300 bg-amber-50 p-4 space-y-2 text-amber-900">
          <div className="font-black text-sm">فيه نسخة أحدث من الكشف ده على السحابة</div>
          <div className="text-xs leading-6">
            حد تاني حفظ الكشف بعد ما فتحته
            {weekConflict.remoteUpdatedAt
              ? ` (آخر حفظ: ${new Date(weekConflict.remoteUpdatedAt).toLocaleString('ar-EG')})`
              : ''}
            . اللي عندك اتحفظ على الجهاز بس ولسه ما اترفعش، عشان مايمسحش شغله.
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleUseCloudWeek}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-white border border-slate-300 hover:bg-slate-100 transition cursor-pointer"
            >
              استخدم نسخة السحابة
            </button>
            <button
              type="button"
              onClick={handleOverwriteCloudWeek}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-slate-900 text-white hover:bg-slate-900 transition cursor-pointer"
            >
              احفظ نسختي فوقها
            </button>
          </div>
        </div>
      )}

      {/* 1. TOP HEADER & WEEK CONTROL BAR */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Title & Period */}
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {data.title || 'حساب وتشغيل سيارات الخارج'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-xl">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                {data.period || 'أسبوع التشغيل السبت إلى الخميس'}
              </span>
              {cloudStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 bg-slate-50 px-2 py-0.5 rounded-md">
                  جاري الحفظ...
                </span>
              )}
            </div>
          </div>

          {/* View Mode Switcher: Single Week vs Consolidated Month */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('single_week')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'single_week'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>أسبوع محدد</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('consolidated_month')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'consolidated_month'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>تجميع شهر كامل / فترات</span>
              {allAvailableWeeks.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-white/20 text-[11px] font-mono">
                  {toArabicDigits(allAvailableWeeks.length)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Controls specific to Single Week mode */}
        {viewMode === 'single_week' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Start Date Picker (تاريخ أول الأسبوع) */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
                <CalendarRange className="w-3.5 h-3.5 text-slate-600" />
                <span className="text-slate-700 font-bold whitespace-nowrap">تاريخ أول الأسبوع:</span>
                <input
                  type="date"
                  value={data.startDate || ''}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="bg-transparent text-slate-900 font-black outline-none cursor-pointer text-xs"
                  title="تغيير تاريخ بداية الأسبوع (سيتم ضبط الأيام من السبت إلى الخميس تلقائياً)"
                />
              </div>

              {/* Archive / Past Weeks Selector */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs shadow-2xs">
                <History className="w-3.5 h-3.5 text-slate-600" />
                <span className="text-slate-600 font-bold">الأسبوع المعروض:</span>
                <select
                  value={selectedWeekId}
                  onChange={(e) => handleSelectArchivedWeek(e.target.value)}
                  className="bg-transparent text-slate-900 font-bold outline-none cursor-pointer text-xs max-w-[220px] truncate"
                >
                  <option value="current">الأسبوع الحالي (النشط)</option>
                  {savedWeekGroups.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatDateRangeLabel(w.startDate, w.endDate) || w.period || w.title} ({toArabicDigits(w.totalCars)} سيارة - {formatCurrency(w.grandTotal)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Start New Week Button */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenNewWeekModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                title="بدء أسبوع عمل جديد مع إمكانية تحديد تاريخ البداية ونقل المقاولين"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>بدء أسبوع جديد</span>
              </button>
            </div>
          </div>
        )}

        {/* Saved weeks: one chip per week, labelled with its own dates */}
        {viewMode === 'single_week' && savedWeekGroups.length > 0 && (
          <div className="p-3 bg-white border border-slate-200/90 rounded-2xl space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-slate-700">
              <Archive className="w-3.5 h-3.5 text-slate-500" />
              <span>الأسابيع المحفوظة</span>
              <span className="text-slate-400 font-bold">({toArabicDigits(savedWeekGroups.length)})</span>
                          </div>
            <div className="flex flex-wrap gap-1.5">
              {savedWeekGroups.map((w) => {
                const isActive = selectedWeekId === w.id;
                const weekLabel = formatDateRangeLabel(w.startDate, w.endDate) || w.period || 'الأسبوع';
                return (
                  <div
                    key={w.id}
                    className={`relative rounded-xl border transition ${
                      isActive ? 'border-slate-900' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectArchivedWeek(w.id)}
                      className={`px-3 py-1.5 pl-7 rounded-xl text-[11px] font-bold cursor-pointer flex flex-col items-start gap-0.5 ${
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-black">{weekLabel}</span>
                      <span className={isActive ? 'text-white/70' : 'text-slate-500'}>
                        {toArabicDigits(w.totalCars)} سيارة · {formatCurrency(w.grandTotal)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteItemTarget({ type: 'archive', id: w.id, title: weekLabel })
                      }
                      aria-label="حذف الأسبوع من الأرشيف"
                      title="حذف الأسبوع من الأرشيف"
                      className={`absolute top-1 left-1 p-0.5 rounded-md cursor-pointer transition ${
                        isActive
                          ? 'text-white/70 hover:text-white hover:bg-white/10'
                          : 'text-slate-400 hover:text-rose-600 hover:bg-slate-100'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {deletedWeeks.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                <button
                  type="button"
                  onClick={() => setShowDeletedWeeks((v) => !v)}
                  className="text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  الأسابيع المحذوفة ({toArabicDigits(deletedWeeks.length)})
                </button>
                {showDeletedWeeks && (
                  <div className="flex flex-wrap gap-1.5">
                    {deletedWeeks.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => handleRestoreWeek(w.id)}
                        className="px-2.5 py-1 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        استرجاع {formatDateRangeLabel(w.startDate, w.endDate) || w.period}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Warning banner when an archived past week is selected */}
        {viewMode === 'single_week' && selectedWeekId !== 'current' && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-bold flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-slate-700 shrink-0" />
              <span>
                أنت تتصفح أسبوعاً محفوظاً في الأرشيف: <strong>{data.period}</strong>. أي تعديلات تحفظ في الأرشيف والسحابة مباشرة.
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectArchivedWeek('current')}
              className="px-3 py-1 bg-slate-900/80 hover:bg-slate-900 text-amber-950 rounded-xl text-xs font-black cursor-pointer transition whitespace-nowrap"
            >
              العودة للأسبوع الحالي النشط ←
            </button>
          </div>
        )}

        {/* Success Toast */}
        {newWeekToast && (
          <div className="p-3 bg-slate-50 border border-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600" />
              <span>{newWeekToast}</span>
            </div>
            <button onClick={() => setNewWeekToast(null)} className="text-slate-800 hover:text-emerald-900 text-xs">
              ✕
            </button>
          </div>
        )}

        {/* NAVIGATION TABS (Shown in single week mode) */}
        {viewMode === 'single_week' && (
          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'dashboard'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <span>لوحة التحكم</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('external_and_expenses')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'external_and_expenses'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <span>حساب السيارات والمصاريف والمقابلات</span>
              <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-[11px] font-mono">
                {externalContractors.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('marsilia_fleet')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'marsilia_fleet'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <span>حساب مارسيليا</span>
              <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-[11px] font-mono font-bold">
                {marsiliaCars.length} سيارات
              </span>
            </button>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: DASHBOARD (لوحة التحكم والملخص الأساسي)                         */}
      {/* ===================================================================== */}
      {viewMode === 'single_week' && activeTab === 'dashboard' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Top Dashboard Actions Bar: SEPARATE BUTTONS FOR EXTERNAL & MARSEILLE */}
          <div className="flex items-center justify-end gap-3 bg-white p-3 px-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center gap-2">
              {/* Individual Contractor Statement Print Button (كشف حساب) */}
              <button
                type="button"
                onClick={handlePrintStatementsReport}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-xs font-bold cursor-pointer transition border border-slate-200 shadow-2xs"
                title="طباعة كشوفات حساب المقاولين الخارجيين مجمعة (كشف حساب)"
              >
               <Printer className="w-3.5 h-3.5" />
                <span> حساب العربيات</span>
              </button>

              {/* Dedicated Marseille Fleet Matrix Print Button (منفصل تماماً) */}
              {/* <button
                type="button"
                onClick={handlePrintMarsiliaFleet}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                title=" تشغيل مارسيليا "
              >
                 <Printer className="w-3.5 h-3.5" />
                <span>  مارسيليا</span>
              </button> */}

              {/* MAIN PRINT BUTTON: ONLY EXTERNAL CARS + EXPENSES + MEETINGS */}
              <button
                type="button"
                onClick={handlePrintFullReport}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl cursor-pointer transition shadow-2xs text-xs font-bold"
                title="طباعة الكشف الأسبوعي للسيارات الخارجية والمصاريف "
                aria-label="طباعة تقرير السيارات الخارجية والمصاريف"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>العربيات الخارجية والمصاريف</span>
              </button>
            </div>
          </div>

          {/* 5 FINANCIAL SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {/* Card 1: External Cars Total */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <span className="text-xs font-bold text-slate-500">حساب السيارات الخارجية</span>
              <div className="my-1.5">
                <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                  {formatCurrency(summary.totalExternalAmount)}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 font-medium border-t border-slate-100 pt-1 mt-1">
                {externalContractors.length} مقاول
              </span>
            </div>

            {/* Card 2: Marseille Fleet Runs & Total (Completely Separate) */}
            <div
              onClick={() => setActiveTab('marsilia_fleet')}
              className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between cursor-pointer hover:border-slate-400 hover:bg-slate-50 transition"
              title="انقر للانتقال لجدول تشغيل مارسيليا"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">تشغيل مارسيليا</span>
              
              </div>
              <div className="my-1.5">
                <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                  {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium border-t border-slate-100 pt-1 mt-1">
                <span>{marsiliaMatrixSummary.totalCarsCount} تشغيلة | {marsiliaCars.length} سيارات</span>
               
              </div>
            </div>

            {/* Card 3: Expenses & Meetings */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <span className="text-xs font-bold text-slate-500">المصاريف والمقابلات</span>
              <div className="my-1.5">
                <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                  {formatCurrency(summary.totalExpenses)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold border-t border-slate-100 pt-1 mt-1">
                <span>مصاريف: {formatCurrency(summary.totalExpensesOnly)}</span>
                <span>مقابلات: {formatCurrency(summary.totalMeetingsOnly)}</span>
              </div>
            </div>

            {/* Card 4: Total Car Runs for External Cars */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <span className="text-xs font-bold text-slate-500">إجمالي سيارات الخارج</span>
              <div className="my-1.5">
                <span className="text-xl sm:text-2xl font-black text-slate-900 font-mono">
                  {summary.totalExternalCars} <span className="text-xs font-bold text-slate-500">تشغيلة</span>
                </span>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">
                في الأسبوع بالكامل
              </span>
            </div>

            {/* Card 5: Grand Total (Tsfya) - Strictly External + Expenses */}
            <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-md flex flex-col justify-between text-right">
              <span className="text-xs font-bold text-slate-300">شغل الاسبوع</span>
              <div className="my-1.5">
                <span className="text-xl sm:text-2xl font-black text-white font-mono">
                  {formatCurrency(summary.grandTotalWithExpenses)}
                </span>
              </div>
                          </div>
          </div>

          {/* DASHBOARD TABLE 1: SUMMARY OF EXTERNAL CONTRACTORS */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50/75 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
               
                <h3 className="text-xs sm:text-sm font-black text-slate-900">
                 السيارات الخارجية
                </h3>
              </div>
              <span className="text-xs font-bold text-slate-500">
                {externalContractors.length} 
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[11px]">
                    <th className="py-2.5 px-3 text-center w-10">م</th>
                    <th className="py-2.5 px-3">الاسم</th>
                    <th className="py-2.5 px-2.5 text-center">سعر اليوم</th>
                    <th className="py-2.5 px-2.5 text-center font-black">
                        عدد السيارات
                    </th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center text-slate-600 font-bold">
                        {d.dayName}
                        {d.dateLabel && <span className="block text-[10px] text-slate-400">{d.dateLabel}</span>}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-left font-black text-slate-900">الصافي</th>
                    <th className="py-2.5 px-2.5 text-center w-24">كشف حساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {externalContractors.length === 0 ? (
                    <tr>
                      <td colSpan={6 + days.length} className="py-10 text-center text-slate-400 text-xs">
                        مفيش مقاولين في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    externalContractors.map((owner, idx) => {
                      const calc = calculateOwnerTotals(owner, days);
                      return (
                        <tr key={owner.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 text-[11px]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            <div>{owner.ownerName}</div>
                            {owner.cars.length > 0 && (
                              <div className="text-[11px] text-slate-500 font-normal">
                                {owner.cars.map((c) => c.name).join(' ، ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono font-bold text-slate-700">
                            <input
                              type="number"
                              value={owner.ratePerDay || ''}
                              placeholder="0"
                              onChange={(e) => handleUpdateOwnerRate(owner.id, Number(e.target.value))}
                              className="w-20 px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-black text-xs text-slate-900 text-center outline-none focus:border-slate-900 transition"
                              title="تعديل سعر اليوم مباشرة"
                            />
                          </td>
                          {/* Car count: accurately sums up the runs (e.g. 5 cars x 5 days = 25 cars!) */}
                          <td className="py-2.5 px-2.5 text-center font-mono font-black text-slate-900 bg-slate-50/80">
                            {calc.totalCars} <span className="text-[11px] font-normal text-slate-500">سيارة</span>
                          </td>
                          {days.map((d) => (
                            <td key={d.key} className="py-2.5 px-2 text-center font-mono text-xs">
                              {calc.dailyCounts[d.key] > 0 ? (
                                <span className="font-bold text-slate-900 text-xs">
                                  {calc.dailyCounts[d.key]}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          ))}
                          <td className="py-2.5 px-3 text-left font-mono font-black text-slate-900">
                            {formatCurrency(calc.totalAmount)}
                          </td>
                          <td className="py-2.5 px-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handlePrintSingleContractor(owner)}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded text-[11px] font-bold cursor-pointer transition border border-slate-200"
                              title={`طباعة كشف حساب فردي لـ ${owner.ownerName}`}
                            >
                              طباعة
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {externalContractors.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100/90 font-black border-t-2 border-slate-300 text-slate-900 text-xs">
                      <td colSpan={3} className="py-2.5 px-3 text-right">
                        الإجمالي
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono font-black">
                        {summary.totalExternalCars} سيارة
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2.5 px-2 text-center font-mono font-black">
                          {summary.dailyGrandCounts[d.key] || 0}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-left font-mono font-black text-sm">
                        {formatCurrency(summary.totalExternalAmount)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* DASHBOARD TABLE 2: CONTRACTOR INDIVIDUAL CARDS (صافي حساب كل مقاول) */}
          {externalContractors.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                  
                  <span> صافي الحساب</span>
                </h3>
              
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {externalContractors.map((owner) => {
                  const calc = calculateOwnerTotals(owner, days);
                  return (
                    <div
                      key={owner.id}
                      className="border border-slate-300 rounded-xl p-3 bg-white hover:border-slate-900 transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-2">
                          <span className="font-black text-xs text-slate-900 truncate">
                            {owner.ownerName}
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePrintSingleContractor(owner)}
                            className="text-[11px] text-slate-600 hover:text-slate-900 font-bold underline"
                          >
                            كشف حساب
                          </button>
                        </div>

                        <div className="space-y-1 text-xs">
                          {/* Total cars count: accurately shows 25 cars if 5 cars x 5 days */}
                          <div className="flex justify-between text-slate-600">
                            <span>السيارات:</span>
                            <span className="font-mono font-bold text-slate-900">
                              {calc.totalCars} سيارة
                            </span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            <span>الأيام:</span>
                            <span className="font-mono font-bold text-slate-900">
                              {calc.totalDays} أيام
                            </span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            <span>سعر اليوم:</span>
                            <span className="font-mono font-bold text-slate-900">
                              {formatCurrency(owner.ratePerDay)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-200 pt-2 mt-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">الصافي :</span>
                        <span className="font-mono font-black text-sm text-slate-950">
                          {formatCurrency(calc.totalAmount)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* The Marseille matrix has its own tab, so the dashboard keeps the
              summary card above it instead of drawing the same table twice. */}
          {false && (
<div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                
                  <h1 className="text-xs sm:text-sm font-black text-slate-900">
                 تشغيل عربيات مارسيليا
                  </h1>
                
                </div>
              
              </div>

              <div className="flex items-center gap-2">
               
                <button
                  type="button"
                  onClick={handlePrintMarsiliaFleet}
                  disabled={isPrinting}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                  title="طباعة تشغيل مارسيليا"
                >
                  <Printer className="w-3.5 h-3.5" />
                 
                </button>
              </div>
            </div>

            {/* Top Summary Table from the reference image */}
            <div className="p-4 bg-slate-50 border-b border-slate-200 overflow-x-auto">
              <table className="w-full text-center border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white font-bold text-[11px]">
                    <th className="py-2 px-3 text-right border border-slate-700">البيان</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2 px-2 border border-slate-700">
                        {d.dayName}
                        {d.dateLabel && <span className="block text-[10px] font-normal text-slate-300">{d.dateLabel}</span>}
                      </th>
                    ))}
                    <th className="py-2 px-3 border border-slate-700 bg-slate-900 text-white">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white hover:bg-slate-50 font-bold">
                    <td className="py-2 px-3 text-right font-black text-slate-900 border border-slate-200">
                      عدد العربيات
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2 px-2 border border-slate-200 font-mono font-black text-slate-900">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] > 0 ? (
                          <span className="inline-block px-2 py-0.5 bg-slate-200 text-slate-800 rounded font-bold">
                            {marsiliaMatrixSummary.dayCarsCount[d.key]}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    ))}
                    <td className="py-2 px-3 border border-slate-200 font-mono font-black text-sm text-slate-900 bg-slate-50/70">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                  </tr>
                  <tr className="bg-white hover:bg-slate-50 font-bold">
                    <td className="py-2 px-3 text-right font-black text-slate-900 border border-slate-200">
                      التشغيلة
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2 px-2 border border-slate-200 font-mono font-black text-slate-900">
                        {marsiliaMatrixSummary.dayAmounts[d.key] > 0
                          ? formatCurrency(marsiliaMatrixSummary.dayAmounts[d.key])
                          : '-'}
                      </td>
                    ))}
                    <td className="py-2 px-3 border border-slate-200 font-mono font-black text-sm text-slate-800 bg-slate-50/70">
                      {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Quick table preview of cars */}
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[11px]">
                    <th className="py-2.5 px-3 text-center w-10">م</th>
                    <th className="py-2.5 px-3">العربية</th>
                    <th className="py-2.5 px-3">السواق</th>
                    <th className="py-2.5 px-2.5 text-center">سعر التشغيلة</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center text-slate-600 font-bold">
                        {d.dayName}
                      </th>
                    ))}
                    <th className="py-2.5 px-2.5 text-center font-black">عدد الأيام</th>
                    <th className="py-2.5 px-3 text-left font-black text-slate-900">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {marsiliaCars.map((car, idx) => {
                    const activeDays = car.activeDays || [];
                    const rate = car.ratePerDay || 0;
                    const carTotal = activeDays.length * rate;
                    return (
                      <tr key={car.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-2 px-3 text-center font-mono text-slate-400 text-[11px]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-black text-slate-900">{car.name}</td>
                        <td className="py-2 px-3 text-slate-700 font-semibold">{car.driverName || '-'}</td>
                        <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-700">
                          {formatCurrency(rate)}
                        </td>
                        {days.map((d) => {
                          const isActive = activeDays.includes(d.key);
                          const note = car.dayNotes?.[d.key];
                          return (
                            <td key={d.key} className="py-2 px-1 text-center font-mono">
                              {note ? (
                                <span className="inline-block px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-slate-300 rounded text-[11px] font-black">
                                  {note}
                                </span>
                              ) : isActive ? (
                                <span className="inline-block w-6 h-6 leading-6 bg-slate-100 text-slate-800 rounded font-black text-xs">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 px-2.5 text-center font-mono font-black text-slate-800 bg-slate-50/40">
                          {activeDays.length}
                        </td>
                        <td className="py-2 px-3 text-left font-mono font-black text-slate-900">
                          {formatCurrency(carTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-black text-xs">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      الإجمالي
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-1 text-center font-mono font-black text-slate-200">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] || '-'}
                      </td>
                    ))}
                    <td className="py-2.5 px-2.5 text-center font-mono font-black text-slate-700 text-sm">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                    <td className="py-2.5 px-3 text-left font-mono font-black text-sm text-emerald-300">
                      {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          )}


          {/* DASHBOARD TABLE 4: EXPENSES & MEETINGS SUMMARY */}
          {((data.expensesList || []).length > 0 || (data.meetingsList || []).length > 0) && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="p-4 bg-slate-50/75 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                   المصاريف والمقابلات 
                  </h3>
                </div>
                <div className="text-xs font-mono font-black text-slate-900">
                  إجمالي: {formatCurrency(summary.totalExpenses)}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[11px]">
                      <th className="py-2 px-3 text-center w-10">م</th>
                      <th className="py-2 px-3 text-center w-28">اليوم</th>
                      <th className="py-2 px-3">المصاريف</th>
                      <th className="py-2 px-3 text-center w-24">النوع</th>
                      <th className="py-2 px-3 text-left font-black w-32">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {[
                      ...(data.expensesList || []).map((e) => ({ ...e, isMeeting: false })),
                      ...(data.meetingsList || []).map((m) => ({ ...m, isMeeting: true })),
                    ].map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-2 px-3 text-center font-mono text-slate-400 text-[11px]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 text-center font-bold text-slate-700">
                          {item.dayName}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-900">
                          {item.description}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              item.isMeeting
                                ? 'bg-amber-100 text-amber-900 border border-slate-300'
                                : 'bg-slate-100 text-slate-800 border border-slate-200'
                            }`}
                          >
                            {item.isMeeting ? 'مقابلة' : 'مصاريف'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-left font-mono font-bold text-slate-900">
                          {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* CONSOLIDATED MONTHLY / MULTI-WEEK AGGREGATION VIEW                    */}
      {/* ===================================================================== */}
      {viewMode === 'consolidated_month' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Month Filter and Weeks Selection Bar */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-slate-900 text-white rounded-xl">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    تجميع وتصفية تقارير الأسابيع والشهور
                  </h2>
                                  </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Print Consolidated Report Button */}
                <button
                  type="button"
                  onClick={handlePrintConsolidatedMonth}
                  disabled={isPrinting || !consolidatedSummary || consolidatedSummary.weeksCount === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-black cursor-pointer transition shadow-2xs"
                  title="طباعة التقرير المجمع للفترة المحددة"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة كشف الشهر المجمع</span>
                  {consolidatedSummary && consolidatedSummary.weeksCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[11px] font-mono">
                      {toArabicDigits(consolidatedSummary.weeksCount)} أسابيع
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Filter Row */}
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-slate-700 font-bold">تصفية بالشهر:</span>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-slate-900 font-bold outline-none cursor-pointer text-xs"
                >
                  <option value="all">كل الشهور المسجلة ({allAvailableWeeks.length} أسبوع)</option>
                  {availableMonths.map((mStr) => {
                    const count = allAvailableWeeks.filter((w) =>
                      (w.startDate || w.savedAt || '').startsWith(mStr)
                    ).length;
                    return (
                      <option key={mStr} value={mStr}>
                        شهر {mStr} ({toArabicDigits(count)} أسابيع)
                      </option>
                    );
                  })}
                </select>
              </div>

              <button
                type="button"
                onClick={handleSelectAllFilteredWeeks}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer transition flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5 text-slate-600" />
                <span>تحديد / إلغاء تحديد كافة أسابيع التصفية</span>
              </button>

              <span className="text-xs font-bold text-slate-500 mr-auto">
                تم تحديد: {toArabicDigits(selectedConsolidatedWeekIds.length)} من إجمالي {toArabicDigits(allAvailableWeeks.length)} أسبوع
              </span>
            </div>

            {/* Week Checkbox Chips */}
            <div className="flex flex-wrap gap-2 pt-2">
              {filteredWeeksByMonth.map((w) => {
                const isSelected = selectedConsolidatedWeekIds.includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleConsolidatedWeek(w.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {isSelected ? (
                      <CheckSquare className="w-3.5 h-3.5 text-white" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{w.period || w.title}</span>
                    <span
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {toArabicDigits(w.totalCars)} سيارة
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Content If Consolidated Summary Available */}
          {!consolidatedSummary || consolidatedSummary.weeksCount === 0 ? (
            <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
              <AlertCircle className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <h3 className="text-sm font-black text-slate-800">لا توجد أسابيع محددة للتجميع</h3>
              <p className="text-xs text-slate-500 font-bold mt-1">
                يرجى اختيار أسبوع واحد على الأقل من القائمة أعلاه لعرض الحسابات المجمعة
              </p>
            </div>
          ) : (
            <>
              {/* 5 Financial Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {/* Card 1: External Cars */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                    <span>حساب المقاولين الخارجيين</span>
                    <CarIcon className="w-4 h-4 text-slate-700" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatCurrency(consolidatedSummary.stats.totalExternalAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-bold mt-1">
                    {toArabicDigits(consolidatedSummary.stats.totalExternalCars)} سيارة تشغيل
                  </div>
                </div>

                {/* Card 2: Marseille Fleet */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                    <span>تشغيل أسطول مارسيليا</span>
                    <Building2 className="w-4 h-4 text-slate-900" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatCurrency(consolidatedSummary.stats.totalMarsiliaAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-bold mt-1">
                    {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)} سيارة تشغيل
                  </div>
                </div>

                {/* Card 3: Expenses and Meetings */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                    <span>المصاريف والمقابلات</span>
                    <Receipt className="w-4 h-4 text-slate-600" />
                  </div>
                  <div className="text-xl font-black text-slate-600 font-mono">
                    {formatCurrency(consolidatedSummary.stats.totalExpenses)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-bold mt-1">
                    مصاريف: {formatCurrency(consolidatedSummary.stats.totalExpensesOnly)} | مقابلات: {formatCurrency(consolidatedSummary.stats.totalMeetingsOnly)}
                  </div>
                </div>

                {/* Card 4: Grand Gross Total Cars */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
                  <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                    <span>إجمالي تشغيل السيارات</span>
                    <DollarSign className="w-4 h-4 text-slate-700" />
                  </div>
                  <div className="text-xl font-black text-slate-900 font-mono">
                    {formatCurrency(consolidatedSummary.stats.totalCarsAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-bold mt-1">
                    إجمالي {toArabicDigits(consolidatedSummary.stats.totalExternalCars + consolidatedSummary.stats.totalMarsiliaCars)} سيارة
                  </div>
                </div>

                {/* Card 5: Net Payout After Expenses */}
                <div className="bg-white p-4 rounded-xl border border-slate-300 shadow-2xs bg-slate-50/20">
                  <div className="flex items-center justify-between text-slate-800 text-xs font-bold mb-1">
                    <span>الصافي العام بعد المصاريف</span>
                    <Sparkles className="w-4 h-4 text-slate-600" />
                  </div>
                  <div className="text-xl font-black text-slate-800 font-mono">
                    {formatCurrency(consolidatedSummary.stats.grandTotalWithExpenses)}
                  </div>
                  <div className="text-[11px] text-slate-600 font-bold mt-1">
                    عن {toArabicDigits(consolidatedSummary.weeksCount)} أسابيع
                  </div>
                </div>
              </div>

              {/* Sub-tabs within Consolidated View */}
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('contractors')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'contractors'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <CarIcon className="w-3.5 h-3.5" />
                  <span>كشف حساب المقاولين المجمع ({toArabicDigits(consolidatedSummary.contractors.length)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('expenses_and_meetings')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'expenses_and_meetings'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>المصاريف والمقابلات المجمعة ({toArabicDigits(consolidatedSummary.expenses.length)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('marsilia')}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'marsilia'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>تشغيل مارسيليا المجمع ({toArabicDigits(consolidatedSummary.marsiliaCars.length)})</span>
                </button>
              </div>

              {/* Sub-tab 1: Contractors */}
              {consolidatedMonthTab === 'contractors' && (
                <div className="space-y-6">
                  {/* Master Contractors Table */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-black text-slate-900">
                          كشف حساب مقاولي سيارات الخارج المجمع للفترة
                        </h3>
                                              </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-slate-800 border-b border-slate-200 font-black">
                            <th className="py-3 px-3 w-12 text-center border-l border-slate-200">م</th>
                            <th className="py-3 px-4 border-l border-slate-200">اسم المقاول</th>
                            <th className="py-3 px-3 text-center border-l border-slate-200">سعر اليوم</th>
                            <th className="py-3 px-3 text-center border-l border-slate-200">إجمالي السيارات</th>
                            <th className="py-3 px-4 border-l border-slate-200">تفصيل الأسابيع</th>
                            <th className="py-3 px-4 text-left">إجمالي المستحق</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                          {consolidatedSummary.contractors.map((c, idx) => (
                            <tr key={c.ownerName} className="hover:bg-slate-50/70 transition">
                              <td className="py-3 px-3 text-center font-mono text-slate-500 border-l border-slate-100">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 font-black text-slate-900 border-l border-slate-100">
                                {c.ownerName}
                              </td>
                              <td className="py-3 px-3 text-center font-mono border-l border-slate-100">
                                {formatCurrency(c.ratePerDay)}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-black text-slate-900 border-l border-slate-100">
                                {toArabicDigits(c.totalCars)}
                              </td>
                              <td className="py-3 px-4 border-l border-slate-100">
                                <div className="flex flex-wrap gap-1.5">
                                  {c.weeklyBreakdown.map((b) => (
                                    <span
                                      key={b.weekId}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-[11px]"
                                    >
                                      <span className="text-slate-600">{b.period}:</span>
                                      <span className="font-mono font-black text-slate-900">
                                        {toArabicDigits(b.carsCount)} سيارة ({formatCurrency(b.amount)})
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-left font-mono font-black text-slate-900 text-sm">
                                {formatCurrency(c.totalAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-900 text-white font-black text-xs">
                            <td colSpan={3} className="py-3 px-4 text-right border-l border-slate-800">
                              الإجمالي العام للمقاولين
                            </td>
                            <td className="py-3 px-3 text-center font-mono text-slate-700 border-l border-slate-800 text-sm">
                              {toArabicDigits(consolidatedSummary.stats.totalExternalCars)}
                            </td>
                            <td className="border-l border-slate-800"></td>
                            <td className="py-3 px-4 text-left font-mono text-emerald-300 text-sm">
                              {formatCurrency(consolidatedSummary.stats.totalExternalAmount)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Contractor Payout Summary Cards */}
                  <div>
                    <h3 className="text-sm font-black text-slate-900 mb-3">
                      كروت صافي مستحقات كل مقاول للفترة المجمعة
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {consolidatedSummary.contractors.map((c) => (
                        <div
                          key={c.ownerName}
                          className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3"
                        >
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                            <div>
                              <div className="font-black text-sm text-slate-900">{c.ownerName}</div>
                              <div className="text-[11px] font-bold text-slate-500">
                                سعر اليوم: {formatCurrency(c.ratePerDay)}
                              </div>
                            </div>
                            <div className="text-left font-mono">
                              <span className="inline-block bg-slate-100 text-slate-800 text-xs font-black px-2 py-0.5 rounded-md">
                                {toArabicDigits(c.totalCars)} سيارة
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5 text-xs font-bold text-slate-700">
                            <div className="flex justify-between">
                              <span>إجمالي المستحق للفترة:</span>
                              <span className="font-mono font-black">{formatCurrency(c.totalAmount)}</span>
                            </div>
                            <div className="flex justify-between pt-2 border-t border-slate-100 text-slate-900 text-sm font-black">
                              <span>الصافي المستحق:</span>
                              <span className="font-mono text-slate-600 font-black">
                                {formatCurrency(c.totalAmount)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-tab 2: Expenses & Meetings */}
              {consolidatedMonthTab === 'expenses_and_meetings' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        المصاريف والمقابلات المجمعة للفترة
                      </h3>
                                          </div>
                    <div className="text-xs font-black text-slate-600 font-mono">
                      الإجمالي: {formatCurrency(consolidatedSummary.stats.totalExpenses)}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 border-b border-slate-200 font-black">
                          <th className="py-3 px-3 w-12 text-center border-l border-slate-200">م</th>
                          <th className="py-3 px-4 border-l border-slate-200">البند / البيان</th>
                          <th className="py-3 px-3 text-center border-l border-slate-200">النوع</th>
                          <th className="py-3 px-4 border-l border-slate-200">تفصيل الأسابيع</th>
                          <th className="py-3 px-4 text-left">إجمالي البند</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                        {consolidatedSummary.expenses.map((e, idx) => (
                          <tr key={`${e.isMeeting ? 'm' : 'e'}_${e.description}_${idx}`} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-3 text-center font-mono text-slate-500 border-l border-slate-100">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-black text-slate-900 border-l border-slate-100">
                              {e.description}
                            </td>
                            <td className="py-3 px-3 text-center border-l border-slate-100">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  e.isMeeting
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-slate-100 text-rose-900'
                                }`}
                              >
                                {e.isMeeting ? 'مقابلة' : 'مصروف'}
                              </span>
                            </td>
                            <td className="py-3 px-4 border-l border-slate-100">
                              <div className="flex flex-wrap gap-1.5">
                                {consolidatedSummary.weeksList.map((w) => {
                                  const amt = e.weeklyAmounts[w.id] || 0;
                                  if (amt === 0) return null;
                                  return (
                                    <span
                                      key={w.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-[11px]"
                                    >
                                      <span className="text-slate-600">{w.period}:</span>
                                      <span className="font-mono font-black text-slate-900">
                                        {formatCurrency(amt)}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-left font-mono font-black text-slate-900 text-sm">
                              {formatCurrency(e.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white font-black text-xs">
                          <td colSpan={4} className="py-3 px-4 text-right border-l border-slate-800">
                            إجمالي المصاريف والمقابلات المجمعة
                          </td>
                          <td className="py-3 px-4 text-left font-mono text-slate-400 text-sm">
                            {formatCurrency(consolidatedSummary.stats.totalExpenses)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

              {/* Sub-tab 3: Marseille Fleet */}
              {consolidatedMonthTab === 'marsilia' && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        تشغيل أسطول مارسيليا المجمع للفترة
                      </h3>
                                          </div>
                    <div className="text-xs font-black text-slate-900 font-mono">
                      إجمالي السيارات: {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)} | المبلغ: {formatCurrency(consolidatedSummary.stats.totalMarsiliaAmount)}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 border-b border-slate-200 font-black">
                          <th className="py-3 px-3 w-12 text-center border-l border-slate-200">م</th>
                          <th className="py-3 px-4 border-l border-slate-200">اسم السيارة / السائق</th>
                          <th className="py-3 px-3 text-center border-l border-slate-200">سعر اليوم</th>
                          <th className="py-3 px-3 text-center border-l border-slate-200">إجمالي السيارات</th>
                          <th className="py-3 px-4 text-left">إجمالي المبلغ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                        {consolidatedSummary.marsiliaCars.map((c, idx) => (
                          <tr key={c.name} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-3 text-center font-mono text-slate-500 border-l border-slate-100">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-black text-slate-900 border-l border-slate-100">
                              <div>{c.name}</div>
                              {c.driverName && (
                                <div className="text-[11px] text-slate-500 font-bold">{c.driverName}</div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-mono border-l border-slate-100">
                              {formatCurrency(c.ratePerDay)}
                            </td>
                            <td className="py-3 px-3 text-center font-mono font-black text-slate-900 border-l border-slate-100">
                              {toArabicDigits(c.totalRuns)}
                            </td>
                            <td className="py-3 px-4 text-left font-mono font-black text-slate-900 text-sm">
                              {formatCurrency(c.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white font-black text-xs">
                          <td colSpan={3} className="py-3 px-4 text-right border-l border-slate-800">
                            إجمالي تشغيل أسطول مارسيليا
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-slate-700 border-l border-slate-800 text-sm">
                            {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)}
                          </td>
                          <td className="py-3 px-4 text-left font-mono text-slate-300 text-sm">
                            {formatCurrency(consolidatedSummary.stats.totalMarsiliaAmount)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {/* TAB 2: EXTERNAL CARS, EXPENSES & MEETINGS INPUT (الإدخال والتحكم)       */}
      {/* ===================================================================== */}
      {viewMode === 'single_week' && activeTab === 'external_and_expenses' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Top Add Contractor Header */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleOpenAddOwner}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مقاول</span>
            </button>
          </div>

          {/* LIST OF CONTRACTORS WITH INLINE INTERACTIVE DAYS CHECKERS */}
          <div className="space-y-4">
            {externalContractors.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 text-xs">
                مفيش مقاولين في الأسبوع ده.
              </div>
            ) : (
              externalContractors.map((owner) => {
                const calc = calculateOwnerTotals(owner, days);
                return (
                  <div
                    key={owner.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
                  >
                    {/* Contractor Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl">
                          <span className="text-[11px] font-bold text-slate-600">سعر اليوم:</span>
                          <input
                            type="number"
                            value={owner.ratePerDay || ''}
                            placeholder="0"
                            onChange={(e) => handleUpdateOwnerRate(owner.id, Number(e.target.value))}
                            className="w-20 px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-black text-xs text-slate-900 text-center outline-none focus:border-slate-900 transition"
                            title="تعديل سعر اليوم للمقاول مباشرة"
                          />
                          <span className="text-[11px] font-bold text-slate-600">ج.م</span>
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900">
                            {owner.ownerName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                            {/* Shows accurately 25 cars if 5 cars x 5 days */}
                            <span>عدد السيارات : <strong className="text-slate-900 font-mono">{calc.totalCars} سيارة</strong></span>
                            <span>•</span>
                            <span>أيام العمل : <strong className="text-slate-900 font-mono">{calc.totalDays} يوم</strong></span>
                            <span>•</span>
                            <span> الصافي :  <strong className="text-slate-900 font-mono text-sm">{formatCurrency(calc.totalAmount)}</strong></span>
                          </div>
                        </div>
                      </div>

                      {/* Contractor Action Buttons */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOpenOwners((prev) => ({ ...prev, [owner.id]: !prev[owner.id] }))}
                          className="px-2.5 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                          title="إظهار أو إخفاء تفاصيل سيارات المقاول"
                        >
                          <span>{openOwners[owner.id] ? 'إخفاء السيارات' : `عرض السيارات (${owner.cars.length})`}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCarToContractor(owner.id)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                          title="إضافة سيارة أخرى لنفس المقاول"
                        >
                          <Plus className="w-3 h-3" />
                          <span>إضافة سيارة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditOwner(owner)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-xl transition cursor-pointer"
                          title="تعديل المقاول"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteItemTarget({
                              type: 'owner',
                              id: owner.id,
                              title: `المقاول: ${owner.ownerName}`,
                            })
                          }
                          className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-xl transition cursor-pointer"
                          title="حذف المقاول"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Cars List with Interactive Day Checkboxes */}
                    <div className={openOwners[owner.id] ? 'space-y-2' : 'hidden'}>
                      {owner.cars.map((car, cIdx) => {
                        const activeDays = car.activeDays || [];
                        const effectiveRate = car.ratePerDay && car.ratePerDay > 0 ? car.ratePerDay : (owner.ratePerDay || 0);
                        const carSubtotal = activeDays.length * effectiveRate;
                        return (
                          <div
                            key={car.id}
                            className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-2.5 sm:p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2 min-w-[140px]">
                              <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                                {cIdx + 1}
                              </span>
                              <span className="font-bold text-xs text-slate-900 truncate">
                                {car.name}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono font-bold">
                                ({activeDays.length} يوم)
                              </span>
                            </div>

                            {/* Daily Toggle Buttons (السبت - الخميس) */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {days.map((d) => {
                                const isActive = activeDays.includes(d.key);
                                return (
                                  <button
                                    key={d.key}
                                    type="button"
                                    onClick={() => handleToggleCarDay(owner.id, car.id, d.key)}
                                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1 select-none ${
                                      isActive
                                        ? 'bg-slate-900 text-white shadow-2xs'
                                        : 'bg-white border border-slate-300 text-slate-600 hover:border-slate-800'
                                    }`}
                                  >
                                    <span>{d.dayName}</span>
                                    {isActive && <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Subtotal and Delete Car Button */}
                            <div className="flex items-center justify-end gap-2.5">
                                                            <span className="text-xs font-mono font-black text-slate-900 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md min-w-[70px] text-center">
                                {formatCurrency(carSubtotal)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteItemTarget({
                                    type: 'car',
                                    id: car.id,
                                    ownerId: owner.id,
                                    title: `السيارة: ${car.name}`,
                                  })
                                }
                                className="text-slate-400 hover:text-slate-600 text-xs p-1 rounded cursor-pointer transition"
                                title="حذف هذه السيارة"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              
                  <span> المصاريف والمقابلات</span>
                </h2>
              
              </div>

              {/* Action Buttons: Add expense, Add meeting, Quick Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddMatrixRow('expense')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                  title=" مصاريف"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span> مصاريف</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddMatrixRow('meeting')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                  title="إضافة مقابلة جديدة"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span> مقابلة</span>
                </button>
              </div>
            </div>

            {/* Quick Template Chips for Rapid Entry */}
            {/* <div className="flex flex-wrap items-center gap-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80 text-xs">
              <span className="text-[11px] font-bold text-slate-500">إضافة سريعة:</span>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'كارتة')}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + كارتة
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('meeting', 'مقابلة حورس')}
                className="px-2.5 py-1 bg-white hover:bg-amber-50 text-amber-900 border border-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + مقابلة حورس
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'بنزين إضافي')}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + بنزين إضافي
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'زيت / غسيل')}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + زيت / غسيل
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'أخرى')}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + بند آخر
              </button>
            </div> */}

            {/* Matrix Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[11px]">
                    <th className="py-2.5 px-2 text-center w-8">م</th>
                    <th className="py-2.5 px-2 text-center w-20">النوع</th>
                    <th className="py-2.5 px-3 min-w-[150px]">المصاريف والمقابلات</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center w-24 text-slate-700 font-bold border-r border-slate-200">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[11px] text-slate-400 font-normal">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center w-28 font-black text-slate-900 border-r border-slate-200">الإجمالي</th>
                    <th className="py-2.5 px-2 text-center w-12 border-r border-slate-200">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {matrixItems.length === 0 ? (
                    <tr>
                      <td colSpan={5 + days.length} className="py-10 text-center text-slate-400 text-xs">
                        مفيش مصاريف ولا مقابلات في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    matrixItems.map((item, idx) => {
                      const isMeeting = Boolean(item.isMeeting);
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/80 transition ${
                            isMeeting ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          <td className="py-2 px-2 text-center font-mono text-slate-400 text-[11px]">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleMatrixType(item.id)}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition select-none ${
                                isMeeting
                                  ? 'bg-amber-100 text-amber-900 border border-slate-300 hover:bg-slate-900'
                                  : 'bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200'
                              }`}
                              title="انقر للتبديل بين مصاريف ومقابلة"
                            >
                              {isMeeting ? 'مقابلة' : 'مصاريف'}
                            </button>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) => handleUpdateMatrixDescription(item.id, e.target.value)}
                              className={`w-full px-2 py-1 text-xs rounded border border-transparent hover:border-slate-300 focus:border-slate-900 focus:bg-white bg-transparent font-bold outline-none transition ${
                                isMeeting ? 'text-amber-950' : 'text-slate-900'
                              }`}
                             
                            />
                          </td>
                          {days.map((d) => {
                            const amt = item.dailyAmounts?.[d.key] || 0;
                            return (
                              <td key={d.key} className="py-1.5 px-1.5 text-center border-r border-slate-100">
                                <input
                                  type="number"
                                  value={amt > 0 ? amt : ''}
                                  placeholder="-"
                                  onChange={(e) =>
                                    handleUpdateMatrixCell(
                                      item.id,
                                      d.key,
                                      e.target.value === '' ? 0 : Number(e.target.value)
                                    )
                                  }
                                  className={`w-full text-center px-1 py-1 text-xs rounded font-mono font-bold border border-transparent hover:border-slate-300 focus:border-slate-900 focus:bg-white outline-none transition ${
                                    amt > 0
                                      ? isMeeting
                                        ? 'text-amber-900 font-extrabold bg-amber-50'
                                        : 'text-slate-900 font-black bg-slate-100/90'
                                      : 'text-slate-300 placeholder:text-slate-300 bg-transparent'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="py-2 px-3 text-center font-mono font-black text-xs text-slate-900 bg-slate-50 border-r border-slate-200">
                            {formatCurrency(item.totalAmount || 0)}
                          </td>
                          <td className="py-2 px-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={() => handleDeleteMatrixRow(item.id)}
                              className="text-slate-400 hover:text-slate-600 p-1 rounded transition cursor-pointer"
                              title="حذف هذا البند"
                            >
                              <Trash2 className="w-3.5 h-3.5 mx-auto" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {matrixItems.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 text-xs">
                    {/* Row 1: إجمالي المصاريف */}
                    <tr className="bg-slate-50 font-bold text-slate-800">
                      <td colSpan={3} className="py-2 px-3 text-right">
                        إجمالي المصاريف
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2 px-1 text-center font-mono font-bold text-slate-800 border-r border-slate-200">
                          {dayExpenseSums[d.key] > 0 ? formatCurrency(dayExpenseSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2 px-3 text-center font-mono font-black text-slate-900 bg-slate-100 border-r border-slate-200">
                        {formatCurrency(summary.totalExpensesOnly)}
                      </td>
                      <td className="border-r border-slate-200"></td>
                    </tr>

                    {/* Row 2: إجمالي المقابلات */}
                    <tr className="bg-amber-50/60 font-bold text-amber-950">
                      <td colSpan={3} className="py-2 px-3 text-right">
                        إجمالي المقابلات
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2 px-1 text-center font-mono font-bold text-amber-900 border-r border-amber-200/60">
                          {dayMeetingSums[d.key] > 0 ? formatCurrency(dayMeetingSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2 px-3 text-center font-mono font-black text-amber-950 bg-amber-100/70 border-r border-amber-200">
                        {formatCurrency(summary.totalMeetingsOnly)}
                      </td>
                      <td className="border-r border-amber-200"></td>
                    </tr>

                    {/* Row 3: الناتج الإجمالي */}
                    <tr className="bg-slate-900 text-white font-black">
                      <td colSpan={3} className="py-2.5 px-3 text-right">
                       الإجمالي (المصاريف + المقابلات)
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2.5 px-1 text-center font-mono font-black text-slate-100 border-r border-slate-700">
                          {dayGrandSums[d.key] > 0 ? formatCurrency(dayGrandSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-center font-mono font-black text-sm text-slate-700 border-r border-slate-700">
                        {formatCurrency(summary.totalExpenses)}
                      </td>
                      <td className="border-r border-slate-700"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: MARSEILLE FLEET (تشغيل مارسيليا - جدول ومصفوفة أسبوعية)         */}
      {/* ===================================================================== */}
      {viewMode === 'single_week' && activeTab === 'marsilia_fleet' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
               
                <h2 className="text-base sm:text-base font-bold text-slate-900">
                  تشغيل مارسيليا
                </h2>
               
              </div>
              <p className="text-xs font-bold text-slate-500 mt-1">
                من {days[0]?.dayName} {days[0]?.dateLabel || ''} إلى {days[days.length - 1]?.dayName} {days[days.length - 1]?.dateLabel || ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddMarsiliaCar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة عربية</span>
              </button>

              <button
                type="button"
                onClick={handlePrintMarsiliaFleet}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-2xs"
                title="طباعة"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة</span>
              </button>
            </div>
          </div>

          {/* TABLE 1: TOP SUMMARY TABLE (عدد العربيات + التشغيلة) */}
          <div className="bg-white border-2 border-slate-700 rounded-2xl overflow-hidden shadow-xs">
            <div className="bg-slate-800 text-white p-2.5 text-center font-black text-xs sm:text-sm">
               تشغيل مارسيليا
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-300 text-[11px]">
                    <th className="py-2.5 px-4 text-right border-l border-slate-300 w-36">البيان</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 border-l border-slate-300 min-w-[70px]">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[11px] text-slate-500 font-normal">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-2.5 px-4 font-black bg-slate-200 text-slate-900 min-w-[90px]">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-bold">
                  {/* Row 1: عدد العربيات */}
                  <tr className="bg-white hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 text-right font-black text-slate-900 border-l border-slate-200">
                      عدد العربيات
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-2 border-l border-slate-200 font-mono font-black text-slate-900 text-sm">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] > 0 ? (
                          <span className="inline-block px-2.5 py-0.5 bg-slate-200 text-slate-800 rounded font-black">
                            {marsiliaMatrixSummary.dayCarsCount[d.key]}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 font-mono font-black text-base text-slate-900 bg-slate-50/80">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                  </tr>

                  {/* Row 2: التشغيلة */}
                  <tr className="bg-white hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 text-right font-black text-slate-900 border-l border-slate-200">
                      التشغيلة
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-2 border-l border-slate-200 font-mono font-black text-slate-900 text-xs">
                        {marsiliaMatrixSummary.dayAmounts[d.key] > 0
                          ? formatCurrency(marsiliaMatrixSummary.dayAmounts[d.key])
                          : '-'}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 font-mono font-black text-base text-slate-800 bg-slate-50/80">
                      {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* TABLE 2: MAIN MATRIX TABLE ("حساب كل عربية في الأسبوع") */}
          <div className="bg-white border-2 border-slate-700 rounded-2xl overflow-hidden shadow-xs">
            <div className="bg-slate-900 text-white p-3 text-center font-black text-sm flex items-center justify-between px-4">
              <span>حساب كل عربية في الأسبوع</span>
              
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 font-bold border-b-2 border-slate-300 text-[11px]">
                    <th className="py-3 px-3 text-center w-10 border-l border-slate-200">م</th>
                    <th className="py-3 px-3 border-l border-slate-200 min-w-[140px]">العربية</th>
                    <th className="py-3 px-3 border-l border-slate-200 min-w-[120px]">السواق</th>
                    <th className="py-3 px-3 text-center border-l border-slate-200 min-w-[100px]">سعر التشغيلة</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-3 px-2 text-center border-l border-slate-200 min-w-[65px]">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[10px] font-normal text-slate-500">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-center border-l border-slate-200 font-black min-w-[75px]">عدد الأيام</th>
                    <th className="py-3 px-3 text-left border-l border-slate-200 font-black min-w-[100px]">الإجمالي</th>
                    <th className="py-3 px-2 text-center w-12">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {marsiliaCars.length === 0 ? (
                    <tr>
                      <td colSpan={8 + days.length} className="py-10 text-center text-slate-400 text-xs">
                        مفيش عربيات مسجلة في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    marsiliaCars.map((car, idx) => {
                      const activeDays = car.activeDays || [];
                      const rate = car.ratePerDay || 0;
                      const totalAmount = activeDays.length * rate;

                      return (
                        <tr key={car.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-l border-slate-200">
                            {idx + 1}
                          </td>

                          {/* Car Name (inline editable) */}
                          <td className="py-2 px-2 border-l border-slate-200">
                            <input
                              type="text"
                              value={car.name}
                              onChange={(e) => handleUpdateMarsiliaCarField(car.id, 'name', e.target.value)}
                             
                              className="w-full px-2 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-300 focus:border-slate-800 rounded font-bold text-slate-900 text-xs transition outline-none"
                            />
                          </td>

                          {/* Driver Name (inline editable) */}
                          <td className="py-2 px-2 border-l border-slate-200">
                            <input
                              type="text"
                              value={car.driverName || ''}
                              onChange={(e) => handleUpdateMarsiliaCarField(car.id, 'driverName', e.target.value)}
                            
                              className="w-full px-2 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-300 focus:border-slate-800 rounded font-medium text-slate-800 text-xs transition outline-none"
                            />
                          </td>

                          {/* Rate Per Day (inline editable number) */}
                          <td className="py-2 px-2 border-l border-slate-200 text-center">
                            <input
                              type="number"
                              value={car.ratePerDay ?? 0}
                              onChange={(e) =>
                                handleUpdateMarsiliaCarField(car.id, 'ratePerDay', Number(e.target.value))
                              }
                              className="w-20 px-1.5 py-1 text-center bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-300 focus:border-slate-800 rounded font-mono font-black text-slate-900 text-xs transition outline-none"
                            />
                          </td>

                          {/* Day Columns (Clickable Matrix Toggles) */}
                          {days.map((d) => {
                            const isActive = activeDays.includes(d.key);
                            const dayNote = car.dayNotes?.[d.key];

                            return (
                              <td
                                key={d.key}
                                className={`py-1.5 px-1 border-l border-slate-200 text-center select-none transition ${
                                  dayNote
                                    ? 'bg-amber-50 hover:bg-amber-100/80'
                                    : isActive
                                    ? 'bg-slate-50/70 hover:bg-slate-100/70'
                                    : 'hover:bg-slate-100'
                                }`}
                              >
                                <div className="flex items-center justify-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleMarsiliaCarDay(car.id, d.key)}
                                    className={`px-2 py-1 rounded text-xs font-black cursor-pointer transition min-w-[28px] ${
                                      dayNote
                                        ? 'bg-slate-900 text-amber-950 font-bold border border-slate-300 shadow-2xs'
                                        : isActive
                                        ? 'text-slate-800 font-extrabold text-sm'
                                        : 'text-slate-300 hover:text-slate-600'
                                    }`}
                                    title={dayNote ? `ملاحظة: ${dayNote}` : isActive ? 'حاضر' : 'غير حاضر'}
                                  >
                                    {dayNote ? dayNote : isActive ? '✓' : '-'}
                                  </button>

                                  {/* Small note pencil icon */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDayNoteModal(car.id, d.key, d.dayName, car.name)}
                                    className="p-0.5 text-slate-400 hover:text-slate-800 transition cursor-pointer"
                                    title="تعديل ملاحظة / اسم سائق بديل لهذا اليوم"
                                  >
                                    <PenLine className="w-2.5 h-2.5 opacity-60 hover:opacity-100" />
                                  </button>
                                </div>
                              </td>
                            );
                          })}

                          {/* Days Count */}
                          <td className="py-2.5 px-3 text-center border-l border-slate-200 font-mono font-black text-slate-900 bg-slate-50/80 text-sm">
                            {activeDays.length}
                          </td>

                          {/* Total Amount */}
                          <td className="py-2.5 px-3 text-left border-l border-slate-200 font-mono font-black text-slate-900">
                            {formatCurrency(totalAmount)}
                          </td>

                          {/* Delete Car */}
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteMarsiliaCar(car.id)}
                              className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer transition"
                              title="حذف سيارة من الأسطول"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {marsiliaCars.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-900 text-white font-black text-xs border-t-2 border-slate-800">
                      <td colSpan={4} className="py-3 px-3 text-right border-l border-slate-800">
                        الإجمالي
                      </td>
                      {days.map((d) => (
                        <td
                          key={d.key}
                          className="py-3 px-1 text-center font-mono font-black text-slate-200 border-l border-slate-800 text-sm"
                        >
                          {marsiliaMatrixSummary.dayCarsCount[d.key] > 0
                            ? marsiliaMatrixSummary.dayCarsCount[d.key]
                            : '-'}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-center font-mono font-black text-slate-700 border-l border-slate-800 text-sm">
                        {marsiliaMatrixSummary.totalCarsCount}
                      </td>
                      <td className="py-3 px-3 text-left font-mono font-black text-sm text-emerald-300 border-l border-slate-800">
                        {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD/EDIT CONTRACTOR                                            */}
      {/* ===================================================================== */}
      {isOwnerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900">
                {editingOwnerId ? 'تعديل  ' : 'إضافة'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOwnerModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOwnerModal} className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الاسم</label>
                <input
                  type="text"
                  
                  value={formOwnerName}
                  onChange={(e) => setFormOwnerName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
             سعر اليوم
                </label>
                <input
                  type="number"
             
                  value={formDefaultRate}
                  onChange={(e) => setFormDefaultRate(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-slate-900"
                  required
                />
              </div>

              {/* Cars list for this contractor */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">السيارات </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormCars([
                        ...formCars,
                        {
                          id: `car_${Date.now()}_${formCars.length + 1}`,
                          name: `سيارة ${formCars.length + 1}`,
                          ratePerDay: formDefaultRate,
                          activeDays: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'],
                        },
                      ])
                    }
                    className="text-xs font-bold text-slate-900 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة سيارة</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {formCars.map((c, i) => (
                    <div key={c.id} className="flex items-center gap-2">
                      <input
                        type="text"
                       
                        value={c.name}
                        onChange={(e) => {
                          const next = [...formCars];
                          next[i].name = e.target.value;
                          setFormCars(next);
                        }}
                        className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setFormCars(formCars.filter((_, idx) => idx !== i))}
                        className="text-slate-400 hover:text-slate-600 p-1"
                        disabled={formCars.length <= 1}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
                <input
                  type="text"
                  placeholder="ملاحظات اختيارية"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 outline-none focus:border-slate-900"
                />
              </div> */}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOwnerModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs"
                >
                  حفظ 
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: EDIT DAY NOTE / REPLACEMENT DRIVER (ملاحظة السائق البديل)         */}
      {/* ===================================================================== */}
      {dayNoteModal && dayNoteModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-slate-900">سائق بديل</h3>
                <p className="text-[11px] text-slate-500 font-bold mt-0.5">
                  {dayNoteModal.carName} — يوم {dayNoteModal.dayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDayNoteModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDayNoteModal} className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم السائق
                </label>
                <input
                  type="text"
                  value={dayNoteModal.noteText}
                  onChange={(e) =>
                    setDayNoteModal({ ...dayNoteModal, noteText: e.target.value })
                  }
               
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                  autoFocus
                />
                
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setDayNoteModal({ ...dayNoteModal, noteText: '' });
                  }}
                  className="px-3 py-2 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  حذف 
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDayNoteModal(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs"
                  >
                    حفظ
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: START NEW WEEK WITH START DATE & PREVIOUS CONTRACTORS          */}
      {/* ===================================================================== */}
      {isNewWeekModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-slate-900">بدء أسبوع عمل جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewWeekModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Start Date Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تاريخ بداية الأسبوع (يوم السبت)
                </label>
                <input
                  type="date"
                  value={newWeekStartDate}
                  onChange={(e) => setNewWeekStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-slate-900"
                  required
                />
                <p className="text-[11px] text-slate-500 font-bold mt-1">
                  الأيام الستة تتحسب من السبت للخميس.
                </p>
              </div>

              {/* Mode Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  خيارات تجهيز الأسبوع:
                </label>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="newWeekMode"
                      value="copy"
                      checked={newWeekMode === 'copy'}
                      onChange={() => setNewWeekMode('copy')}
                      className="mt-0.5 text-slate-900 focus:ring-0"
                    />
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        نقل المقاولين والسيارات الحالية (موصى به)
                      </div>
                      <div className="text-[11px] text-slate-500 font-bold mt-0.5">
                        نفس المقاولين والعربيات بنفس الأسعار، بأيام ومصاريف صفر.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="newWeekMode"
                      value="empty"
                      checked={newWeekMode === 'empty'}
                      onChange={() => setNewWeekMode('empty')}
                      className="mt-0.5 text-slate-900 focus:ring-0"
                    />
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        أسبوع فارغ تماماً
                      </div>
                      <div className="text-[11px] text-slate-500 font-bold mt-0.5">
                        أسبوع بدون مقاولين، تدخل كل حاجة بنفسك.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsNewWeekModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmStartNewWeek}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إنشاء وبدء الأسبوع</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CONFIRM DELETE ITEM                                            */}
      {/* ===================================================================== */}
      {deleteItemTarget && (
        <ConfirmModal
          isOpen={true}
          title={deleteItemTarget.type === 'archive' ? 'حذف الأسبوع من الأرشيف' : 'تأكيد الحذف'}
          message={
            deleteItemTarget.type === 'archive'
              ? `هيتحذف أسبوع ${deleteItemTarget.title} من الأرشيف ومن السحابة. الأسبوع الحالي مش هيتأثر، وتقدر ترجّعه من «الأسابيع المحذوفة».`
              : `هل أنت متأكد من حذف ${deleteItemTarget.title}؟`
          }
          confirmText={isDeletingTarget ? 'جارِ الحذف...' : 'حذف'}
          cancelText="تراجع"
          isDeleting={isDeletingTarget}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteItemTarget(null)}
        />
      )}
    </div>
  );
}
