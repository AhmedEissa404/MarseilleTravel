import { usePager } from '../services/usePager';
import Pager from './Pager';
import { notifyInfo } from '../services/notify';
import { confirmDialog } from '../services/dialog';
import { useState, useEffect, useMemo, useRef } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  StudentRegistration,
  DispatchLine,
  StudentDispatchSettings,
  BusTripAssignment,
} from '../types/studentDispatch';
import { Driver, Vehicle } from '../types';
import {
  addStudentSubscription,
  deleteStudentSubscription,
  getStudentSubscriptions,
  getDrivers,
  getVehicles,
  updateStudentSubscription,
} from '../services/database';
import {
  getDispatchSettings,
  saveDispatchSettings,
  clearStoredDispatchData,
  getStoredBusTrips,
  saveStoredBusTrips,
  fetchGoogleSheetRegistrations,
  parseUploadedFile,
  cleanPhoneNumber,
  normalizeText,
  parseMoney,
  registrationToSubscription,
  subscriptionRemaining,
  subscriptionStatus,
  SUBSCRIPTION_STATUS_LABEL,
  summarizeByCollector,
  subscriptionToRegistration,
  buildRemainingReport,
} from '../services/studentDispatchService';
import type { CollectorSummary, RemainingRow } from '../services/studentDispatchService';
import { printDriverSheets, PrintableBusSheet } from '../utils/printDriverSheet';
import { getHishamStatementExpenses } from '../services/statementData';
import type { DuplicateExpense, ExpenseBreakdownItem, FuelStationAccount } from '../services/statementData';
import { emptyFuelStationAccount } from '../services/statementData';
import { buildHishamStatementNumbers, dmy, moneyText as statementMoney } from '../services/hishamStatement';
import { printHishamStatement } from '../utils/printHishamStatement';
import type { HishamStatementInput } from '../services/hishamStatement';
import { formatDateArabic, getTodayString } from '../utils/arabic';
import * as XLSX from 'xlsx';
import { sanitizeSpreadsheetRecords } from '../utils/fileGuards';
import { arabicUserError } from '../services/notify';

/** One form for adding and for editing: same fields either way. */
interface StudentForm {
  name: string;
  number: string;
  phone: string;
  station: string;
  slot: string;
  uni: string;
  line: 'line-mit-ghamr' | 'line-mit-elamel';
  type: string;
  price: string;
  paid: string;
  method: string;
  receiver: string;
  card: boolean;
  date: string;
  notes: string;
}

function emptyStudentForm(): StudentForm {
  return {
    name: '',
    number: '',
    phone: '',
    station: '',
    slot: '06:30 ص',
    uni: '',
    line: 'line-mit-ghamr',
    type: 'جامعي',
    price: '',
    paid: '',
    method: '',
    receiver: '',
    card: false,
    date: toLocalDateString(new Date()),
    notes: '',
  };
}

