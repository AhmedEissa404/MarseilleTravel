import React, { useState, useEffect, useMemo, useRef } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  Printer,
  Plus,
  CheckCircle2,
  Trash2,
  X,
  Edit2,
  RotateCcw,
  PenLine,
  CheckSquare,
  Square,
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
  ownerWorkedCars,
  calculateDynamicExternalSummary,
  convertDynamicToExternalWeeklyData,
  DEFAULT_WEEK_DAYS,
  fetchDynamicExternalWeeklyDataFromSupabase,
  buildWeekDaysFromStartDate,
  generateWeekPeriodTitle,
  getSavedWeeksArchive,
  saveCurrentWeekToArchive,
  groupSavedWeeksByRange,
  savedWeekRangeKey,
  formatDateRangeLabel,
  deleteWeeksFromArchive,
  findSavedWeekCopyIds,
  getDeletedWeeksArchive,
  restoreWeeksFromArchive,
  deleteExternalWeeklySettlementsFromSupabase,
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
  resolveDefaultExternalWeek,
  getWeekDateRange,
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
type ViewMode = 'single_week' | 'saved_weeks' | 'monthly_list' | 'consolidated_month';


// Separate totals for one week: Marseille operation, contractors, expenses,
// meetings. No combined or net figure anywhere in these lists.
function weekItemTotals(data: DynamicExternalWeeklyData) {
  const summary = calculateDynamicExternalSummary(data);
  const marsilia = calculateMarsiliaMatrixSummary(
    getMarsiliaCarsFromData(data),
    data.days || DEFAULT_WEEK_DAYS
  );
  return {
    marsilia: marsilia.grandTotalAmount,
    contractors: summary.totalExternalAmount,
    expenses: summary.totalExpensesOnly,
    meetings: summary.totalMeetingsOnly,
  };
}

function monthLabel(month: string): string {
  if (month === 'all') return 'كل الشهور';
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return month;
  return new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(
    new Date(year, m - 1, 1)
  );
}

