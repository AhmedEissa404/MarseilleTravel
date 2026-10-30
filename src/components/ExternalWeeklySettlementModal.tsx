import React, { useState, useEffect } from 'react';
import {
  Printer,
  Plus,
  Calendar,
  Archive,
  CheckCircle2,
  Trash2,
  FolderOpen,
  Car as CarIcon,
  X,
  Edit2,
} from 'lucide-react';
import {
  DynamicExternalWeeklyData,
  DynamicExternalOwner,
  DynamicCar,
  DynamicExpenseItem,
} from '../types/externalWeeklySettlement';
import {
  getStoredDynamicExternalWeeklyData,
  saveStoredDynamicExternalWeeklyData,
  calculateOwnerTotals,
  calculateDynamicExternalSummary,
  convertDynamicToExternalWeeklyData,
  DEFAULT_WEEK_DAYS,
  fetchDynamicExternalWeeklyDataFromSupabase,
  saveDynamicExternalWeeklyDataToSupabase,
  buildWeekDaysFromStartDate,
  generateWeekPeriodTitle,
  getSavedWeeksArchive,
  saveCurrentWeekToArchive,
  deleteWeekFromArchive,
  createNewEmptyWeek,
} from '../services/dynamicExternalWeeklyService';
import {
  printPage1MasterWithCardsReport,
  printPage2SideBySideContractorsReport,
  printContractorIndividualStatement,
  printMarsiliaFleetReport,
} from '../utils/printExternalWeekly';
import {
  syncMatrixToDiscreteEntries,
  convertDiscreteEntriesToMatrix,
} from '../services/weeklyExpensesExcelService';
import { toArabicDigits } from '../utils/arabic';

/**
 * Detects whether a string refers to a meeting ('مقابلة' / 'مقابل' / 'مقابلات' / 'مقابله')
 */
export function isMeetingText(text?: string): boolean {
  if (!text) return false;
  return /مقابل/.test(text);
}

/**
 * Renders description text cleanly matching standard site styling
 */
function renderDescriptionText(text: string) {
  return <span className="font-bold text-slate-900">{text}</span>;
}

interface ExternalWeeklySettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ActivePageView = 'master_and_cards' | 'marsilia_fleet' | 'side_by_side_statements';