function moneyText(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export default function StudentDispatchView() {
  const getTomorrowString = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateString(d);
  };

  const [selectedDate, setSelectedDate] = useState<string>(getTomorrowString());
  const [selectedLineId, setSelectedLineId] = useState<'line-mit-ghamr' | 'line-mit-elamel'>('line-mit-ghamr');
  const [selectedSlot, setSelectedSlot] = useState<string>('06:30 ص');
  const [activeMainTab, setActiveMainTab] = useState<
    'dispatch' | 'all_students' | 'sheet_connect' | 'statement' | 'remaining'
  >('dispatch');

  // Core Data
  const [settings, setSettings] = useState<StudentDispatchSettings>(() => getDispatchSettings());
  // Filled from the ledger in Supabase by loadLedger below.
  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  const [busTrips, setBusTrips] = useState<BusTripAssignment[]>(() =>
    getStoredBusTrips(getTomorrowString())
  );
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);

  // Sync state
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Modal: Assign / Move Students on a Bus
  const [assignModalBus, setAssignModalBus] = useState<BusTripAssignment | null>(null);

  // Modal: add a student, or edit one
  const [isAddStudentOpen, setIsAddStudentOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState<StudentForm>(() => emptyStudentForm());

  // The ledger. Money lives in Supabase, never on this device, so a failed
  // read or write is shown as it is instead of being hidden behind a local copy.
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Hisham's statement: the period he picks, read from the ledger and from the
  // app's own driver expenses, then printed with the page built off his PDF.
  const [statementFrom, setStatementFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toLocalDateString(d);
  });
  const [statementTo, setStatementTo] = useState<string>(() => toLocalDateString(new Date()));
  const [statementInput, setStatementInput] = useState<HishamStatementInput | null>(null);
  const [expenseBreakdown, setExpenseBreakdown] = useState<ExpenseBreakdownItem[]>([]);
  const [statementDuplicates, setStatementDuplicates] = useState<DuplicateExpense[]>([]);
  const [statementFuelStation, setStatementFuelStation] = useState<FuelStationAccount>(emptyFuelStationAccount());
  const [remainingAsOf, setRemainingAsOf] = useState<string>(getTodayString());
  const [remainingCollector, setRemainingCollector] = useState<string>('');
  const [remainingRows, setRemainingRows] = useState<RemainingRow[]>([]);
  const [remainingAllRows, setRemainingAllRows] = useState<RemainingRow[]>([]);
  const [remainingCollectors, setRemainingCollectors] = useState<CollectorSummary[]>([]);
  const [remainingTotals, setRemainingTotals] = useState({ count: 0, price: 0, paid: 0, remaining: 0 });
  const [remainingError, setRemainingError] = useState<string>('');
  const [isRemainingLoading, setIsRemainingLoading] = useState<boolean>(false);
  const [remainingLoaded, setRemainingLoaded] = useState<boolean>(false);
  // The البواقي list can be long too, so it draws a page and grows on request.
  const [remainingRowLimit, setRemainingRowLimit] = useState<number>(200);

  /** Reads what is still owed up to the chosen day, from the subscriptions themselves. */
  const loadRemaining = async (asOf: string, collector: string) => {
    setIsRemainingLoading(true);
    setRemainingError('');
    try {
      const subs = await getStudentSubscriptions({ to: asOf });
      const registrations = subs.map((row) => subscriptionToRegistration(row, settings));
      const all = buildRemainingReport(registrations, asOf, '');
      const shown = collector ? buildRemainingReport(registrations, asOf, collector) : all;
      setRemainingAllRows(all.rows);
      setRemainingRows(shown.rows);
      setRemainingCollectors(all.collectors);
      setRemainingTotals(shown.totals);
      setRemainingRowLimit(200);
      setRemainingLoaded(true);
    } catch (err: any) {
      setRemainingRows([]);
      setRemainingAllRows([]);
      setRemainingCollectors([]);
      setRemainingTotals({ count: 0, price: 0, paid: 0, remaining: 0 });
      setRemainingLoaded(false);
      setRemainingError(arabicUserError(err, 'مش قادر أقرا البواقي. حاول تاني.'));
    } finally {
      setIsRemainingLoading(false);
    }
  };

  /** One file, either for everyone or for the collector picked above. */
  const exportRemaining = (scope: 'all' | 'collector') => {
    const source = scope === 'all' ? remainingAllRows : remainingRows;
    if (source.length === 0) {
      setRemainingError('مفيش بواقي تتصدّر للاختيار ده.');
      return;
    }
    const sheetRows = source.map((row, index) => ({
      'م': index + 1,
      'الطالب': row.name,
      'رقم الطالب': row.number,
      'الموبايل': row.phone,
      'البلد': row.town,
      'الجامعة': row.university,
      'تاريخ الاشتراك': row.date,
      'الاشتراك': row.price,
      'المدفوع': row.paid,
      'الباقي': row.remaining,
      'المحصّل': row.collectedBy,
    }));
    const total = source.reduce((sum, row) => sum + row.remaining, 0);
    sheetRows.push({
      'م': '' as any,
      'الطالب': 'الإجمالي',
      'رقم الطالب': '',
      'الموبايل': '',
      'البلد': '',
      'الجامعة': '',
      'تاريخ الاشتراك': '',
      'الاشتراك': source.reduce((sum, row) => sum + row.price, 0),
      'المدفوع': source.reduce((sum, row) => sum + row.paid, 0),
      'الباقي': Math.round(total * 100) / 100,
      'المحصّل': '',
    });
    const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRecords(sheetRows));
    const wb = XLSX.utils.book_new();
    const sheetName = scope === 'all' ? 'بواقي كل الطلبة' : `بواقي ${remainingCollector || 'محصّل'}`.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const suffix = scope === 'all' ? 'كل_الطلبة' : (remainingCollector || 'محصل').replace(/\s+/g, '_');
    XLSX.writeFile(wb, `بواقي_${suffix}_${remainingAsOf}.xlsx`);
  };
  const [statementError, setStatementError] = useState<string | null>(null);
  const [isBuildingStatement, setIsBuildingStatement] = useState<boolean>(false);
  const [isLedgerLoading, setIsLedgerLoading] = useState<boolean>(false);

  const setField = <K extends keyof StudentForm>(key: K, value: StudentForm[K]) =>
    setStudentForm((prev) => ({ ...prev, [key]: value }));

  // The three numbers at the top of the ledger, computed from the rows on screen.
  const ledgerTotals = useMemo(() => {
    let price = 0;
    let paid = 0;
    let remaining = 0;
    let owing = 0;
    for (const row of registrations) {
      price += Number(row.price) || 0;
      paid += Number(row.paid) || 0;
      const left = row.remaining ?? subscriptionRemaining(row.price, row.paid);
      remaining += left;
      if (left > 0) owing += 1;
    }
    return {
      price: Math.round(price * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      remaining: Math.round(remaining * 100) / 100,
      owing,
    };
  }, [registrations]);

  // One line per collector, like the header strip on each of his sheets.
  const collectorRows = useMemo(() => summarizeByCollector(registrations), [registrations]);

  // Search in all students tab
  const [searchTerm, setSearchTerm] = useState<string>('');
  // A page at a time: his ledger is over a thousand rows and drawing them all at
  // once is what made the screen hang.
  const [ledgerRowLimit, setLedgerRowLimit] = useState<number>(200);

  // Load Drivers and Vehicles from local/remote store
  useEffect(() => {
    const loadFleet = async () => {
      try {
        const [dList, vList] = await Promise.all([getDrivers(), getVehicles()]);
        setDrivers(dList);
        setVehicles(vList);
      } catch (e) {
        console.error('Error loading drivers/vehicles:', e);
      }
    };
    loadFleet();
  }, []);

  // The students come from the ledger in Supabase.
  const loadLedger = async () => {
    setIsLedgerLoading(true);
    try {
      const rows = await getStudentSubscriptions();
      setRegistrations(rows.map((row) => subscriptionToRegistration(row, settings)));
      setLedgerError(null);
    } catch (err: any) {
      setRegistrations([]);
      setLedgerError(arabicUserError(err, 'مش قادر أفتح كشف الاشتراكات. حاول تاني.'));
    } finally {
      setIsLedgerLoading(false);
    }
  };

  useEffect(() => {
    loadLedger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The buses are a day's work, not money: those stay on this device.
  useEffect(() => {
    setBusTrips(getStoredBusTrips(selectedDate));
    setSyncNotice(null);
  }, [selectedDate]);

  // Current selected line config
  const currentLine = useMemo(() => {
    return settings.lines.find((l) => l.id === selectedLineId) || settings.lines[0];
  }, [settings.lines, selectedLineId]);

  // Students on the current line and selected time slot
  const currentSlotStudents = useMemo(() => {
    return registrations.filter(
      (s) => s.lineId === selectedLineId && s.timeSlot === selectedSlot
    );
  }, [registrations, selectedLineId, selectedSlot]);

  // University breakdown for current slot
  const universityBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    currentSlotStudents.forEach((s) => {
      const u = s.university || 'غير محدد';
      map.set(u, (map.get(u) || 0) + 1);
    });
    return Array.from(map.entries()).map(([uni, count]) => ({ uni, count }));
  }, [currentSlotStudents]);

  // Station breakdown for current slot
  const stationBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    currentSlotStudents.forEach((s) => {
      const st = s.station || 'غير محدد';
      map.set(st, (map.get(st) || 0) + 1);
    });

    const stationOrderMap = new Map<string, number>();
    currentLine.stations.forEach((st) => {
      stationOrderMap.set(normalizeText(st.name), st.order);
    });

    return Array.from(map.entries())
      .map(([station, count]) => ({ station, count }))
      .sort((a, b) => {
        const ordA = stationOrderMap.get(normalizeText(a.station)) ?? 999;
        const ordB = stationOrderMap.get(normalizeText(b.station)) ?? 999;
        return ordA - ordB;
      });
  }, [currentSlotStudents, currentLine]);

  // Buses created for the current line and timeslot
  const currentBuses = useMemo(() => {
    return busTrips.filter(
      (b) => b.lineId === selectedLineId && b.timeSlot === selectedSlot
    );
  }, [busTrips, selectedLineId, selectedSlot]);

  // Assigned student IDs on any bus in this line + slot
  const assignedStudentIdsInSlot = useMemo(() => {
    const set = new Set<string>();
    currentBuses.forEach((b) => {
      b.studentIds.forEach((id) => set.add(id));
    });
    return set;
  }, [currentBuses]);

  // Rows coming from a sheet or a file go into the ledger, one by one, after he
  // confirms the count. Nothing is written silently.
  const importIntoLedger = async (incoming: StudentRegistration[], source: string) => {
    if (incoming.length === 0) {
      setSyncNotice('مفيش صفوف فيها بيانات.');
      return;
    }

    const key = (row: StudentRegistration) =>
      `${normalizeText(row.studentName)}|${row.date || ''}|${row.phone || ''}`;
    const existing = new Set(registrations.map(key));
    const fresh = incoming.filter((row) => !existing.has(key(row)));

    if (fresh.length === 0) {
      setSyncNotice(`كل الصفوف (${incoming.length}) موجودة في الكشف بالفعل.`);
      return;
    }
    const skipped = incoming.length - fresh.length;
    const ok = await confirmDialog({
      title: 'إضافة للكشف',
      message: `${source}: هيتضاف ${fresh.length} صف${skipped > 0 ? `، و${skipped} موجود بالفعل` : ''}.`,
      confirmText: 'إضافة',
      destructive: false,
    });
    if (!ok) return;

    setIsLedgerLoading(true);
    let added = 0;
    let failed = 0;
    for (const row of fresh) {
      try {
        await addStudentSubscription(registrationToSubscription(row));
        added += 1;
      } catch {
        failed += 1;
      }
    }
    await loadLedger();
    setIsLedgerLoading(false);
    setSyncNotice(`اتضاف ${added} صف${failed > 0 ? `، وفشل ${failed}` : ''}.`);
  };

  // Sync with Google Sheet
  const handleSyncGoogleSheet = async () => {
    if (!settings.googleSheetUrl) {
      setActiveMainTab('sheet_connect');
      setSyncNotice('يرجى لصق رابط Google Sheet أولاً.');
      return;
    }

    setIsSyncing(true);
    setSyncNotice('جاري جلب البيانات من Google Sheet...');

    try {
      const res = await fetchGoogleSheetRegistrations(settings.googleSheetUrl, settings);
      if (res.success) {
        setSyncNotice(`تم قراءة (${res.registrations.length}) طالب من الشيت.`);
        await importIntoLedger(res.registrations, 'الشيت');
      } else {
        setSyncNotice(res.message);
      }
    } catch (err: any) {
      setSyncNotice('حدث خطأ أثناء المزامنة.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Upload Excel
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsSyncing(true);
    setSyncNotice('جاري قراءة الملف...');

    try {
      const res = await parseUploadedFile(file, settings);
      if (res.success) {
        setSyncNotice(`تم قراءة (${res.registrations.length}) طالب من الملف.`);
        await importIntoLedger(res.registrations, 'الملف');
      } else {
        setSyncNotice(res.message);
      }
    } catch {
      setSyncNotice('تعذر قراءة الملف.');
    } finally {
      setIsSyncing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Add a new Bus to the current line and time slot
  const handleAddBus = () => {
    const busNum = currentBuses.length + 1;
    const defaultDriver = drivers[busNum % Math.max(1, drivers.length)];
    const defaultVehicle = vehicles[busNum % Math.max(1, vehicles.length)];

    const newBus: BusTripAssignment = {
      id: `bus-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      busNumber: busNum,
      busName: `باص ${busNum}`,
      lineId: selectedLineId,
      lineName: currentLine.name,
      timeSlot: selectedSlot,
      driverId: defaultDriver ? defaultDriver.id : '',
      driverName: defaultDriver ? defaultDriver.name : '',
      vehicleId: defaultVehicle ? defaultVehicle.id : '',
      vehicleName: defaultVehicle ? defaultVehicle.name : '',
      vehiclePlate: defaultVehicle ? defaultVehicle.plate_number : '',
      targetUniversities: [],
      studentIds: [],
    };

    const updated = [...busTrips, newBus];
    setBusTrips(updated);
    saveStoredBusTrips(selectedDate, updated);
  };

  // Delete a Bus
  const handleDeleteBus = async (busId: string) => {
    if (!(await confirmDialog({ title: 'حذف الباص', message: 'هيتحذف الباص ده من اليوم.', confirmText: 'حذف' }))) return;
    const updated = busTrips.filter((b) => b.id !== busId);
    setBusTrips(updated);
    saveStoredBusTrips(selectedDate, updated);
  };

  // Update Bus details (Driver, Vehicle, Name, Target Universities)
  const handleUpdateBusField = (busId: string, field: keyof BusTripAssignment, value: any) => {
    const updated = busTrips.map((b) => {
      if (b.id !== busId) return b;
      return { ...b, [field]: value };
    });
    setBusTrips(updated);
    saveStoredBusTrips(selectedDate, updated);
  };

  // Toggle student assignment on a bus
  const handleToggleStudentOnBus = (busId: string, studentId: string) => {
    const targetBus = busTrips.find((b) => b.id === busId);
    if (!targetBus) return;

    const isAssigned = targetBus.studentIds.includes(studentId);
    let nextStudentIds: string[];

    if (isAssigned) {
      nextStudentIds = targetBus.studentIds.filter((id) => id !== studentId);
    } else {
      nextStudentIds = [...targetBus.studentIds, studentId];
    }

    // Also remove from any OTHER bus in this slot so the student isn't duplicate
    const updated = busTrips.map((b) => {
      if (b.id === busId) {
        return { ...b, studentIds: nextStudentIds };
      }
      if (b.lineId === selectedLineId && b.timeSlot === selectedSlot) {
        return { ...b, studentIds: b.studentIds.filter((id) => id !== studentId) };
      }
      return b;
    });

    setBusTrips(updated);
    saveStoredBusTrips(selectedDate, updated);

    // Keep modal state updated
    if (assignModalBus && assignModalBus.id === busId) {
      setAssignModalBus({ ...assignModalBus, studentIds: nextStudentIds });
    }
  };

  // Assign ALL students of a specific university to this bus
  const handleAssignUniversityToBus = (busId: string, uniName: string) => {
    const uniStudentIds = currentSlotStudents
      .filter((s) => s.university === uniName)
      .map((s) => s.id);

    const targetBus = busTrips.find((b) => b.id === busId);
    if (!targetBus) return;

    const merged = Array.from(new Set([...targetBus.studentIds, ...uniStudentIds]));

    const updated = busTrips.map((b) => {
      if (b.id === busId) {
        return { ...b, studentIds: merged };
      }
      if (b.lineId === selectedLineId && b.timeSlot === selectedSlot) {
        return {
          ...b,
          studentIds: b.studentIds.filter((id) => !uniStudentIds.includes(id)),
        };
      }
      return b;
    });

    setBusTrips(updated);
    saveStoredBusTrips(selectedDate, updated);

    if (assignModalBus && assignModalBus.id === busId) {
      setAssignModalBus({ ...assignModalBus, studentIds: merged });
    }
  };

  // Prepare Printable Sheet for a single bus
  const preparePrintableSheet = (bus: BusTripAssignment): PrintableBusSheet => {
    const studentMap = new Map(registrations.map((s) => [s.id, s]));
    const busStudents = bus.studentIds
      .map((id) => studentMap.get(id))
      .filter(Boolean) as StudentRegistration[];

    // Sort students by station order
    const stationOrderMap = new Map<string, number>();
    currentLine.stations.forEach((st) => {
      stationOrderMap.set(normalizeText(st.name), st.order);
    });

    const sorted = [...busStudents].sort((a, b) => {
      const ordA = stationOrderMap.get(normalizeText(a.station)) ?? 999;
      const ordB = stationOrderMap.get(normalizeText(b.station)) ?? 999;
      if (ordA !== ordB) return ordA - ordB;
      return a.studentName.localeCompare(b.studentName, 'ar');
    });

    // Town summary
    const counts = new Map<string, number>();
    sorted.forEach((s) => {
      counts.set(s.station, (counts.get(s.station) || 0) + 1);
    });

    const townSummary = Array.from(counts.entries())
      .map(([town, count]) => ({ town, count }))
      .sort((a, b) => {
        const ordA = stationOrderMap.get(normalizeText(a.town)) ?? 999;
        const ordB = stationOrderMap.get(normalizeText(b.town)) ?? 999;
        return ordA - ordB;
      });

    return {
      trip: bus,
      students: sorted,
      townSummary,
    };
  };

  // Print a single bus
  const handlePrintBus = (bus: BusTripAssignment) => {
    const sheet = preparePrintableSheet(bus);
    printDriverSheets([sheet], selectedDate);
  };

  // Print ALL buses created for this line and slot (or entire day)
  const handlePrintAllBuses = () => {
    const sheets = busTrips
      .filter((b) => b.studentIds.length > 0)
      .map(preparePrintableSheet);

    if (sheets.length === 0) {
      notifyInfo('لم يتم تخصيص أي طلاب على الباصات بعد للطباعة.');
      return;
    }
    printDriverSheets(sheets, selectedDate);
  };

  // Add or edit a student
  const openAddStudent = () => {
    setEditingId(null);
    setStudentForm(emptyStudentForm());
    setIsAddStudentOpen(true);
  };

  const openEditStudent = (st: StudentRegistration) => {
    setEditingId(st.id);
    setStudentForm({
      name: st.studentName,
      number: st.studentNumber || '',
      phone: st.phone || '',
      station: st.station === 'غير محدد' ? '' : st.station,
      slot: st.timeSlot || '06:30 ص',
      uni: st.university === 'جامعة غير محددة' ? '' : st.university,
      line: st.lineId === 'line-mit-elamel' ? 'line-mit-elamel' : 'line-mit-ghamr',
      type: st.subscriptionType || 'جامعي',
      price: st.price === undefined ? '' : String(st.price),
      paid: st.paid === undefined ? '' : String(st.paid),
      method: st.paymentMethod || '',
      receiver: st.collectedBy || '',
      card: Boolean(st.idCardDelivered),
      date: st.date || toLocalDateString(new Date()),
      notes: st.notes || '',
    });
    setIsAddStudentOpen(true);
  };

  const handleAddStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentForm.name.trim()) return;

    const price = parseMoney(studentForm.price);
    const paid = parseMoney(studentForm.paid);
    const registration: StudentRegistration = {
      id: editingId || `manual-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: studentForm.date,
      date: studentForm.date,
      studentName: studentForm.name.trim(),
      studentNumber: studentForm.number.trim(),
      phone: cleanPhoneNumber(studentForm.phone),
      station: studentForm.station.trim() || 'غير محدد',
      university: studentForm.uni.trim() || 'جامعة غير محددة',
      lineId: studentForm.line,
      timeSlot: studentForm.slot,
      subscriptionType: studentForm.type,
      price,
      paid,
      remaining: subscriptionRemaining(price, paid),
      paymentMethod: studentForm.method.trim(),
      collectedBy: studentForm.receiver.trim(),
      idCardDelivered: studentForm.card,
      notes: studentForm.notes.trim(),
    };

    setIsLedgerLoading(true);
    try {
      const payload = registrationToSubscription(registration);
      if (editingId) {
        await updateStudentSubscription(editingId, payload);
      } else {
        await addStudentSubscription(payload);
      }
      await loadLedger();
      setIsAddStudentOpen(false);
      setEditingId(null);
      setStudentForm(emptyStudentForm());
    } catch (err: any) {
      setLedgerError(arabicUserError(err, 'مش قادر أحفظ الطالب. حاول تاني.'));
    } finally {
      setIsLedgerLoading(false);
    }
  };

  // Delete student
  const handleDeleteStudent = async (id: string) => {
    if (!(await confirmDialog({ title: 'حذف طالب', message: 'هيتحذف الطالب ده من الكشف.', confirmText: 'حذف' }))) return;

    setIsLedgerLoading(true);
    try {
      await deleteStudentSubscription(id);
      await loadLedger();
    } catch (err: any) {
      setLedgerError(arabicUserError(err, 'مش قادر أحذف الطالب. حاول تاني.'));
    } finally {
      setIsLedgerLoading(false);
    }

    // Also unassign from any buses of this day
    const updatedBuses = busTrips.map((b) => ({
      ...b,
      studentIds: b.studentIds.filter((sId) => sId !== id),
    }));
    setBusTrips(updatedBuses);
    saveStoredBusTrips(selectedDate, updatedBuses);
  };

  // Read the period and hold it ready to print. Nothing is printed until he asks.
  const handleBuildStatement = async () => {
    setIsBuildingStatement(true);
    setStatementError(null);
    try {
      const [subs, expenses] = await Promise.all([
        getStudentSubscriptions({ from: statementFrom, to: statementTo }),
        getHishamStatementExpenses(statementFrom, statementTo),
      ]);
      setExpenseBreakdown(expenses.breakdown);
      setStatementDuplicates(expenses.duplicates);
      setStatementFuelStation(expenses.fuelStation);
      setStatementInput({
        startDate: statementFrom,
        endDate: statementTo,
        subscriptions: subs,
        expenseDays: expenses.days,
      });
    } catch (err: any) {
      setStatementInput(null);
      setExpenseBreakdown([]);
      setStatementDuplicates([]);
      setStatementFuelStation(emptyFuelStationAccount());
      setStatementError(arabicUserError(err, 'مش قادر أقرا الفترة دي. حاول تاني.'));
    } finally {
      setIsBuildingStatement(false);
    }
  };

  const statementNumbers = statementInput ? buildHishamStatementNumbers(statementInput) : null;

  // Export Excel
  const handleExportExcel = () => {
    if (registrations.length === 0) {
      notifyInfo('لا توجد بيانات لتصديرها.');
      return;
    }
    const data = registrations.map((r, i) => ({
      'م': i + 1,
      'الاسم': r.studentName,
      'الموبايل': r.phone,
      'الخط': r.lineId === 'line-mit-ghamr' ? 'خط ميت غمر' : 'خط ميت العامل',
      'مكان الركوب': r.station,
      'الميعاد': r.timeSlot,
      'الجامعة': r.university,
    }));

    const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRecords(data));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'كشف الطلاب');
    XLSX.writeFile(wb, `تشغيل_الطلاب_${selectedDate}.xlsx`);
  };


  // Search looks at every subscription, then the table draws the first page of
  // what matched, so searching never hides a row that exists.
  const filteredLedgerRows = useMemo(() => {
    const term = searchTerm.trim();
    if (!term) return registrations;
    return registrations.filter(
      (st) =>
        st.studentName.includes(term) ||
        (st.phone || '').includes(term) ||
        st.station.includes(term) ||
        (st.studentNumber || '').includes(term) ||
        (st.university || '').includes(term)
    );
  }, [registrations, searchTerm]);
  const ledgerPager = usePager(filteredLedgerRows);
  const shownLedgerRows = ledgerPager.items;

  // A new search starts from the first page again.
  useEffect(() => {
    setLedgerRowLimit(200);
  }, [searchTerm]);

  return (
    <div className="space-y-5 pb-16 text-slate-800" dir="rtl">
      {/* Top Header & Date Navigation */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
            حجز وتشغيل طلاب الجامعات اليومي
          </h1>
        </div>

        {/* Date Controls & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              onClick={() => setSelectedDate(getTodayString())}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                selectedDate === getTodayString() ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              تشغيل اليوم
            </button>
            <button
              onClick={() => setSelectedDate(getTomorrowString())}
              className={`px-3 py-1 rounded-md transition cursor-pointer ${
                selectedDate === getTomorrowString() ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              تشغيل الغد
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent px-2 py-0.5 text-xs font-bold text-slate-700 outline-none cursor-pointer"
            />
          </div>

          <button
            onClick={handleSyncGoogleSheet}
            disabled={isSyncing}
            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
          >
            {isSyncing ? 'جاري المزامنة...' : 'مزامنة الردود'}
          </button>

          <button
            onClick={handlePrintAllBuses}
            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-xs font-bold border border-slate-300 transition cursor-pointer"
          >
            طباعة أوراق اليوم
          </button>
        </div>
      </div>

      {/* Sync Notice Alert if available */}
      {syncNotice && (
        <div className="p-3 rounded-xl bg-slate-100 border border-slate-300 text-xs font-medium text-slate-800 flex items-center justify-between">
          <span>{syncNotice}</span>
          <button
            onClick={() => setSyncNotice(null)}
            className="text-slate-500 hover:text-slate-800 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Mode Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-white rounded-t-xl px-4 pt-1">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveMainTab('dispatch')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'dispatch'
                ? 'border-slate-900 text-slate-950 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            توزيع وتشغيل الخطوط
          </button>

          <button
            onClick={() => setActiveMainTab('all_students')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'all_students'
                ? 'border-slate-900 text-slate-950 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            كشف الطلاب ({registrations.length})
          </button>

          <button
            onClick={() => setActiveMainTab('statement')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'statement'
                ? 'border-slate-900 text-slate-950 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            كشف حساب هشام
          </button>

          <button
            onClick={() => setActiveMainTab('remaining')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'remaining'
                ? 'border-slate-900 text-slate-950 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            كشف البواقي
          </button>

          <button
            onClick={() => setActiveMainTab('sheet_connect')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'sheet_connect'
                ? 'border-slate-900 text-slate-950 font-black'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            ربط Google Sheet
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeMainTab === 'all_students' && (
            <button
              onClick={openAddStudent}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md text-xs font-bold border border-slate-200 transition cursor-pointer"
            >
              + إضافة اشتراك
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className="px-2.5 py-1 text-slate-600 hover:text-slate-900 text-xs font-medium cursor-pointer"
          >
            تصدير Excel
          </button>

          <button
            onClick={async () => {
              if (await confirmDialog({ title: 'تصفير اليوم', message: 'هتتمسح بيانات اليوم ده.', confirmText: 'تصفير' })) {
                clearStoredDispatchData(selectedDate);
                setRegistrations([]);
                setBusTrips([]);
              }
            }}
            className="px-2.5 py-1 text-slate-600 hover:text-slate-800 text-xs font-medium cursor-pointer"
          >
            تصفير اليوم
          </button>
        </div>
      </div>

      {/* ===================== TAB 1: LINE DISPATCH ===================== */}
      {activeMainTab === 'dispatch' && (
        <div className="space-y-4">
          {/* Line Selection Buttons (Two Lines) */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setSelectedLineId('line-mit-ghamr')}
              className={`p-3.5 rounded-xl border text-right transition cursor-pointer ${
                selectedLineId === 'line-mit-ghamr'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold text-slate-400">الخط الأول</div>
              <div className="text-sm font-black mt-0.5">خط ميت غمر</div>
              <div className="text-[11px] mt-1 text-slate-400">
                إجمالي المسجلين:{' '}
                <strong className={selectedLineId === 'line-mit-ghamr' ? 'text-slate-700' : 'text-slate-900'}>
                  {registrations.filter((r) => r.lineId === 'line-mit-ghamr').length} طالب
                </strong>
              </div>
            </button>

            <button
              onClick={() => setSelectedLineId('line-mit-elamel')}
              className={`p-3.5 rounded-xl border text-right transition cursor-pointer ${
                selectedLineId === 'line-mit-elamel'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold text-slate-400">الخط الثاني</div>
              <div className="text-sm font-black mt-0.5">خط ميت العامل</div>
              <div className="text-[11px] mt-1 text-slate-400">
                إجمالي المسجلين:{' '}
                <strong className={selectedLineId === 'line-mit-elamel' ? 'text-slate-700' : 'text-slate-900'}>
                  {registrations.filter((r) => r.lineId === 'line-mit-elamel').length} طالب
                </strong>
              </div>
            </button>
          </div>

          {/* Time Slots Selector */}
          <div className="bg-white rounded-xl p-3 border border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
           
              <div className="flex items-center gap-1.5">
                {settings.timeSlots.map((slot) => {
                  const countInSlot = registrations.filter(
                    (r) => r.lineId === selectedLineId && r.timeSlot === slot.time
                  ).length;
                  return (
                    <button
                      key={slot.id}
                      onClick={() => setSelectedSlot(slot.time)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                        selectedSlot === slot.time
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span>{slot.label}</span>
                      <span className="mr-1.5 font-mono px-1.5 py-0.2 rounded bg-black/10 text-[11px]">
                        {countInSlot}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="text-xs font-bold text-slate-600">
              عدد المسجلين في هذا الميعاد:{' '}
              <span className="font-extrabold text-slate-900">{currentSlotStudents.length} طالب</span>
            </div>
          </div>

          {/* Line Overview Stats (Universities & Stations breakdown) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Universities breakdown */}
            <div className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-500 block whitespace-nowrap">توزيع الطلاب على الجامعات:</span>
              <div className="flex flex-wrap gap-1.5">
                {universityBreakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">لا يوجد تسجيلات في هذا الميعاد</span>
                ) : (
                  universityBreakdown.map((u) => (
                    <div
                      key={u.uni}
                      className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-2"
                    >
                      <span>{u.uni}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-900 font-mono text-[11px]">
                        {u.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Stations breakdown */}
            <div className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-500 block whitespace-nowrap">توزيع الطلاب على البلاد:</span>
              <div className="flex flex-wrap gap-1.5">
                {stationBreakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">لا يوجد تسجيلات في هذا الميعاد</span>
                ) : (
                  stationBreakdown.map((s) => (
                    <div
                      key={s.station}
                      className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-2"
                    >
                      <span>{s.station}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-900 font-mono text-[11px]">
                        {s.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Assigned vs Unassigned Tracker */}
          <div className="bg-white rounded-xl p-3 border border-slate-200 flex items-center justify-between text-xs font-bold">
            <div className="flex items-center gap-4">
              <span>
                الطلاب الموزعين على الباصات:{' '}
                <strong className="text-slate-900 font-mono">{assignedStudentIdsInSlot.size}</strong> من{' '}
                <strong className="text-slate-900 font-mono">{currentSlotStudents.length}</strong>
              </span>
              {currentSlotStudents.length - assignedStudentIdsInSlot.size > 0 && (
                <span className="text-slate-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  متبقي {currentSlotStudents.length - assignedStudentIdsInSlot.size} طالب بدون باص
                </span>
              )}
            </div>

            <button
              onClick={handleAddBus}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
            >
              + إضافة باص لهذا الخط
            </button>
          </div>

          {/* Assigned Buses List */}
          <div className="space-y-3">
            {currentBuses.length === 0 ? (
              <div className="bg-white rounded-xl p-8 text-center border border-slate-200 text-xs text-slate-500">
              </div>
            ) : (
              currentBuses.map((bus) => {
                const busStudents = bus.studentIds
                  .map((id) => registrations.find((r) => r.id === id))
                  .filter(Boolean) as StudentRegistration[];

                return (
                  <div
                    key={bus.id}
                    className="bg-white rounded-xl p-4 border border-slate-200 space-y-3"
                  >
                    {/* Bus Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={bus.busName}
                          onChange={(e) => handleUpdateBusField(bus.id, 'busName', e.target.value)}
                          className="font-extrabold text-sm text-slate-900 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md outline-none focus:bg-white"
                          title="اسم أو رقم الباص"
                        />
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono font-bold text-xs">
                          {busStudents.length} راكب
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setAssignModalBus(bus)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer"
                        >
                          تحديد الركاب ({busStudents.length})
                        </button>
                        <button
                          onClick={() => handlePrintBus(bus)}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                        >
                          طباعة الورقة
                        </button>
                        <button
                          onClick={() => handleDeleteBus(bus.id)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 rounded cursor-pointer"
                          title="حذف الباص"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Bus Details Selectors */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">السائق:</label>
                        <select
                          value={bus.driverId}
                          onChange={(e) => {
                            const d = drivers.find((drv) => drv.id === e.target.value);
                            handleUpdateBusField(bus.id, 'driverId', e.target.value);
                            handleUpdateBusField(bus.id, 'driverName', d ? d.name : '');
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                        >
                          <option value="">-- اختر السائق --</option>
                          {drivers.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">السيارة:</label>
                        <select
                          value={bus.vehicleId}
                          onChange={(e) => {
                            const v = vehicles.find((veh) => veh.id === e.target.value);
                            handleUpdateBusField(bus.id, 'vehicleId', e.target.value);
                            handleUpdateBusField(bus.id, 'vehicleName', v ? v.name : '');
                            handleUpdateBusField(bus.id, 'vehiclePlate', v ? v.plate_number : '');
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                        >
                          <option value="">-- اختر السيارة --</option>
                          {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} {v.plate_number ? `(${v.plate_number})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">الجامعة الموجه لها:</label>
                        <input
                          type="text"
                          placeholder="مثال: جامعة الدلتا"
                          value={bus.targetUniversities ? bus.targetUniversities.join(' ، ') : ''}
                          onChange={(e) => {
                            const unis = e.target.value.split('،').map((u) => u.trim()).filter(Boolean);
                            handleUpdateBusField(bus.id, 'targetUniversities', unis);
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                        />
                      </div>
                    </div>

                    {/* Preview of Students on this Bus */}
                    {busStudents.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1 text-[11px]">
                        {busStudents.map((st) => (
                          <span
                            key={st.id}
                            className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 flex items-center gap-1 font-medium"
                          >
                            <span>{st.studentName}</span>
                            <span className="text-[11px] text-slate-500">({st.station})</span>
                            <button
                              onClick={() => handleToggleStudentOnBus(bus.id, st.id)}
                              className="text-slate-400 hover:text-slate-600 font-bold mr-0.5"
                              title="إزالة من هذا الباص"
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: THE LEDGER ===================== */}
      {activeMainTab === 'all_students' && (
        <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              placeholder="بحث بالاسم أو الموبايل أو البلد أو رقم الطالب..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium w-80 outline-none"
            />
            <div className="flex items-center gap-2">
              {isLedgerLoading ? (
                <span className="text-xs text-slate-500 font-bold">جاري التحميل...</span>
              ) : filteredLedgerRows.length !== registrations.length ? (
                <span className="text-xs text-slate-500 font-bold">
                  {`ظاهر ${shownLedgerRows.length} من ${filteredLedgerRows.length}`}
                </span>
              ) : null}
              <button
                onClick={openAddStudent}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
              >
                + إضافة اشتراك
              </button>
            </div>
          </div>

          {ledgerError && (
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 text-xs font-bold text-rose-900">
              {ledgerError}
            </div>
          )}

          {/* The three numbers he reads first, the same three his sheet carries. */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-2xs font-bold text-slate-500">إجمالي الاشتراكات</div>
              <div className="text-sm font-black text-slate-900">{moneyText(ledgerTotals.price)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <div className="text-2xs font-bold text-slate-500">المتحصّل</div>
              <div className="text-sm font-black text-slate-900">{moneyText(ledgerTotals.paid)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <div className="text-2xs font-bold text-slate-500">الباقي</div>
              <div className="text-sm font-black text-slate-900">{moneyText(ledgerTotals.remaining)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
              <div className="text-2xs font-bold text-slate-500">عليهم باقي</div>
              <div className="text-sm font-black text-slate-900">{ledgerTotals.owing}</div>
            </div>
          </div>

          {collectorRows.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <tr>
                    <th className="py-1.5 px-2">المحصّل</th>
                    <th className="py-1.5 px-2 text-center">عدد الاشتراكات</th>
                    <th className="py-1.5 px-2 text-center">إجمالي الاشتراكات</th>
                    <th className="py-1.5 px-2 text-center">المتحصّل</th>
                    <th className="py-1.5 px-2 text-center">الباقي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {collectorRows.map((row) => (
                    <tr key={row.name} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2 font-bold text-slate-900">{row.name}</td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-600">{row.count}</td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700">
                        {moneyText(row.price)}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700">
                        {moneyText(row.paid)}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-900">
                        {moneyText(row.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                <tr>
                  <th className="py-2 px-2 text-center w-8">م</th>
                  <th className="py-2 px-2">اسم الطالب</th>
                  <th className="py-2 px-2 text-center">رقم الطالب</th>
                  <th className="py-2 px-2 text-center">الموبايل</th>
                  <th className="py-2 px-2">الجامعة</th>
                  <th className="py-2 px-2">النوع</th>
                  <th className="py-2 px-2">البلد</th>
                  <th className="py-2 px-2">الميعاد</th>
                  <th className="py-2 px-2 text-center">السعر</th>
                  <th className="py-2 px-2 text-center">المدفوع</th>
                  <th className="py-2 px-2 text-center">الباقي</th>
                  <th className="py-2 px-2 text-center">الحالة</th>
                  <th className="py-2 px-2">طريقة الدفع</th>
                  <th className="py-2 px-2">المستلم</th>
                  <th className="py-2 px-2 text-center">الكارنيه</th>
                  <th className="py-2 px-2 text-center">التاريخ</th>
                  <th className="py-2 px-2 text-center w-16">تعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shownLedgerRows.map((st, i) => {
                    const remaining = st.remaining ?? subscriptionRemaining(st.price, st.paid);
                    return (
                      <tr key={st.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2 text-center text-slate-400 font-mono">{ledgerPager.offset + i + 1}</td>
                        <td className="py-2 px-2 font-bold text-slate-900">{st.studentName}</td>
                        <td className="py-2 px-2 text-center font-mono text-slate-500">
                          {st.studentNumber || '-'}
                        </td>
                        <td className="py-2 px-2 text-center font-mono text-slate-600 dir-ltr">
                          {st.phone || '-'}
                        </td>
                        <td className="py-2 px-2 text-slate-700">{st.university}</td>
                        <td className="py-2 px-2 text-slate-600">{st.subscriptionType || '-'}</td>
                        <td className="py-2 px-2 text-slate-800">{st.station}</td>
                        <td className="py-2 px-2 font-bold text-slate-800">{st.timeSlot}</td>
                        <td className="py-2 px-2 text-center font-mono text-slate-700">
                          {moneyText(st.price || 0)}
                        </td>
                        <td className="py-2 px-2 text-center font-mono text-slate-700">
                          {moneyText(st.paid || 0)}
                        </td>
                        <td
                          className={`py-2 px-2 text-center font-mono font-bold ${
                            remaining > 0 ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {moneyText(remaining)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {(() => {
                            const status = subscriptionStatus(st.price, st.paid);
                            const tone =
                              status === 'paid'
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : status === 'over'
                                  ? 'bg-slate-50 text-slate-800 border-slate-200'
                                  : status === 'partial'
                                    ? 'bg-amber-50 text-amber-900 border-amber-100'
                                    : 'bg-slate-50 text-slate-600 border-slate-200';
                            return (
                              <span className={`inline-block px-1.5 py-0.5 rounded border text-2xs font-bold whitespace-nowrap ${tone}`}>
                                {SUBSCRIPTION_STATUS_LABEL[status]}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-2 text-slate-600">{st.paymentMethod || '-'}</td>
                        <td className="py-2 px-2 text-slate-600">{st.collectedBy || '-'}</td>
                        <td className="py-2 px-2 text-center">
                          {st.idCardDelivered ? (
                            <span className="text-slate-600 font-bold">✓</span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center font-mono text-slate-500">
                          {st.date || '-'}
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          <button
                            onClick={() => openEditStudent(st)}
                            className="text-slate-500 hover:text-slate-900 font-bold px-1"
                            title="تعديل"
                          >
                            ✎
                          </button>
                          <button
                            onClick={() => handleDeleteStudent(st.id)}
                            className="text-slate-400 hover:text-slate-600 font-bold px-1"
                            title="حذف"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                {registrations.length === 0 && !isLedgerLoading && (
                  <tr>
                    <td colSpan={17} className="py-6 text-center text-slate-400 font-bold">
                      مفيش اشتراكات مسجلة لسه.
                    </td>
                  </tr>
                )}
                {registrations.length > 0 && filteredLedgerRows.length === 0 && (
                  <tr>
                    <td colSpan={17} className="py-6 text-center text-slate-400 font-bold">
                      مفيش اشتراك مطابق للبحث.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile: each subscription as a card, every field kept */}
          <div className="sm:hidden border border-slate-200 rounded-xl divide-y divide-slate-100">
            {registrations.length === 0 && !isLedgerLoading && (
              <div className="py-6 text-center text-slate-400 font-bold text-xs">مفيش اشتراكات مسجلة لسه.</div>
            )}
            {registrations.length > 0 && filteredLedgerRows.length === 0 && (
              <div className="py-6 text-center text-slate-400 font-bold text-xs">مفيش اشتراك مطابق للبحث.</div>
            )}
            {shownLedgerRows.map((st, i) => {
              const remaining = st.remaining ?? subscriptionRemaining(st.price, st.paid);
              const status = subscriptionStatus(st.price, st.paid);
              return (
                <div key={st.id} className="p-3 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-slate-400 ml-1.5">{ledgerPager.offset + i + 1}</span>
                      <span className="font-bold text-slate-900">{st.studentName}</span>
                    </div>
                    <span className="inline-block px-1.5 py-0.5 rounded border text-2xs font-bold whitespace-nowrap bg-slate-50 text-slate-700 border-slate-200">
                      {SUBSCRIPTION_STATUS_LABEL[status]}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    {st.university}
                    {st.subscriptionType ? ` · ${st.subscriptionType}` : ''}
                  </div>
                  <div className="text-slate-600">
                    {st.station} · <span className="font-bold text-slate-800">{st.timeSlot}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-center bg-slate-50 rounded-lg py-1.5">
                    <div>
                      <div className="text-[10px] text-slate-500 font-sans">السعر</div>
                      <div className="text-slate-700">{moneyText(st.price || 0)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-sans">المدفوع</div>
                      <div className="text-slate-700">{moneyText(st.paid || 0)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-sans">الباقي</div>
                      <div className={remaining > 0 ? 'text-slate-900 font-bold' : 'text-slate-400'}>{moneyText(remaining)}</div>
                    </div>
                  </div>
                  <div className="text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>رقم الطالب: <span className="font-mono">{st.studentNumber || '-'}</span></span>
                    <span>الموبايل: <span className="font-mono dir-ltr">{st.phone || '-'}</span></span>
                    <span>الدفع: {st.paymentMethod || '-'}</span>
                    <span>المستلم: {st.collectedBy || '-'}</span>
                    <span>الكارنيه: {st.idCardDelivered ? '✓' : '-'}</span>
                    <span>التاريخ: <span className="font-mono">{st.date || '-'}</span></span>
                  </div>
                  <div className="flex items-center justify-end gap-3 pt-0.5">
                    <button onClick={() => openEditStudent(st)} className="text-slate-600 hover:text-slate-900 font-bold px-1 cursor-pointer" title="تعديل">
                      تعديل ✎
                    </button>
                    <button onClick={() => handleDeleteStudent(st.id)} className="text-slate-500 hover:text-slate-700 font-bold px-1 cursor-pointer" title="حذف">
                      حذف ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pager pager={ledgerPager} />
        </div>
      )}

      {/* ===================== TAB: HISHAM'S STATEMENT ===================== */}
      {activeMainTab === 'statement' && (
        <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-3 max-w-3xl">
          <h2 className="text-sm font-extrabold text-slate-900">كشف حساب هشام</h2>
          
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block font-bold text-slate-700 mb-1 text-xs">من تاريخ:</label>
              <input
                type="date"
                value={statementFrom}
                onChange={(e) => {
                  setStatementFrom(e.target.value);
                  setStatementInput(null);
                }}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1 text-xs">إلى تاريخ:</label>
              <input
                type="date"
                value={statementTo}
                onChange={(e) => {
                  setStatementTo(e.target.value);
                  setStatementInput(null);
                }}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-xs"
              />
            </div>
            <button
              onClick={handleBuildStatement}
              disabled={isBuildingStatement}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold disabled:opacity-50"
            >
              {isBuildingStatement ? 'جاري القراءة...' : 'اقرأ الفترة'}
            </button>
            <button
              onClick={() => statementInput && printHishamStatement(statementInput)}
              disabled={!statementInput}
              className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-xs font-bold border border-slate-300 disabled:opacity-40"
            >
              طباعة الكشف
            </button>
          </div>

          {statementError && (
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 text-xs font-bold text-rose-900">
              {statementError}
            </div>
          )}

          {statementNumbers && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-2xs font-bold text-slate-500">عدد الاشتراكات</div>
                <div className="text-sm font-black text-slate-900">{statementNumbers.subscriptionLines.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                <div className="text-2xs font-bold text-slate-500">إجمالي الاشتراكات</div>
                <div className="text-sm font-black text-slate-900">
                  {statementMoney(statementNumbers.subscriptionsTotal)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-2xs font-bold text-slate-500">إجمالي المصاريف</div>
                <div className="text-sm font-black text-slate-900">
                  {statementMoney(statementNumbers.expensesTotal)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-300 bg-white px-3 py-2">
                <div className="text-2xs font-bold text-slate-500">
                  {statementNumbers.remainingWithHisham >= 0 ? 'الباقي مع هشام' : 'المطلوب لهشام'}
                </div>
                <div className="text-sm font-black text-slate-900">
                  {statementMoney(Math.abs(statementNumbers.remainingWithHisham))}
                </div>
              </div>
            </div>
          )}

          {statementNumbers && expenseBreakdown.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-1.5 px-2">بند المصاريف</th>
                    <th className="py-1.5 px-2 text-center">عدد السجلات</th>
                    <th className="py-1.5 px-2 text-center">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenseBreakdown.map((item) => (
                    <tr key={item.key}>
                      <td className="py-1.5 px-2 font-bold text-slate-800">{item.label}</td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-500">{item.rowsCount}</td>
                      <td
                        className={`py-1.5 px-2 text-center font-mono ${
                          item.total > 0 ? 'text-slate-900 font-bold' : 'text-slate-400'
                        }`}
                      >
                        {statementMoney(item.total)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50">
                    <td className="py-1.5 px-2 font-black text-slate-900">الإجمالي</td>
                    <td className="py-1.5 px-2 text-center font-mono text-slate-500">
                      {expenseBreakdown.reduce((sum, item) => sum + item.rowsCount, 0)}
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono font-black text-slate-900">
                      {statementMoney(statementNumbers.expensesTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
              {statementDuplicates.length > 0 ? (
                <div className="px-2 py-1.5 bg-amber-50/60 border-t border-amber-100 space-y-1">
                  {statementDuplicates.map((item) => (
                    <div
                      key={`${item.date}-${item.amount}-${item.vehicle}`}
                      className="text-2xs font-bold text-amber-900 leading-relaxed"
                    >
                      نفس المبلغ {statementMoney(item.amount)} يوم {dmy(item.date)} للعربية {item.vehicle} مسجل
                      في: {item.kinds.join(' و')}. بيتحسب مرتين في الإجمالي، شيل واحد منهم لو هو نفس المصروف.
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-2 py-1.5 bg-slate-50 border-t border-slate-200 text-2xs font-bold text-slate-500">
                  مفيش مصروف متكرر بنفس اليوم والمبلغ والعربية بين البنود اللي فوق.
                </div>
              )}
              {statementFuelStation.total > 0 && (
                <div className="px-2 py-1.5 bg-slate-50 border-t border-slate-200 text-2xs font-bold text-slate-600 leading-relaxed">
                  حساب البنزينة مع المحطة (للعلم، مش داخل في الإجمالي): مدفوعات للمحطة{' '}
                  {statementMoney(statementFuelStation.paymentsTotal)} ({statementFuelStation.paymentsCount} حركة) + زيت
                  مسحوب {statementMoney(statementFuelStation.oilTotal)} ({statementFuelStation.oilCount} حركة) ={' '}
                  {statementMoney(statementFuelStation.total)}
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* ===================== TAB 3: CONNECT GOOGLE SHEET ===================== */}
      {activeMainTab === 'remaining' && (
        <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">كشف البواقي</h3>
                      </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">الباقي لغاية تاريخ</label>
              <input
                type="date"
                value={remainingAsOf}
                onChange={(e) => setRemainingAsOf(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              />
            </div>
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">المحصّل</label>
              <select
                value={remainingCollector}
                onChange={(e) => setRemainingCollector(e.target.value)}
                className="w-44 shrink-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
              >
                <option value="">كل الطلبة</option>
                {remainingCollectors.map((collector) => (
                  <option key={collector.name} value={collector.name}>
                    {collector.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void loadRemaining(remainingAsOf, remainingCollector)}
              disabled={isRemainingLoading}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold disabled:opacity-60"
            >
              {isRemainingLoading ? 'بيقرا…' : 'اعرض البواقي'}
            </button>
            <button
              type="button"
              onClick={() => exportRemaining('all')}
              disabled={remainingAllRows.length === 0}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold disabled:opacity-40"
            >
              تصدير كل الطلبة
            </button>
            <button
              type="button"
              onClick={() => exportRemaining('collector')}
              disabled={!remainingCollector || remainingRows.length === 0}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold disabled:opacity-40"
            >
              تصدير للمحصّل
            </button>
          </div>

          {remainingError && (
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-100 text-xs font-bold text-rose-900">
              {remainingError}
            </div>
          )}

          {remainingLoaded && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <div className="text-2xs font-bold text-slate-500">عليهم باقي</div>
                  <div className="text-sm font-black text-slate-900">{remainingTotals.count}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-2xs font-bold text-slate-500">إجمالي الاشتراكات</div>
                  <div className="text-sm font-black text-slate-900">{moneyText(remainingTotals.price)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <div className="text-2xs font-bold text-slate-500">المدفوع منهم</div>
                  <div className="text-sm font-black text-slate-900">{moneyText(remainingTotals.paid)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <div className="text-2xs font-bold text-slate-500">الباقي</div>
                  <div className="text-sm font-black text-slate-900">{moneyText(remainingTotals.remaining)}</div>
                </div>
              </div>

              {remainingCollectors.length > 1 && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                      <tr>
                        <th className="py-1.5 px-2">المحصّل</th>
                        <th className="py-1.5 px-2 text-center">عدد الطلبة</th>
                        <th className="py-1.5 px-2 text-center">الاشتراكات</th>
                        <th className="py-1.5 px-2 text-center">المدفوع</th>
                        <th className="py-1.5 px-2 text-center">الباقي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {remainingCollectors.map((collector) => (
                        <tr
                          key={collector.name}
                          className={`hover:bg-slate-50 cursor-pointer ${
                            remainingCollector === collector.name ? 'bg-slate-100' : ''
                          }`}
                          onClick={() => {
                            setRemainingCollector(collector.name);
                            void loadRemaining(remainingAsOf, collector.name);
                          }}
                        >
                          <td className="py-1.5 px-2 font-bold text-slate-900">{collector.name}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-600">{collector.count}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(collector.price)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(collector.paid)}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-900">
                            {moneyText(collector.remaining)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {remainingRows.length === 0 ? (
                <p className="text-xs text-slate-500 font-bold">مفيش بواقي في الفترة دي.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                      <tr>
                        <th className="py-1.5 px-2">م</th>
                        <th className="py-1.5 px-2">الطالب</th>
                        <th className="py-1.5 px-2">الموبايل</th>
                        <th className="py-1.5 px-2">البلد</th>
                        <th className="py-1.5 px-2">الجامعة</th>
                        <th className="py-1.5 px-2 text-center">التاريخ</th>
                        <th className="py-1.5 px-2 text-center">الاشتراك</th>
                        <th className="py-1.5 px-2 text-center">المدفوع</th>
                        <th className="py-1.5 px-2 text-center">الباقي</th>
                        <th className="py-1.5 px-2">المحصّل</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {remainingRows.slice(0, remainingRowLimit).map((row, index) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="py-1.5 px-2 font-mono text-slate-400">{index + 1}</td>
                          <td className="py-1.5 px-2 font-bold text-slate-900">{row.name}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-600">{row.phone}</td>
                          <td className="py-1.5 px-2 text-slate-600">{row.town}</td>
                          <td className="py-1.5 px-2 text-slate-600">{row.university}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-600">{dmy(row.date)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(row.price)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(row.paid)}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-900">
                            {moneyText(row.remaining)}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">{row.collectedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {remainingRows.length > remainingRowLimit && (
                    <div className="flex items-center justify-between gap-2 px-2 py-2 border-t border-slate-200 bg-slate-50">
                      <span className="text-2xs font-bold text-slate-500">
                        ظاهر {Math.min(remainingRowLimit, remainingRows.length)} من {remainingRows.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRemainingRowLimit((limit) => limit + 200)}
                        className="px-3 py-1.5 text-2xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100"
                      >
                        عرض 200 كمان
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeMainTab === 'sheet_connect' && (
        <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-4 max-w-2xl">
          <h2 className="text-sm font-extrabold text-slate-900">ربط استمارة الردود في Google Sheet</h2>
          
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">رابط الـ Google Sheet:</label>
            <input
              type="url"
              placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
              value={settings.googleSheetUrl}
              onChange={(e) => {
                const updated = { ...settings, googleSheetUrl: e.target.value.trim() };
                setSettings(updated);
                saveDispatchSettings(updated);
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono outline-none"
              dir="ltr"
            />
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleSyncGoogleSheet}
              disabled={isSyncing}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              {isSyncing ? 'جاري الفحص...' : 'حفظ ومزامنة فورية'}
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
            >
              رفع ملف Excel يدوي
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        </div>
      )}

      {/* ===================== MODAL: ASSIGN STUDENTS TO BUS ===================== */}
      {assignModalBus && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col border border-slate-300 shadow-sm">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  تخصيص ركاب {assignModalBus.busName} ({currentLine.name} - ميعاد {selectedSlot})
                </h3>
                <p className="text-xs text-slate-500">
                  عدد الركاب الحاليين في هذا الباص:{' '}
                  <strong className="text-slate-900 font-mono font-bold">
                    {assignModalBus.studentIds.length}
                  </strong>{' '}
                  طالب
                </p>
              </div>
              <button
                onClick={() => setAssignModalBus(null)}
                className="text-slate-400 hover:text-slate-800 font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>

            {/* Quick add by university */}
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-slate-500">إضافة سريعة لطلاب جامعة:</span>
              {universityBreakdown.map((u) => (
                <button
                  key={u.uni}
                  onClick={() => handleAssignUniversityToBus(assignModalBus.id, u.uni)}
                  className="px-2 py-1 bg-white hover:bg-slate-200 border border-slate-300 rounded text-slate-800 text-[11px] font-bold cursor-pointer"
                >
                  {u.uni} ({u.count})
                </button>
              ))}
            </div>

            {/* Students Checklist */}
            <div className="p-4 overflow-y-auto space-y-1 flex-1 text-xs">
              {currentSlotStudents.map((st) => {
                const isChecked = assignModalBus.studentIds.includes(st.id);
                // Is this student assigned to another bus in this slot?
                const assignedOtherBus = currentBuses.find(
                  (b) => b.id !== assignModalBus.id && b.studentIds.includes(st.id)
                );

                return (
                  <label
                    key={st.id}
                    className={`flex items-center justify-between p-2 rounded-xl border transition cursor-pointer select-none ${
                      isChecked
                        ? 'bg-slate-100 border-slate-800 font-bold text-slate-950'
                        : assignedOtherBus
                        ? 'bg-slate-50/50 border-slate-100 text-slate-400 opacity-60'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleStudentOnBus(assignModalBus.id, st.id)}
                        className="w-4 h-4 cursor-pointer accent-slate-900"
                      />
                      <div>
                        <span className="font-bold">{st.studentName}</span>
                        <span className="text-[11px] text-slate-500 mr-2">
                          ({st.station} - {st.university})
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono">
                      {isChecked ? (
                        <span className="text-slate-900 font-bold">في هذا الباص ✓</span>
                      ) : assignedOtherBus ? (
                        <span>في {assignedOtherBus.busName}</span>
                      ) : (
                        <span className="text-slate-400">غير مخصص</span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50 rounded-b-xl">
              <button
                onClick={() => setAssignModalBus(null)}
                className="px-4 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                تم والانتهاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD / EDIT A SUBSCRIPTION ===================== */}
      {isAddStudentOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-5 border border-slate-300 shadow-sm text-xs space-y-3 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="font-bold text-sm text-slate-900">
                {editingId ? 'تعديل اشتراك' : 'إضافة اشتراك'}
              </h3>
              <button
                onClick={() => {
                  setIsAddStudentOpen(false);
                  setEditingId(null);
                }}
                className="text-slate-500 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم الطالب:</label>
                  <input
                    type="text"
                    required
                    placeholder="الاسم زي ما هو في الكشف"
                    value={studentForm.name}
                    onChange={(e) => setField('name', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الطالب (الكارنيه):</label>
                  <input
                    type="text"
                    placeholder="رقم الطالب"
                    value={studentForm.number}
                    onChange={(e) => setField('number', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الموبايل:</label>
                  <input
                    type="tel"
                    placeholder="010xxxxxxxx"
                    value={studentForm.phone}
                    onChange={(e) => setField('phone', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الجامعة:</label>
                  <input
                    type="text"
                    list="student-universities"
                    placeholder="مثال: الدلتا"
                    value={studentForm.uni}
                    onChange={(e) => setField('uni', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  />
                  <datalist id="student-universities">
                    <option value="الدلتا" />
                    <option value="المنصورة الجديدة" />
                    <option value="المنصورة الأهلية" />
                    <option value="حورس" />
                  </datalist>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع الاشتراك:</label>
                  <select
                    value={studentForm.type}
                    onChange={(e) => setField('type', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  >
                    <option value="جامعي">جامعي</option>
                    <option value="سكن">سكن</option>
                    <option value="معيد">معيد</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">البلد / مكان الركوب:</label>
                  <input
                    type="text"
                    placeholder="مثال: ميت غمر / أجا"
                    value={studentForm.station}
                    onChange={(e) => setField('station', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الخط:</label>
                  <select
                    value={studentForm.line}
                    onChange={(e) => setField('line', e.target.value as StudentForm['line'])}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  >
                    <option value="line-mit-ghamr">خط ميت غمر</option>
                    <option value="line-mit-elamel">خط ميت العامل</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">ميعاد الركوب:</label>
                  <select
                    value={studentForm.slot}
                    onChange={(e) => setField('slot', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  >
                    {settings.timeSlots.map((slot) => (
                      <option key={slot.id} value={slot.time}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">سعر الاشتراك:</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={studentForm.price}
                    onChange={(e) => setField('price', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-mono font-bold"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المبلغ المدفوع:</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={studentForm.paid}
                    onChange={(e) => setField('paid', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-mono font-bold"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الباقي (بيتحسب):</label>
                  <div className="w-full px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-xl font-mono font-black text-slate-700">
                    {moneyText(subscriptionRemaining(parseMoney(studentForm.price), parseMoney(studentForm.paid)))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة الدفع:</label>
                  <select
                    value={studentForm.method}
                    onChange={(e) => setField('method', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  >
                    <option value="">-</option>
                    <option value="نقدي">نقدي</option>
                    <option value="فودافون كاش">فودافون كاش</option>
                    <option value="انستا باي">انستا باي</option>
                    <option value="تحويل بنكي">تحويل بنكي</option>
                    <option value="حساب بريد">حساب بريد</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المستلم:</label>
                  <select
                    value={studentForm.receiver}
                    onChange={(e) => setField('receiver', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  >
                    <option value="">-</option>
                    <option value="أيمن">أيمن</option>
                    <option value="هشام">هشام</option>
                    <option value="بسنت">بسنت</option>
                    <option value="حساب بريد">حساب بريد</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ التسجيل:</label>
                  <input
                    type="date"
                    value={studentForm.date}
                    onChange={(e) => setField('date', e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2 font-bold text-slate-700 pb-2">
                    <input
                      type="checkbox"
                      checked={studentForm.card}
                      onChange={(e) => setField('card', e.target.checked)}
                      className="w-4 h-4"
                    />
                    الكارنيه اتسلّم
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات:</label>
                <textarea
                  rows={2}
                  value={studentForm.notes}
                  onChange={(e) => setField('notes', e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl outline-none font-medium"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddStudentOpen(false);
                    setEditingId(null);
                  }}
                  className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-xl font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isLedgerLoading}
                  className="px-4 py-1.5 bg-slate-900 text-white rounded-xl font-bold disabled:opacity-50"
                >
                  {isLedgerLoading ? 'جاري الحفظ...' : editingId ? 'حفظ التعديل' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
