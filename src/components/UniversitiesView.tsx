import { findSameOperation } from '../services/duplicates';
import { confirmDialog } from '../services/dialog';
import { useState, useEffect, useRef, useMemo } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  Vehicle,
  Driver,
  Operation,
} from '../types';
import {
  getVehicles,
  createVehicle,
  getDrivers,
  getOperations,
  createOperation,
  updateOperation,
  deleteOperation,
  deduplicateOperations,
  beginWrite,
  writeOutcome,
  savedNotice,
  deletedNotice,
  STORAGE_KEYS,
  subscribeDataChanged,
  restoreRowById,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  formatNumber,
  getTodayString,
  getArabicDayName,
  getWeekThursdayDate,
  isDateThursday,
  parseOilJerricans,
  normalizeArabicText,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import { notifyError, notifyInfo, notifyUndo, arabicSaveError, arabicUserError } from '../services/notify';
import { getSystemPricing, saveSystemPricing, SystemPricing } from '../services/systemPricing';
import ConfirmModal from './ConfirmModal';
import MarsiliaLogo from './MarsiliaLogo';
import { X, Printer, Check } from 'lucide-react';

export default function UniversitiesView() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);

  // Filtering State
  const [filterVehicleId, setFilterVehicleId] = useState<string>('all');
  // Operations saved before a driver was assigned. Kept as an explicit filter so
  // they cannot be forgotten: the chip only exists while one of them exists.
  const [showUnassignedOnly, setShowUnassignedOnly] = useState(false);
  const [allRowsLimit, setAllRowsLimit] = useState(200);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeDatePreset, setActiveDatePreset] = useState<'all' | 'current_month' | 'current_week' | 'last_30_days'>('all');

  // Pagination State
  const [pageSize, setPageSize] = useState<'25' | '50' | '100' | 'all'>('50');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isSavingInline, setIsSavingInline] = useState<boolean>(false);

  // Unified fuel and oil price settings
  const [pricing, setPricing] = useState<SystemPricing>(() => getSystemPricing());
  const fuelPricePerLiter = pricing.fuelPricePerLiter;
  const smokePricePerLiter = pricing.smokePricePerLiter;
  const oilPriceLargeCan = pricing.oilPriceLargeCan;
  const oilPriceSmallCan = pricing.oilPriceSmallCan;

  const effectiveFuelPriceWithSmoke = fuelPricePerLiter + smokePricePerLiter;

  // Notice Toast
  const [tableNotice, setTableNotice] = useState<string>('');

  // INLINE ADD ROW STATE
  const [isInlineAdding, setIsInlineAdding] = useState(false);
  const [showPricing, setShowPricing] = useState(false);
  const [inlineDate, setInlineDate] = useState(getTodayString());
  const [inlineVehicleId, setInlineVehicleId] = useState('');
  const [inlineDriverId, setInlineDriverId] = useState('');
  const [inlineDescription, setInlineDescription] = useState('الجامعة');
  const [inlineFuelLiters, setInlineFuelLiters] = useState<number | ''>('');
  const [inlineOilLiters, setInlineOilLiters] = useState<string>('');
  const [inlineOilSize, setInlineOilSize] = useState<'large' | 'small'>('large');
  const [inlineDriverAmount, setInlineDriverAmount] = useState<number | ''>('');
  const [inlineTollAmount, setInlineTollAmount] = useState<number | ''>('');
  const [inlineOperationAmount, setInlineOperationAmount] = useState<number | ''>('');
  const [inlineNotes, setInlineNotes] = useState('');

  // INLINE EDIT ROW STATE
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editVehicleId, setEditVehicleId] = useState('');
  const [editDriverId, setEditDriverId] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editFuelLiters, setEditFuelLiters] = useState<number | ''>('');
  const [editOilLiters, setEditOilLiters] = useState<string>('');
  const [editOilSize, setEditOilSize] = useState<'large' | 'small'>('large');
  const [editDriverAmount, setEditDriverAmount] = useState<number | ''>('');
  const [editTollAmount, setEditTollAmount] = useState<number | ''>('');
  const [editOperationAmount, setEditOperationAmount] = useState<number | ''>('');
  const [editNotes, setEditNotes] = useState('');

  // Vehicle Quick Add Modal
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);
  const [newVehicleName, setNewVehicleName] = useState('');
  const [newVehiclePlate, setNewVehiclePlate] = useState('');
  const [newVehicleDriverId, setNewVehicleDriverId] = useState('');

  // PDF Export
  const pdfPrintRef = useRef<HTMLDivElement>(null);
  const inlineDateInputRef = useRef<HTMLInputElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [opToDelete, setOpToDelete] = useState<{ id: string } | null>(null);
  const [isDeletingOp, setIsDeletingOp] = useState(false);

  const loadData = async () => {
    const [vList, dList, opList] = await Promise.all([
      getVehicles(),
      getDrivers(),
      getOperations({ operation_type: 'university' }),
    ]);

    setVehicles(vList);
    setDrivers(dList);
    const cleanOps = deduplicateOperations(opList).clean;
    setOperations(cleanOps);
  };

  useEffect(() => {
    loadData();

    const handleDataChanged = () => {
      loadData();
    };
    // Only the tables this screen reads.
    return subscribeDataChanged(
      [STORAGE_KEYS.OPERATIONS, STORAGE_KEYS.DRIVERS, STORAGE_KEYS.VEHICLES, STORAGE_KEYS.UNIVERSITIES],
      handleDataChanged
    );
  }, []);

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

  // Filtered operations (only university operations)
  const isMaintenanceText = (text?: string) => Boolean(text && text.trim().includes('صيانة'));

  const getWeekSaturdayDate = (thuDateStr: string): string => {
    try {
      const parts = thuDateStr.split('-');
      if (parts.length !== 3) return thuDateStr;
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      d.setDate(d.getDate() - 5);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return thuDateStr;
    }
  };

  // فحص هل مكان الرحلة هو "الجامعة" أم مكان مختلف (حاجة غير الجامعة تظهر باللون الأحمر)
  const isUniversityTrip = (text?: string): boolean => {
    if (!text) return true;
    const clean = text.trim();
    if (!clean) return true;
    const normalized = clean.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
    return (
      normalized === 'الجامعه' ||
      normalized === 'جامعه' ||
      normalized === 'تشغيل الجامعه'
    );
  };

  // Lookup maps so the search box and the table rows do not scan the whole vehicle
  // and driver lists for every row on every keystroke.
  const vehiclesById = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driversById = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const filteredOperations = useMemo(() => {
    const term = searchTerm ? searchTerm.toLowerCase() : '';
    const result = operations.filter((op) => {
      if (op.operation_type !== 'university') return false;
      if (showUnassignedOnly && op.driver_id) return false;
      if (filterVehicleId !== 'all' && op.vehicle_id && op.vehicle_id !== filterVehicleId) return false;
      if (startDate && op.date < startDate) return false;
      if (endDate && op.date > endDate) return false;
      if (term) {
        const descMatch = (op.description || '').toLowerCase().includes(term);
        const notesMatch = (op.notes || '').toLowerCase().includes(term);
        const vehicle = op.vehicle_id ? vehiclesById.get(op.vehicle_id) : undefined;
        const vehicleMatch = !!vehicle && `${vehicle.name} ${vehicle.plate_number}`.toLowerCase().includes(term);
        const driver = op.driver_id ? driversById.get(op.driver_id) : undefined;
        const driverMatch = !!driver && driver.name.toLowerCase().includes(term);
        return descMatch || notesMatch || vehicleMatch || driverMatch;
      }
      return true;
    });
    return result.sort((a, b) => a.date.localeCompare(b.date));
  }, [operations, showUnassignedOnly, filterVehicleId, startDate, endDate, searchTerm, vehiclesById, driversById]);

  // One pass for the totals footer instead of six separate passes over the same rows.
  const totals = useMemo(() => {
    let fuelLiters = 0;
    let oilJerricans = 0;
    let driverAmount = 0;
    let tollAmount = 0;
    let operationAmount = 0;
    let netAmount = 0;
    for (const op of filteredOperations) {
      fuelLiters += Number(op.fuel_liters) || 0;
      oilJerricans += parseOilJerricans(op.oil_liters);
      driverAmount += Number(op.driver_amount) || 0;
      tollAmount += Number(op.toll_amount) || 0;
      operationAmount += Number(op.operation_amount) || 0;
      if (op.operation_amount && Number(op.operation_amount) > 0) {
        netAmount +=
          Number(op.operation_amount) -
          ((Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0));
      }
    }
    return { fuelLiters, oilJerricans, driverAmount, tollAmount, operationAmount, netAmount };
  }, [filteredOperations]);

  // How many operations each car has, and how many are still waiting for a driver.
  const operationCounts = useMemo(() => {
    const perVehicle = new Map<string, number>();
    let unassigned = 0;
    for (const op of operations) {
      if (op.vehicle_id) perVehicle.set(op.vehicle_id, (perVehicle.get(op.vehicle_id) || 0) + 1);
      if (op.operation_type === 'university' && !op.driver_id) unassigned += 1;
    }
    return { perVehicle, unassigned };
  }, [operations]);

  const applyDatePreset = (preset: 'all' | 'current_month' | 'current_week' | 'last_30_days') => {
    setActiveDatePreset(preset);
    setCurrentPage(1);
    const now = new Date();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'current_month') {
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
      setStartDate(`${year}-${month}-01`);
      setEndDate(`${year}-${month}-${String(lastDay).padStart(2, '0')}`);
      return;
    }
    if (preset === 'current_week') {
      const day = now.getDay();
      const diffToSat = (day + 1) % 7;
      const startSat = new Date(now);
      startSat.setDate(now.getDate() - diffToSat);
      const endFri = new Date(startSat);
      endFri.setDate(startSat.getDate() + 6);
      setStartDate(toLocalDateString(startSat));
      setEndDate(toLocalDateString(endFri));
      return;
    }
    if (preset === 'last_30_days') {
      const past = new Date(now);
      past.setDate(now.getDate() - 30);
      setStartDate(toLocalDateString(past));
      setEndDate(toLocalDateString(now));
      return;
    }
  };

  // Every time the filter changes, start the long list from the top again.
  useEffect(() => {
    setAllRowsLimit(200);
  }, [operations, showUnassignedOnly, filterVehicleId, startDate, endDate, searchTerm, pageSize]);

  // Pagination calculation
  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredOperations.length / Number(pageSize)));
  const startIndex = pageSize === 'all' ? 0 : (currentPage - 1) * Number(pageSize);
  const endIndex = pageSize === 'all' ? filteredOperations.length : Math.min(filteredOperations.length, startIndex + Number(pageSize));
  // With "كل التشغيلات" selected the table used to build a row for every operation
  // ever recorded. It now draws the first 200 and offers the rest in batches.
  const paginatedOperations =
    pageSize === 'all'
      ? filteredOperations.slice(0, allRowsLimit)
      : filteredOperations.slice(startIndex, endIndex);

  // Totals matching the user's formulas (computed once per filter change above)
  const totalFuelLiters = totals.fuelLiters;
  const totalOilJerricans = totals.oilJerricans;
  const totalDriverAmount = totals.driverAmount;
  const totalTollAmount = totals.tollAmount;
  const totalOperationAmount = totals.operationAmount;
  const totalNetAmount = totals.netAmount;
  const totalSolarCost = totalFuelLiters * effectiveFuelPriceWithSmoke;
  const totalSmokeCost = totalFuelLiters * smokePricePerLiter;
  const totalAllDriverWithTolls = totalDriverAmount + totalTollAmount;

  const handleStartInlineAdd = () => {
    setEditingOpId(null);

    // Get the last operation row to prefill its data
    const lastOp =
      filteredOperations.length > 0
        ? filteredOperations[filteredOperations.length - 1]
        : operations.length > 0
        ? operations[operations.length - 1]
        : null;

    if (lastOp) {
      setInlineDate(getTodayString());
      setInlineVehicleId(lastOp.vehicle_id || (filterVehicleId !== 'all' ? filterVehicleId : vehicles[0]?.id || ''));
      setInlineDriverId(lastOp.driver_id || (drivers[0]?.id || ''));
      setInlineDescription(lastOp.description?.trim() || 'الجامعة');
      setInlineFuelLiters(
        lastOp.fuel_liters !== undefined && lastOp.fuel_liters !== null && Number(lastOp.fuel_liters) > 0
          ? Number(lastOp.fuel_liters)
          : ''
      );
      setInlineOilLiters(lastOp.oil_liters ? String(lastOp.oil_liters) : '');
      setInlineOilSize((lastOp.oil_size as 'large' | 'small') || 'large');
      setInlineDriverAmount(
        lastOp.driver_amount !== undefined && lastOp.driver_amount !== null && Number(lastOp.driver_amount) > 0
          ? Number(lastOp.driver_amount)
          : ''
      );
      setInlineTollAmount(
        lastOp.toll_amount !== undefined && lastOp.toll_amount !== null && Number(lastOp.toll_amount) > 0
          ? Number(lastOp.toll_amount)
          : ''
      );
      setInlineOperationAmount(
        lastOp.operation_amount !== undefined && lastOp.operation_amount !== null && Number(lastOp.operation_amount) > 0
          ? Number(lastOp.operation_amount)
          : ''
      );
      setInlineNotes(lastOp.notes || '');
    } else {
      setInlineDate(getTodayString());
      setInlineDescription('الجامعة');
      setInlineFuelLiters('');
      setInlineOilLiters('');
      setInlineOilSize('large');
      setInlineDriverAmount('');
      setInlineTollAmount('');
      setInlineOperationAmount('');
      setInlineNotes('');

      const targetVehId = filterVehicleId !== 'all' ? filterVehicleId : vehicles[0]?.id || '';
      setInlineVehicleId(targetVehId);

      const assignedVeh = vehicles.find((v) => v.id === targetVehId);
      if (assignedVeh && assignedVeh.driver_id) {
        setInlineDriverId(assignedVeh.driver_id);
      } else if (drivers.length > 0) {
        setInlineDriverId(drivers[0].id);
      } else {
        setInlineDriverId('');
      }
    }

    setIsInlineAdding(true);
    setTimeout(() => {
      inlineDateInputRef.current?.focus();
    }, 50);
  };

  // Keyboard shortcut: Pressing 'Enter' opens inline add with previous row data when not typing in an input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        if (isAddingVehicle || opToDelete) return;

        const target = document.activeElement as HTMLElement | null;
        const tagName = target?.tagName?.toUpperCase() || '';
        const isEditable =
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          target?.isContentEditable ||
          Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));

        if (!isInlineAdding && !editingOpId && !isEditable) {
          e.preventDefault();
          handleStartInlineAdd();
        }
      } else if (e.key === 'Escape') {
        if (isInlineAdding) {
          setIsInlineAdding(false);
        } else if (editingOpId) {
          setEditingOpId(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isInlineAdding,
    editingOpId,
    isAddingVehicle,
    opToDelete,
    filteredOperations,
    operations,
    filterVehicleId,
    vehicles,
    drivers,
  ]);

  const handleInlineVehicleSelect = (vId: string) => {
    setInlineVehicleId(vId);
    if (!vId) return;
    const matchedVehicle = vehicles.find((v) => v.id === vId);
    if (matchedVehicle && matchedVehicle.driver_id) {
      setInlineDriverId(matchedVehicle.driver_id);
    }
  };

  const handleSaveInlineAdd = async () => {
    if (isSavingInline) return;
    const drvAmt = Number(inlineDriverAmount) || 0;
    const tollAmt = Number(inlineTollAmount) || 0;
    const opAmt = Number(inlineOperationAmount) || 0;
    if (drvAmt < 0 || tollAmt < 0 || opAmt < 0) {
      setTableNotice('المبالغ مش بينفع تكون بالسالب');
      setTimeout(() => setTableNotice(''), 3500);
      return;
    }
    const hasOp = inlineOperationAmount !== '' && opAmt > 0;
    const net = hasOp ? opAmt - (drvAmt + tollAmt) : 0;

    const opData = {
      date: inlineDate,
      vehicle_id: inlineVehicleId || '',
      driver_id: inlineDriverId || '',
      operation_type: 'university' as const,
      description: inlineDescription.trim() || 'الجامعة',
      fuel_liters: inlineFuelLiters === '' ? undefined : Number(inlineFuelLiters),
      oil_liters: inlineOilLiters.trim() || undefined,
      oil_jerricans: inlineOilLiters.trim() || undefined,
      oil_size: inlineOilSize,
      fuel_price_per_liter: fuelPricePerLiter,
      fuel_smoke_per_liter: smokePricePerLiter,
      driver_amount: drvAmt,
      toll_amount: tollAmt,
      operation_amount: opAmt,
      net_operation: net,
      notes: inlineNotes.trim(),
    };

    if (!inlineDriverId) {
      setTableNotice('اختر السائق أولاً — مش بينفع تحفظ تشغيلة من غير سائق');
      setTimeout(() => setTableNotice(''), 3500);
      return;
    }

    const sameRun = findSameOperation(operations, opData);
    if (sameRun) {
      const keepGoing = await confirmDialog({
        title: 'تشغيلة شبه مكررة',
        message: 'فيه تشغيلة بنفس التاريخ والسائق والعربية والخط والمبلغ. تحفظ برضه؟',
        confirmText: 'احفظ برضه',
        destructive: false,
      });
      if (!keepGoing) return;
    }

    setIsSavingInline(true);
    try {
      const mark = beginWrite();
      const created = await createOperation(opData);
      setIsInlineAdding(false);
      if (created) {
        setOperations((prev) => [created, ...prev.filter((o) => o.id !== created.id)]);
      } else {
        await loadData();
      }
      setTableNotice(
        savedNotice('تم حفظ التشغيلة بنجاح في الجدول', writeOutcome(mark))
      );
      setTimeout(() => setTableNotice(''), 4000);
    } catch (err) {
      console.error('Error saving inline add:', err);
      setTableNotice(arabicUserError(err, 'تعذر حفظ التشغيلة. حاول تاني.'));
      setTimeout(() => setTableNotice(''), 4000);
      await loadData();
    } finally {
      setIsSavingInline(false);
    }
  };

  const handleStartInlineEdit = (op: Operation) => {
    setIsInlineAdding(false);
    setEditingOpId(op.id);
    setEditDate(op.date);
    setEditVehicleId(op.vehicle_id || '');
    setEditDriverId(op.driver_id || '');
    setEditDescription(op.description || 'الجامعة');
    setEditFuelLiters(op.fuel_liters !== undefined && op.fuel_liters !== null ? op.fuel_liters : '');
    setEditOilLiters(op.oil_liters ? String(op.oil_liters) : '');
    setEditOilSize((op.oil_size as 'large' | 'small') || (String(op.oil_liters || '').includes('صغير') ? 'small' : 'large'));
    setEditDriverAmount(op.driver_amount !== undefined && op.driver_amount !== null ? op.driver_amount : '');
    setEditTollAmount(op.toll_amount !== undefined && op.toll_amount !== null ? op.toll_amount : '');
    setEditOperationAmount(op.operation_amount !== undefined && op.operation_amount !== null ? op.operation_amount : '');
    setEditNotes(op.notes || '');
  };

  const handleEditVehicleSelect = (vId: string) => {
    setEditVehicleId(vId);
    if (!vId) return;
    const matchedVehicle = vehicles.find((v) => v.id === vId);
    if (matchedVehicle && matchedVehicle.driver_id) {
      setEditDriverId(matchedVehicle.driver_id);
    }
  };

  const handleSaveInlineEdit = async (opId: string) => {
    if (isSavingInline) return;
    const drvAmt = Number(editDriverAmount) || 0;
    const tollAmt = Number(editTollAmount) || 0;
    const opAmt = Number(editOperationAmount) || 0;
    if (drvAmt < 0 || tollAmt < 0 || opAmt < 0) {
      setTableNotice('المبالغ مش بينفع تكون بالسالب');
      setTimeout(() => setTableNotice(''), 3500);
      return;
    }
    const hasOp = editOperationAmount !== '' && opAmt > 0;
    const net = hasOp ? opAmt - (drvAmt + tollAmt) : 0;

    const opData = {
      date: editDate,
      vehicle_id: editVehicleId || '',
      driver_id: editDriverId || '',
      operation_type: 'university' as const,
      description: editDescription.trim() || 'الجامعة',
      fuel_liters: editFuelLiters === '' ? undefined : Number(editFuelLiters),
      oil_liters: editOilLiters.trim() || undefined,
      oil_jerricans: editOilLiters.trim() || undefined,
      oil_size: editOilSize,
      fuel_price_per_liter: fuelPricePerLiter,
      fuel_smoke_per_liter: smokePricePerLiter,
      driver_amount: drvAmt,
      toll_amount: tollAmt,
      operation_amount: opAmt,
      net_operation: net,
      notes: editNotes.trim(),
    };

    if (!editDriverId) {
      setTableNotice('اختر السائق أولاً — السطر من غير سائق مش بينفع يتحفظ');
      setTimeout(() => setTableNotice(''), 3500);
      return;
    }

    setIsSavingInline(true);
    const mark = beginWrite();
    try {
      await updateOperation(opId, opData);
      setEditingOpId(null);
      setOperations((prev) =>
        prev.map((o) => (o.id === opId ? { ...o, ...opData } : o))
      );
      setTableNotice(savedNotice('تم تحديث السطر وحفظ التعديلات', writeOutcome(mark)));
      setTimeout(() => setTableNotice(''), 4000);
    } catch (err) {
      console.error('Error saving inline edit:', err);
      setTableNotice(arabicUserError(err, 'تعذر حفظ التعديل. حاول تاني.'));
      setTimeout(() => setTableNotice(''), 4000);
      await loadData();
    } finally {
      setIsSavingInline(false);
    }
  };

  const handleDeleteClick = (id: string) => {
    setOpToDelete({ id });
  };

  const handleConfirmDeleteOp = async () => {
    if (!opToDelete) return;
    const targetId = opToDelete.id;
    setIsDeletingOp(true);
    const mark = beginWrite();
    const removedOp = operations.find((o) => o.id === targetId);
    // Optimistic removal
    setOperations((prev) => prev.filter((o) => o.id !== targetId));
    setOpToDelete(null);
    setIsDeletingOp(false);
    try {
      await deleteOperation(targetId);
      await loadData();
      setTableNotice(deletedNotice('تم حذف التشغيلة', writeOutcome(mark)));
      setTimeout(() => setTableNotice(''), 4000);
      if (removedOp) {
        const gone = removedOp;
        notifyUndo('اتحذفت التشغيلة', async () => {
          const result = await restoreRowById('operations', gone as unknown as Record<string, any>);
          if (result.ok) notifyInfo('رجع زي ما كان');
          else notifyError(result.message);
          await loadData();
        });
      }
    } catch (err) {
      console.error('Error deleting operation:', err);
      notifyError(arabicSaveError(err, 'تعذر حذف التشغيلة'));
      await loadData();
    }
  };

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVehicleName.trim() || !newVehiclePlate.trim()) return;

    await createVehicle({
      name: newVehicleName.trim(),
      plate_number: newVehiclePlate.trim(),
      driver_id: newVehicleDriverId,
    });

    setNewVehicleName('');
    setNewVehiclePlate('');
    setNewVehicleDriverId('');
    setIsAddingVehicle(false);
    loadData();
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const selectedVehicle = vehicles.find((v) => v.id === filterVehicleId);
      const sortedOps = [...filteredOperations].sort((a, b) =>
        (a.date || '').localeCompare(b.date || '')
      );
      const periodText =
        startDate && endDate
          ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
          : startDate
          ? `من ${formatArabicDate(startDate)}`
          : endDate
          ? `حتى ${formatArabicDate(endDate)}`
          : undefined;

      await printOfficialReport({
        title: selectedVehicle
          ? `كشف تشغيل مارسيليا — سيارة: ${selectedVehicle.name} ${selectedVehicle.plate_number ? `(${selectedVehicle.plate_number})` : ''}`
          : 'كشف تشغيل مارسيليا (كل السيارات)',
        period: periodText,
        metaItems: [
          { label: 'السيارة', value: selectedVehicle ? selectedVehicle.name : 'كل السيارات' },
          { label: 'عدد التشغيلات', value: `${sortedOps.length} تشغيلة` },
          ...(totalFuelLiters > 0
            ? [
                {
                  label: 'إجمالي السولار والدخان',
                  value: `${totalFuelLiters} لتر (${formatCurrency(totalSolarCost)}) [سعر اللتر: ${fuelPricePerLiter} + دخان: ${smokePricePerLiter} = ${effectiveFuelPriceWithSmoke.toFixed(2)} ج.م/ل]`,
                },
              ]
            : []),
          ...(totalOilJerricans > 0
            ? [{ label: 'إجمالي الزيت', value: `${totalOilJerricans} جركن` }]
            : []),
        ],
        summaryCards: [
          { label: 'إجمالي سعر التشغيلة', value: formatCurrency(totalOperationAmount) },
          { label: 'قبض السائقين والكارتات', value: formatCurrency(totalAllDriverWithTolls) },
          { label: 'صافي التشغيلات', value: formatCurrency(totalNetAmount), highlight: true },
        ],
        tables: [
          {
            title: `سجل تشغيل مارسيليا (${sortedOps.length} تشغيلة)`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'اليوم والتاريخ', align: 'center', render: (op) => `${getArabicDayName(op.date)} ${op.date}` },
              { header: 'السائق', align: 'right', render: (op) => drivers.find((d) => d.id === op.driver_id)?.name || 'غير معيّن' },
              { header: 'السيارة', align: 'right', render: (op) => vehicles.find((v) => v.id === op.vehicle_id)?.name || '' },
              {
                header: 'مكان الرحلة',
                align: 'right',
                render: (op) => {
                  const desc = (op.description || '').trim() || 'الجامعة';
                  if (!isUniversityTrip(desc)) {
                    return `<span style="color: #dc2626; font-weight: 700;">${desc}</span>`;
                  }
                  return desc;
                },
              },
              {
                header: 'السولار',
                align: 'center',
                render: (op) => (op.fuel_liters ? `${op.fuel_liters} لتر` : isMaintenanceText(op.description) ? '' : '—'),
              },
              {
                header: 'الزيت (جركن)',
                align: 'center',
                render: (op) => {
                  const j = parseOilJerricans(op.oil_liters);
                  return j > 0 ? `${j} جركن` : isMaintenanceText(op.description) ? '' : '—';
                },
              },
              {
                header: 'سعر التشغيلة',
                align: 'left',
                render: (op) => (Number(op.operation_amount) > 0 ? formatCurrency(op.operation_amount) : ''),
              },
              {
                header: 'قبض السائق والكارتة',
                align: 'left',
                render: (op) => {
                  const payWithToll = (Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0);
                  if (payWithToll <= 0) return '';
                  return `${formatCurrency(payWithToll)} (قبض: ${formatNumber(op.driver_amount)} + كارتة: ${formatNumber(op.toll_amount)})`;
                },
              },
              {
                header: 'صافي التشغيلة',
                align: 'left',
                render: (op) => {
                  const hasOp = op.operation_amount && Number(op.operation_amount) > 0;
                  if (!hasOp) return '';
                  const net = Number(op.operation_amount) - ((Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0));
                  return formatCurrency(net);
                },
              },
            ],
            rows: sortedOps,
            footerCells: [
              { colSpan: 5, content: 'الإجمالي:', align: 'right' },
              { content: `${totalFuelLiters} لتر`, align: 'center' },
              { content: totalOilJerricans > 0 ? `${totalOilJerricans} جركن` : '0 جركن', align: 'center' },
              { content: formatCurrency(totalOperationAmount), align: 'left' },
              { content: formatCurrency(totalAllDriverWithTolls), align: 'left' },
              { content: formatCurrency(totalNetAmount), align: 'left' },
            ],
          },
        ],
      });
    } catch (err) {
      console.error('PDF export failed', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const currentVehicleObj = vehicles.find((v) => v.id === filterVehicleId);

  return (
    <div className="space-y-6 max-w-7xl mx-auto select-none" dir="rtl">
      {/* Top Professional Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {currentVehicleObj
              ? `تشغيل مارسيليا | ${currentVehicleObj.name}${currentVehicleObj.plate_number ? ` ` : ''}`
              : 'تشغيل مارسيليا'}
          </h1>
        </div>

        {/* Actions: Print PDF (Icon only, wallet style) */}
        <div className="flex items-center gap-2 flex-wrap no-print">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExportingPdf || filteredOperations.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-50"
            title="طباعة كشف التشغيل"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الكشف</span>
          </button>
        </div>
      </div>

      {tableNotice && (
        <div className="p-3 bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-2 no-print">
          <span>{tableNotice}</span>
        </div>
      )}

      {/* Vehicle Selector Tabs & Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3 no-print">
        {/* Vehicles Quick Selector */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-700">
               السيارات :
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => setFilterVehicleId('all')}
              className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 border ${
                filterVehicleId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>جميع السيارات</span>
              <span className={`text-[11px] px-1.5 py-0.2 rounded font-mono ${filterVehicleId === 'all' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
                {operations.length}
              </span>
            </button>
            {(() => {
              const unassignedCount = operationCounts.unassigned;
              if (unassignedCount === 0 && !showUnassignedOnly) return null;
              return (
                <button
                  onClick={() => {
                    setShowUnassignedOnly((prev) => !prev);
                    setCurrentPage(1);
                  }}
                  title="تشغيلات محفوظة بدون سائق — حدد السائق قبل تسوية حسابه"
                  className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 border ${
                    showUnassignedOnly
                      ? 'bg-slate-900 text-white border-slate-300 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>غير معيّن</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.2 rounded font-mono ${
                      showUnassignedOnly ? 'bg-slate-900 text-white' : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    {unassignedCount}
                  </span>
                </button>
              );
            })()}
            {vehicles.map((v) => {
              const count = operationCounts.perVehicle.get(v.id) || 0;
              const isSelected = filterVehicleId === v.id;
              return (
                <button
                  key={v.id}
                  onClick={() => setFilterVehicleId(v.id)}
                  className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span>{v.name}</span>
                  <span className={`text-[11px] px-1.5 py-0.2 rounded font-mono ${isSelected ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Date Filter and Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Presets */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                className={`px-2.5 py-1 rounded-md font-bold text-2xs transition cursor-pointer ${
                  activeDatePreset === 'all' && !startDate && !endDate
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('current_month')}
                className={`px-2.5 py-1 rounded-md font-bold text-2xs transition cursor-pointer ${
                  activeDatePreset === 'current_month'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الشهر الحالي
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('current_week')}
                className={`px-2.5 py-1 rounded-md font-bold text-2xs transition cursor-pointer ${
                  activeDatePreset === 'current_week'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                الأسبوع الحالي
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('last_30_days')}
                className={`px-2.5 py-1 rounded-md font-bold text-2xs transition cursor-pointer ${
                  activeDatePreset === 'last_30_days'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                آخر 30 يوم
              </button>
            </div>

            <div className="h-4 w-px bg-slate-200 hidden sm:block mx-1" />

            <span className="text-slate-500 font-medium">من:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActiveDatePreset('all');
                setCurrentPage(1);
              }}
              className="px-2.5 py-1 border border-slate-200 rounded-md bg-slate-50 outline-none focus:border-slate-300 focus:bg-white text-xs font-mono"
            />
            <span className="text-slate-500 font-medium">إلى:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActiveDatePreset('all');
                setCurrentPage(1);
              }}
              className="px-2.5 py-1 border border-slate-200 rounded-md bg-slate-50 outline-none focus:border-slate-300 focus:bg-white text-xs font-mono"
            />
            {(startDate || endDate || searchTerm) && (
              <button
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setSearchTerm('');
                  setActiveDatePreset('all');
                  setCurrentPage(1);
                }}
                className="text-xs text-slate-600 font-bold hover:underline px-2 cursor-pointer"
              >
                إعادة الضبط
              </button>
            )}
          </div>

          <div className="w-full sm:w-64">
            <input
              type="text"
              placeholder="بحث بالسائق، السيارة، الوجهة..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-1 border border-slate-200 rounded-md bg-slate-50 text-xs outline-none focus:border-slate-300 focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Main Operations Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
          <div className="flex items-center gap-2">
            {/* <span className="font-bold text-slate-700">كشف تشغيل:</span> */}
            <span className="font-black text-slate-900">
              {currentVehicleObj ? currentVehicleObj.name : 'جميع السيارات'}
            </span>
            <span className="text-slate-400 font-mono text-[11px]">({filteredOperations.length} سطر)</span>
            <button
              onClick={handleStartInlineAdd}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white text-base font-bold leading-none transition cursor-pointer ml-1 shadow-2xs"
              title="تسجيل تشغيلة جديدة (اختصار: Enter)"
              aria-label="إضافة تشغيلة"
            >
              +
            </button>
            <span className="text-[11px] text-slate-500 font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200 hidden sm:inline-block shadow-2xs" title="اضغط Enter في أي وقت لإضافة تشغيلة بنفس بيانات السطر السابق">
              Enter ↵
            </span>
          </div>

            {!showPricing && (
              <button
                type="button"
                onClick={() => setShowPricing(true)}
                className="inline-flex items-center gap-2 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                title="تعديل أسعار السولار والدخان والزيوت"
              >
                <span className="text-slate-500 font-semibold">الأسعار:</span>
                <span className="font-mono text-slate-900">{fuelPricePerLiter} + {smokePricePerLiter} = {effectiveFuelPriceWithSmoke.toFixed(2)} ج.م/ل</span>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-slate-700">جركن {oilPriceLargeCan}/{oilPriceSmallCan}</span>
                <span className="text-slate-900 underline underline-offset-2">تعديل</span>
              </button>
            )}
          <div className="flex flex-wrap items-center gap-2">
            {showPricing && (<>
            {/* سعر لتر السولار */}
            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-xs shadow-2xs">
              <span className="font-semibold text-slate-600">لتر السولار:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number" min="0"
                  step="0.05"
                  value={fuelPricePerLiter || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    saveSystemPricing({ fuelPricePerLiter: val });
                  }}
                  className="w-16 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded text-center font-mono font-bold text-slate-900 outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
                <span className="text-slate-500 text-[11px] font-bold">ج.م</span>
              </div>
            </div>

            {/* دخان لكل لتر */}
            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-xs shadow-2xs">
              <span className="font-semibold text-slate-600">دخان:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number" min="0"
                  step="0.05"
                  value={smokePricePerLiter || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    saveSystemPricing({ smokePricePerLiter: val });
                  }}
                  className="w-14 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded text-center font-mono font-bold text-slate-900 outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
                <span className="text-slate-500 text-[11px] font-bold">ج.م/ل</span>
              </div>
            </div>

            {/* السعر بالدخان */}
            <div className="flex items-center gap-1.5 bg-slate-100 px-2 py-1 rounded-md border border-slate-200 text-xs">
              <span className="font-bold text-slate-700 text-[11px]">بالدخان:</span>
              <span className="font-mono font-black text-slate-900 text-xs">
                {effectiveFuelPriceWithSmoke.toFixed(2)}
              </span>
            </div>

            {/* سعر جركن الزيت الكبير */}
            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-xs shadow-2xs">
              <span className="font-semibold text-slate-600">جركن كبير:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number" min="0"
                  step="50"
                  value={oilPriceLargeCan || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    saveSystemPricing({ oilPriceLargeCan: val });
                  }}
                  className="w-16 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded text-center font-mono font-bold text-slate-900 outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
                <span className="text-slate-500 text-[11px] font-bold">ج.م</span>
              </div>
            </div>

            {/* سعر جركن الزيت الصغير */}
            <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-md border border-slate-200 text-xs shadow-2xs">
              <span className="font-semibold text-slate-600">جركن صغير:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number" min="0"
                  step="50"
                  value={oilPriceSmallCan || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value) || 0;
                    saveSystemPricing({ oilPriceSmallCan: val });
                  }}
                  className="w-16 px-1.5 py-0.5 bg-slate-50 border border-slate-300 rounded text-center font-mono font-bold text-slate-900 outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
                <span className="text-slate-500 text-[11px] font-bold">ج.م</span>
              </div>
            </div>
              <button
                type="button"
                onClick={() => setShowPricing(false)}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-100 text-xs font-bold text-slate-700 hover:bg-slate-200 transition cursor-pointer"
              >
                إخفاء
              </button>
            </>)}
          </div>
        </div>

        {/* Scrollable Container with Sticky Table Header */}
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-230px)] min-h-[420px] relative border-b border-slate-200">
          <table className="w-full text-right border-collapse text-xs relative">
            <thead className="sticky top-0 z-20 bg-slate-100 shadow-xs">
              <tr className="bg-slate-50 text-slate-500 font-bold border-b-2 border-slate-300 text-[11px]">
                <th className="sticky top-0 right-0 z-30 bg-slate-100 py-2.5 px-2.5 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">التاريخ</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">اسم السائق</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 border-b-2 border-slate-300 shadow-2xs">مكان الرحلة</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">اسم السيارة</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-center whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">السولار (لتر)</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-center whitespace-nowrap border-b-2 border-slate-300 shadow-2xs" title="الزيت بالجركن">الزيت (جركن)</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-slate-800 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">قبض السائق</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-slate-800 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">الكارتة</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-slate-900 bg-slate-200 font-black whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">إجمالي السائق</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-slate-900 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">سعر التشغيلة</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-slate-800 bg-slate-100/60 whitespace-nowrap border-b-2 border-slate-300 shadow-2xs">صافي التشغيلة</th>
                <th className="sticky top-0 z-20 bg-slate-100 py-2.5 px-2.5 text-center whitespace-nowrap no-print border-b-2 border-slate-300 shadow-2xs">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {/* INLINE ADD ROW (Direct input in the table as requested) */}
              {isInlineAdding && (
                <tr className="bg-slate-50 border-2 border-slate-300 shadow-2xs">
                  {/* Date Input */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <input
                      ref={inlineDateInputRef}
                      type="date"
                      value={inlineDate}
                      onChange={(e) => setInlineDate(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    />
                  </td>

                  {/* Driver Select */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <select
                      value={inlineDriverId}
                      onChange={(e) => setInlineDriverId(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs font-bold text-slate-900 focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    >
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                      <option value=""></option>
                    </select>
                  </td>

                  {/* Destination */}
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={inlineDescription}
                      onChange={(e) => setInlineDescription(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className={`w-full px-2 py-1 bg-white border rounded text-xs focus:ring-1 outline-none font-bold transition ${
                        !isUniversityTrip(inlineDescription)
                          ? 'text-slate-600 font-extrabold border-slate-200 bg-slate-50/70 focus:ring-rose-500'
                          : 'text-slate-900 border-slate-300 focus:ring-slate-900 focus:border-slate-900'
                      }`}
                    />
                  </td>

                  {/* Vehicle Select */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <select
                      value={inlineVehicleId}
                      onChange={(e) => handleInlineVehicleSelect(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs font-bold text-slate-800 focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                      <option value=""></option>
                    </select>
                  </td>

                  {/* Fuel Liters */}
                  <td className="py-2 px-2 whitespace-nowrap text-center">
                    <input
                      type="number" min="0"
                      step="0.5"
                      value={inlineFuelLiters}
                      onChange={(e) => setInlineFuelLiters(e.target.value === '' ? '' : Number(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono text-xs focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    />
                  </td>

                  {/* Oil */}
                  <td className="py-2 px-2 whitespace-nowrap text-center">
                    <div className="flex flex-col items-center gap-1">
                      <input
                        type="text"
                        placeholder="جركن"
                        value={inlineOilLiters}
                        onChange={(e) => setInlineOilLiters(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveInlineAdd();
                          }
                        }}
                        className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center text-xs font-bold text-slate-900 focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                      />
                      {inlineOilLiters.trim() !== '' && (
                        <select
                          value={inlineOilSize}
                          onChange={(e) => setInlineOilSize(e.target.value as 'large' | 'small')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveInlineAdd();
                            }
                          }}
                          className="text-[11px] py-0.5 px-1 bg-slate-100 border border-slate-300 rounded text-slate-800 font-bold focus:ring-1 focus:ring-slate-900 outline-none cursor-pointer"
                          title="حجم جركن الزيت"
                        >
                          <option value="large">كبير</option>
                          <option value="small">صغير</option>
                        </select>
                      )}
                    </div>
                  </td>

                  {/* Driver Pay */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <input
                      type="number" min="0"
                      value={inlineDriverAmount}
                      onChange={(e) => setInlineDriverAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-18 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono font-bold text-slate-800 text-xs focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    />
                  </td>

                  {/* Toll */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <input
                      type="number" min="0"
                      value={inlineTollAmount}
                      onChange={(e) => setInlineTollAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono text-xs focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    />
                  </td>

                  {/* Auto calculated Driver Total */}
                  <td className="py-2 px-2 whitespace-nowrap bg-slate-50 font-mono font-bold text-slate-950 text-center">
                    {(Number(inlineDriverAmount) || 0) + (Number(inlineTollAmount) || 0) > 0
                      ? formatCurrency((Number(inlineDriverAmount) || 0) + (Number(inlineTollAmount) || 0))
                      : ''}
                  </td>

                  {/* Operation Amount */}
                  <td className="py-2 px-2 whitespace-nowrap">
                    <input
                      type="number" min="0"
                      value={inlineOperationAmount}
                      onChange={(e) => setInlineOperationAmount(e.target.value === '' ? '' : Number(e.target.value))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineAdd();
                        }
                      }}
                      className="w-22 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono font-bold text-slate-900 text-xs focus:ring-1 focus:ring-slate-900 focus:border-slate-900 outline-none"
                    />
                  </td>

                  {/* Auto calculated Net */}
                  <td className="py-2 px-2 whitespace-nowrap bg-slate-50 font-mono font-bold text-slate-800 text-center">
                    {inlineOperationAmount !== '' && Number(inlineOperationAmount) > 0
                      ? formatCurrency(
                          Number(inlineOperationAmount) - ((Number(inlineDriverAmount) || 0) + (Number(inlineTollAmount) || 0))
                        )
                      : '—'}
                  </td>

                  {/* Inline Action Buttons */}
                  <td className="py-2 px-2 whitespace-nowrap text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleSaveInlineAdd}
                        className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-bold cursor-pointer transition shadow-2xs"
                        title="حفظ السطر في الجدول (Enter)"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsInlineAdding(false)}
                        className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-bold cursor-pointer transition"
                        title="إلغاء السطر (Esc)"
                      >
                        إلغاء
                      </button>
                    </div>
                  </td>
                </tr>
              )}

              {paginatedOperations.length === 0 && !isInlineAdding ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-400 text-xs">
                   لا توجد تشغيلات مطابقة للبحث أو الفترة المحددة
                  </td>
                </tr>
              ) : (
                paginatedOperations.map((op, idx) => {
                  const vehicle = op.vehicle_id ? vehiclesById.get(op.vehicle_id) : undefined;
                  const driver = op.driver_id ? driversById.get(op.driver_id) : undefined;
                  const isEditing = editingOpId === op.id;
                  // Show weekly settlement ONLY when Thursday is recorded (after the last row of that Thursday)
                  const currentWeekThu = getWeekThursdayDate(op.date);
                  const nextOp = paginatedOperations[idx + 1];
                  const showWeeklySettlement = isDateThursday(op.date) && (!nextOp || nextOp.date !== op.date);

                  let weekOpsSummary: {
                    fuel: number;
                    oil: number;
                    driverPay: number;
                    toll: number;
                    driverTotal: number;
                    opAmount: number;
                    netAmount: number;
                    startDate: string;
                  } | null = null;

                  if (showWeeklySettlement) {
                    const weekStartDate = getWeekSaturdayDate(currentWeekThu);
                    const weekOperations = filteredOperations.filter((o) => {
                      const inDateRange = o.date >= weekStartDate && o.date <= currentWeekThu;
                      if (!inDateRange) return false;
                      if (filterVehicleId !== 'all') return true;
                      return op.vehicle_id ? o.vehicle_id === op.vehicle_id : true;
                    });

                    const fuel = weekOperations.reduce((s, o) => s + (Number(o.fuel_liters) || 0), 0);
                    const oil = weekOperations.reduce((s, o) => s + parseOilJerricans(o.oil_liters), 0);
                    const driverPay = weekOperations.reduce((s, o) => s + (Number(o.driver_amount) || 0), 0);
                    const toll = weekOperations.reduce((s, o) => s + (Number(o.toll_amount) || 0), 0);
                    const driverTotal = driverPay + toll;
                    const opAmount = weekOperations.reduce((s, o) => s + (Number(o.operation_amount) || 0), 0);
                    const netAmount = weekOperations.reduce((s, o) => {
                      if (!o.operation_amount || Number(o.operation_amount) <= 0) return s;
                      return s + (Number(o.operation_amount) - ((Number(o.driver_amount) || 0) + (Number(o.toll_amount) || 0)));
                    }, 0);

                    weekOpsSummary = {
                      fuel,
                      oil,
                      driverPay,
                      toll,
                      driverTotal,
                      opAmount,
                      netAmount,
                      startDate: weekStartDate,
                    };
                  }

                  const hasOp = op.operation_amount !== undefined && op.operation_amount !== null && Number(op.operation_amount) > 0;
                  const opNet = hasOp
                    ? ((Number(op.operation_amount) || 0) - ((Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0)))
                    : null;
                  const isNegativeNet = hasOp && (opNet !== null && opNet < 0);
                  const isMaintRow = isMaintenanceText(op.description);
                  const maintStrikeStyle = isMaintRow
                    ? {
                        backgroundImage:
                          'linear-gradient(to bottom, transparent calc(50% - 0.5px), rgba(239, 68, 68, 0.55) calc(50% - 0.5px), rgba(239, 68, 68, 0.55) calc(50% + 0.5px), transparent calc(50% + 0.5px))',
                      }
                    : undefined;

                  return (
                    <tbody key={op.id} className="contents">
                      {isEditing ? (
                        /* INLINE EDIT ROW */
                        <tr className="bg-slate-50/70 border-2 border-slate-300">
                          {/* Date */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-slate-300 outline-none"
                            />
                          </td>

                          {/* Driver */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <select
                              value={editDriverId}
                              onChange={(e) => setEditDriverId(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs font-bold text-slate-900 focus:ring-1 focus:ring-slate-300 outline-none"
                            >
                              {drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name}
                                </option>
                              ))}
                              <option value=""></option>
                            </select>
                          </td>

                          {/* Destination */}
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className={`w-full px-2 py-1 bg-white border rounded text-xs focus:ring-1 outline-none font-bold transition ${
                                !isUniversityTrip(editDescription)
                                  ? 'text-slate-600 font-extrabold border-slate-200 bg-slate-50/70 focus:ring-rose-500'
                                  : 'text-slate-900 border-slate-300 focus:ring-slate-300'
                              }`}
                            />
                          </td>

                          {/* Vehicle */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <select
                              value={editVehicleId}
                              onChange={(e) => handleEditVehicleSelect(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-xs font-bold text-slate-800 focus:ring-1 focus:ring-slate-300 outline-none"
                            >
                              {vehicles.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                              <option value=""></option>
                            </select>
                          </td>

                          {/* Fuel */}
                          <td className="py-2 px-2 whitespace-nowrap text-center">
                            <input
                              type="number" min="0"
                              step="0.5"
                              value={editFuelLiters}
                              onChange={(e) => setEditFuelLiters(e.target.value === '' ? '' : Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono text-xs focus:ring-1 focus:ring-slate-300 outline-none"
                            />
                          </td>

                          {/* Oil */}
                          <td className="py-2 px-2 whitespace-nowrap text-center">
                            <div className="flex flex-col items-center gap-1">
                              <input
                                type="text"
                                placeholder="جركن"
                                value={editOilLiters}
                                onChange={(e) => setEditOilLiters(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveInlineEdit(op.id);
                                  }
                                }}
                                className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center text-xs font-bold focus:ring-1 focus:ring-slate-300 outline-none"
                              />
                              {editOilLiters.trim() !== '' && (
                                <select
                                  value={editOilSize}
                                  onChange={(e) => setEditOilSize(e.target.value as 'large' | 'small')}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveInlineEdit(op.id);
                                    }
                                  }}
                                  className="text-[11px] py-0.5 px-1 bg-slate-100 border border-slate-300 rounded text-slate-800 font-bold focus:ring-1 focus:ring-slate-900 outline-none cursor-pointer"
                                  title="حجم جركن الزيت"
                                >
                                  <option value="large">كبير</option>
                                  <option value="small">صغير</option>
                                </select>
                              )}
                            </div>
                          </td>

                          {/* Driver Pay */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <input
                              type="number" min="0"
                              value={editDriverAmount}
                              onChange={(e) => setEditDriverAmount(e.target.value === '' ? '' : Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-18 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono font-bold text-slate-700 text-xs focus:ring-1 focus:ring-slate-300 outline-none"
                            />
                          </td>

                          {/* Toll */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <input
                              type="number" min="0"
                              value={editTollAmount}
                              onChange={(e) => setEditTollAmount(e.target.value === '' ? '' : Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono text-xs focus:ring-1 focus:ring-slate-300 outline-none"
                            />
                          </td>

                          {/* Auto Driver Total */}
                          <td className="py-2 px-2 whitespace-nowrap bg-slate-50 font-mono font-bold text-slate-950 text-center">
                            {(Number(editDriverAmount) || 0) + (Number(editTollAmount) || 0) > 0
                              ? formatCurrency((Number(editDriverAmount) || 0) + (Number(editTollAmount) || 0))
                              : ''}
                          </td>

                          {/* Operation Amount */}
                          <td className="py-2 px-2 whitespace-nowrap">
                            <input
                              type="number" min="0"
                              value={editOperationAmount}
                              onChange={(e) => setEditOperationAmount(e.target.value === '' ? '' : Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineEdit(op.id);
                                }
                              }}
                              className="w-22 px-1.5 py-1 bg-white border border-slate-300 rounded text-center font-mono font-bold text-slate-900 text-xs focus:ring-1 focus:ring-slate-300 outline-none"
                            />
                          </td>

                          {/* Auto Net */}
                          <td className="py-2 px-2 whitespace-nowrap bg-slate-50 font-mono font-bold text-slate-800 text-center">
                            {editOperationAmount !== '' && Number(editOperationAmount) > 0
                              ? formatCurrency(
                                  Number(editOperationAmount) - ((Number(editDriverAmount) || 0) + (Number(editTollAmount) || 0))
                                )
                              : '—'}
                          </td>

                          {/* Actions */}
                          <td className="py-2 px-2 whitespace-nowrap text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveInlineEdit(op.id)}
                                className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-bold cursor-pointer transition shadow-2xs"
                                title="حفظ التعديل"
                              >
                                حفظ
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingOpId(null)}
                                className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-bold cursor-pointer transition"
                                title="إلغاء"
                              >
                                إلغاء
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        /* NORMAL DISPLAY ROW */
                        <tr
                          className={
                            isMaintRow
                              ? 'bg-slate-50/25 hover:bg-slate-50/45 transition'
                              : 'hover:bg-slate-50/80 transition'
                          }
                        >
                          {/* Date + Day */}
                          <td
                            className="py-2.5 px-2.5 text-slate-700 font-mono whitespace-nowrap sticky right-0 z-10 bg-white"
                            style={maintStrikeStyle}
                          >
                            <div className="flex flex-col">
                              <span className="font-bold">{formatArabicDate(op.date)}</span>
                              <span className="text-[11px] text-slate-400 font-sans">
                                {getArabicDayName(op.date)}
                              </span>
                            </div>
                          </td>

                          {/* Driver Name */}
                          <td
                            className="py-2.5 px-2.5 font-bold text-slate-900 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {driver?.name ? (
                              <span>{driver.name}</span>
                            ) : (
                              <span
                                className="inline-flex items-center rounded-md bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 text-[11px] font-bold"
                                title="التشغيلة محفوظة بدون سائق — لا تدخل في حساب أي سائق حتى تحدد السائق"
                              >
                                غير معيّن
                              </span>
                            )}
                          </td>

                          {/* Destination / Description */}
                          <td className="py-2.5 px-2.5 font-medium" style={maintStrikeStyle}>
                            {(() => {
                              const descText = op.description?.trim() || (op.operation_type === 'university' ? 'الجامعة' : 'رحلة خاصة');
                              const isUniv = isUniversityTrip(descText);
                              if (isMaintRow) {
                                return (
                                  <span className="text-slate-600 font-bold">
                                    {descText}
                                  </span>
                                );
                              }
                              if (!isUniv) {
                                return (
                                  <span className="text-slate-600 font-bold">
                                    {descText}
                                  </span>
                                );
                              }
                              return (
                                <span className="text-slate-800 font-bold">
                                  {descText}
                                </span>
                              );
                            })()}
                          </td>

                          {/* Vehicle Name */}
                          <td
                            className="py-2.5 px-2.5 font-bold text-slate-700 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {vehicle ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs">
                                {vehicle.name}
                              </span>
                            ) : ''}
                          </td>

                          {/* Fuel (Solar) */}
                          <td
                            className="py-2.5 px-2.5 text-center font-mono whitespace-nowrap bg-slate-50/30"
                            style={maintStrikeStyle}
                          >
                            {op.fuel_liters !== undefined && op.fuel_liters !== null && Number(op.fuel_liters) > 0 ? (
                              <span className="font-bold text-slate-700">
                                {op.fuel_liters} لتر
                              </span>
                            ) : isMaintRow ? (
                              ''
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>

                          {/* Oil */}
                          <td
                            className="py-2.5 px-2.5 text-center text-slate-600 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {(() => {
                              const j = parseOilJerricans(op.oil_liters);
                              const isSmall = op.oil_size === 'small' || String(op.oil_liters || '').includes('صغير');
                              if (j > 0) {
                                return (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border bg-slate-100 text-slate-800 border-slate-200">
                                    <span>{j}</span>
                                    <span className="text-[11px] font-semibold">{isSmall ? 'جركن صغير' : 'جركن'}</span>
                                  </span>
                                );
                              }
                              if (op.oil_liters && String(op.oil_liters).trim()) {
                                return (
                                  <span className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-bold text-slate-700">
                                    {op.oil_liters}
                                  </span>
                                );
                              }
                              return isMaintRow ? '' : <span className="text-slate-300">-</span>;
                            })()}
                          </td>

                          {/* Driver Pay */}
                          <td
                            className="py-2.5 px-2.5 font-mono font-bold text-slate-900 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {Number(op.driver_amount) > 0 ? formatCurrency(op.driver_amount) : ''}
                          </td>

                          {/* Toll */}
                          <td
                            className="py-2.5 px-2.5 font-mono text-slate-700 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {Number(op.toll_amount) > 0 ? formatCurrency(op.toll_amount) : ''}
                          </td>

                          {/* Driver Total (Pay + Toll) */}
                          <td
                            className="py-2.5 px-2.5 font-mono font-black text-slate-800 bg-slate-50/50 whitespace-nowrap"
                            style={maintStrikeStyle}
                          >
                            {(Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0) > 0
                              ? formatCurrency((Number(op.driver_amount) || 0) + (Number(op.toll_amount) || 0))
                              : ''}
                          </td>

                          {/* Operation Amount */}
                          <td
                            className="py-2.5 px-2.5 font-mono font-black text-slate-900 whitespace-nowrap bg-slate-50/20"
                            style={maintStrikeStyle}
                          >
                            {hasOp ? (
                              formatCurrency(op.operation_amount)
                            ) : isMaintRow ? (
                              ''
                            ) : (
                              <span className="text-slate-400 font-normal">—</span>
                            )}
                          </td>

                          {/* Net Operation */}
                          <td
                            className={`py-2.5 px-2.5 font-mono font-black whitespace-nowrap bg-slate-50/20 ${
                              !hasOp ? 'text-slate-400 font-normal' : isNegativeNet ? 'text-slate-600' : 'text-slate-800'
                            }`}
                            style={maintStrikeStyle}
                          >
                            {hasOp && opNet !== null ? (
                              formatCurrency(opNet)
                            ) : isMaintRow ? (
                              ''
                            ) : (
                              <span className="text-slate-400 font-normal">—</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-2.5 px-2.5 text-center whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => handleStartInlineEdit(op)}
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-700 hover:bg-slate-50 rounded transition cursor-pointer"
                                title="تعديل مباشر في السطر"
                              >
                                تعديل
                              </button>
                              <button
                                onClick={() => handleDeleteClick(op.id)}
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                                title="حذف"
                              >
                                حذف
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Weekly Settlement Summary Row (سطر التصفية الأسبوعية) */}
                      {showWeeklySettlement && weekOpsSummary && (
                        <tr className="bg-slate-50/90 font-bold border-y-2 border-slate-300 text-slate-900 text-xs shadow-2xs">
                          {/* Title / Description: colSpan={4} */}
                          <td colSpan={4} className="py-2.5 px-3 whitespace-nowrap bg-slate-100/70 border-r-4 border-slate-300">
                            <div className="flex items-center gap-2">
                              <span className="inline-block px-1.5 py-0.5 bg-slate-900 text-white text-[11px] font-black rounded">
                                تصفية أسبوعية
                              </span>
                              <span className="font-extrabold text-slate-900">
                                تصفية الأسبوع ({formatArabicDate(weekOpsSummary.startDate)} إلى {formatArabicDate(currentWeekThu)})
                              </span>
                            </div>
                          </td>

                          {/* السولار */}
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900 bg-slate-50">
                            {weekOpsSummary.fuel > 0 ? `${weekOpsSummary.fuel} لتر` : '—'}
                          </td>

                          {/* الزيت */}
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900 bg-slate-50">
                            {weekOpsSummary.oil > 0 ? `${weekOpsSummary.oil} جركن` : '—'}
                          </td>

                          {/* قبض السائق */}
                          <td className="py-2.5 px-2 font-mono font-bold text-slate-900 bg-slate-50">
                            {weekOpsSummary.driverPay > 0 ? formatCurrency(weekOpsSummary.driverPay) : '—'}
                          </td>

                          {/* الكارتة */}
                          <td className="py-2.5 px-2 font-mono font-bold text-slate-700 bg-slate-50">
                            {weekOpsSummary.toll > 0 ? formatCurrency(weekOpsSummary.toll) : '—'}
                          </td>

                          {/* إجمالي السائق */}
                          <td className="py-2.5 px-2 font-mono font-black text-slate-800 bg-slate-100/70">
                            {formatCurrency(weekOpsSummary.driverTotal)}
                          </td>

                          {/* سعر التشغيلة */}
                          <td className="py-2.5 px-2 font-mono font-black text-slate-900 bg-slate-100/60">
                            {weekOpsSummary.opAmount > 0 ? formatCurrency(weekOpsSummary.opAmount) : '—'}
                          </td>

                          {/* صافي التشغيلة */}
                          <td className={`py-2.5 px-2 font-mono font-black bg-slate-100/70 ${weekOpsSummary.netAmount < 0 ? 'text-slate-600' : 'text-slate-800'}`}>
                            {formatCurrency(weekOpsSummary.netAmount)}
                          </td>

                          {/* الإجراءات */}
                          <td className="py-2.5 px-2 text-center no-print bg-slate-50"></td>
                        </tr>
                      )}
                    </tbody>
                  );
                })
              )}
              {pageSize === 'all' && filteredOperations.length > allRowsLimit && (
                <tr className="no-print">
                  <td colSpan={12} className="py-3 text-center">
                    <button
                      onClick={() => setAllRowsLimit((n) => n + 200)}
                      className="px-4 py-1.5 rounded-md bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer"
                    >
                      عرض 200 تشغيلة أخرى (متبقي {filteredOperations.length - allRowsLimit})
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
            {filteredOperations.length > 0 && (
              <tfoot className="sticky bottom-0 z-20 shadow-xs bg-slate-100">
                <tr className="bg-slate-100 font-black border-t-2 border-slate-300 text-slate-900 text-xs sm:text-sm">
                  <td colSpan={4} className="py-3 px-3">
                    الإجمالي 
                  </td>
                  <td className="py-3 px-3 text-center font-mono whitespace-nowrap bg-slate-200/70">
                    <div className="font-black text-slate-900">{totalFuelLiters} لتر</div>
                    {totalFuelLiters > 0 && (
                      <div className="text-[11px] text-slate-800 font-bold" title={`بسعر ${effectiveFuelPriceWithSmoke.toFixed(2)} ج.م شامل الدخان`}>
                        ({formatCurrency(totalSolarCost)})
                        {smokePricePerLiter > 0 && (
                          <span className="block text-[11px] text-slate-600 font-medium">
                           دخان {smokePricePerLiter} ج.م/ل
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-center font-mono whitespace-nowrap bg-slate-200/50">
                    <div className="font-black text-slate-900 inline-flex items-center justify-center gap-1">
                      <span>{totalOilJerricans > 0 ? totalOilJerricans : 0}</span>
                      <span className="text-xs font-bold text-slate-700">جركن</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-black text-slate-700">
                    {formatCurrency(totalDriverAmount)}
                  </td>
                  <td className="py-3 px-3 font-mono font-black text-slate-800">
                    {formatCurrency(totalTollAmount)}
                  </td>
                  <td className="py-3 px-3 font-mono font-black text-slate-800 bg-slate-100/60">
                    {formatCurrency(totalAllDriverWithTolls)}
                  </td>
                  <td className="py-3 px-3 font-mono font-black text-slate-900 bg-slate-100/40">
                    {formatCurrency(totalOperationAmount)}
                  </td>
                  <td className={`py-3 px-3 font-mono font-black bg-slate-100/40 ${totalNetAmount < 0 ? 'text-slate-600' : 'text-slate-800'}`}>
                    {formatCurrency(totalNetAmount)}
                  </td>
                  <td className="py-3 px-3 no-print"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination Toolbar */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs select-none no-print">
          <div className="flex items-center gap-1.5 text-slate-600">
            <span>عرض</span>
            <span className="font-bold text-slate-900 font-mono">
              {filteredOperations.length === 0 ? 0 : startIndex + 1} - {endIndex}
            </span>
            <span>من إجمالي</span>
            <span className="font-bold text-slate-900 font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
              {filteredOperations.length}
            </span>
            <span>تشغيلة</span>
            {pageSize !== 'all' && totalPages > 1 && (
              <span className="text-slate-400 mr-2 text-[11px]">
                (صفحة {currentPage} من {totalPages})
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Page Size Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">عدد الصفوف:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(e.target.value as any);
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded bg-white border border-slate-300 font-bold text-slate-800 outline-none cursor-pointer focus:border-slate-800 text-xs"
              >
                <option value="25">25 صف</option>
                <option value="50">50 صف</option>
                <option value="100">100 صف</option>
                <option value="all">عرض الكل (بدون صفحات)</option>
              </select>
            </div>

            {/* Navigation Buttons */}
            {pageSize !== 'all' && totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage <= 1}
                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-700 transition cursor-pointer shadow-2xs text-xs"
                  title="الصفحة الأولى"
                >
                  «
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-700 transition cursor-pointer shadow-2xs text-xs"
                >
                  السابق
                </button>
                <span className="px-2 text-slate-700 font-mono font-bold text-xs">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-700 transition cursor-pointer shadow-2xs text-xs"
                >
                  التالي
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage >= totalPages}
                  className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-slate-700 transition cursor-pointer shadow-2xs text-xs"
                  title="الصفحة الأخيرة"
                >
                  »
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: Add Vehicle */}
      {isAddingVehicle && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">إضافة سيارة جديدة للأسطول</h2>
              <button
                onClick={() => setIsAddingVehicle(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateVehicle} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم السيارة أو الكود</label>
                <input
                  type="text"
                  required
                  value={newVehicleName}
                  onChange={(e) => setNewVehicleName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-slate-50 focus:bg-white focus:border-slate-200 outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">رقم السيارة </label>
                <input
                  type="text"
                  required
                  value={newVehiclePlate}
                  onChange={(e) => setNewVehiclePlate(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-slate-50 focus:bg-white focus:border-slate-200 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">السائق الأساسي للسيارة</label>
                <select
                  value={newVehicleDriverId}
                  onChange={(e) => setNewVehicleDriverId(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-slate-50 focus:bg-white focus:border-slate-200 outline-none"
                >
                  <option value="">-- اختر السائق الأساسي للسيارة --</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddingVehicle(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-xs"
                >
                  حفظ السيارة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(opToDelete)}
        title="حذف مشوار تشغيل"
        message="هل أنت متأكد من حذف هذا المشوار؟."
        isDeleting={isDeletingOp}
        onConfirm={handleConfirmDeleteOp}
        onCancel={() => setOpToDelete(null)}
      />
    </div>
  );
}