export default function ExternalWeeklySettlementView() {
  // Open on this week's Sat-Thu week: if the active row still holds a past
  // week and the real current week is in the saved weeks, start there
  // instead of showing the past week as «الأسبوع الحالي».
  const [initialWeek] = useState(() =>
    resolveDefaultExternalWeek(getStoredDynamicExternalWeeklyData(), getSavedWeeksArchive())
  );
  const [data, setData] = useState<DynamicExternalWeeklyData>(() =>
    initialWeek.kind === 'saved'
      ? { ...initialWeek.week.data, id: initialWeek.week.id }
      : getStoredDynamicExternalWeeklyData()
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
  const [selectedWeekId, setSelectedWeekId] = useState<string>(
    initialWeek.kind === 'saved' ? initialWeek.week.id : 'current'
  );
  const selectedWeekIdRef = useRef(selectedWeekId);
  selectedWeekIdRef.current = selectedWeekId;
  // Once he picks a week or edits, the opening default must not override him.
  const weekTouchedRef = useRef(false);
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

  // Load from Supabase on mount, then settle on the current Sat-Thu week.
  useEffect(() => {
    let cancelled = false;
    const stored = getStoredDynamicExternalWeeklyData();
    const localSaved = getSavedWeeksArchive();
    setSavedWeeks(localSaved);
    setDeletedWeeks(getDeletedWeeksArchive());

    const applyDefaultWeek = async (
      active: DynamicExternalWeeklyData,
      saved: SavedWeekArchiveItem[]
    ) => {
      const resolution = resolveDefaultExternalWeek(active, saved);
      if (resolution.kind === 'active') {
        setData(resolution.data);
        setSelectedWeekId('current');
        return;
      }
      // The past active week is archived before anything replaces it, so
      // rolling into the current week never loses it.
      const activeStart = getWeekDateRange(active).startDate;
      const pastAlreadySaved = saved.some(
        (w) => w.data && getWeekDateRange(w.data).startDate === activeStart
      );
      if (activeStart && (active.owners || []).length > 0 && !pastAlreadySaved) {
        await saveCurrentWeekToArchive(active);
      }
      if (cancelled || weekTouchedRef.current) return;
      if (resolution.kind === 'saved') {
        const currentData = { ...resolution.week.data, id: resolution.week.id };
        setData(currentData);
        setSelectedWeekId(resolution.week.id);
        // Promote it to the active week on this device, so «الأسبوع
        // الحالي» is this week too, not the past one.
        saveStoredDynamicExternalWeeklyData(currentData);
      } else {
        const nextWeek =
          (resolution.previous.owners || []).length > 0
            ? createNewWeekWithPreviousContractors(resolution.previous, resolution.startDate)
            : createNewEmptyWeek(resolution.startDate);
        setData(nextWeek);
        setSelectedWeekId('current');
        saveStoredDynamicExternalWeeklyData(nextWeek);
      }
      setSavedWeeks(getSavedWeeksArchive());
    };

    Promise.all([
      fetchDynamicExternalWeeklyDataFromSupabase().catch(() => null),
      fetchAllExternalWeeklySettlementsFromSupabase().catch(() => localSaved),
    ]).then(async ([remote, allRemote]) => {
      if (cancelled || weekTouchedRef.current) return;
      const saved = Array.isArray(allRemote) && allRemote.length > 0 ? allRemote : localSaved;
      setSavedWeeks(saved);
      await applyDefaultWeek(remote || stored, saved);
    });

    const handleExternalChanged = () => {
      // A save elsewhere refreshes the archive list; it must not yank the
      // screen back to the active row while a saved week is open.
      if (selectedWeekIdRef.current === 'current' && !weekTouchedRef.current) {
        setData(getStoredDynamicExternalWeeklyData());
      }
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
      cancelled = true;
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
    weekTouchedRef.current = true;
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
  // Dashboard only: a contractor with no car worked in the open week does
  // not appear (Ahmed, 2026-12-31). He stays in the input tab.
  const dashboardContractors = externalContractors.filter(
    (o) => ownerWorkedCars(o, days) > 0
  );
  const dashboardCarsTotal = dashboardContractors.reduce(
    (sum, o) => sum + ownerWorkedCars(o, days),
    0
  );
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

    // Duplicate saves of the same week (same date range, different ids)
    // count once in the aggregate, keeping the newest copy of each range
    // — including when an archived copy of the live week is newer.
    const currentRangeKey = savedWeekRangeKey(currentItem);
    const archivedDeduped = groupSavedWeeksByRange(savedWeeks);
    const archivedCopyOfCurrent = archivedDeduped.find(
      (w) => savedWeekRangeKey(w) === currentRangeKey
    );
    const currentIsNewest =
      !archivedCopyOfCurrent ||
      (currentWeekData.updated_at || '') >= (archivedCopyOfCurrent.savedAt || '');
    return currentIsNewest
      ? [currentItem, ...archivedDeduped.filter((w) => w !== archivedCopyOfCurrent)]
      : archivedDeduped;
  }, [savedWeeks, data]);

  // One chip per saved week, newest first. Duplicate saves of the same week
  // collapse into one entry; nothing is deleted.
  const savedWeekGroups = useMemo(() => groupSavedWeeksByRange(savedWeeks), [savedWeeks]);

  // Saved weeks in date order, newest first, each with its separate totals.
  const sortedSavedWeeks = useMemo(
    () =>
      [...savedWeekGroups]
        .sort((a, b) =>
          (b.startDate || b.savedAt || '').localeCompare(a.startDate || a.savedAt || '')
        )
        .map((w) => ({ week: w, totals: w.data ? weekItemTotals(w.data) : null })),
    [savedWeekGroups]
  );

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

  // Months in order, newest first, each with its separate totals.
  const monthGroups = useMemo(
    () =>
      availableMonths.map((month) => {
        const weeks = allAvailableWeeks.filter((w) =>
          (w.startDate || w.savedAt || '').startsWith(month)
        );
        const totals = weeks.reduce(
          (acc, w) => {
            if (!w.data) return acc;
            const t = weekItemTotals(w.data);
            acc.marsilia += t.marsilia;
            acc.contractors += t.contractors;
            acc.expenses += t.expenses;
            acc.meetings += t.meetings;
            return acc;
          },
          { marsilia: 0, contractors: 0, expenses: 0, meetings: 0 }
        );
        return { month, weeksCount: weeks.length, totals };
      }),
    [availableMonths, allAvailableWeeks]
  );

  // Filter weeks by month or select all
  const filteredWeeksByMonth = useMemo(() => {
    if (selectedMonth === 'all') return allAvailableWeeks;
    return allAvailableWeeks.filter((w) => {
      const dateStr = w.startDate || w.savedAt;
      return dateStr && dateStr.startsWith(selectedMonth);
    });
  }, [allAvailableWeeks, selectedMonth]);

  const weeksForMonth = (month: string) =>
    month === 'all'
      ? allAvailableWeeks
      : allAvailableWeeks.filter((w) => {
          const dateStr = w.startDate || w.savedAt;
          return dateStr && dateStr.startsWith(month);
        });

  // Switching month re-selects that month's weeks; ids from another
  // month never carry over into the aggregate.
  const handleSelectMonth = (month: string) => {
    setSelectedMonth(month);
    setSelectedConsolidatedWeekIds(weeksForMonth(month).map((w) => w.id));
  };

  const toggleConsolidatedWeek = (weekId: string) => {
    setSelectedConsolidatedWeekIds((prev) =>
      prev.includes(weekId) ? prev.filter((id) => id !== weekId) : [...prev, weekId]
    );
  };

  const handleSelectAllFilteredWeeks = () => {
    const allFilteredSelected =
      filteredWeeksByMonth.length > 0 &&
      filteredWeeksByMonth.every((w) => selectedConsolidatedWeekIds.includes(w.id));
    if (allFilteredSelected) {
      setSelectedConsolidatedWeekIds([]);
    } else {
      setSelectedConsolidatedWeekIds(filteredWeeksByMonth.map((w) => w.id));
    }
  };

  // Chosen weeks to consolidate
  const consolidatedWeeksData = useMemo(() => {
    return filteredWeeksByMonth
      .filter((w) => selectedConsolidatedWeekIds.includes(w.id))
      .map((w) => w.data);
  }, [filteredWeeksByMonth, selectedConsolidatedWeekIds]);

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
    weekTouchedRef.current = true;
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

  const handleOpenSavedWeek = (weekId: string) => {
    handleSelectArchivedWeek(weekId);
    setViewMode('single_week');
    setActiveTab('dashboard');
  };

  const handlePrintSavedWeek = async (week: SavedWeekArchiveItem) => {
    if (!week.data) return;
    setIsPrinting(true);
    try {
      await printPage1MasterWithCardsReport(convertDynamicToExternalWeeklyData(week.data));
    } catch (err) {
      console.error('Print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleOpenMonth = (month: string) => {
    handleSelectMonth(month);
    setViewMode('consolidated_month');
  };

  const handlePrintMonth = async (month: string) => {
    const weeks = weeksForMonth(month);
    if (weeks.length === 0) return;
    setIsPrinting(true);
    try {
      const summary = consolidateWeeks(
        weeks.map((w) => w.data),
        `كشف حساب وتشغيل سيارات الخارج المجمع - شهر ${month}`
      );
      await printConsolidatedMonthlyReport(summary);
    } catch (err) {
      console.error('Print error:', err);
      notifyError('تعذر تجهيز الطباعة');
    } finally {
      setIsPrinting(false);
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
      // One chip can hide several saved copies of the same week (same dates,
      // different ids). Delete every copy in this single confirmed action,
      // locally and in the cloud, instead of one copy per delete.
      const copyIds = findSavedWeekCopyIds(savedWeeks, id);
      const removedIds = deleteWeeksFromArchive(copyIds, savedWeeks);
      setSavedWeeks(getSavedWeeksArchive());
      setDeletedWeeks(getDeletedWeeksArchive());
      if (copyIds.includes(selectedWeekId)) handleSelectArchivedWeek('current');
      if (removedIds.length === 0) {
        notifyError('الأسبوع ده ما اتحذفش. حدّث الصفحة وحاول تاني، ولو فضل ظاهر ابعت صورة للشاشة.');
      }
      if (removedIds.length > 0) {
        setIsDeletingTarget(true);
        const cloud = await deleteExternalWeeklySettlementsFromSupabase(removedIds);
        setIsDeletingTarget(false);
        if (!cloud.success) notifyError(cloud.message);
        setNewWeekToast(
          `اتحذف أسبوع ${label || deleteItemTarget.title} من الأرشيف${removedIds.length > 1 ? ` بكل نسخه (${toArabicDigits(removedIds.length)})` : ''}. ${cloud.message}. تقدر ترجّعه من «الأسابيع المحذوفة».`
        );
        setTimeout(() => setNewWeekToast(null), 6000);
      }
    }

    setDeleteItemTarget(null);
  };

  const handleRestoreWeek = (weekId: string) => {
    // Restore every copy of the week together, matching the batch delete.
    const copyIds = findSavedWeekCopyIds(deletedWeeks, weekId);
    const targets = deletedWeeks.filter((w) => copyIds.includes(w.id));
    if (restoreWeeksFromArchive(copyIds).length === 0) return;
    setSavedWeeks(getSavedWeeksArchive());
    setDeletedWeeks(getDeletedWeeksArchive());
    targets.forEach((target) => {
      if (target.data) {
        saveDynamicExternalWeeklyDataToSupabase(target.data, target.id, { force: true }).catch(() => {});
      }
    });
    setNewWeekToast('الأسبوع رجع للأرشيف.');
    setTimeout(() => setNewWeekToast(null), 4000);
  };

  return (
    <div className="w-full space-y-6 pb-12 select-none" dir="rtl">
      {weekConflict && (
        <div className="rounded-xl border border-line-strong bg-warning-50 p-4 space-y-2 text-warning-700">
          <div className="font-bold text-sm">فيه نسخة أحدث من الكشف ده على السحابة</div>
          <div className="text-xs leading-6">
            {weekConflict.remoteUpdatedAt
              ? ` (آخر حفظ: ${new Date(weekConflict.remoteUpdatedAt).toLocaleString('ar-EG')})`
              : ''}
            
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleUseCloudWeek}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-surface border border-line-strong hover:bg-canvas transition cursor-pointer"
            >
              استخدم نسخة السحابة
            </button>
            <button
              type="button"
              onClick={handleOverwriteCloudWeek}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-800 text-white hover:bg-brand-800 transition cursor-pointer"
            >
              احفظ نسختي فوقها
            </button>
          </div>
        </div>
      )}

      {/* 1. TOP HEADER & WEEK CONTROL BAR */}
      <div className="bg-surface border border-line/90 rounded-xl p-5 sm:p-6 shadow-card space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Title & Period */}
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-ink sm:text-2xl">
              {data.title || 'حساب وتشغيل سيارات الخارج'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-soft bg-canvas px-2.5 py-1 rounded-xl">
                {data.period || 'أسبوع التشغيل السبت إلى الخميس'}
              </span>
              {cloudStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-ink bg-canvas px-2 py-0.5 rounded-md">
                  جاري الحفظ...
                </span>
              )}
            </div>
          </div>

          {/* View Mode Switcher: Single Week vs Consolidated Month */}
          <div className="flex items-center gap-1.5 p-1 bg-canvas rounded-xl border border-line">
            <button
              type="button"
              onClick={() => setViewMode('single_week')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'single_week'
                  ? 'bg-surface text-ink shadow-card'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              <span>أسبوع محدد</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('saved_weeks')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'saved_weeks'
                  ? 'bg-brand-800 text-white shadow-card'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              <span>الأسابيع المحفوظة</span>
              {savedWeekGroups.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-surface/20 text-[11px] tabular-nums">
                  {toArabicDigits(savedWeekGroups.length)}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly_list')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === 'monthly_list' || viewMode === 'consolidated_month'
                  ? 'bg-brand-800 text-white shadow-card'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              <span>تجميع شهر كامل</span>
              {allAvailableWeeks.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-surface/20 text-[11px] tabular-nums">
                  {toArabicDigits(allAvailableWeeks.length)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Controls specific to Single Week mode */}
        {viewMode === 'single_week' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Start Date Picker (تاريخ أول الأسبوع) */}
              <div className="flex items-center gap-2 bg-canvas border border-line rounded-xl px-3 py-1.5 text-xs shadow-card">
                <span className="text-ink-soft font-bold whitespace-nowrap">تاريخ أول الأسبوع:</span>
                <input
                  type="date"
                  value={data.startDate || ''}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="bg-transparent text-ink font-bold outline-none cursor-pointer text-xs"
                  title="تغيير تاريخ بداية الأسبوع"
                />
              </div>

              {/* Archive / Past Weeks Selector */}
              <div className="flex items-center gap-1.5 bg-canvas border border-line rounded-xl px-3 py-1.5 text-xs shadow-card">
                <span className="text-ink-soft font-bold">الأسبوع المعروض:</span>
                <select
                  value={selectedWeekId}
                  onChange={(e) => handleSelectArchivedWeek(e.target.value)}
                  className="bg-transparent text-ink font-bold outline-none cursor-pointer text-xs max-w-[220px] truncate"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
                title="أسبوع جديد"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>بدء أسبوع جديد</span>
              </button>
            </div>
          </div>
        )}

        {/* Warning banner when an archived past week is selected */}
        {viewMode === 'single_week' && selectedWeekId !== 'current' && (
          <div className="p-3 bg-warning-50 border border-line text-warning-700 rounded-xl text-xs font-bold flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <span>
                أسبوع محفوظ في الأرشيف: <strong>{data.period}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleSelectArchivedWeek('current')}
              className="px-3 py-1 bg-brand-800/80 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition whitespace-nowrap"
            >
              العودة للأسبوع الحالي النشط ←
            </button>
          </div>
        )}

        {/* Success Toast */}
        {newWeekToast && (
          <div className="p-3 bg-canvas border border-line text-ink rounded-xl text-xs font-bold flex items-center justify-between animate-fadeIn">
            <div className="flex items-center gap-2">
              <span>{newWeekToast}</span>
            </div>
            <button onClick={() => setNewWeekToast(null)} className="text-ink hover:text-emerald-900 text-xs">
              ×
            </button>
          </div>
        )}

        {/* NAVIGATION TABS (Shown in single week mode) */}
        {viewMode === 'single_week' && (
          <div className="flex items-center gap-2 pt-3 border-t border-line overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'dashboard'
                  ? 'bg-brand-800 text-white shadow-card'
                  : 'bg-canvas text-ink-soft hover:bg-canvas-deep hover:text-ink'
              }`}
            >
              <span>لوحة التحكم</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('external_and_expenses')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'external_and_expenses'
                  ? 'bg-brand-800 text-white shadow-card'
                  : 'bg-canvas text-ink-soft hover:bg-canvas-deep hover:text-ink'
              }`}
            >
              <span>حساب السيارات والمصاريف والمقابلات</span>
              <span className="px-1.5 py-0.2 rounded-md bg-surface/20 text-[11px] tabular-nums">
                {externalContractors.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('marsilia_fleet')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                activeTab === 'marsilia_fleet'
                  ? 'bg-brand-800 text-white shadow-card'
                  : 'bg-canvas text-ink-soft hover:bg-canvas-deep hover:text-ink'
              }`}
            >
              <span>حساب مارسيليا</span>
              <span className="px-1.5 py-0.2 rounded-md bg-surface/20 text-[11px] tabular-nums font-bold">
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
          <div className="flex items-center justify-end gap-3 bg-surface p-3 px-4 rounded-xl border border-line shadow-card">
            <div className="flex items-center gap-2">
              {/* Individual Contractor Statement Print Button (كشف حساب) */}
              <button
                type="button"
                onClick={handlePrintStatementsReport}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-canvas hover:bg-canvas-deep text-ink rounded-xl text-xs font-bold cursor-pointer transition border border-line shadow-card"
                title="طباعة"
              >
               <Printer className="w-3.5 h-3.5" />
                <span> حساب العربيات</span>
              </button>

              {/* Dedicated Marseille Fleet Matrix Print Button (منفصل تماماً) */}
              {/* <button
                type="button"
                onClick={handlePrintMarsiliaFleet}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl cursor-pointer transition shadow-card text-xs font-bold"
                title="طباعة"
                aria-label="طباعة تقرير السيارات الخارجية والمصاريف"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>العربيات الخارجية والمصاريف</span>
              </button>
            </div>
          </div>

          {/* 5 FINANCIAL SUMMARY CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: External Cars Total */}
            <div className="bg-surface border border-line rounded-xl p-5 shadow-card flex flex-col justify-between">
              <span className="text-xs font-bold text-muted">السيارات الخارجية</span>
              <div className="my-1.5">
                <span className="text-2xl font-bold text-ink tabular-nums">
                  {formatCurrency(summary.totalExternalAmount)}
                </span>
              </div>
              <span className="text-[11px] text-muted font-medium border-t border-line pt-1 mt-1">
                {dashboardContractors.length} مقاول
              </span>
            </div>

            {/* Card 2: Marseille Fleet Runs & Total (Completely Separate) */}
            <div
              onClick={() => setActiveTab('marsilia_fleet')}
              className="bg-surface border border-line rounded-xl p-5 shadow-card flex flex-col justify-between cursor-pointer hover:border-line-strong hover:bg-canvas transition"
              title="تشغيل مارسيليا"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted">تشغيل مارسيليا</span>
              
              </div>
              <div className="my-1.5">
                <span className="text-2xl font-bold text-ink tabular-nums">
                  {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted font-medium border-t border-line pt-1 mt-1">
                <span>{marsiliaMatrixSummary.totalCarsCount} تشغيلة | {marsiliaCars.length} سيارات</span>
               
              </div>
            </div>

            {/* Card 3: Expenses */}
            <div className="bg-surface border border-line rounded-xl p-5 shadow-card flex flex-col justify-between">
              <span className="text-xs font-bold text-muted">المصاريف</span>
              <div className="my-1.5">
                <span className="text-2xl font-bold text-ink tabular-nums">
                  {formatCurrency(summary.totalExpensesOnly)}
                </span>
              </div>
            </div>

            {/* Card 4: Meetings */}
            <div className="bg-surface border border-line rounded-xl p-5 shadow-card flex flex-col justify-between">
              <span className="text-xs font-bold text-muted">المقابلات</span>
              <div className="my-1.5">
                <span className="text-2xl font-bold text-ink tabular-nums">
                  {formatCurrency(summary.totalMeetingsOnly)}
                </span>
              </div>
            </div>
          </div>

          {/* DASHBOARD TABLE 1: SUMMARY OF EXTERNAL CONTRACTORS */}
          <div className="bg-surface border border-line rounded-xl overflow-hidden shadow-card">
            <div className="p-4 bg-canvas/75 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
               
                <h3 className="text-xs sm:text-sm font-bold text-ink">
                 السيارات الخارجية
                </h3>
              </div>
              <span className="text-xs font-bold text-muted">
                {dashboardContractors.length} 
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas text-ink-soft font-bold border-b border-line text-[11px]">
                    <th className="py-2.5 px-3 text-center w-10">م</th>
                    <th className="py-2.5 px-3">الاسم</th>
                    <th className="py-2.5 px-2.5 text-center">سعر اليوم</th>
                    <th className="py-2.5 px-2.5 text-center font-bold">
                        عدد السيارات
                    </th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center text-ink-soft font-bold">
                        {d.dayName}
                        {d.dateLabel && <span className="block text-[10px] text-faint">{d.dateLabel}</span>}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-left font-bold text-ink">الإجمالي</th>
                    <th className="py-2.5 px-2.5 text-center w-24">كشف حساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-medium">
                  {dashboardContractors.length === 0 ? (
                    <tr>
                      <td colSpan={6 + days.length} className="py-10 text-center text-faint text-xs">
                        مفيش مقاولين في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    dashboardContractors.map((owner, idx) => {
                      const calc = calculateOwnerTotals(owner, days);
                      return (
                        <tr key={owner.id} className="hover:bg-canvas/70 transition">
                          <td className="py-2.5 px-3 text-center tabular-nums text-faint text-[11px]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-ink">
                            <div>{owner.ownerName}</div>
                            {owner.cars.length > 0 && (
                              <div className="text-[11px] text-muted font-normal">
                                {owner.cars.map((c) => c.name).join(' ، ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center tabular-nums font-bold text-ink-soft">
                            <input
                              type="number"
                              value={owner.ratePerDay || ''}
                              onChange={(e) => handleUpdateOwnerRate(owner.id, Number(e.target.value))}
                              className="w-20 px-1.5 py-0.5 bg-surface border border-line-strong rounded tabular-nums font-bold text-xs text-ink text-center outline-none focus:border-brand-600 transition"
                              title="تعديل سعر اليوم مباشرة"
                            />
                          </td>
                          {/* Car count: accurately sums up the runs (e.g. 5 cars x 5 days = 25 cars!) */}
                          <td className="py-2.5 px-2.5 text-center tabular-nums font-bold text-ink bg-canvas/80">
                            {calc.totalCars} <span className="text-[11px] font-normal text-muted">سيارة</span>
                          </td>
                          {days.map((d) => (
                            <td key={d.key} className="py-2.5 px-2 text-center tabular-nums text-xs">
                              {calc.dailyCounts[d.key] > 0 ? (
                                <span className="font-bold text-ink text-xs">
                                  {calc.dailyCounts[d.key]}
                                </span>
                              ) : (
                                <span className="text-faint">—</span>
                              )}
                            </td>
                          ))}
                          <td className="py-2.5 px-3 text-left tabular-nums font-bold text-ink">
                            {formatCurrency(calc.totalAmount)}
                          </td>
                          <td className="py-2.5 px-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handlePrintSingleContractor(owner)}
                              className="px-2 py-1 bg-canvas hover:bg-canvas-deep text-ink rounded text-[11px] font-bold cursor-pointer transition border border-line"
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
                {dashboardContractors.length > 0 && (
                  <tfoot>
                    <tr className="bg-canvas/90 font-bold border-t-2 border-line-strong text-ink text-xs">
                      <td colSpan={3} className="py-2.5 px-3 text-right">
                        الإجمالي
                      </td>
                      <td className="py-2.5 px-2.5 text-center tabular-nums font-bold">
                        {dashboardCarsTotal} سيارة
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2.5 px-2 text-center tabular-nums font-bold">
                          {summary.dailyGrandCounts[d.key] || 0}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-left tabular-nums font-bold text-sm">
                        {formatCurrency(summary.totalExternalAmount)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* DASHBOARD TABLE 2: CONTRACTOR INDIVIDUAL CARDS (إجمالي حساب كل مقاول) */}
          {dashboardContractors.length > 0 && (
            <div className="bg-surface border border-line rounded-xl p-5 shadow-card space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <h3 className="text-xs sm:text-sm font-bold text-ink flex items-center gap-2">
                  
                  <span>إجمالي كل مقاول</span>
                </h3>
              
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {dashboardContractors.map((owner) => {
                  const calc = calculateOwnerTotals(owner, days);
                  return (
                    <div
                      key={owner.id}
                      className="border border-line-strong rounded-xl p-3 bg-surface hover:border-brand-700 transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between border-b border-line pb-1.5 mb-2">
                          <span className="font-bold text-xs text-ink truncate">
                            {owner.ownerName}
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePrintSingleContractor(owner)}
                            className="text-[11px] text-ink-soft hover:text-ink font-bold underline"
                          >
                            كشف حساب
                          </button>
                        </div>

                        <div className="space-y-1 text-xs">
                          {/* Total cars count: accurately shows 25 cars if 5 cars x 5 days */}
                          <div className="flex justify-between text-ink-soft">
                            <span>السيارات:</span>
                            <span className="tabular-nums font-bold text-ink">
                              {calc.totalCars} سيارة
                            </span>
                          </div>
                          <div className="flex justify-between text-ink-soft">
                            <span>الأيام:</span>
                            <span className="tabular-nums font-bold text-ink">
                              {calc.totalDays} أيام
                            </span>
                          </div>
                          <div className="flex justify-between text-ink-soft">
                            <span>سعر اليوم:</span>
                            <span className="tabular-nums font-bold text-ink">
                              {formatCurrency(owner.ratePerDay)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-line pt-2 mt-2.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-ink-soft">الإجمالي:</span>
                        <span className="tabular-nums font-bold text-sm text-ink">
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
<div className="bg-surface border border-line rounded-xl overflow-hidden shadow-card">
            <div className="p-4 bg-canvas/70 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                
                  <h1 className="text-xs sm:text-sm font-bold text-ink">
                 تشغيل عربيات مارسيليا
                  </h1>
                
                </div>
              
              </div>

              <div className="flex items-center gap-2">
               
                <button
                  type="button"
                  onClick={handlePrintMarsiliaFleet}
                  disabled={isPrinting}
                  className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-card"
                  title="طباعة تشغيل مارسيليا"
                >
                  <Printer className="w-3.5 h-3.5" />
                 
                </button>
              </div>
            </div>

            {/* Top Summary Table from the reference image */}
            <div className="p-4 bg-canvas border-b border-line overflow-x-auto">
              <table className="w-full text-center border-collapse border border-line-strong text-xs">
                <thead>
                  <tr className="bg-brand-900 text-white font-bold text-[11px]">
                    <th className="py-2 px-3 text-right border border-slate-700">البيان</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2 px-2 border border-slate-700">
                        {d.dayName}
                        {d.dateLabel && <span className="block text-[10px] font-normal text-faint">{d.dateLabel}</span>}
                      </th>
                    ))}
                    <th className="py-2 px-3 border border-slate-700 bg-brand-800 text-white">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-surface hover:bg-canvas font-bold">
                    <td className="py-2 px-3 text-right font-bold text-ink border border-line">
                      عدد العربيات
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2 px-2 border border-line tabular-nums font-bold text-ink">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] > 0 ? (
                          <span className="inline-block px-2 py-0.5 bg-slate-200 text-ink rounded font-bold">
                            {marsiliaMatrixSummary.dayCarsCount[d.key]}
                          </span>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </td>
                    ))}
                    <td className="py-2 px-3 border border-line tabular-nums font-bold text-sm text-ink bg-canvas/70">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                  </tr>
                  <tr className="bg-surface hover:bg-canvas font-bold">
                    <td className="py-2 px-3 text-right font-bold text-ink border border-line">
                      التشغيلة
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2 px-2 border border-line tabular-nums font-bold text-ink">
                        {marsiliaMatrixSummary.dayAmounts[d.key] > 0
                          ? formatCurrency(marsiliaMatrixSummary.dayAmounts[d.key])
                          : '-'}
                      </td>
                    ))}
                    <td className="py-2 px-3 border border-line tabular-nums font-bold text-sm text-ink bg-canvas/70">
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
                  <tr className="bg-canvas text-ink-soft font-bold border-b border-line text-[11px]">
                    <th className="py-2.5 px-3 text-center w-10">م</th>
                    <th className="py-2.5 px-3">العربية</th>
                    <th className="py-2.5 px-3">السواق</th>
                    <th className="py-2.5 px-2.5 text-center">سعر التشغيلة</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center text-ink-soft font-bold">
                        {d.dayName}
                      </th>
                    ))}
                    <th className="py-2.5 px-2.5 text-center font-bold">عدد الأيام</th>
                    <th className="py-2.5 px-3 text-left font-bold text-ink">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-medium">
                  {marsiliaCars.map((car, idx) => {
                    const activeDays = car.activeDays || [];
                    const rate = car.ratePerDay || 0;
                    const carTotal = activeDays.length * rate;
                    return (
                      <tr key={car.id} className="hover:bg-canvas/70 transition">
                        <td className="py-2 px-3 text-center tabular-nums text-faint text-[11px]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-bold text-ink">{car.name}</td>
                        <td className="py-2 px-3 text-ink-soft font-semibold">{car.driverName || '-'}</td>
                        <td className="py-2 px-2.5 text-center tabular-nums font-bold text-ink-soft">
                          {formatCurrency(rate)}
                        </td>
                        {days.map((d) => {
                          const isActive = activeDays.includes(d.key);
                          const note = car.dayNotes?.[d.key];
                          return (
                            <td key={d.key} className="py-2 px-1 text-center tabular-nums">
                              {note ? (
                                <span className="inline-block px-1.5 py-0.5 bg-amber-100 text-warning-700 border border-line-strong rounded text-[11px] font-bold">
                                  {note}
                                </span>
                              ) : isActive ? (
                                <span className="inline-block w-6 h-6 leading-6 bg-canvas text-ink rounded font-bold text-xs">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-faint">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 px-2.5 text-center tabular-nums font-bold text-ink bg-canvas/40">
                          {activeDays.length}
                        </td>
                        <td className="py-2 px-3 text-left tabular-nums font-bold text-ink">
                          {formatCurrency(carTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-brand-800 text-white font-bold text-xs">
                    <td colSpan={4} className="py-2.5 px-3 text-right">
                      الإجمالي
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-1 text-center tabular-nums font-bold text-slate-200">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] || '-'}
                      </td>
                    ))}
                    <td className="py-2.5 px-2.5 text-center tabular-nums font-bold text-white text-sm">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                    <td className="py-2.5 px-3 text-left tabular-nums font-bold text-sm text-emerald-300">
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
            <div className="bg-surface border border-line rounded-xl overflow-hidden shadow-card">
              <div className="p-4 bg-canvas/75 border-b border-line flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-ink">
                   المصاريف والمقابلات 
                  </h3>
                </div>
                <div className="text-xs tabular-nums font-bold text-ink">
                  إجمالي: {formatCurrency(summary.totalExpenses)}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-canvas text-ink-soft font-bold border-b border-line text-[11px]">
                      <th className="py-2 px-3 text-center w-10">م</th>
                      <th className="py-2 px-3 text-center w-28">اليوم</th>
                      <th className="py-2 px-3">المصاريف</th>
                      <th className="py-2 px-3 text-center w-24">النوع</th>
                      <th className="py-2 px-3 text-left font-bold w-32">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line font-medium">
                    {[
                      ...(data.expensesList || []).map((e) => ({ ...e, isMeeting: false })),
                      ...(data.meetingsList || []).map((m) => ({ ...m, isMeeting: true })),
                    ].map((item, idx) => (
                      <tr key={item.id} className="hover:bg-canvas/70 transition">
                        <td className="py-2 px-3 text-center tabular-nums text-faint text-[11px]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 text-center font-bold text-ink-soft">
                          {item.dayName}
                        </td>
                        <td className="py-2 px-3 font-bold text-ink">
                          {item.description}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              item.isMeeting
                                ? 'bg-amber-100 text-warning-700 border border-line-strong'
                                : 'bg-canvas text-ink border border-line'
                            }`}
                          >
                            {item.isMeeting ? 'مقابلة' : 'مصاريف'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-left tabular-nums font-bold text-ink">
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

      {/* SAVED WEEKS TAB */}
      {viewMode === 'saved_weeks' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-surface border border-line rounded-xl overflow-hidden shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[760px]">
                <thead>
                  <tr className="bg-brand-800 text-white">
                    <th className="py-3 px-4 text-right font-bold">الأسبوع</th>
                    <th className="py-3 px-4 text-right font-bold">تشغيل مارسيليا</th>
                    <th className="py-3 px-4 text-right font-bold">السيارات الخارجية</th>
                    <th className="py-3 px-4 text-right font-bold">المصاريف</th>
                    <th className="py-3 px-4 text-right font-bold">المقابلات</th>
                    <th className="py-3 px-4 text-right font-bold"></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSavedWeeks.map(({ week: w, totals }) => {
                    const weekLabel =
                      formatDateRangeLabel(w.startDate, w.endDate) || w.period || w.title;
                    return (
                      <tr key={w.id} className="border-t border-line hover:bg-canvas">
                        <td className="py-3 px-4 font-bold text-ink whitespace-nowrap">
                          {weekLabel}
                          <span className="block text-[11px] font-medium text-muted">
                            {toArabicDigits(w.totalCars)} سيارة
                          </span>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-ink">
                          {totals ? formatCurrency(totals.marsilia) : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-ink">
                          {totals ? formatCurrency(totals.contractors) : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-ink">
                          {totals ? formatCurrency(totals.expenses) : '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-ink">
                          {totals ? formatCurrency(totals.meetings) : '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenSavedWeek(w.id)}
                              className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition"
                            >
                              فتح
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintSavedWeek(w)}
                              disabled={isPrinting || !w.data}
                              aria-label="طباعة الأسبوع"
                              title="طباعة"
                              className="p-1.5 bg-canvas hover:bg-canvas-deep text-ink rounded-xl cursor-pointer transition disabled:opacity-50"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteItemTarget({ type: 'archive', id: w.id, title: weekLabel })
                              }
                              aria-label="حذف الأسبوع من الأرشيف"
                              title="حذف"
                              className="p-1.5 bg-canvas hover:bg-canvas-deep text-faint hover:text-danger-700 rounded-xl cursor-pointer transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {sortedSavedWeeks.length === 0 && (
                    <tr className="border-t border-line">
                      <td colSpan={6} className="py-8 px-4 text-center font-bold text-muted">
                        لا توجد أسابيع محفوظة
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {deletedWeeks.length > 0 && (
            <div className="bg-surface border border-line rounded-xl p-4 shadow-card space-y-2">
              <button
                type="button"
                onClick={() => setShowDeletedWeeks((v) => !v)}
                className="text-xs font-bold text-ink-soft hover:text-ink cursor-pointer"
              >
                الأسابيع المحذوفة ({toArabicDigits(groupSavedWeeksByRange(deletedWeeks).length)})
              </button>
              {showDeletedWeeks && (
                <div className="flex flex-wrap gap-1.5">
                  {groupSavedWeeksByRange(deletedWeeks).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleRestoreWeek(w.id)}
                      className="px-2.5 py-1.5 rounded-xl border border-line bg-surface text-[11px] font-bold text-ink-soft hover:bg-canvas cursor-pointer"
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

      {/* MONTHLY AGGREGATION TAB */}
      {viewMode === 'monthly_list' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="bg-surface border border-line rounded-xl overflow-hidden shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[760px]">
                <thead>
                  <tr className="bg-brand-800 text-white">
                    <th className="py-3 px-4 text-right font-bold">الشهر</th>
                    <th className="py-3 px-4 text-right font-bold">تشغيل مارسيليا</th>
                    <th className="py-3 px-4 text-right font-bold">السيارات الخارجية</th>
                    <th className="py-3 px-4 text-right font-bold">المصاريف</th>
                    <th className="py-3 px-4 text-right font-bold">المقابلات</th>
                    <th className="py-3 px-4 text-right font-bold"></th>
                  </tr>
                </thead>
                <tbody>
                  {monthGroups.map(({ month, weeksCount, totals }) => (
                    <tr key={month} className="border-t border-line hover:bg-canvas">
                      <td className="py-3 px-4 font-bold text-ink whitespace-nowrap">
                        {monthLabel(month)}
                        <span className="block text-[11px] font-medium text-muted">
                          {toArabicDigits(weeksCount)} أسابيع
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-ink">
                        {formatCurrency(totals.marsilia)}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-ink">
                        {formatCurrency(totals.contractors)}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-ink">
                        {formatCurrency(totals.expenses)}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-ink">
                        {formatCurrency(totals.meetings)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenMonth(month)}
                            className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition"
                          >
                            فتح
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintMonth(month)}
                            disabled={isPrinting}
                            aria-label="طباعة كشف الشهر المجمع"
                            title="طباعة كشف الشهر المجمع"
                            className="p-1.5 bg-canvas hover:bg-canvas-deep text-ink rounded-xl cursor-pointer transition disabled:opacity-50"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {monthGroups.length === 0 && (
                    <tr className="border-t border-line">
                      <td colSpan={6} className="py-8 px-4 text-center font-bold text-muted">
                        لا توجد شهور مسجلة
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {viewMode === 'consolidated_month' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Month Filter and Weeks Selection Bar */}
          <div className="bg-surface p-4 sm:p-5 rounded-xl border border-line shadow-card space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink">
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
                  className="inline-flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
                  title="طباعة التقرير المجمع للفترة المحددة"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة كشف الشهر المجمع</span>
                  {consolidatedSummary && consolidatedSummary.weeksCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-surface/20 text-[11px] tabular-nums">
                      {toArabicDigits(consolidatedSummary.weeksCount)} أسابيع
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Filter Row */}
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-line">
              <div className="flex items-center gap-2 bg-canvas border border-line rounded-xl px-3 py-1.5 text-xs">
                <span className="text-ink-soft font-bold">تصفية بالشهر:</span>
                <select
                  value={selectedMonth}
                  onChange={(e) => handleSelectMonth(e.target.value)}
                  className="bg-transparent text-ink font-bold outline-none cursor-pointer text-xs"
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
                className="px-3 py-1.5 bg-canvas hover:bg-canvas-deep text-ink rounded-xl text-xs font-bold cursor-pointer transition flex items-center gap-1.5"
              >
                <span>تحديد / إلغاء تحديد كافة أسابيع التصفية</span>
              </button>

              <span className="text-xs font-bold text-muted mr-auto">
                تم تحديد: {toArabicDigits(consolidatedWeeksData.length)} من إجمالي {toArabicDigits(filteredWeeksByMonth.length)} أسبوع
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
                        ? 'bg-brand-800 border-brand-700 text-white shadow-card'
                        : 'bg-surface border-line text-ink-soft hover:border-line-strong'
                    }`}
                  >
                    {isSelected ? (
                      <CheckSquare className="w-3.5 h-3.5 text-white" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-faint" />
                    )}
                    <span>{w.period || w.title}</span>
                    <span
                      className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                        isSelected ? 'bg-surface/20 text-white' : 'bg-canvas text-ink-soft'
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
            <div className="p-8 text-center bg-surface rounded-xl border border-line">
              <h3 className="text-sm font-bold text-ink">لا توجد أسابيع محددة للتجميع</h3>
              <p className="text-xs text-muted font-bold mt-1">
                اختر أسبوع
              </p>
            </div>
          ) : (
            <>
              {/* 5 Financial Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Card 1: External Cars */}
                <div className="bg-surface p-5 rounded-xl border border-line shadow-card">
                  <div className="flex items-center justify-between text-muted text-xs font-bold mb-1">
                    <span>السيارات الخارجية</span>
                  </div>
                  <div className="text-2xl font-bold text-ink tabular-nums">
                    {formatCurrency(consolidatedSummary.stats.totalExternalAmount)}
                  </div>
                  <div className="text-[11px] text-muted font-bold mt-1">
                    {toArabicDigits(consolidatedSummary.stats.totalExternalCars)} سيارة تشغيل
                  </div>
                </div>

                {/* Card 2: Marseille Fleet */}
                <div className="bg-surface p-5 rounded-xl border border-line shadow-card">
                  <div className="flex items-center justify-between text-muted text-xs font-bold mb-1">
                    <span>تشغيل مارسيليا</span>
                  </div>
                  <div className="text-2xl font-bold text-ink tabular-nums">
                    {formatCurrency(consolidatedSummary.stats.totalMarsiliaAmount)}
                  </div>
                  <div className="text-[11px] text-muted font-bold mt-1">
                    {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)} سيارة تشغيل
                  </div>
                </div>

                {/* Card 3: Expenses */}
                <div className="bg-surface p-5 rounded-xl border border-line shadow-card">
                  <div className="flex items-center justify-between text-muted text-xs font-bold mb-1">
                    <span>المصاريف</span>
                  </div>
                  <div className="text-2xl font-bold text-ink tabular-nums">
                    {formatCurrency(consolidatedSummary.stats.totalExpensesOnly)}
                  </div>
                </div>

                {/* Card 4: Meetings */}
                <div className="bg-surface p-5 rounded-xl border border-line shadow-card">
                  <div className="flex items-center justify-between text-muted text-xs font-bold mb-1">
                    <span>المقابلات</span>
                  </div>
                  <div className="text-2xl font-bold text-ink tabular-nums">
                    {formatCurrency(consolidatedSummary.stats.totalMeetingsOnly)}
                  </div>
                </div>
              </div>

              {/* Sub-tabs within Consolidated View */}
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('contractors')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'contractors'
                      ? 'bg-brand-800 text-white shadow-card'
                      : 'bg-canvas text-ink-soft hover:bg-canvas-deep'
                  }`}
                >
                  <span>كشف حساب المقاولين المجمع ({toArabicDigits(consolidatedSummary.contractors.length)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('expenses_and_meetings')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'expenses_and_meetings'
                      ? 'bg-brand-800 text-white shadow-card'
                      : 'bg-canvas text-ink-soft hover:bg-canvas-deep'
                  }`}
                >
                  <span>المصاريف والمقابلات المجمعة ({toArabicDigits(consolidatedSummary.expenses.length)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConsolidatedMonthTab('marsilia')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                    consolidatedMonthTab === 'marsilia'
                      ? 'bg-brand-800 text-white shadow-card'
                      : 'bg-canvas text-ink-soft hover:bg-canvas-deep'
                  }`}
                >
                  <span>تشغيل مارسيليا المجمع ({toArabicDigits(consolidatedSummary.marsiliaCars.length)})</span>
                </button>
              </div>

              {/* Sub-tab 1: Contractors */}
              {consolidatedMonthTab === 'contractors' && (
                <div className="space-y-6">
                  {/* Master Contractors Table */}
                  <div className="bg-surface rounded-xl border border-line shadow-card overflow-hidden">
                    <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-ink">
                          كشف حساب مقاولي سيارات الخارج المجمع للفترة
                        </h3>
                                              </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse text-xs">
                        <thead>
                          <tr className="bg-canvas text-ink border-b border-line font-bold">
                            <th className="py-3 px-3 w-12 text-center border-l border-line">م</th>
                            <th className="py-3 px-4 border-l border-line">اسم المقاول</th>
                            <th className="py-3 px-3 text-center border-l border-line">سعر اليوم</th>
                            <th className="py-3 px-3 text-center border-l border-line">إجمالي السيارات</th>
                            <th className="py-3 px-4 border-l border-line">تفصيل الأسابيع</th>
                            <th className="py-3 px-4 text-left">إجمالي المستحق</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line font-bold text-ink">
                          {consolidatedSummary.contractors.map((c, idx) => (
                            <tr key={c.ownerName} className="hover:bg-canvas/70 transition">
                              <td className="py-3 px-3 text-center tabular-nums text-muted border-l border-line">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-4 font-bold text-ink border-l border-line">
                                {c.ownerName}
                              </td>
                              <td className="py-3 px-3 text-center tabular-nums border-l border-line">
                                {formatCurrency(c.ratePerDay)}
                              </td>
                              <td className="py-3 px-3 text-center tabular-nums font-bold text-ink border-l border-line">
                                {toArabicDigits(c.totalCars)}
                              </td>
                              <td className="py-3 px-4 border-l border-line">
                                <div className="flex flex-wrap gap-1.5">
                                  {c.weeklyBreakdown.map((b) => (
                                    <span
                                      key={b.weekId}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-canvas border border-line rounded-md text-[11px]"
                                    >
                                      <span className="text-ink-soft">{b.period}:</span>
                                      <span className="tabular-nums font-bold text-ink">
                                        {toArabicDigits(b.carsCount)} سيارة ({formatCurrency(b.amount)})
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-left tabular-nums font-bold text-ink text-sm">
                                {formatCurrency(c.totalAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-brand-800 text-white font-bold text-xs">
                            <td colSpan={3} className="py-3 px-4 text-right border-l border-slate-800">
                              الإجمالي العام للمقاولين
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-white border-l border-slate-800 text-sm">
                              {toArabicDigits(consolidatedSummary.stats.totalExternalCars)}
                            </td>
                            <td className="border-l border-slate-800"></td>
                            <td className="py-3 px-4 text-left tabular-nums text-emerald-300 text-sm">
                              {formatCurrency(consolidatedSummary.stats.totalExternalAmount)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Contractor Payout Summary Cards */}
                  <div>
                    <h3 className="text-sm font-bold text-ink mb-3">
                      كروت إجمالي مستحقات كل مقاول للفترة المجمعة
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {consolidatedSummary.contractors.map((c) => (
                        <div
                          key={c.ownerName}
                          className="bg-surface border border-line rounded-xl p-5 shadow-card space-y-3"
                        >
                          <div className="flex items-center justify-between pb-2 border-b border-line">
                            <div>
                              <div className="font-bold text-sm text-ink">{c.ownerName}</div>
                              <div className="text-[11px] font-bold text-muted">
                                سعر اليوم: {formatCurrency(c.ratePerDay)}
                              </div>
                            </div>
                            <div className="text-left tabular-nums">
                              <span className="inline-block bg-canvas text-ink text-xs font-bold px-2 py-0.5 rounded-md">
                                {toArabicDigits(c.totalCars)} سيارة
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5 text-xs font-bold text-ink-soft">
                            <div className="flex justify-between">
                              <span>إجمالي المستحق للفترة:</span>
                              <span className="tabular-nums font-bold">{formatCurrency(c.totalAmount)}</span>
                            </div>
                            <div className="flex justify-between pt-2 border-t border-line text-ink text-sm font-bold">
                              <span>إجمالي المستحق:</span>
                              <span className="tabular-nums text-ink-soft font-bold">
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
                <div className="bg-surface rounded-xl border border-line shadow-card overflow-hidden">
                  <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-ink">
                        المصاريف والمقابلات المجمعة للفترة
                      </h3>
                                          </div>
                    <div className="text-xs font-bold text-ink-soft tabular-nums">
                      الإجمالي: {formatCurrency(consolidatedSummary.stats.totalExpenses)}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-canvas text-ink border-b border-line font-bold">
                          <th className="py-3 px-3 w-12 text-center border-l border-line">م</th>
                          <th className="py-3 px-4 border-l border-line">البند / البيان</th>
                          <th className="py-3 px-3 text-center border-l border-line">النوع</th>
                          <th className="py-3 px-4 border-l border-line">تفصيل الأسابيع</th>
                          <th className="py-3 px-4 text-left">إجمالي البند</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line font-bold text-ink">
                        {consolidatedSummary.expenses.map((e, idx) => (
                          <tr key={`${e.isMeeting ? 'm' : 'e'}_${e.description}_${idx}`} className="hover:bg-canvas/70 transition">
                            <td className="py-3 px-3 text-center tabular-nums text-muted border-l border-line">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-bold text-ink border-l border-line">
                              {e.description}
                            </td>
                            <td className="py-3 px-3 text-center border-l border-line">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                  e.isMeeting
                                    ? 'bg-amber-100 text-warning-700'
                                    : 'bg-canvas text-rose-900'
                                }`}
                              >
                                {e.isMeeting ? 'مقابلة' : 'مصروف'}
                              </span>
                            </td>
                            <td className="py-3 px-4 border-l border-line">
                              <div className="flex flex-wrap gap-1.5">
                                {consolidatedSummary.weeksList.map((w) => {
                                  const amt = e.weeklyAmounts[w.id] || 0;
                                  if (amt === 0) return null;
                                  return (
                                    <span
                                      key={w.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-canvas border border-line rounded-md text-[11px]"
                                    >
                                      <span className="text-ink-soft">{w.period}:</span>
                                      <span className="tabular-nums font-bold text-ink">
                                        {formatCurrency(amt)}
                                      </span>
                                    </span>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-left tabular-nums font-bold text-ink text-sm">
                              {formatCurrency(e.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-brand-800 text-white font-bold text-xs">
                          <td colSpan={4} className="py-3 px-4 text-right border-l border-slate-800">
                            إجمالي المصاريف والمقابلات المجمعة
                          </td>
                          <td className="py-3 px-4 text-left tabular-nums font-bold text-white text-sm">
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
                <div className="bg-surface rounded-xl border border-line shadow-card overflow-hidden">
                  <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-ink">
                        تشغيل أسطول مارسيليا المجمع للفترة
                      </h3>
                                          </div>
                    <div className="text-xs font-bold text-ink tabular-nums">
                      إجمالي السيارات: {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)} | المبلغ: {formatCurrency(consolidatedSummary.stats.totalMarsiliaAmount)}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-canvas text-ink border-b border-line font-bold">
                          <th className="py-3 px-3 w-12 text-center border-l border-line">م</th>
                          <th className="py-3 px-4 border-l border-line">اسم السيارة / السائق</th>
                          <th className="py-3 px-3 text-center border-l border-line">سعر اليوم</th>
                          <th className="py-3 px-3 text-center border-l border-line">إجمالي السيارات</th>
                          <th className="py-3 px-4 text-left">إجمالي المبلغ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line font-bold text-ink">
                        {consolidatedSummary.marsiliaCars.map((c, idx) => (
                          <tr key={c.name} className="hover:bg-canvas/70 transition">
                            <td className="py-3 px-3 text-center tabular-nums text-muted border-l border-line">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4 font-bold text-ink border-l border-line">
                              <div>{c.name}</div>
                              {c.driverName && (
                                <div className="text-[11px] text-muted font-bold">{c.driverName}</div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums border-l border-line">
                              {formatCurrency(c.ratePerDay)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums font-bold text-ink border-l border-line">
                              {toArabicDigits(c.totalRuns)}
                            </td>
                            <td className="py-3 px-4 text-left tabular-nums font-bold text-ink text-sm">
                              {formatCurrency(c.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-brand-800 text-white font-bold text-xs">
                          <td colSpan={3} className="py-3 px-4 text-right border-l border-slate-800">
                            إجمالي تشغيل أسطول مارسيليا
                          </td>
                          <td className="py-3 px-3 text-center tabular-nums text-white border-l border-slate-800 text-sm">
                            {toArabicDigits(consolidatedSummary.stats.totalMarsiliaCars)}
                          </td>
                          <td className="py-3 px-4 text-left tabular-nums font-bold text-white text-sm">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مقاول</span>
            </button>
          </div>

          {/* LIST OF CONTRACTORS WITH INLINE INTERACTIVE DAYS CHECKERS */}
          <div className="space-y-4">
            {externalContractors.length === 0 ? (
              <div className="bg-surface border border-line rounded-xl p-6 text-center text-muted text-xs">
                مفيش مقاولين في الأسبوع ده.
              </div>
            ) : (
              externalContractors.map((owner) => {
                const calc = calculateOwnerTotals(owner, days);
                return (
                  <div
                    key={owner.id}
                    className="bg-surface border border-line rounded-xl p-4 sm:p-5 shadow-card space-y-3"
                  >
                    {/* Contractor Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5 bg-canvas border border-line px-3 py-1.5 rounded-xl">
                          <span className="text-[11px] font-bold text-ink-soft">سعر اليوم:</span>
                          <input
                            type="number"
                            value={owner.ratePerDay || ''}
                            onChange={(e) => handleUpdateOwnerRate(owner.id, Number(e.target.value))}
                            className="w-20 px-1.5 py-0.5 bg-surface border border-line-strong rounded tabular-nums font-bold text-xs text-ink text-center outline-none focus:border-brand-600 transition"
                            title="تعديل سعر اليوم للمقاول مباشرة"
                          />
                          <span className="text-[11px] font-bold text-ink-soft">ج.م</span>
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-ink">
                            {owner.ownerName}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted mt-0.5">
                            {/* Shows accurately 25 cars if 5 cars x 5 days */}
                            <span>عدد السيارات : <strong className="text-ink tabular-nums">{calc.totalCars} سيارة</strong></span>
                            <span>•</span>
                            <span>أيام العمل : <strong className="text-ink tabular-nums">{calc.totalDays} يوم</strong></span>
                            <span>•</span>
                            <span> الإجمالي:  <strong className="text-ink tabular-nums text-sm">{formatCurrency(calc.totalAmount)}</strong></span>
                          </div>
                        </div>
                      </div>

                      {/* Contractor Action Buttons */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOpenOwners((prev) => ({ ...prev, [owner.id]: !prev[owner.id] }))}
                          className="px-2.5 py-1 bg-surface border border-line hover:bg-canvas text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer"
                          title="إظهار أو إخفاء تفاصيل سيارات المقاول"
                        >
                          <span>{openOwners[owner.id] ? 'إخفاء السيارات' : `عرض السيارات (${owner.cars.length})`}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCarToContractor(owner.id)}
                          className="px-2.5 py-1 bg-canvas hover:bg-canvas-deep text-ink rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                          title="إضافة سيارة أخرى لنفس المقاول"
                        >
                          <Plus className="w-3 h-3" />
                          <span>إضافة سيارة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditOwner(owner)}
                          className="p-1.5 hover:bg-canvas text-ink-soft hover:text-ink rounded-xl transition cursor-pointer"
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
                          className="p-1.5 hover:bg-canvas text-faint hover:text-ink-soft rounded-xl transition cursor-pointer"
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
                            className="bg-canvas/80 border border-line/80 rounded-xl p-2.5 sm:p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2 min-w-[140px]">
                              <span className="w-5 h-5 rounded-full bg-slate-200 text-ink-soft tabular-nums font-bold text-[11px] flex items-center justify-center shrink-0">
                                {cIdx + 1}
                              </span>
                              <span className="font-bold text-xs text-ink truncate">
                                {car.name}
                              </span>
                              <span className="text-[11px] text-muted tabular-nums font-bold">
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
                                        ? 'bg-brand-800 text-white shadow-card'
                                        : 'bg-surface border border-line-strong text-ink-soft hover:border-slate-800'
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
                                                            <span className="text-xs tabular-nums font-bold text-ink bg-canvas border border-line px-2 py-1 rounded-md min-w-[70px] text-center">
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
                                className="text-faint hover:text-ink-soft text-xs p-1 rounded cursor-pointer transition"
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

          <div className="bg-surface border border-line rounded-xl p-5 sm:p-6 shadow-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-ink flex items-center gap-2">
              
                  <span> المصاريف والمقابلات</span>
                </h2>
              
              </div>

              {/* Action Buttons: Add expense, Add meeting, Quick Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddMatrixRow('expense')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
                  title=" مصاريف"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span> مصاريف</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddMatrixRow('meeting')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-surface border border-line-strong hover:bg-canvas text-ink rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
                  title="إضافة مقابلة جديدة"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span> مقابلة</span>
                </button>
              </div>
            </div>

            {/* Quick Template Chips for Rapid Entry */}
            {/* <div className="flex flex-wrap items-center gap-2 bg-canvas/80 p-2.5 rounded-xl border border-line/80 text-xs">
              <span className="text-[11px] font-bold text-muted">إضافة سريعة:</span>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'كارتة')}
                className="px-2.5 py-1 bg-surface hover:bg-canvas text-ink border border-line rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + كارتة
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('meeting', 'مقابلة حورس')}
                className="px-2.5 py-1 bg-surface hover:bg-warning-50 text-warning-700 border border-line-strong rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + مقابلة حورس
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'بنزين إضافي')}
                className="px-2.5 py-1 bg-surface hover:bg-canvas text-ink border border-line rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + بنزين إضافي
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'زيت / غسيل')}
                className="px-2.5 py-1 bg-surface hover:bg-canvas text-ink border border-line rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + زيت / غسيل
              </button>
              <button
                type="button"
                onClick={() => handleAddMatrixRow('expense', 'أخرى')}
                className="px-2.5 py-1 bg-surface hover:bg-canvas text-ink border border-line rounded-xl text-xs font-bold transition cursor-pointer"
              >
                + بند آخر
              </button>
            </div> */}

            {/* Matrix Table */}
            <div className="overflow-x-auto border border-line rounded-xl">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas text-ink-soft font-bold border-b border-line text-[11px]">
                    <th className="py-2.5 px-2 text-center w-8">م</th>
                    <th className="py-2.5 px-2 text-center w-20">النوع</th>
                    <th className="py-2.5 px-3 min-w-[150px]">المصاريف والمقابلات</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 text-center w-24 text-ink-soft font-bold border-r border-line">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[11px] text-faint font-normal">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center w-28 font-bold text-ink border-r border-line">الإجمالي</th>
                    <th className="py-2.5 px-2 text-center w-12 border-r border-line">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-medium">
                  {matrixItems.length === 0 ? (
                    <tr>
                      <td colSpan={5 + days.length} className="py-10 text-center text-faint text-xs">
                        مفيش مصاريف ولا مقابلات في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    matrixItems.map((item, idx) => {
                      const isMeeting = Boolean(item.isMeeting);
                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-canvas/80 transition ${
                            isMeeting ? 'bg-warning-50/20' : ''
                          }`}
                        >
                          <td className="py-2 px-2 text-center tabular-nums text-faint text-[11px]">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleMatrixType(item.id)}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition select-none ${
                                isMeeting
                                  ? 'bg-amber-100 text-warning-700 border border-line-strong hover:bg-brand-800'
                                  : 'bg-canvas text-ink border border-line-strong hover:bg-canvas-deep'
                              }`}
                              title="مصاريف / مقابلة"
                            >
                              {isMeeting ? 'مقابلة' : 'مصاريف'}
                            </button>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) => handleUpdateMatrixDescription(item.id, e.target.value)}
                              className={`w-full px-2 py-1 text-xs rounded border border-transparent hover:border-line-strong focus:border-brand-600 focus:bg-surface bg-transparent font-bold outline-none transition ${
                                isMeeting ? 'text-amber-950' : 'text-ink'
                              }`}
                             
                            />
                          </td>
                          {days.map((d) => {
                            const amt = item.dailyAmounts?.[d.key] || 0;
                            return (
                              <td key={d.key} className="py-1.5 px-1.5 text-center border-r border-line">
                                <input
                                  type="number"
                                  value={amt > 0 ? amt : ''}
                                  onChange={(e) =>
                                    handleUpdateMatrixCell(
                                      item.id,
                                      d.key,
                                      e.target.value === '' ? 0 : Number(e.target.value)
                                    )
                                  }
                                  className={`w-full text-center px-1 py-1 text-xs rounded tabular-nums font-bold border border-transparent hover:border-line-strong focus:border-brand-600 focus:bg-surface outline-none transition ${
                                    amt > 0
                                      ? isMeeting
                                        ? 'text-warning-700 font-bold bg-warning-50'
                                        : 'text-ink font-bold bg-canvas/90'
                                      : 'text-faint bg-transparent'
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="py-2 px-3 text-center tabular-nums font-bold text-xs text-ink bg-canvas border-r border-line">
                            {formatCurrency(item.totalAmount || 0)}
                          </td>
                          <td className="py-2 px-2 text-center border-r border-line">
                            <button
                              type="button"
                              onClick={() => handleDeleteMatrixRow(item.id)}
                              className="text-faint hover:text-ink-soft p-1 rounded transition cursor-pointer"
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
                  <tfoot className="border-t-2 border-line-strong text-xs">
                    {/* Row 1: إجمالي المصاريف */}
                    <tr className="bg-canvas font-bold text-ink">
                      <td colSpan={3} className="py-2 px-3 text-right">
                        إجمالي المصاريف
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2 px-1 text-center tabular-nums font-bold text-ink border-r border-line">
                          {dayExpenseSums[d.key] > 0 ? formatCurrency(dayExpenseSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2 px-3 text-center tabular-nums font-bold text-ink bg-canvas border-r border-line">
                        {formatCurrency(summary.totalExpensesOnly)}
                      </td>
                      <td className="border-r border-line"></td>
                    </tr>

                    {/* Row 2: إجمالي المقابلات */}
                    <tr className="bg-warning-50/60 font-bold text-amber-950">
                      <td colSpan={3} className="py-2 px-3 text-right">
                        إجمالي المقابلات
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2 px-1 text-center tabular-nums font-bold text-warning-700 border-r border-line/60">
                          {dayMeetingSums[d.key] > 0 ? formatCurrency(dayMeetingSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2 px-3 text-center tabular-nums font-bold text-amber-950 bg-amber-100/70 border-r border-line">
                        {formatCurrency(summary.totalMeetingsOnly)}
                      </td>
                      <td className="border-r border-line"></td>
                    </tr>

                    {/* Row 3: الناتج الإجمالي */}
                    <tr className="bg-brand-800 text-white font-bold">
                      <td colSpan={3} className="py-2.5 px-3 text-right">
                       الإجمالي (المصاريف + المقابلات)
                      </td>
                      {days.map((d) => (
                        <td key={d.key} className="py-2.5 px-1 text-center tabular-nums font-bold text-slate-100 border-r border-slate-700">
                          {dayGrandSums[d.key] > 0 ? formatCurrency(dayGrandSums[d.key]) : '-'}
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold text-sm text-white border-r border-slate-700">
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-5 rounded-xl border border-line shadow-card">
            <div>
              <div className="flex items-center gap-2">
               
                <h2 className="text-base sm:text-base font-bold text-ink">
                  تشغيل مارسيليا
                </h2>
               
              </div>
              <p className="text-xs font-bold text-muted mt-1">
                من {days[0]?.dayName} {days[0]?.dateLabel || ''} إلى {days[days.length - 1]?.dayName} {days[days.length - 1]?.dateLabel || ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddMarsiliaCar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة عربية</span>
              </button>

              <button
                type="button"
                onClick={handlePrintMarsiliaFleet}
                disabled={isPrinting}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-card"
                title="طباعة"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة</span>
              </button>
            </div>
          </div>

          {/* TABLE 1: TOP SUMMARY TABLE (عدد العربيات + التشغيلة) */}
          <div className="bg-surface border-2 border-slate-700 rounded-xl overflow-hidden shadow-card">
            <div className="bg-brand-900 text-white p-2.5 text-center font-bold text-xs sm:text-sm">
               تشغيل مارسيليا
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas text-muted font-bold border-b border-line-strong text-[11px]">
                    <th className="py-2.5 px-4 text-right border-l border-line-strong w-36">البيان</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-2.5 px-2 border-l border-line-strong min-w-[70px]">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[11px] text-muted font-normal">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-2.5 px-4 font-bold bg-slate-200 text-ink min-w-[90px]">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-bold">
                  {/* Row 1: عدد العربيات */}
                  <tr className="bg-surface hover:bg-canvas/80">
                    <td className="py-2.5 px-4 text-right font-bold text-ink border-l border-line">
                      عدد العربيات
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-2 border-l border-line tabular-nums font-bold text-ink text-sm">
                        {marsiliaMatrixSummary.dayCarsCount[d.key] > 0 ? (
                          <span className="inline-block px-2.5 py-0.5 bg-slate-200 text-ink rounded font-bold">
                            {marsiliaMatrixSummary.dayCarsCount[d.key]}
                          </span>
                        ) : (
                          <span className="text-faint">-</span>
                        )}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 tabular-nums font-bold text-base text-ink bg-canvas/80">
                      {marsiliaMatrixSummary.totalCarsCount}
                    </td>
                  </tr>

                  {/* Row 2: التشغيلة */}
                  <tr className="bg-surface hover:bg-canvas/80">
                    <td className="py-2.5 px-4 text-right font-bold text-ink border-l border-line">
                      التشغيلة
                    </td>
                    {days.map((d) => (
                      <td key={d.key} className="py-2.5 px-2 border-l border-line tabular-nums font-bold text-ink text-xs">
                        {marsiliaMatrixSummary.dayAmounts[d.key] > 0
                          ? formatCurrency(marsiliaMatrixSummary.dayAmounts[d.key])
                          : '-'}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 tabular-nums font-bold text-base text-ink bg-canvas/80">
                      {formatCurrency(marsiliaMatrixSummary.grandTotalAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* TABLE 2: MAIN MATRIX TABLE ("حساب كل عربية في الأسبوع") */}
          <div className="bg-surface border-2 border-slate-700 rounded-xl overflow-hidden shadow-card">
            <div className="bg-brand-800 text-white p-3 text-center font-bold text-sm flex items-center justify-between px-4">
              <span>حساب كل عربية في الأسبوع</span>
              
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-xs">
                <thead>
                  <tr className="bg-canvas text-muted font-bold border-b-2 border-line-strong text-[11px]">
                    <th className="py-3 px-3 text-center w-10 border-l border-line">م</th>
                    <th className="py-3 px-3 border-l border-line min-w-[140px]">العربية</th>
                    <th className="py-3 px-3 border-l border-line min-w-[120px]">السواق</th>
                    <th className="py-3 px-3 text-center border-l border-line min-w-[100px]">سعر التشغيلة</th>
                    {days.map((d) => (
                      <th key={d.key} className="py-3 px-2 text-center border-l border-line min-w-[65px]">
                        <div>{d.dayName}</div>
                        {d.dateLabel && <div className="text-[10px] font-normal text-muted">{d.dateLabel}</div>}
                      </th>
                    ))}
                    <th className="py-3 px-3 text-center border-l border-line font-bold min-w-[75px]">عدد الأيام</th>
                    <th className="py-3 px-3 text-left border-l border-line font-bold min-w-[100px]">الإجمالي</th>
                    <th className="py-3 px-2 text-center w-12">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-medium">
                  {marsiliaCars.length === 0 ? (
                    <tr>
                      <td colSpan={8 + days.length} className="py-10 text-center text-faint text-xs">
                        مفيش عربيات مسجلة في الأسبوع ده.
                      </td>
                    </tr>
                  ) : (
                    marsiliaCars.map((car, idx) => {
                      const activeDays = car.activeDays || [];
                      const rate = car.ratePerDay || 0;
                      const totalAmount = activeDays.length * rate;

                      return (
                        <tr key={car.id} className="hover:bg-canvas/80 transition">
                          <td className="py-2.5 px-3 text-center tabular-nums text-faint border-l border-line">
                            {idx + 1}
                          </td>

                          {/* Car Name (inline editable) */}
                          <td className="py-2 px-2 border-l border-line">
                            <input
                              type="text"
                              value={car.name}
                              onChange={(e) => handleUpdateMarsiliaCarField(car.id, 'name', e.target.value)}
                             
                              className="w-full px-2 py-1 bg-transparent hover:bg-surface focus:bg-surface border border-transparent hover:border-line-strong focus:border-slate-800 rounded font-bold text-ink text-xs transition outline-none"
                            />
                          </td>

                          {/* Driver Name (inline editable) */}
                          <td className="py-2 px-2 border-l border-line">
                            <input
                              type="text"
                              value={car.driverName || ''}
                              onChange={(e) => handleUpdateMarsiliaCarField(car.id, 'driverName', e.target.value)}
                            
                              className="w-full px-2 py-1 bg-transparent hover:bg-surface focus:bg-surface border border-transparent hover:border-line-strong focus:border-slate-800 rounded font-medium text-ink text-xs transition outline-none"
                            />
                          </td>

                          {/* Rate Per Day (inline editable number) */}
                          <td className="py-2 px-2 border-l border-line text-center">
                            <input
                              type="number"
                              value={car.ratePerDay ?? 0}
                              onChange={(e) =>
                                handleUpdateMarsiliaCarField(car.id, 'ratePerDay', Number(e.target.value))
                              }
                              className="w-20 px-1.5 py-1 text-center bg-transparent hover:bg-surface focus:bg-surface border border-transparent hover:border-line-strong focus:border-slate-800 rounded tabular-nums font-bold text-ink text-xs transition outline-none"
                            />
                          </td>

                          {/* Day Columns (Clickable Matrix Toggles) */}
                          {days.map((d) => {
                            const isActive = activeDays.includes(d.key);
                            const dayNote = car.dayNotes?.[d.key];

                            return (
                              <td
                                key={d.key}
                                className={`py-1.5 px-1 border-l border-line text-center select-none transition ${
                                  dayNote
                                    ? 'bg-warning-50 hover:bg-amber-100/80'
                                    : isActive
                                    ? 'bg-canvas/70 hover:bg-canvas/70'
                                    : 'hover:bg-canvas'
                                }`}
                              >
                                <div className="flex items-center justify-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleMarsiliaCarDay(car.id, d.key)}
                                    className={`px-2 py-1 rounded text-xs font-bold cursor-pointer transition min-w-[28px] ${
                                      dayNote
                                        ? 'bg-brand-800 text-white font-bold border border-line-strong shadow-card'
                                        : isActive
                                        ? 'text-ink font-bold text-sm'
                                        : 'text-faint hover:text-ink-soft'
                                    }`}
                                    title={dayNote ? `ملاحظة: ${dayNote}` : isActive ? 'حاضر' : 'غير حاضر'}
                                  >
                                    {dayNote ? dayNote : isActive ? '✓' : '-'}
                                  </button>

                                  {/* Small note pencil icon */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDayNoteModal(car.id, d.key, d.dayName, car.name)}
                                    className="p-0.5 text-faint hover:text-ink transition cursor-pointer"
                                    title="تعديل ملاحظة / اسم سائق بديل لهذا اليوم"
                                  >
                                    <PenLine className="w-2.5 h-2.5 opacity-60 hover:opacity-100" />
                                  </button>
                                </div>
                              </td>
                            );
                          })}

                          {/* Days Count */}
                          <td className="py-2.5 px-3 text-center border-l border-line tabular-nums font-bold text-ink bg-canvas/80 text-sm">
                            {activeDays.length}
                          </td>

                          {/* Total Amount */}
                          <td className="py-2.5 px-3 text-left border-l border-line tabular-nums font-bold text-ink">
                            {formatCurrency(totalAmount)}
                          </td>

                          {/* Delete Car */}
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteMarsiliaCar(car.id)}
                              className="text-faint hover:text-ink-soft p-1 rounded cursor-pointer transition"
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
                    <tr className="bg-brand-800 text-white font-bold text-xs border-t-2 border-slate-800">
                      <td colSpan={4} className="py-3 px-3 text-right border-l border-slate-800">
                        الإجمالي
                      </td>
                      {days.map((d) => (
                        <td
                          key={d.key}
                          className="py-3 px-1 text-center tabular-nums font-bold text-slate-200 border-l border-slate-800 text-sm"
                        >
                          {marsiliaMatrixSummary.dayCarsCount[d.key] > 0
                            ? marsiliaMatrixSummary.dayCarsCount[d.key]
                            : '-'}
                        </td>
                      ))}
                      <td className="py-3 px-3 text-center tabular-nums font-bold text-white border-l border-slate-800 text-sm">
                        {marsiliaMatrixSummary.totalCarsCount}
                      </td>
                      <td className="py-3 px-3 text-left tabular-nums font-bold text-sm text-emerald-300 border-l border-slate-800">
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
        <div className="fixed inset-0 z-50 bg-brand-800/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-xl w-full max-w-lg shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
              <h3 className="font-bold text-sm text-ink">
                {editingOwnerId ? 'تعديل  ' : 'إضافة'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOwnerModalOpen(false)}
                className="text-faint hover:text-ink-soft"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOwnerModal} className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-ink-soft mb-1">الاسم</label>
                <input
                  type="text"
                  
                  value={formOwnerName}
                  onChange={(e) => setFormOwnerName(e.target.value)}
                  className="w-full px-3 py-2 border border-line-strong rounded-xl text-xs font-bold text-ink outline-none focus:border-brand-600"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-ink-soft mb-1">
             سعر اليوم
                </label>
                <input
                  type="number"
             
                  value={formDefaultRate}
                  onChange={(e) => setFormDefaultRate(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-line-strong rounded-xl text-xs tabular-nums font-bold text-ink outline-none focus:border-brand-600"
                  required
                />
              </div>

              {/* Cars list for this contractor */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-ink-soft">السيارات </label>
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
                    className="text-xs font-bold text-ink hover:underline flex items-center gap-1 cursor-pointer"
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
                        className="flex-1 px-2.5 py-1.5 border border-line-strong rounded-xl text-xs font-bold text-ink outline-none focus:border-brand-600"
                      />
                      <button
                        type="button"
                        onClick={() => setFormCars(formCars.filter((_, idx) => idx !== i))}
                        className="text-faint hover:text-ink-soft p-1"
                        disabled={formCars.length <= 1}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* <div>
                <label className="block text-xs font-bold text-ink-soft mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-line-strong rounded-xl text-xs text-ink outline-none focus:border-brand-600"
                />
              </div> */}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsOwnerModalOpen(false)}
                  className="px-4 py-2 bg-canvas hover:bg-canvas-deep text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-card"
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
        <div className="fixed inset-0 z-50 bg-brand-800/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-xl w-full max-w-sm shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-ink">سائق بديل</h3>
                <p className="text-[11px] text-muted font-bold mt-0.5">
                  {dayNoteModal.carName} — يوم {dayNoteModal.dayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDayNoteModal(null)}
                className="text-faint hover:text-ink-soft"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDayNoteModal} className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-ink-soft mb-1">
                  اسم السائق
                </label>
                <input
                  type="text"
                  value={dayNoteModal.noteText}
                  onChange={(e) =>
                    setDayNoteModal({ ...dayNoteModal, noteText: e.target.value })
                  }
               
                  className="w-full px-3 py-2 border border-line-strong rounded-xl text-xs font-bold text-ink outline-none focus:border-brand-600"
                  autoFocus
                />
                
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setDayNoteModal({ ...dayNoteModal, noteText: '' });
                  }}
                  className="px-3 py-2 bg-canvas hover:bg-canvas text-ink rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  حذف 
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDayNoteModal(null)}
                    className="px-4 py-2 bg-canvas hover:bg-canvas-deep text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-card"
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
        <div className="fixed inset-0 z-50 bg-brand-800/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-xl w-full max-w-md shadow-sm overflow-hidden animate-scaleUp">
            <div className="p-4 bg-canvas border-b border-line flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-ink">بدء أسبوع عمل جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNewWeekModalOpen(false)}
                className="text-faint hover:text-ink-soft"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Start Date Picker */}
              <div>
                <label className="block text-xs font-bold text-ink-soft mb-1">
                  تاريخ بداية الأسبوع (يوم السبت)
                </label>
                <input
                  type="date"
                  value={newWeekStartDate}
                  onChange={(e) => setNewWeekStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-line-strong rounded-xl text-xs font-bold text-ink outline-none focus:border-brand-600"
                  required
                />
              </div>

              {/* Mode Selection */}
              <div>
                <label className="block text-xs font-bold text-ink-soft mb-2">
                  خيارات تجهيز الأسبوع:
                </label>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-line bg-canvas/50 hover:bg-canvas cursor-pointer">
                    <input
                      type="radio"
                      name="newWeekMode"
                      value="copy"
                      checked={newWeekMode === 'copy'}
                      onChange={() => setNewWeekMode('copy')}
                      className="mt-0.5 text-ink focus:ring-0"
                    />
                    <div>
                      <div className="text-xs font-bold text-ink">
                        نقل المقاولين والسيارات الحالية
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-line bg-canvas/50 hover:bg-canvas cursor-pointer">
                    <input
                      type="radio"
                      name="newWeekMode"
                      value="empty"
                      checked={newWeekMode === 'empty'}
                      onChange={() => setNewWeekMode('empty')}
                      className="mt-0.5 text-ink focus:ring-0"
                    />
                    <div>
                      <div className="text-xs font-bold text-ink">
                        أسبوع فارغ تماماً
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsNewWeekModalOpen(false)}
                  className="px-4 py-2 bg-canvas hover:bg-canvas-deep text-ink-soft rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmStartNewWeek}
                  className="px-5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-card flex items-center gap-1.5"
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