export default function ExternalWeeklySettlementModal({
  isOpen,
  onClose,
}: ExternalWeeklySettlementModalProps) {
  const [data, setData] = useState<DynamicExternalWeeklyData>(() =>
    getStoredDynamicExternalWeeklyData()
  );
  const [activePage, setActivePage] = useState<ActivePageView>('master_and_cards');
  const [isPrinting, setIsPrinting] = useState(false);

  // Archive state
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [savedWeeks, setSavedWeeks] = useState(() => getSavedWeeksArchive());

  // Owner Add/Edit Modal (External Cars)
  const [isOwnerModalOpen, setIsOwnerModalOpen] = useState(false);
  const [editingOwnerId, setEditingOwnerId] = useState<string | null>(null);
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formDefaultRate, setFormDefaultRate] = useState<number>(1500);
  const [formNotes, setFormNotes] = useState('');
  const [formCars, setFormCars] = useState<
    { id: string; name: string; ratePerDay?: number; activeDays: string[] }[]
  >([]);

  // Marseille Car Add/Edit Modal
  const [isMarsiliaModalOpen, setIsMarsiliaModalOpen] = useState(false);
  const [editingMarsiliaId, setEditingMarsiliaId] = useState<string | null>(null);
  const [formMarsiliaVehicleName, setFormMarsiliaVehicleName] = useState('');
  const [formMarsiliaDriverName, setFormMarsiliaDriverName] = useState('');
  const [formMarsiliaRate, setFormMarsiliaRate] = useState<number>(0);
  const [formMarsiliaNotes, setFormMarsiliaNotes] = useState('');
  const [formMarsiliaActiveDays, setFormMarsiliaActiveDays] = useState<string[]>([
    'sat', 'sun', 'mon', 'tue', 'wed', 'thu'
  ]);

  // Expense / Meeting Add Modal
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<'expense' | 'meeting'>('expense');
  const [entryDayName, setEntryDayName] = useState('السبت');
  const [entryDescription, setEntryDescription] = useState('');
  const [entryAmount, setEntryAmount] = useState<number>(0);

  // Period / Week Title editing
  const [isEditingPeriod, setIsEditingPeriod] = useState(false);
  const [tempPeriod, setTempPeriod] = useState(data.period);

  const [expensesViewMode, setExpensesViewMode] = useState<'matrix' | 'cards'>('matrix');
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'saving' | 'saved' | 'error' | 'idle'>('idle');
  const [cloudMessage, setCloudMessage] = useState<string>('');

  // Sync to localStorage on data change and auto-save to Supabase
  const updateData = (newData: DynamicExternalWeeklyData) => {
    setData(newData);
    setCloudSyncStatus('saving');
    saveStoredDynamicExternalWeeklyData(newData);
    setTimeout(() => {
      setCloudSyncStatus('saved');
    }, 700);
  };

  useEffect(() => {
    if (isOpen) {
      const stored = getStoredDynamicExternalWeeklyData();
      setData(stored);
      setTempPeriod(stored.period);
      setSavedWeeks(getSavedWeeksArchive());

      // Seamlessly fetch any newer cloud data
      fetchDynamicExternalWeeklyDataFromSupabase()
        .then((remote) => {
          if (remote && remote.owners && remote.owners.length > 0) {
            setData(remote);
            setTempPeriod(remote.period);
            setCloudSyncStatus('synced');
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  const handleManualCloudSave = async () => {
    setCloudSyncStatus('saving');
    const res = await saveDynamicExternalWeeklyDataToSupabase(data);
    if (res.success) {
      setCloudSyncStatus('saved');
      setCloudMessage(res.message);
      setTimeout(() => setCloudMessage(''), 3500);
    } else {
      setCloudSyncStatus('error');
      setCloudMessage(res.message);
      setTimeout(() => setCloudMessage(''), 4500);
    }
  };

  // Change Week Start Date: calculates dates for Saturday through Thursday automatically
  const handleStartDateChange = (newDateStr: string) => {
    const updatedDays = buildWeekDaysFromStartDate(newDateStr);
    const newTitle = generateWeekPeriodTitle(newDateStr);
    const updated: DynamicExternalWeeklyData = {
      ...data,
      startDate: newDateStr,
      period: newTitle,
      days: updatedDays,
    };
    setTempPeriod(newTitle);
    updateData(updated);
  };

  // Save current week to archive
  const handleSaveToArchive = async () => {
    const res = await saveCurrentWeekToArchive(data);
    if (res.success) {
      setSavedWeeks(getSavedWeeksArchive());
      setCloudMessage('تم حفظ الأسبوع بنجاح في الأرشيف والسحابة');
      setTimeout(() => setCloudMessage(''), 3500);
    } else {
      alert(res.message || 'تعذر حفظ الأسبوع بالأرشيف');
    }
  };

  // Create a brand new week
  const handleCreateNewWeek = () => {
    if (confirm('هل أنت متأكد من بدء أسبوع جديد فارغ؟ تأكد من حفظ الأسبوع الحالي في الأرشيف أولاً.')) {
      const fresh = createNewEmptyWeek();
      updateData(fresh);
      setTempPeriod(fresh.period);
      setIsArchiveModalOpen(false);
    }
  };

  // Load a week from archive
  const handleLoadArchivedWeek = (archivedData: DynamicExternalWeeklyData) => {
    if (confirm(`هل ترغب في تحميل أسبوع (${archivedData.period || archivedData.title}) للعمل عليه؟`)) {
      updateData(archivedData);
      setTempPeriod(archivedData.period);
      setIsArchiveModalOpen(false);
    }
  };

  // Delete from archive
  const handleDeleteArchivedWeek = (weekId: string) => {
    if (confirm('هل أنت متأكد من حذف هذا الأسبوع من الأرشيف نهائياً؟')) {
      deleteWeekFromArchive(weekId);
      setSavedWeeks(getSavedWeeksArchive());
    }
  };

  if (!isOpen) return null;

  const days = data.days && data.days.length > 0 ? data.days : DEFAULT_WEEK_DAYS;
  const summary = calculateDynamicExternalSummary(data);

  // Filter external contractors (exclude any Marseille car entries)
  const externalOnlyOwners = (data.owners || []).filter(
    (o) => !o.isMarsilia && !o.ownerName.includes('مارسيليا') && !o.ownerName.includes('مرسيليا')
  );

  // Marseille fleet vehicles
  const marsiliaFleetOwners: DynamicExternalOwner[] = data.marsiliaOwners || [];

  // Open modal to add a new owner (External)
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
        activeDays: [],
      },
    ]);
    setIsOwnerModalOpen(true);
  };

  // Open modal to edit existing owner (External)
  const handleOpenEditOwner = (owner: DynamicExternalOwner) => {
    setEditingOwnerId(owner.id);
    setFormOwnerName(owner.ownerName);
    setFormDefaultRate(owner.ratePerDay);
    setFormNotes(owner.notes || '');
    setFormCars(
      owner.cars.map((c) => ({
        id: c.id,
        name: c.name,
        ratePerDay: c.ratePerDay,
        activeDays: [...c.activeDays],
      }))
    );
    setIsOwnerModalOpen(true);
  };

  // Add another car inside owner form
  const handleFormAddCar = () => {
    const newCarIndex = formCars.length + 1;
    setFormCars([
      ...formCars,
      {
        id: `car_${Date.now()}_${newCarIndex}`,
        name: `سيارة ${newCarIndex}`,
        ratePerDay: formDefaultRate,
        activeDays: [],
      },
    ]);
  };

  // Remove a car inside owner form
  const handleFormRemoveCar = (carId: string) => {
    if (formCars.length <= 1) {
      alert('يجب الإبقاء على سيارة واحدة على الأقل لصاحب السيارة');
      return;
    }
    setFormCars(formCars.filter((c) => c.id !== carId));
  };

  // Toggle active day for a specific car
  const handleFormToggleDay = (carId: string, dayKey: string) => {
    setFormCars((prev) =>
      prev.map((c) => {
        if (c.id !== carId) return c;
        const exists = c.activeDays.includes(dayKey);
        const newDays = exists
          ? c.activeDays.filter((d) => d !== dayKey)
          : [...c.activeDays, dayKey];
        return { ...c, activeDays: newDays };
      })
    );
  };

  // Set all days or clear all days for a car
  const handleFormSetAllDays = (carId: string, selectAll: boolean) => {
    setFormCars((prev) =>
      prev.map((c) => {
        if (c.id !== carId) return c;
        return {
          ...c,
          activeDays: selectAll ? days.map((d) => d.key) : [],
        };
      })
    );
  };

  // Save Owner from Modal
  const handleSaveOwner = () => {
    const trimmedName = formOwnerName.trim();
    if (!trimmedName) {
      alert('يرجى إدخال اسم صاحب السيارة');
      return;
    }

    if (formCars.length === 0) {
      alert('يرجى إضافة سيارة واحدة على الأقل');
      return;
    }

    const cleanedCars: DynamicCar[] = formCars.map((c, idx) => ({
      id: c.id,
      name: c.name.trim() || `سيارة ${idx + 1}`,
      ratePerDay: Number(c.ratePerDay) > 0 ? Number(c.ratePerDay) : formDefaultRate,
      activeDays: c.activeDays,
    }));

    let updatedOwners = [...data.owners];

    if (editingOwnerId) {
      updatedOwners = updatedOwners.map((o) => {
        if (o.id !== editingOwnerId) return o;
        return {
          ...o,
          ownerName: trimmedName,
          ratePerDay: formDefaultRate,
          notes: formNotes,
          cars: cleanedCars,
        };
      });
    } else {
      const newOwner: DynamicExternalOwner = {
        id: `owner_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        ownerName: trimmedName,
        ratePerDay: formDefaultRate,
        notes: formNotes,
        cars: cleanedCars,
      };
      updatedOwners.push(newOwner);
    }

    updateData({
      ...data,
      owners: updatedOwners,
    });

    setIsOwnerModalOpen(false);
  };

  // Delete an owner
  const handleDeleteOwner = (ownerId: string, name: string) => {
    if (confirm(`هل أنت متأكد من حذف صاحب السيارة (${name}) وسياراته؟`)) {
      updateData({
        ...data,
        owners: data.owners.filter((o) => o.id !== ownerId),
      });
    }
  };

  // ==========================================
  // Marseille Fleet Handlers
  // ==========================================
  const handleOpenAddMarsiliaCar = () => {
    setEditingMarsiliaId(null);
    setFormMarsiliaVehicleName('');
    setFormMarsiliaDriverName('');
    setFormMarsiliaRate(0);
    setFormMarsiliaNotes('');
    setFormMarsiliaActiveDays([]);
    setIsMarsiliaModalOpen(true);
  };

  const handleOpenEditMarsiliaCar = (mOwner: DynamicExternalOwner) => {
    setEditingMarsiliaId(mOwner.id);
    const car = mOwner.cars?.[0];
    setFormMarsiliaVehicleName(car?.name || mOwner.ownerName);
    setFormMarsiliaDriverName(mOwner.notes || '');
    setFormMarsiliaRate(mOwner.ratePerDay || 0);
    setFormMarsiliaNotes(mOwner.notes || '');
    setFormMarsiliaActiveDays(car ? [...car.activeDays] : []);
    setIsMarsiliaModalOpen(true);
  };

  const handleSaveMarsiliaCar = () => {
    const vName = formMarsiliaVehicleName.trim();
    if (!vName) {
      alert('يرجى إدخال اسم أو كود سيارة مارسيليا');
      return;
    }

    const currentMarsilia = data.marsiliaOwners ? [...data.marsiliaOwners] : [];
    const carObj: DynamicCar = {
      id: `mcar_${Date.now()}`,
      name: vName,
      ratePerDay: formMarsiliaRate,
      activeDays: formMarsiliaActiveDays,
    };

    if (editingMarsiliaId) {
      const updated = currentMarsilia.map((m) => {
        if (m.id !== editingMarsiliaId) return m;
        return {
          ...m,
          ownerName: vName,
          ratePerDay: formMarsiliaRate,
          notes: formMarsiliaDriverName || formMarsiliaNotes,
          cars: [carObj],
        };
      });
      updateData({ ...data, marsiliaOwners: updated });
    } else {
      const newMarsiliaOwner: DynamicExternalOwner = {
        id: `m_fleet_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        ownerName: vName,
        ratePerDay: formMarsiliaRate,
        isMarsilia: true,
        notes: formMarsiliaDriverName || formMarsiliaNotes,
        cars: [carObj],
      };
      updateData({ ...data, marsiliaOwners: [...currentMarsilia, newMarsiliaOwner] });
    }

    setIsMarsiliaModalOpen(false);
  };

  const handleDeleteMarsiliaCar = (id: string, name: string) => {
    if (confirm(`هل أنت متأكد من حذف سيارة مارسيليا (${name})؟`)) {
      const current = data.marsiliaOwners || [];
      updateData({
        ...data,
        marsiliaOwners: current.filter((m) => m.id !== id),
      });
    }
  };

  const handleToggleMarsiliaDay = (ownerId: string, dayKey: string) => {
    const current = data.marsiliaOwners || [];
    const updated = current.map((m) => {
      if (m.id !== ownerId) return m;
      const car = m.cars?.[0] || {
        id: `c_${m.id}`,
        name: m.ownerName,
        ratePerDay: m.ratePerDay,
        activeDays: [],
      };
      const exists = car.activeDays.includes(dayKey);
      const newDays = exists
        ? car.activeDays.filter((d) => d !== dayKey)
        : [...car.activeDays, dayKey];
      return {
        ...m,
        cars: [{ ...car, activeDays: newDays }],
      };
    });
    updateData({ ...data, marsiliaOwners: updated });
  };

  // Expense / Meeting entry handlers
  const handleOpenAddExpenseOrMeeting = (type: 'expense' | 'meeting') => {
    setEntryType(type);
    setEntryDayName(days[0]?.dayName || 'السبت');
    setEntryDescription('');
    setEntryAmount(0);
    setIsEntryModalOpen(true);
  };

  const handleSaveEntry = () => {
    const desc = entryDescription.trim();
    if (!desc) {
      alert(entryType === 'expense' ? 'يرجى إدخال بيان المصروف' : 'يرجى إدخال بيان المقابلة');
      return;
    }
    if (!entryAmount || entryAmount <= 0) {
      alert('يرجى إدخال مبلغ صحيح');
      return;
    }

    const newId = `${entryType}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    if (entryType === 'expense') {
      const updatedList = [
        ...(data.expensesList || []),
        { id: newId, dayName: entryDayName, description: desc, amount: entryAmount },
      ];
      updateData({ ...data, expensesList: updatedList });
    } else {
      const updatedList = [
        ...(data.meetingsList || []),
        { id: newId, dayName: entryDayName, description: desc, amount: entryAmount },
      ];
      updateData({ ...data, meetingsList: updatedList });
    }

    setIsEntryModalOpen(false);
  };

  const handleDeleteExpenseItem = (id: string) => {
    const updated = (data.expensesList || []).filter((e) => e.id !== id);
    updateData({ ...data, expensesList: updated });
  };

  const handleDeleteMeetingItem = (id: string) => {
    const updated = (data.meetingsList || []).filter((m) => m.id !== id);
    updateData({ ...data, meetingsList: updated });
  };

  const handleAddMatrixExpenseRow = () => {
    const current =
      data.expenses && data.expenses.length > 0
        ? [...data.expenses]
        : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

    const emptyDaily: Record<string, number> = {};
    days.forEach((d) => (emptyDaily[d.key] = 0));

    const newRow: DynamicExpenseItem = {
      id: `exp_row_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      description: 'بند جديد',
      dailyAmounts: emptyDaily,
      totalAmount: 0,
      isMeeting: false,
    };

    const updatedExpenses = [newRow, ...current];
    const { expensesList, meetingsList } = syncMatrixToDiscreteEntries(updatedExpenses, days);
    updateData({
      ...data,
      expenses: updatedExpenses,
      expensesList,
      meetingsList,
    });
  };

  const handleUpdateMatrixAmount = (rowId: string, dayKey: string, amount: number) => {
    const current =
      data.expenses && data.expenses.length > 0
        ? [...data.expenses]
        : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

    const updatedExpenses = current.map((row) => {
      if (row.id !== rowId) return row;
      const cleanAmt = Math.max(0, Number(amount) || 0);
      const newDaily = { ...row.dailyAmounts, [dayKey]: cleanAmt };
      const newTotal = Object.values(newDaily).reduce((a, b) => a + b, 0);
      return {
        ...row,
        dailyAmounts: newDaily,
        totalAmount: newTotal,
      };
    });

    const { expensesList, meetingsList } = syncMatrixToDiscreteEntries(updatedExpenses, days);
    updateData({
      ...data,
      expenses: updatedExpenses,
      expensesList,
      meetingsList,
    });
  };

  const handleUpdateMatrixDescription = (rowId: string, desc: string) => {
    const current =
      data.expenses && data.expenses.length > 0
        ? [...data.expenses]
        : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

    const updatedExpenses = current.map((row) => {
      if (row.id !== rowId) return row;
      const isMeeting = row.isMeeting ?? (desc.includes('مقابل') || desc.includes('مقابله'));
      return { ...row, description: desc, isMeeting };
    });

    const { expensesList, meetingsList } = syncMatrixToDiscreteEntries(updatedExpenses, days);
    updateData({
      ...data,
      expenses: updatedExpenses,
      expensesList,
      meetingsList,
    });
  };

  const handleToggleExpenseType = (rowId: string) => {
    const current =
      data.expenses && data.expenses.length > 0
        ? [...data.expenses]
        : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

    const updatedExpenses = current.map((row) => {
      if (row.id !== rowId) return row;
      return { ...row, isMeeting: !row.isMeeting };
    });

    const { expensesList, meetingsList } = syncMatrixToDiscreteEntries(updatedExpenses, days);
    updateData({
      ...data,
      expenses: updatedExpenses,
      expensesList,
      meetingsList,
    });
  };

  const handleDeleteMatrixExpenseRow = (rowId: string) => {
    const current =
      data.expenses && data.expenses.length > 0
        ? [...data.expenses]
        : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

    const updatedExpenses = current.filter((r) => r.id !== rowId);
    const { expensesList, meetingsList } = syncMatrixToDiscreteEntries(updatedExpenses, days);
    updateData({
      ...data,
      expenses: updatedExpenses,
      expensesList,
      meetingsList,
    });
  };

  const handleClearAllExpenses = () => {
    if (confirm('هل أنت متأكد من رغبتك في مسح جميع بنود جدول المصاريف والمقابلات في هذا الأسبوع؟')) {
      updateData({
        ...data,
        expenses: [],
        expensesList: [],
        meetingsList: [],
      });
    }
  };

  // In-table quick toggle day attendance
  const handleTableToggleDay = (ownerId: string, dayKey: string) => {
    const updatedOwners = data.owners.map((owner) => {
      if (owner.id !== ownerId) return owner;
      if (owner.cars.length === 1) {
        const car = owner.cars[0];
        const exists = car.activeDays.includes(dayKey);
        const newDays = exists
          ? car.activeDays.filter((d) => d !== dayKey)
          : [...car.activeDays, dayKey];
        return {
          ...owner,
          cars: [{ ...car, activeDays: newDays }],
        };
      }
      const allActive = owner.cars.every((c) => c.activeDays.includes(dayKey));
      const newCars = owner.cars.map((c) => ({
        ...c,
        activeDays: allActive
          ? c.activeDays.filter((d) => d !== dayKey)
          : Array.from(new Set([...c.activeDays, dayKey])),
      }));
      return { ...owner, cars: newCars };
    });

    updateData({ ...data, owners: updatedOwners });
  };

  // In-table inline rate change
  const handleTableRateChange = (ownerId: string, newRate: number) => {
    const updatedOwners = data.owners.map((owner) => {
      if (owner.id !== ownerId) return owner;
      return {
        ...owner,
        ratePerDay: newRate,
        cars: owner.cars.map((c) => ({
          ...c,
          ratePerDay: c.ratePerDay === owner.ratePerDay ? newRate : c.ratePerDay,
        })),
      };
    });
    updateData({ ...data, owners: updatedOwners });
  };

  // Clear all data
  const handleClearAll = () => {
    if (confirm('هل أنت متأكد من مسح جميع بيانات الأسبوع والبدء من جديد؟ تأكد من حفظ الأسبوع في الأرشيف إذا أردت الرجوع إليه.')) {
      const fresh: DynamicExternalWeeklyData = {
        title: 'كشف حساب السيارت  الخارجية الأسبوعي',
        period: generateWeekPeriodTitle(),
        days: buildWeekDaysFromStartDate(),
        owners: [],
        marsiliaOwners: [],
        expensesList: [],
        meetingsList: [],
        expenses: [],
      };
      updateData(fresh);
      setTempPeriod(fresh.period);
    }
  };

  // Printing handlers
  const handlePrintCurrentView = async () => {
    const printableData = convertDynamicToExternalWeeklyData(data);
    setIsPrinting(true);
    try {
      if (activePage === 'marsilia_fleet') {
        await printMarsiliaFleetReport(printableData);
      } else if (activePage === 'master_and_cards') {
        await printPage1MasterWithCardsReport(printableData);
      } else {
        await printPage2SideBySideContractorsReport(printableData);
      }
    } catch (err) {
      console.error('Print error:', err);
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintSingle = async (owner: DynamicExternalOwner) => {
    const printableData = convertDynamicToExternalWeeklyData(data);
    const summaryOwner = printableData.externalOwners.find((o) => o.ownerName === owner.ownerName);
    if (!summaryOwner) return;

    setIsPrinting(true);
    try {
      await printContractorIndividualStatement(summaryOwner, printableData);
    } catch (err) {
      console.error('Print error:', err);
    } finally {
      setIsPrinting(false);
    }
  };

  // Live calculation for the owner form
  const formCalculatedDays = new Set(formCars.flatMap((c) => c.activeDays)).size;
  const formCalculatedAmount = formCars.reduce((s, c) => {
    const rate = c.ratePerDay && c.ratePerDay > 0 ? c.ratePerDay : formDefaultRate;
    return s + c.activeDays.length * rate;
  }, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800 my-auto">
        {/* Top Header Bar */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">حسابات سيارات الخارج</h2>
              <span className="text-xs text-slate-300">|</span>
              {isEditingPeriod ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={tempPeriod}
                    onChange={(e) => setTempPeriod(e.target.value)}
                    className="text-xs border border-slate-300 rounded px-2 py-0.5 font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      updateData({ ...data, period: tempPeriod });
                      setIsEditingPeriod(false);
                    }}
                    className="text-xs bg-slate-900 text-white px-2 py-0.5 rounded cursor-pointer"
                  >
                    حفظ
                  </button>
                </div>
              ) : (
                <span
                  onClick={() => setIsEditingPeriod(true)}
                  className="text-xs text-slate-700 font-medium hover:text-slate-900 cursor-pointer flex items-center gap-1 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded"
                  title="انقر لتعديل عنوان الأسبوع"
                >
                  <span>{data.period}</span>
                </span>
              )}
            </div>

            {/* Date Picker: Sat to Thu Calculation */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-[11px] font-bold text-slate-600">بداية الأسبوع:</span>
              <input
                type="date"
                value={data.startDate || ''}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded px-1.5 py-0.5 font-bold text-slate-900 cursor-pointer focus:outline-slate-900"
                title="حدد تاريخ بداية الأسبوع (السبت) ليتم حساب تواريخ الأيام تلقائياً"
              />
            </div>
          </div>

          {/* Action buttons with icons replaced as requested: Printer and Plus icon */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={
                activePage === 'marsilia_fleet'
                  ? handleOpenAddMarsiliaCar
                  : handleOpenAddOwner
              }
              className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center font-bold text-xs transition shadow-xs cursor-pointer"
              title={
                activePage === 'marsilia_fleet'
                  ? 'تشغيل مارسيليا'
                  : 'إضافة سيارة '
              }
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handlePrintCurrentView}
              disabled={isPrinting}
              className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center font-bold text-xs transition disabled:opacity-40 cursor-pointer shadow-xs"
              title={
                activePage === 'marsilia_fleet'
                  ? 'طباعة كشف تشغيل سيارات مارسيليا'
                  : activePage === 'master_and_cards'
                  ? 'طباعة جدول تشغيل ومصاريف سيارات الخارج'
                  : 'طباعة كشوف الحساب الفردية'
              }
            >
              <Printer className="w-4 h-4" />
            </button>
            {/* Save week to archive */}
            <button
              type="button"
              onClick={handleSaveToArchive}
              className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1.5 font-bold text-xs transition shadow-xs cursor-pointer"
              title="حفظ الأسبوع الحالي في الأرشيف والسحابة"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>حفظ الأسبوع</span>
            </button>

            {/* View Archives */}
            <button
              type="button"
              onClick={() => {
                setSavedWeeks(getSavedWeeksArchive());
                setIsArchiveModalOpen(true);
              }}
              className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="عرض أرشيف الأسابيع المحفوظة"
            >
              <Archive className="w-3.5 h-3.5 text-slate-600" />
              <span>الأسابيع السابقة ({savedWeeks.length})</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm flex items-center justify-center transition cursor-pointer"
              title="إغلاق النافذة"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Sub-bar: Clean Text Tabs for the 3 distinct views */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setActivePage('master_and_cards')}
              className={`px-3 py-1.5 rounded-md font-bold transition cursor-pointer ${
                activePage === 'master_and_cards'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              سيارات الخارج والمصاريف
            </button>

            <button
              type="button"
              onClick={() => setActivePage('marsilia_fleet')}
              className={`px-3 py-1.5 rounded-md font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activePage === 'marsilia_fleet'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <CarIcon className="w-3.5 h-3.5" />
              <span>تشغيل سيارات مارسيليا</span>
            </button>

            <button
              type="button"
              onClick={() => setActivePage('side_by_side_statements')}
              className={`px-3 py-1.5 rounded-md font-bold transition cursor-pointer ${
                activePage === 'side_by_side_statements'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              كشوف الحساب
            </button>
          </div>

          {/* Quick utility tools */}
          <div className="flex items-center gap-2">
            {cloudMessage && (
              <span
                className={`text-[11px] font-bold px-2 py-1 rounded border ${
                  cloudSyncStatus === 'error'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {cloudMessage}
              </span>
            )}

            <button
              type="button"
              onClick={handleManualCloudSave}
              disabled={cloudSyncStatus === 'saving'}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 transition cursor-pointer shadow-2xs font-bold text-xs"
              title="حفظ ومزامنة كشف سيارات الخارج مع قاعدة بيانات Supabase السحابية"
            >
              <span>
                {cloudSyncStatus === 'saving'
                  ? 'جار الحفظ...'
                  : cloudSyncStatus === 'saved' || cloudSyncStatus === 'synced'
                  ? 'تم الحفظ'
                  : 'حفظ سحابي'}
              </span>
            </button>

            {(externalOnlyOwners.length > 0 || marsiliaFleetOwners.length > 0 || summary.totalExpenses > 0) && (
              <button
                type="button"
                onClick={handleClearAll}
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-300 font-bold text-xs flex items-center justify-center transition cursor-pointer shadow-2xs"
                title="تفريغ بيانات الأسبوع والبدء من جديد"
              >
                تفريغ
              </button>
            )}
          </div>
        </div>

        {/* Modal Main Content Area */}
        <div className="flex-1 overflow-y-auto p-5 bg-[#fbfcfd] space-y-5">
          {/* Live Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] text-slate-400 font-semibold block">صحاب السيارات الخارجية</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-xl font-black text-slate-900">
                  {toArabicDigits(externalOnlyOwners.length)}
                </span>
                <span className="text-xs text-slate-500">أشخاص</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] text-slate-400 font-semibold block"> سيارات مارسيليا</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-xl font-black text-slate-900">
                  {toArabicDigits(marsiliaFleetOwners.length)}
                </span>
                <span className="text-xs text-slate-500">سيارة بالشركة</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
              <span className="text-[11px] text-slate-400 font-semibold block">إجمالي أيام التشغيل للخارج</span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-xl font-black text-slate-900">
                  {toArabicDigits(summary.totalDays)}
                </span>
                <span className="text-xs text-slate-500">يوم تشغيل</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-900 rounded-xl p-3 shadow-2xs text-white flex flex-col justify-between">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block mb-1">
                  إجمالي الحساب
                </span>
                <div className="grid grid-cols-2 gap-1.5 pb-1.5 border-b border-slate-700 text-center">
                  <div className="border-l border-slate-700 pl-1">
                    <span className="text-[9.5px] text-slate-400 block">السيارات الخارجية</span>
                    <strong className="text-xs font-bold text-white block truncate">
                      {summary.totalExternalAmount.toLocaleString('ar-EG')} ج.م
                    </strong>
                  </div>
                  <div className="pr-1">
                    <span className="text-[9.5px] text-slate-400 block">مصاريف ومقابلات</span>
                    <strong className="text-xs font-bold text-white block truncate">
                      {summary.totalExpenses.toLocaleString('ar-EG')} ج.م
                    </strong>
                  </div>
                </div>
              </div>

              <div className="pt-1.5 flex items-baseline justify-between">
                <span className="text-[10.5px] font-bold text-slate-300">الصافي الإجمالي:</span>
                <span className="text-base font-black text-white">
                  {summary.grandTotalWithExpenses.toLocaleString('ar-EG')}{' '}
                  <span className="text-[10px] font-bold text-slate-400">ج.م</span>
                </span>
              </div>
            </div>
          </div>

          {/* =========================================================================
              TAB 1: تشغيل سيارات الخارج والمصاريف (سيارات المقاولين فقط + المصاريف)
              ========================================================================= */}
          {activePage === 'master_and_cards' && (
            <div className="space-y-6">
              {/* Master Work Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900">
                    تشغيل سيارات الخارج (المقاولين والشركاء)
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenAddOwner}
                    className="text-xs font-bold text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-100 border border-slate-300 px-2.5 py-1 rounded transition cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة صاحب سيارة</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3 text-center w-10">م</th>
                        <th className="py-2.5 px-3">صاحب العربية</th>
                        <th className="py-2.5 px-3">السيارات</th>
                        {days.map((d) => (
                          <th key={d.key} className="py-2.5 px-2 text-center w-20">
                            <div>{d.dayName}</div>
                            {d.dateLabel && (
                              <div className="text-[10px] text-slate-400 font-normal">
                                {d.dateLabel}
                              </div>
                            )}
                          </th>
                        ))}
                        <th className="py-2.5 px-2 text-center w-20">عدد الأيام</th>
                        <th className="py-2.5 px-3 text-center w-28">سعر اليوم</th>
                        <th className="py-2.5 px-3 text-center w-32">الإجمالي</th>
                        <th className="py-2.5 px-2 text-center w-20">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {externalOnlyOwners.length === 0 ? (
                        <tr>
                          <td
                            colSpan={days.length + 6}
                            className="py-10 text-center text-slate-400 text-xs font-medium"
                          >
                            لا توجد سيارات خارجية مسجلة في هذا الأسبوع. اضغط على أيقونة (+) لإضافة سيارة خارجية.
                          </td>
                        </tr>
                      ) : (
                        externalOnlyOwners.map((owner, idx) => {
                          const calc = calculateOwnerTotals(owner, days);
                          return (
                            <tr key={owner.id} className="hover:bg-slate-50/60 transition">
                              <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                                {toArabicDigits(idx + 1)}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="font-bold text-slate-900 block">
                                  {owner.ownerName}
                                </span>
                                {owner.notes && (
                                  <span className="text-[10px] text-slate-400">{owner.notes}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">
                                <div className="flex flex-wrap gap-1">
                                  {owner.cars.map((c) => (
                                    <span
                                      key={c.id}
                                      className="inline-block bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-[11px] font-medium"
                                    >
                                      {c.name}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              {days.map((d) => {
                                const count = calc.dailyCounts[d.key] || 0;
                                const isActive = count > 0;
                                return (
                                  <td
                                    key={d.key}
                                    onClick={() => handleTableToggleDay(owner.id, d.key)}
                                    className="py-2 px-1 text-center cursor-pointer select-none"
                                    title="انقر لتعديل الحضور لهذا اليوم"
                                  >
                                    {owner.cars.length === 1 ? (
                                      <span
                                        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-bold transition ${
                                          isActive
                                            ? 'bg-slate-900 text-white shadow-2xs'
                                            : 'bg-slate-100 text-slate-300 hover:bg-slate-200 hover:text-slate-600'
                                        }`}
                                      >
                                        {isActive ? '✓' : '-'}
                                      </span>
                                    ) : (
                                      <span
                                        className={`inline-flex items-center justify-center px-2 py-0.5 rounded text-xs font-bold transition ${
                                          isActive
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-100 text-slate-300 hover:bg-slate-200 hover:text-slate-600'
                                        }`}
                                      >
                                        {isActive ? `${toArabicDigits(count)} سيارة` : '-'}
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                              {/* Display pure number in Arabic digits without word 'يوم' as requested */}
                              <td className="py-2.5 px-2 text-center font-bold text-slate-800">
                                <span className="bg-slate-100 px-2.5 py-1 rounded border border-slate-200 font-black">
                                  {toArabicDigits(calc.totalDays)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-medium">
                                <div className="flex items-center justify-center gap-1">
                                  <input
                                    type="number"
                                    value={owner.ratePerDay || ''}
                                    onChange={(e) =>
                                      handleTableRateChange(owner.id, Number(e.target.value))
                                    }
                                    className="w-20 text-center border border-slate-300 rounded px-1.5 py-0.5 text-xs font-bold text-slate-800 bg-white"
                                  />
                                  <span className="text-[10px] text-slate-400">ج.م</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="font-bold text-slate-900 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded inline-block text-xs">
                                  {calc.totalAmount.toLocaleString('ar-EG')} ج.م
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className="flex items-center justify-center gap-1.5 text-xs font-medium">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditOwner(owner)}
                                    className="text-slate-600 hover:text-slate-900 px-1 py-0.5 rounded transition cursor-pointer"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOwner(owner.id, owner.ownerName)}
                                    className="text-slate-500 hover:text-rose-600 px-1 py-0.5 rounded transition cursor-pointer"
                                  >
                                    حذف
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {externalOnlyOwners.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                          <td colSpan={3} className="py-3 px-3 text-right">
                            إجمالي تشغيل سيارات الخارج
                          </td>
                          {days.map((d) => (
                            <td key={d.key} className="py-3 px-2 text-center font-bold">
                              {summary.dailyGrandCounts[d.key] > 0
                                ? `${toArabicDigits(summary.dailyGrandCounts[d.key])} سيارة`
                                : '-'}
                            </td>
                          ))}
                          <td className="py-3 px-2 text-center font-black">
                            {toArabicDigits(summary.totalDays)}
                          </td>
                          <td className="py-3 px-3 text-center text-slate-500">-</td>
                          <td className="py-3 px-3 text-center font-black text-slate-900 text-sm">
                            {summary.totalExternalAmount.toLocaleString('ar-EG')} ج.م
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* Weekly Expenses & Meetings Grid (Excel import/export removed completely) */}
              {(() => {
                const matrixItems: DynamicExpenseItem[] =
                  data.expenses && data.expenses.length > 0
                    ? data.expenses
                    : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

                const dayExpenseTotals: Record<string, number> = {};
                const dayMeetingTotals: Record<string, number> = {};
                const dayGrandTotals: Record<string, number> = {};

                days.forEach((d) => {
                  dayExpenseTotals[d.key] = matrixItems
                    .filter((r) => !r.isMeeting)
                    .reduce((sum, r) => sum + (Number(r.dailyAmounts?.[d.key]) || 0), 0);
                  dayMeetingTotals[d.key] = matrixItems
                    .filter((r) => r.isMeeting)
                    .reduce((sum, r) => sum + (Number(r.dailyAmounts?.[d.key]) || 0), 0);
                  dayGrandTotals[d.key] = dayExpenseTotals[d.key] + dayMeetingTotals[d.key];
                });

                return (
                  <div className="bg-white border-2 border-slate-200 rounded-xl overflow-hidden shadow-2xs space-y-0">
                    {/* Toolbar Header (Without Excel Import/Export) */}
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-xs text-slate-900">
                        جدول المصاريف والمقابلات
                      </h3>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleAddMatrixExpenseRow}
                          className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center font-bold text-xs transition cursor-pointer shadow-xs"
                          title="إضافة بند مصروف جديد"
                        >
                          + إضافة بند
                        </button>

                        {/* Toggle view mode between Matrix and Split Cards */}
                        <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg border border-slate-300 text-[11px] mr-1">
                          <button
                            type="button"
                            onClick={() => setExpensesViewMode('matrix')}
                            className={`px-2 py-1 rounded-md font-bold transition cursor-pointer ${
                              expensesViewMode === 'matrix'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            جدول
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpensesViewMode('cards')}
                            className={`px-2 py-1 rounded-md font-bold transition cursor-pointer ${
                              expensesViewMode === 'cards'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            تفصيل
                          </button>
                        </div>

                        {matrixItems.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearAllExpenses}
                            className="h-8 px-2 text-slate-600 hover:text-rose-700 hover:bg-slate-100 border border-slate-300 rounded-lg font-bold text-xs flex items-center justify-center transition cursor-pointer"
                            title="مسح جميع المصاريف"
                          >
                            مسح
                          </button>
                        )}
                      </div>
                    </div>

                    {/* VIEW MODE 1: MATRIX GRID TABLE */}
                    {expensesViewMode === 'matrix' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-300">
                              <th className="py-2.5 px-2 text-center w-10 border-l border-slate-200">م</th>
                              <th className="py-2.5 px-2 text-center w-24 border-l border-slate-200">النوع</th>
                              <th className="py-2.5 px-3 min-w-[220px] border-l border-slate-200">
                                البيان
                              </th>
                              {days.map((d) => (
                                <th
                                  key={d.key}
                                  className="py-2 px-2 text-center min-w-[105px] border-l border-slate-200"
                                >
                                  <div>{d.dayName}</div>
                                  {d.dateLabel && (
                                    <span className="block text-[10px] text-slate-500 font-normal">
                                      {d.dateLabel}
                                    </span>
                                  )}
                                </th>
                              ))}
                              <th className="py-2.5 px-3 text-center min-w-[110px] bg-slate-200/70 border-l border-slate-300">
                                الإجمالي
                              </th>
                              <th className="py-2.5 px-2 text-center w-10"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {matrixItems.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={days.length + 4}
                                  className="py-8 text-center text-slate-400 text-xs font-medium"
                                >
                                  لا توجد مصاريف أو مقابلات مسجلة لهذا الأسبوع. اضغط على (+ إضافة بند) لبدء التسجيل.
                                </td>
                              </tr>
                            ) : (
                              matrixItems.map((item, idx) => {
                                const isMeeting = item.isMeeting;
                                return (
                                  <tr
                                    key={item.id}
                                    className={`hover:bg-slate-50/70 transition ${
                                      isMeeting ? 'bg-rose-50/30' : ''
                                    }`}
                                  >
                                    <td className="py-2 px-2 text-center font-bold text-slate-400 border-l border-slate-200">
                                      {toArabicDigits(idx + 1)}
                                    </td>

                                    <td className="py-2 px-2 text-center border-l border-slate-200">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleExpenseType(item.id)}
                                        className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition ${
                                          isMeeting
                                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                                        }`}
                                        title="انقر للتبديل بين مصروف ومقابلة"
                                      >
                                        {isMeeting ? 'مقابلة' : 'مصروف'}
                                      </button>
                                    </td>

                                    <td className="py-1 px-2 border-l border-slate-200">
                                      <input
                                        type="text"
                                        value={item.description}
                                        onChange={(e) =>
                                          handleUpdateMatrixDescription(item.id, e.target.value)
                                        }
                                        className={`w-full px-2 py-1 text-xs rounded border border-transparent hover:border-slate-300 focus:border-slate-900 focus:bg-white bg-transparent font-bold ${
                                          isMeeting ? 'text-rose-900' : 'text-slate-900'
                                        }`}
                                      />
                                    </td>

                                    {days.map((d) => {
                                      const amt = item.dailyAmounts?.[d.key] || 0;
                                      return (
                                        <td
                                          key={d.key}
                                          className="py-1 px-1 border-l border-slate-200 text-center"
                                        >
                                          <input
                                            type="number"
                                            value={amt > 0 ? amt : ''}
                                            placeholder="-"
                                            onChange={(e) =>
                                              handleUpdateMatrixAmount(
                                                item.id,
                                                d.key,
                                                Number(e.target.value)
                                              )
                                            }
                                            className={`w-full text-center px-1 py-1 text-xs rounded font-bold border border-transparent hover:border-slate-300 focus:border-slate-900 bg-transparent ${
                                              amt > 0
                                                ? isMeeting
                                                  ? 'text-rose-900 font-extrabold bg-rose-50/70'
                                                  : 'text-slate-900 font-bold bg-slate-50'
                                                : 'text-slate-300 placeholder:text-slate-300'
                                            }`}
                                          />
                                        </td>
                                      );
                                    })}

                                    <td className="py-2 px-2.5 text-center font-bold text-xs border-l border-slate-300 bg-slate-50 text-slate-900">
                                      {(item.totalAmount || 0).toLocaleString('ar-EG')} ج.م
                                    </td>

                                    <td className="py-2 px-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteMatrixExpenseRow(item.id)}
                                        className="text-slate-400 hover:text-rose-600 px-1 py-0.5 rounded text-xs font-medium transition cursor-pointer"
                                        title="حذف البند"
                                      >
                                        ✕
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>

                          {/* Summary rows in table footer */}
                          {matrixItems.length > 0 && (
                            <tfoot className="border-t-2 border-slate-300 divide-y divide-slate-200 text-xs">
                              <tr className="bg-slate-50 font-bold text-slate-800">
                                <td className="py-2 px-2 text-center text-slate-400 border-l border-slate-300">
                                  -
                                </td>
                                <td className="py-2 px-2 text-center border-l border-slate-300">
                                  <span className="text-[10px] font-bold text-slate-600 bg-slate-200/70 px-1.5 py-0.5 rounded">
                                    مصاريف
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-bold text-slate-800 border-l border-slate-300">
                                  إجمالي المصاريف
                                </td>
                                {days.map((d) => (
                                  <td
                                    key={d.key}
                                    className="py-2 px-1 text-center font-bold text-slate-800 border-l border-slate-300"
                                  >
                                    {dayExpenseTotals[d.key] > 0
                                      ? `${dayExpenseTotals[d.key].toLocaleString('ar-EG')}`
                                      : '-'}
                                  </td>
                                ))}
                                <td className="py-2 px-2 text-center font-bold text-slate-900 bg-slate-100 border-l border-slate-300">
                                  {summary.totalExpensesOnly.toLocaleString('ar-EG')} ج.م
                                </td>
                                <td></td>
                              </tr>

                              <tr className="bg-slate-100/70 font-bold text-slate-800">
                                <td className="py-2 px-2 text-center text-slate-400 border-l border-slate-200">
                                  -
                                </td>
                                <td className="py-2 px-2 text-center border-l border-slate-200">
                                  <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                                    مقابلات
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-bold text-slate-800 border-l border-slate-200">
                                  إجمالي المقابلات
                                </td>
                                {days.map((d) => (
                                  <td
                                    key={d.key}
                                    className="py-2 px-1 text-center font-bold text-rose-800 border-l border-slate-200"
                                  >
                                    {dayMeetingTotals[d.key] > 0
                                      ? `${dayMeetingTotals[d.key].toLocaleString('ar-EG')}`
                                      : '-'}
                                  </td>
                                ))}
                                <td className="py-2 px-2 text-center font-bold text-slate-900 bg-slate-200/80 border-l border-slate-200">
                                  {summary.totalMeetingsOnly.toLocaleString('ar-EG')} ج.م
                                </td>
                                <td></td>
                              </tr>

                              <tr className="bg-slate-200/80 font-black text-slate-900">
                                <td className="py-2.5 px-2 text-center text-slate-500 border-l border-slate-300">
                                  ∑
                                </td>
                                <td className="py-2.5 px-2 text-center border-l border-slate-300">
                                  <span className="text-[10px] font-black text-slate-800 bg-slate-300 px-1.5 py-0.5 rounded">
                                    المجموع
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-black text-slate-900 border-l border-slate-300">
                                  الناتج الإجمالي (المصاريف + المقابلات)
                                </td>
                                {days.map((d) => (
                                  <td
                                    key={d.key}
                                    className="py-2.5 px-1 text-center font-black text-slate-900 border-l border-slate-300"
                                  >
                                    {dayGrandTotals[d.key] > 0
                                      ? `${dayGrandTotals[d.key].toLocaleString('ar-EG')}`
                                      : '-'}
                                  </td>
                                ))}
                                <td className="py-2.5 px-2 text-center font-black text-slate-950 text-sm bg-slate-300 border-l border-slate-300">
                                  {summary.totalExpenses.toLocaleString('ar-EG')} ج.م
                                </td>
                                <td></td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    ) : (
                      /* VIEW MODE 2: SPLIT CARDS */
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-slate-200">
                        {/* Half 1: المصاريف اليومية */}
                        <div className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 bg-slate-50/70 px-2.5 py-1.5 rounded-t-lg">
                            <span className="font-bold text-xs text-slate-800">المصاريف اليومية</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {summary.totalExpensesOnly.toLocaleString('ar-EG')} ج.م
                              </span>
                              <button
                                type="button"
                                onClick={() => handleOpenAddExpenseOrMeeting('expense')}
                                className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center justify-center leading-none text-xs transition cursor-pointer"
                                title="مصاريف"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="overflow-x-auto max-h-56 overflow-y-auto">
                            <table className="w-full text-right border-collapse text-[11px]">
                              <thead>
                                <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                                  <th className="py-1 px-2 text-center w-8">م</th>
                                  <th className="py-1 px-2 w-20">اليوم</th>
                                  <th className="py-1 px-2">المصاريف</th>
                                  <th className="py-1 px-2 text-center w-24">المبلغ</th>
                                  <th className="py-1 px-1 text-center w-8"></th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {!data.expensesList || data.expensesList.length === 0 ? (
                                  <tr>
                                    <td colSpan={5} className="py-5 text-center text-slate-400 text-xs">
                                      لا توجد مصاريف مسجلة
                                    </td>
                                  </tr>
                                ) : (
                                  data.expensesList.map((exp, idx) => (
                                    <tr key={exp.id} className="hover:bg-slate-50/50">
                                      <td className="py-1.5 px-2 text-center text-slate-400 font-bold">
                                        {toArabicDigits(idx + 1)}
                                      </td>
                                      <td className="py-1.5 px-2 font-medium text-slate-700">
                                        {exp.dayName}
                                      </td>
                                      <td className="py-1.5 px-2 font-bold text-slate-900">
                                        {exp.description}
                                      </td>
                                      <td className="py-1.5 px-2 text-center font-bold text-slate-800">
                                        {exp.amount.toLocaleString('ar-EG')} ج.م
                                      </td>
                                      <td className="py-1.5 px-1 text-center">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteExpenseItem(exp.id)}
                                          className="text-slate-400 hover:text-rose-600 text-[11px] font-bold p-0.5 rounded transition cursor-pointer"
                                          title="حذف"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Half 2: المقابلات اليومية */}
                        <div className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 bg-slate-50/70 px-2.5 py-1.5 rounded-t-lg">
                            <span className="font-bold text-xs text-rose-800">المقابلات اليومية</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                                {summary.totalMeetingsOnly.toLocaleString('ar-EG')} ج.م
                              </span>
                              <button
                                type="button"
                                onClick={() => handleOpenAddExpenseOrMeeting('meeting')}
                                className="w-6 h-6 rounded bg-rose-700 hover:bg-rose-800 text-white font-bold flex items-center justify-center leading-none text-xs transition cursor-pointer"
                                title="إضافة مقابلة"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="overflow-x-auto max-h-56 overflow-y-auto">
                            <table className="w-full text-right border-collapse text-[11px]">
                              <thead>
                                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                                  <th className="py-1 px-2 text-center w-8">م</th>
                                  <th className="py-1 px-2 w-20">اليوم</th>
                                  <th className="py-1 px-2">البيان</th>
                                  <th className="py-1 px-2 text-center w-24">المبلغ</th>
                                  <th className="py-1 px-1 text-center w-8"></th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {!data.meetingsList || data.meetingsList.length === 0 ? (
                                  <tr>
                                    <td colSpan={5} className="py-5 text-center text-slate-400 text-xs">
                                      لا توجد مقابلات مسجلة
                                    </td>
                                  </tr>
                                ) : (
                                  data.meetingsList.map((meet, idx) => (
                                    <tr key={meet.id} className="hover:bg-slate-50/50">
                                      <td className="py-1.5 px-2 text-center text-slate-400 font-bold">
                                        {toArabicDigits(idx + 1)}
                                      </td>
                                      <td className="py-1.5 px-2 font-medium text-slate-700">
                                        {meet.dayName}
                                      </td>
                                      <td className="py-1.5 px-2">
                                        {renderDescriptionText(meet.description)}
                                      </td>
                                      <td className="py-1.5 px-2 text-center font-bold text-slate-800">
                                        {meet.amount.toLocaleString('ar-EG')} ج.م
                                      </td>
                                      <td className="py-1.5 px-1 text-center">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteMeetingItem(meet.id)}
                                          className="text-slate-400 hover:text-rose-600 text-[11px] font-bold p-0.5 rounded transition cursor-pointer"
                                          title="حذف"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* CONTRACTOR CARDS UNDER TABLE */}
              {externalOnlyOwners.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-xs text-slate-900">
                      صافي حساب كل شخص
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      إجمالي {toArabicDigits(externalOnlyOwners.length)} كارت
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                    {externalOnlyOwners.map((owner) => {
                      const calc = calculateOwnerTotals(owner, days);
                      return (
                        <div
                          key={owner.id}
                          className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs hover:shadow-xs transition flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                              <span className="font-bold text-xs text-slate-900 truncate">
                                {owner.ownerName}
                              </span>
                              <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium shrink-0">
                                {toArabicDigits(calc.totalCars)} سيارة
                              </span>
                            </div>

                            <div
                              className="text-[11px] text-slate-500 mb-2 truncate"
                              title={calc.carsListText}
                            >
                              {calc.carsListText}
                            </div>

                            <div className="space-y-1.5 text-xs text-slate-600">
                              <div className="flex items-center justify-between">
                                <span>عدد الأيام:</span>
                                <strong className="text-slate-900 font-bold">
                                  {toArabicDigits(calc.totalDays)}
                                </strong>
                              </div>
                              <div className="flex items-center justify-between">
                                <span>سعر اليوم:</span>
                                <strong className="text-slate-900">
                                  {owner.ratePerDay.toLocaleString('ar-EG')} ج.م
                                </strong>
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-dashed border-slate-200">
                            <div className="flex items-baseline justify-between mb-2">
                              <span className="text-xs font-bold text-slate-800">إجمالي حسابه:</span>
                              <span className="text-sm font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {calc.totalAmount.toLocaleString('ar-EG')} ج.م
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1 pt-1 text-[11px]">
                              <button
                                type="button"
                                onClick={() => handlePrintSingle(owner)}
                                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                                title="طباعة كشف هذا المقاول"
                              >
                                <Printer className="w-3 h-3" />
                                <span>طباعة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditOwner(owner)}
                                className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                              >
                                تعديل
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              TAB 2: سكشن تشغيل سيارات مارسيليا (مفصول تماماً ومستقل في العرض والطباعة)
              ========================================================================= */}
          {activePage === 'marsilia_fleet' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CarIcon className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold text-sm">
                      جدول تشغيل أسطول سيارات شركة مارسيليا تراڤيل
                    </span>
                    <span className="text-xs text-slate-400">
                      (أسطول الشركة الداخلي - مستقل تماماً عن المقاولين الخارجيين)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenAddMarsiliaCar}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>تشغيل مارسيليا</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const printable = convertDynamicToExternalWeeklyData(data);
                        setIsPrinting(true);
                        try {
                          await printMarsiliaFleetReport(printable);
                        } finally {
                          setIsPrinting(false);
                        }
                      }}
                      disabled={isPrinting}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                      title="طباعة تقرير تشغيل سيارات مارسيليا فقط"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>طباعة جدول مارسيليا</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                        <th className="py-2.5 px-3 text-center w-10">م</th>
                        <th className="py-2.5 px-3">السيارة / السائق</th>
                        <th className="py-2.5 px-3">ملاحظات التشغيل</th>
                        {days.map((d) => (
                          <th key={d.key} className="py-2.5 px-2 text-center w-20">
                            <div>{d.dayName}</div>
                            {d.dateLabel && (
                              <div className="text-[10px] text-slate-400 font-normal">
                                {d.dateLabel}
                              </div>
                            )}
                          </th>
                        ))}
                        <th className="py-2.5 px-2 text-center w-20">أيام العمل</th>
                        <th className="py-2.5 px-3 text-center w-24"> التشغيل</th>
                        <th className="py-2.5 px-2 text-center w-20">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {marsiliaFleetOwners.length === 0 ? (
                        <tr>
                          <td
                            colSpan={days.length + 6}
                            className="py-12 text-center text-slate-400 text-xs font-medium"
                          >
                           
                    
                          </td>
                        </tr>
                      ) : (
                        marsiliaFleetOwners.map((mOwner, idx) => {
                          const car = mOwner.cars?.[0];
                          const activeDays = car?.activeDays || [];
                          const totalDays = activeDays.length;

                          return (
                            <tr key={mOwner.id} className="hover:bg-slate-50/70 transition">
                              <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                                {toArabicDigits(idx + 1)}
                              </td>
                              <td className="py-2.5 px-3">
                                <strong className="text-slate-900 block font-bold text-xs">
                                  {mOwner.ownerName}
                                </strong>
                                {mOwner.notes && (
                                  <span className="text-[10px] text-slate-500">
                                    السائق: {mOwner.notes}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                                {mOwner.notes || 'أسطول داخلي معتمد'}
                              </td>
                              {days.map((d) => {
                                const isActive = activeDays.includes(d.key);
                                return (
                                  <td
                                    key={d.key}
                                    onClick={() => handleToggleMarsiliaDay(mOwner.id, d.key)}
                                    className="py-2 px-1 text-center cursor-pointer select-none"
                                    title="انقر لتشغيل أو إيقاف السيارة في هذا اليوم"
                                  >
                                    <span
                                      className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-bold transition ${
                                        isActive
                                          ? 'bg-emerald-600 text-white shadow-2xs'
                                          : 'bg-slate-100 text-slate-300 hover:bg-slate-200 hover:text-slate-600'
                                      }`}
                                    >
                                      {isActive ? '✓' : '-'}
                                    </span>
                                  </td>
                                );
                              })}
                              <td className="py-2.5 px-2 text-center font-black text-slate-900">
                                <span className="bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded border border-emerald-200">
                                  {toArabicDigits(totalDays)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className="text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                                  {mOwner.ratePerDay && mOwner.ratePerDay > 0
                                    ? `${mOwner.ratePerDay.toLocaleString('ar-EG')} ج.م`
                                    : 'تشغيل داخلي'}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <div className="flex items-center justify-center gap-1.5 text-xs font-medium">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditMarsiliaCar(mOwner)}
                                    className="text-slate-600 hover:text-slate-900 px-1 py-0.5 rounded transition cursor-pointer"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMarsiliaCar(mOwner.id, mOwner.ownerName)}
                                    className="text-slate-400 hover:text-rose-600 px-1 py-0.5 rounded transition cursor-pointer"
                                  >
                                    حذف
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {marsiliaFleetOwners.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                          <td colSpan={3} className="py-3 px-3 text-right">
                            إجمالي سيارات مارسيليا المشغلة
                          </td>
                          {days.map((d) => {
                            const count = marsiliaFleetOwners.filter((m) =>
                              m.cars?.[0]?.activeDays.includes(d.key)
                            ).length;
                            return (
                              <td key={d.key} className="py-3 px-2 text-center font-bold">
                                {count > 0 ? `${toArabicDigits(count)} سيارة` : '-'}
                              </td>
                            );
                          })}
                          <td className="py-3 px-2 text-center font-black">
                            {toArabicDigits(
                              marsiliaFleetOwners.reduce(
                                (s, m) => s + (m.cars?.[0]?.activeDays.length || 0),
                                0
                              )
                            )}
                          </td>
                          <td colSpan={2} className="py-3 px-3 text-center text-slate-600 font-bold">
                             مارسيليا تراڤيل
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              TAB 3: كشوف الحساب الفردية (جداول متجاورة للمقاولين)
              ========================================================================= */}
          {activePage === 'side_by_side_statements' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <h3 className="font-bold text-xs text-slate-900">
                  كشوف حساب أصحاب السيارات الخارجية
                </h3>
                <button
                  type="button"
                  onClick={handlePrintCurrentView}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer shadow-xs shrink-0 flex items-center gap-1.5"
                  title="طباعة جميع الكشوف مجمعة"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة الكشوف</span>
                </button>
              </div>

              {externalOnlyOwners.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-400 text-xs">
                  لا توجد كشوف حساب متاحة. يرجى إضافة أصحاب سيارات أولاً.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {externalOnlyOwners.map((owner, oIdx) => {
                    const calc = calculateOwnerTotals(owner, days);
                    return (
                      <div
                        key={owner.id}
                        className="bg-white border-1.5 border-slate-300 rounded-xl overflow-hidden shadow-2xs flex flex-col justify-between"
                      >
                        {/* Table Header Bar */}
                        <div className="bg-slate-100 px-3.5 py-2.5 border-b border-slate-200">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                                {toArabicDigits(oIdx + 1)}
                              </span>
                              <strong className="text-xs font-bold text-slate-900">
                                كشف حساب: {owner.ownerName}
                              </strong>
                            </div>
                            <span className="text-xs font-bold text-slate-900 bg-slate-200/80 px-2 py-0.5 rounded border border-slate-300">
                              الصافي: {calc.totalAmount.toLocaleString('ar-EG')} ج.م
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 pt-1 border-t border-dashed border-slate-200">
                            <span>
                              <strong>السيارات:</strong> {calc.carsListText}
                            </span>
                            <span>
                              <strong>سعر اليوم:</strong>{' '}
                              {owner.ratePerDay.toLocaleString('ar-EG')} ج.م
                            </span>
                          </div>
                        </div>

                        {/* Individual detailed table */}
                        <div className="overflow-x-auto flex-1">
                          <table className="w-full text-right border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                                <th className="py-1.5 px-2 text-center w-8">م</th>
                                <th className="py-1.5 px-2">اليوم / التاريخ</th>
                                <th className="py-1.5 px-2">السيارة</th>
                                <th className="py-1.5 px-2 text-center w-16">السيارات</th>
                                <th className="py-1.5 px-2 text-center w-20">سعر اليوم</th>
                                <th className="py-1.5 px-2 text-center w-24">المبلغ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {days.map((d, dIdx) => {
                                const count = calc.dailyCounts[d.key] || 0;
                                const dayAmt = calc.dailyAmounts[d.key] || 0;
                                const activeCarsForDay = owner.cars
                                  .filter((c) => c.activeDays.includes(d.key))
                                  .map((c) => c.name)
                                  .join(' ، ');

                                if (count === 0) return null;

                                return (
                                  <tr key={d.key} className="hover:bg-slate-50/50">
                                    <td className="py-1.5 px-2 text-center text-slate-400 font-bold">
                                      {toArabicDigits(dIdx + 1)}
                                    </td>
                                    <td className="py-1.5 px-2 font-bold text-slate-800">
                                      {d.fullDate || d.dayName}
                                    </td>
                                    <td className="py-1.5 px-2 text-slate-600">
                                      {activeCarsForDay || 'سيارة صاحب العربية'}
                                    </td>
                                    <td className="py-1.5 px-2 text-center font-bold text-slate-800">
                                      {toArabicDigits(count)}
                                    </td>
                                    <td className="py-1.5 px-2 text-center text-slate-600">
                                      {owner.ratePerDay.toLocaleString('ar-EG')} ج.م
                                    </td>
                                    <td className="py-1.5 px-2 text-center font-bold text-slate-900">
                                      {dayAmt.toLocaleString('ar-EG')} ج.م
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr className="bg-slate-100 font-bold border-t border-slate-300 text-slate-900 text-[11px]">
                                <td colSpan={3} className="py-2 px-2 text-right">
                                  إجمالي حساب ({owner.ownerName})
                                </td>
                                <td className="py-2 px-2 text-center font-black">
                                  {toArabicDigits(calc.totalDays)}
                                </td>
                                <td className="py-2 px-2 text-center text-slate-400">-</td>
                                <td className="py-2 px-2 text-center font-black text-slate-950">
                                  {calc.totalAmount.toLocaleString('ar-EG')} ج.م
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>

                        {/* Footer Actions */}
                        <div className="bg-slate-50 px-3 py-1.5 border-t border-slate-200 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => handlePrintSingle(owner)}
                            className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                            title="طباعة الكشف الفردي"
                          >
                            <Printer className="w-3 h-3" />
                            <span>طباعة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditOwner(owner)}
                            className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                          >
                            تعديل الأيام والسيارات
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          ARCHIVE MODAL: استعراض وإدارة الأسابيع المحفوظة
          ========================================================================= */}
      {isArchiveModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 overflow-y-auto"
          dir="rtl"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden text-slate-800 my-auto">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4 text-amber-400" />
                <h3 className="font-bold text-sm">أرشيف الأسابيع المحفوظة</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsArchiveModalOpen(false)}
                className="text-slate-400 hover:text-white px-2 py-1 rounded transition cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <span className="text-xs text-slate-500 font-medium">
                  يمكنك استرجاع أي أسبوع سابق لتعديله أو طباعته أو بدء أسبوع جديد فارغ.
                </span>
                <button
                  type="button"
                  onClick={handleCreateNewWeek}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1 transition cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>بدء أسبوع جديد فارغ</span>
                </button>
              </div>

              {savedWeeks.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  <Archive className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                  لا توجد أسابيع محفوظة في الأرشيف بعد. اضغط على "حفظ الأسبوع" في الشاشة الرئيسية لحفظ الأسبوع الحالي.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedWeeks.map((wk) => (
                    <div
                      key={wk.id}
                      className="border border-slate-200 rounded-xl p-3.5 bg-slate-50 hover:bg-white hover:border-slate-300 transition flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <strong className="text-xs font-bold text-slate-900 block">
                          {wk.period || wk.title}
                        </strong>
                        <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-1">
                          <span>
                            تم الحفظ:{' '}
                            {new Date(wk.savedAt).toLocaleDateString('ar-EG', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          <span>•</span>
                          <span>{toArabicDigits(wk.totalOwners || 0)} أصحاب سيارات</span>
                          <span>•</span>
                          <span className="font-bold text-slate-900">
                            {(wk.grandTotal || 0).toLocaleString('ar-EG')} ج.م
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadArchivedWeek(wk.data)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1 transition cursor-pointer shadow-2xs"
                          title="تحميل الأسبوع"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>فتح الأسبوع</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteArchivedWeek(wk.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="حذف من الأرشيف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsArchiveModalOpen(false)}
                className="px-4 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200 transition cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MARSEILLE FLEET CAR ADD/EDIT MODAL
          ========================================================================= */}
      {isMarsiliaModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 overflow-y-auto"
          dir="rtl"
        >
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden text-slate-800 my-auto">
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingMarsiliaId ? 'تعديل سيارة مارسيليا' : 'إضافة سيارة'}
              </h3>
              <button
                type="button"
                onClick={() => setIsMarsiliaModalOpen(false)}
                className="text-slate-400 hover:text-white px-2 py-1 rounded transition cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم أو رقم السيارة <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="مثال: تويوتا 1 أو ميكروباص مارسيليا"
                  value={formMarsiliaVehicleName}
                  onChange={(e) => setFormMarsiliaVehicleName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم السائق أو ملاحظة التشغيل
                </label>
                <input
                  type="text"
                  placeholder="مثال: كابتن أحمد أو خط جامعة بدر"
                  value={formMarsiliaDriverName}
                  onChange={(e) => setFormMarsiliaDriverName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  سعر اليومية (اختياري، اتركه 0 للتشغيل الداخلي)
                </label>
                <input
                  type="number"
                  value={formMarsiliaRate || ''}
                  placeholder="0"
                  onChange={(e) => setFormMarsiliaRate(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  أيام التشغيل بالأسبوع
                </label>
                <div className="grid grid-cols-6 gap-1">
                  {days.map((d) => {
                    const isSelected = formMarsiliaActiveDays.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => {
                          setFormMarsiliaActiveDays((prev) =>
                            prev.includes(d.key)
                              ? prev.filter((k) => k !== d.key)
                              : [...prev, d.key]
                          );
                        }}
                        className={`py-1.5 text-xs font-bold rounded cursor-pointer transition text-center ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {d.dayName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsMarsiliaModalOpen(false)}
                className="px-4 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveMarsiliaCar}
                className="px-5 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition cursor-pointer shadow-xs"
              >
                حفظ السيارة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DYNAMIC OWNER & CARS ADD/EDIT MODAL (External Contractors)
          ========================================================================= */}
      {isOwnerModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 overflow-y-auto"
          dir="rtl"
        >
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden text-slate-800 my-auto">
            {/* Modal Header */}
            <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingOwnerId ? 'تعديل بيانات صاحب السيارة' : 'تسجيل صاحب سيارة جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setIsOwnerModalOpen(false)}
                className="text-slate-400 hover:text-white px-2 py-1 rounded transition cursor-pointer text-sm font-bold"
                aria-label="إغلاق"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Owner Info Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    اسم صاحب السيارة <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formOwnerName}
                    onChange={(e) => setFormOwnerName(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    سعر اليوم (ج.م) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    value={formDefaultRate || ''}
                    onChange={(e) => {
                      const rate = Number(e.target.value);
                      setFormDefaultRate(rate);
                      setFormCars((prev) =>
                        prev.map((c) => ({
                          ...c,
                          ratePerDay: c.ratePerDay === formDefaultRate ? rate : c.ratePerDay,
                        }))
                      );
                    }}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                  />
                </div>
              </div>

              {/* Cars Section */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-xs font-bold text-slate-800">
                    السيارات وأيام العمل
                  </span>
                  <button
                    type="button"
                    onClick={handleFormAddCar}
                    className="text-xs font-bold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded transition cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة سيارة</span>
                  </button>
                </div>

                {/* Cars List */}
                <div className="space-y-2.5">
                  {formCars.map((car) => (
                    <div
                      key={car.id}
                      className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={car.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormCars((prev) =>
                              prev.map((c) => (c.id === car.id ? { ...c, name: val } : c))
                            );
                          }}
                          className="border border-slate-300 rounded px-2.5 py-1.5 text-xs font-bold text-slate-900 flex-1 bg-white focus:outline-slate-900"
                        />

                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={car.ratePerDay ?? formDefaultRate}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setFormCars((prev) =>
                                prev.map((c) => (c.id === car.id ? { ...c, ratePerDay: val } : c))
                              );
                            }}
                            className="w-20 border border-slate-300 rounded px-2 py-1.5 text-xs text-center font-bold bg-white focus:outline-slate-900"
                            title="سعر اليومية للسيارة"
                          />
                          <span className="text-xs text-slate-500">ج.م</span>
                        </div>

                        {formCars.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleFormRemoveCar(car.id)}
                            className="text-slate-500 hover:text-rose-600 px-2 py-1 text-xs font-bold rounded transition cursor-pointer"
                            title="حذف السيارة"
                          >
                            حذف
                          </button>
                        )}
                      </div>

                      {/* Day Toggles */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="grid grid-cols-6 gap-1 flex-1">
                          {days.map((d) => {
                            const isSelected = car.activeDays.includes(d.key);
                            return (
                              <button
                                key={d.key}
                                type="button"
                                onClick={() => handleFormToggleDay(car.id, d.key)}
                                className={`py-1 px-1 rounded text-xs font-bold transition text-center cursor-pointer ${
                                  isSelected
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {d.dayName}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleFormSetAllDays(car.id, true)}
                            className="hover:text-slate-900 underline cursor-pointer"
                          >
                            الكل
                          </button>
                          <span>/</span>
                          <button
                            type="button"
                            onClick={() => handleFormSetAllDays(car.id, false)}
                            className="hover:text-rose-600 underline cursor-pointer"
                          >
                            مسح
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                <span>الإجمالي: </span>
                <span className="font-bold text-slate-900 text-sm">
                  {formCalculatedAmount.toLocaleString('ar-EG')} ج.م
                </span>
                <span className="text-slate-400 mr-1.5 font-normal">
                  ({toArabicDigits(formCalculatedDays)} يوم)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsOwnerModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleSaveOwner}
                  className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition cursor-pointer shadow-xs"
                >
                  حفظ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ADD EXPENSE OR MEETING MODAL
          ========================================================================= */}
      {isEntryModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 overflow-y-auto"
          dir="rtl"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden text-slate-800 my-auto">
            <div className="px-5 py-3.5 text-white flex items-center justify-between bg-slate-900">
              <h3 className="font-bold text-sm flex items-center gap-2">
                {entryType === 'meeting' ? (
                  <span>إضافة بند مقابلة جديد</span>
                ) : (
                  <span>إضافة بند مصروف جديد</span>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="text-slate-300 hover:text-white px-2 py-1 rounded transition cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اليوم في الأسبوع</label>
                <select
                  value={entryDayName}
                  onChange={(e) => setEntryDayName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 bg-white"
                >
                  {days.map((d) => (
                    <option key={d.key} value={d.dayName}>
                      {d.fullDate || d.dayName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {entryType === 'expense' ? 'بيان المصروف' : 'بيان المقابلة'}
                </label>
                <input
                  type="text"
                  value={entryDescription}
                  onChange={(e) => setEntryDescription(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م)</label>
                <input
                  type="number"
                  value={entryAmount || ''}
                  onChange={(e) => setEntryAmount(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-bold text-slate-900 focus:outline-slate-900"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsEntryModalOpen(false)}
                className="px-4 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveEntry}
                className="px-5 py-1.5 text-xs font-bold text-white rounded-lg shadow-xs transition cursor-pointer bg-slate-900 hover:bg-slate-800"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
