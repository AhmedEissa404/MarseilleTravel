import { Pencil, Trash2, Download, Loader2 } from 'lucide-react';
import { BrandLoader } from './BrandLoader';
import { usePager } from '../services/usePager';
import Pager from './Pager';
import { notifyError, notifyInfo } from '../services/notify';
import { confirmDialog } from '../services/dialog';
import { useState, useEffect, useMemo, useRef } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  StudentRegistration,
  DispatchLine,
  StudentDispatchSettings,
  BusTripAssignment,
} from '../types/studentDispatch';
import {
  Driver, Vehicle, AcademicTerm, StudentSubscription, StudentWithdrawal,
  UniversityExpense, ExternalDebt, FormRegistration,
} from '../types';
import {
  addStudentSubscription,
  deleteStudentSubscription,
  getStudentSubscriptions,
  getDrivers,
  getVehicles,
  updateStudentSubscription,
  getAcademicTerms,
  saveAcademicTerm,
  getStudentWithdrawals,
  addStudentWithdrawal,
  updateStudentWithdrawal,
  deleteStudentWithdrawal,
  getUniversityExpenses,
  addUniversityExpense,
  updateUniversityExpense,
  deleteUniversityExpense,
  getExternalDebts,
  addExternalDebt,
  updateExternalDebt,
  deleteExternalDebt,
  getFormRegistrations,
  addFormRegistration,
  updateFormRegistration,
  deleteFormRegistration,
} from '../services/database';
import {
  buildUniversityDashboard,
  canonicalUniversity,
  dedupeImport,
  dedupeFormRegistrations,
  expenseWeekLabel,
  parseUniversityWorkbook,
  DEFAULT_TERM_ID,
  EXPENSE_CATEGORIES,
  SOURCE_CHANNELS,
  UNIVERSITY_NAMES,
  type WorkbookImport,
} from '../services/universitySubscriptions';
import { validateSpreadsheetFile, spreadsheetBytesLookValid, assertSheetSize, validateImageFile, imageBytesLookValid, MAX_RECEIPT_IMAGE_BYTES } from '../utils/fileGuards';
import {
  getDispatchSettings,
  saveDispatchSettings,
  clearStoredDispatchData,
  getStoredBusTrips,
  saveStoredBusTrips,
  getStoredDispatchData,
  saveStoredDispatchData,
  fetchGoogleSheetRegistrations,
  fetchSubscriptionFormRegistrations,
  syncDispatchRegistrations,
  canonicalizeDispatchRiders,
  dispatchVisibilityTarget,
  subscriptionFromFormRegistration,
  parseUploadedFile,
  cleanPhoneNumber,
  normalizeText,
  parseMoney,
  registrationToSubscription,
  subscriptionRemaining,
  effectiveSubscriptionAmounts,
  subscriptionStatus,
  SUBSCRIPTION_STATUS_LABEL,
  summarizeByCollector,
  summarizeLedgerTotals,
  remainingPaymentError,
  mergeEditedRegistration,
  subscriptionToRegistration,
  buildRemainingReport,
} from '../services/studentDispatchService';
import type { CollectorSummary, RemainingRow } from '../services/studentDispatchService';
import { printDriverSheets, PrintableBusSheet } from '../utils/printDriverSheet';
import { printOfficialReport } from '../utils/printReport';
import { formatDateArabic, getTodayString } from '../utils/arabic';
import { sanitizeSpreadsheetRecords } from '../utils/fileGuards';
import { UniversityDashboardPanel, WithdrawalsPanel, ExpensesPanel, moneyText as panelMoney } from './UniversityPanels';
import StudentRegistrationLink from './StudentRegistrationLink';
import { arabicUserError } from '../services/notify';
import { buildFormPhotoIndex, resolveSubscriptionPhotoUrl, studentPhotoInitials, studentPhotoUrlCandidates } from '../utils/studentPhoto';
import { getStudentCards, issueStudentCard, revokeStudentCard } from '../services/studentCards';
import {
  activeCardForStudent,
  duplicateStudentRows,
  isStudentCardIssued,
  planImportedCardIssues,
  studentIdentityKey,
  type StudentCard,
} from '../utils/studentCard';
import { buildPrintShopStudentZip, buildPrintShopZip, type PrintShopStudent } from '../utils/printShopExport';
import type { PrintableStudentCard } from '../utils/printStudentCards';

/** YYYY-MM-DD -> DD/MM/YYYY for the remaining-balances table. */
function dmy(iso: string): string {
  const [year, month, day] = String(iso || '').split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(iso || '');
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One form for adding and for editing: same fields either way. */
interface StudentForm {
  name: string;
  number: string;
  phone: string;
  station: string;
  uni: string;
  type: string;
  price: string;
  paid: string;
  method: string;
  receiver: string;
  card: boolean;
  date: string;
  notes: string;
  source: string;
  status: string;
  receiptUrl: string;
  photoUrl: string;
  idPhotoUrl: string;
}

function emptyStudentForm(): StudentForm {
  return {
    name: '',
    number: '',
    phone: '',
    station: '',
    uni: '',
    type: 'جامعي',
    price: '',
    paid: '',
    method: '',
    receiver: '',
    card: false,
    date: toLocalDateString(new Date()),
    notes: '',
    source: 'يدوي',
    status: '',
    receiptUrl: '',
    photoUrl: '',
    idPhotoUrl: '',
  };
}

function moneyText(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/**
 * The student's actual personal photo beside their name. Google Forms photo
 * links are converted to a displayable Drive thumbnail; if the image is
 * missing or cannot load, initials replace the old empty circle.
 */
function StudentPhotoAvatar({
  name,
  photoUrl,
  className = 'h-9 w-9',
}: {
  name: string;
  photoUrl?: string | null;
  className?: string;
}) {
  const candidates = useMemo(() => studentPhotoUrlCandidates(photoUrl), [photoUrl]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  // A new student/photo starts the fallback chain from the beginning.
  useEffect(() => {
    setCandidateIndex(0);
    setLoaded(false);
  }, [photoUrl]);

  const src = candidates[candidateIndex] ?? '';
  const advance = () => {
    setLoaded(false);
    setCandidateIndex((index) => index + 1);
  };

  return (
    <span
      aria-label={name ? `الصورة الشخصية لـ ${name}` : 'الصورة الشخصية'}
      className={`${className} relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-brand-50 text-2xs font-bold text-brand-800`}
    >
      {studentPhotoInitials(name)}
      {src ? (
        <img
          key={src}
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={advance}
          onLoad={(event) => {
            // Drive sometimes answers with an HTML/login page that "loads"
            // as a zero-size image; treat that as a failure and move on.
            if (event.currentTarget.naturalWidth > 0) setLoaded(true);
            else advance();
          }}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : null}
    </span>
  );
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
    | 'dashboard' | 'all_students' | 'remaining' | 'withdrawals' | 'expenses'
    | 'dispatch' | 'sheet_connect'
  >('dashboard');

  // Core Data
  const [settings, setSettings] = useState<StudentDispatchSettings>(() => getDispatchSettings());
  // Filled from the ledger in Supabase by loadLedger below.
  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  // فورم الخطوط riders for the selected day: line + ride time, dispatch only.
  // These are NOT subscriptions and never touch the money ledger.
  const [dispatchRegistrations, setDispatchRegistrations] = useState<StudentRegistration[]>([]);
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [selectedTermId, setSelectedTermId] = useState<string>(DEFAULT_TERM_ID);
  const [rawSubscriptions, setRawSubscriptions] = useState<StudentSubscription[]>([]);
  const [withdrawals, setWithdrawals] = useState<StudentWithdrawal[]>([]);
  const [uniExpenses, setUniExpenses] = useState<UniversityExpense[]>([]);
  const [externalDebts, setExternalDebts] = useState<ExternalDebt[]>([]);
  const [formRegistrations, setFormRegistrations] = useState<FormRegistration[]>([]);
  const [studentCards, setStudentCards] = useState<Map<string, StudentCard>>(new Map());
  const [cardsUnavailable, setCardsUnavailable] = useState<boolean>(false);
  const [isCardBusy, setIsCardBusy] = useState<boolean>(false);
  const [cardProgress, setCardProgress] = useState<string>('');
  const [printShopDownloadId, setPrintShopDownloadId] = useState<string>('');
  const [termForm, setTermForm] = useState({ name: '', year: '' });
  const [showTermForm, setShowTermForm] = useState(false);
  const [ledgerFilters, setLedgerFilters] = useState({ university: '', type: '', source: '', status: '' });
  const [withdrawalForm, setWithdrawalForm] = useState({ id: '', name: '', university: '', paid: '', refunded: '', source: '', date: toLocalDateString(new Date()), notes: '' });
  const [expenseForm, setExpenseForm] = useState({ id: '', category: 'مصاريف الشركة', description: '', amount: '', periodType: 'date' as 'date' | 'week', date: toLocalDateString(new Date()), weekFrom: '', weekTo: '', paidBy: '', notes: '' });
  const [debtForm, setDebtForm] = useState({ id: '', title: '', amount: '', date: '', notes: '', settled: false });
  const [importPreview, setImportPreview] = useState<WorkbookImport | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [formSearch, setFormSearch] = useState('');
  const [paymentRow, setPaymentRow] = useState<RemainingRow | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [isPaymentBusy, setIsPaymentBusy] = useState<boolean>(false);
  const paymentBusyRef = useRef<boolean>(false);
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
      const subs = await getStudentSubscriptions({ to: asOf, termId: selectedTermId });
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

  // البواقي ظاهرة على طول: أول ما التاب يفتح، ومع أي تغيير في التاريخ أو المحصّل.
  useEffect(() => {
    if (activeMainTab !== 'remaining') return;
    void loadRemaining(remainingAsOf, remainingCollector);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMainTab, remainingAsOf, remainingCollector, selectedTermId]);

  /** One file for everyone with a remaining balance. */
  const exportRemaining = async () => {
    const source = remainingAllRows;
    if (source.length === 0) {
      setRemainingError('مفيش بواقي تتصدّر للاختيار ده.');
      return;
    }
    const sheetRows = source.map((row, index) => ({
      'م': index + 1,
      'الطالب': row.name,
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
      'الموبايل': '',
      'البلد': '',
      'الجامعة': '',
      'تاريخ الاشتراك': '',
      'الاشتراك': source.reduce((sum, row) => sum + row.price, 0),
      'المدفوع': source.reduce((sum, row) => sum + row.paid, 0),
      'الباقي': Math.round(total * 100) / 100,
      'المحصّل': '',
    });
    const { utils, writeFile } = await import('xlsx');
    const ws = utils.json_to_sheet(sanitizeSpreadsheetRecords(sheetRows));
    const wb = utils.book_new();
    const sheetName = 'بواقي كل الطلبة';
    utils.book_append_sheet(wb, ws, sheetName);
    const suffix = 'كل_الطلبة';
    writeFile(wb, `بواقي_${suffix}_${remainingAsOf}.xlsx`);
  };
  const [isLedgerLoading, setIsLedgerLoading] = useState<boolean>(false);

  const setField = <K extends keyof StudentForm>(key: K, value: StudentForm[K]) =>
    setStudentForm((prev) => ({ ...prev, [key]: value }));

  // The three numbers at the top of the ledger, grouped per student
  // exactly like the dashboard so the two can never disagree.
  const ledgerTotals = useMemo(() => summarizeLedgerTotals(registrations), [registrations]);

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

  const selectedTerm = terms.find((t) => t.id === selectedTermId);

  // Everything in this section is scoped to the selected term. Adding a term
  // never touches another term's rows.
  const loadLedger = async (termId = selectedTermId) => {
    setIsLedgerLoading(true);
    try {
      const [rows, wRows, eRows, dRows, fRows] = await Promise.all([
        getStudentSubscriptions({ termId }),
        getStudentWithdrawals(termId).catch(() => [] as StudentWithdrawal[]),
        getUniversityExpenses(termId).catch(() => [] as UniversityExpense[]),
        getExternalDebts(termId).catch(() => [] as ExternalDebt[]),
        getFormRegistrations(termId).catch(() => [] as FormRegistration[]),
      ]);
      // Cards are optional until the card migration runs: a missing table
      // leaves the map empty and the ID checkbox shows it needs setup.
      try {
        setStudentCards(await getStudentCards());
        setCardsUnavailable(false);
      } catch {
        setStudentCards(new Map<string, StudentCard>());
        setCardsUnavailable(true);
      }
      setRawSubscriptions(rows);
      setRegistrations(rows.map((row) => subscriptionToRegistration(row, settings)));
      setWithdrawals(wRows);
      setUniExpenses(eRows);
      setExternalDebts(dRows);
      setFormRegistrations(fRows);
      setLedgerError(null);
    } catch (err: any) {
      setRawSubscriptions([]);
      setRegistrations([]);
      setLedgerError(arabicUserError(err, 'مش قادر أفتح كشف الاشتراكات. حاول تاني.'));
    } finally {
      setIsLedgerLoading(false);
    }
  };

  useEffect(() => {
    void (async () => {
      const loaded = await getAcademicTerms();
      setTerms(loaded);
      const active = loaded.find((t) => t.is_active) || loaded[0];
      const termId = active?.id || DEFAULT_TERM_ID;
      setSelectedTermId(termId);
      await loadLedger(termId);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeTerm = async (termId: string) => {
    setSelectedTermId(termId);
    setRemainingLoaded(false);
    await loadLedger(termId);
  };

  const handleAddTerm = async () => {
    const name = termForm.name.trim();
    const year = termForm.year.trim();
    if (!name || !year) {
      notifyError('اكتب اسم الترم والسنة الدراسية.');
      return;
    }
    try {
      const term = await saveAcademicTerm({
        id: '',
        name,
        academic_year: year,
        is_active: false,
        sort_order: Math.max(0, ...terms.map((t) => t.sort_order || 0)) + 1,
      });
      const next = [...terms.filter((t) => t.id !== term.id), term].sort((a, b) => a.sort_order - b.sort_order);
      setTerms(next);
      setTermForm({ name: '', year: '' });
      setShowTermForm(false);
      await changeTerm(term.id);
      notifyInfo(`اتضاف ${name} ${year}.`);
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أضيف الترم. حاول تاني.'));
    }
  };

  const handleRenameTerm = async () => {
    if (!selectedTerm) return;
    const name = termForm.name.trim() || selectedTerm.name;
    const year = termForm.year.trim() || selectedTerm.academic_year;
    try {
      const saved = await saveAcademicTerm({ ...selectedTerm, name, academic_year: year });
      setTerms(terms.map((t) => (t.id === saved.id ? saved : t)));
      setShowTermForm(false);
      notifyInfo('اتحفظ اسم الترم.');
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أعدل الترم. حاول تاني.'));
    }
  };

  const handleActivateTerm = async () => {
    if (!selectedTerm || selectedTerm.is_active) return;
    try {
      const updated: AcademicTerm[] = [];
      for (const term of terms) {
        updated.push(await saveAcademicTerm({ ...term, is_active: term.id === selectedTerm.id }));
      }
      setTerms(updated.sort((a, b) => a.sort_order - b.sort_order));
      notifyInfo(`بقى ${selectedTerm.name} هو الترم الحالي.`);
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أفعّل الترم. حاول تاني.'));
    }
  };

  // The buses are a day's work, not money: those stay on this device.
  useEffect(() => {
    setBusTrips(getStoredBusTrips(selectedDate));
    // Older syncs may have stored «06:30 صباحاً» while the time tabs filter
    // by «06:30 ص» — canonicalize so stored names are visible again.
    setDispatchRegistrations(
      canonicalizeDispatchRiders(getStoredDispatchData(selectedDate), getDispatchSettings())
    );
    setSyncNotice(null);
  }, [selectedDate]);

  // Current selected line config
  const currentLine = useMemo(() => {
    return settings.lines.find((l) => l.id === selectedLineId) || settings.lines[0];
  }, [settings.lines, selectedLineId]);

  // Students on the current line and selected time slot
  const currentSlotStudents = useMemo(() => {
    return dispatchRegistrations.filter(
      (s) => s.lineId === selectedLineId && s.timeSlot === selectedSlot
    );
  }, [dispatchRegistrations, selectedLineId, selectedSlot]);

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
        await addStudentSubscription(registrationToSubscription({
          ...row,
          termId: selectedTermId,
          sourceChannel: row.sourceChannel || 'يدوي',
        }));
        added += 1;
      } catch {
        failed += 1;
      }
    }
    await loadLedger();
    setIsLedgerLoading(false);
    setSyncNotice(`اتضاف ${added} صف${failed > 0 ? `، وفشل ${failed}` : ''}.`);
  };

  // فورم الخطوط sync: riders per line/time into the day's dispatch list ONLY.
  // This must never create a financial subscription.
  const handleSyncDispatchSheet = async () => {
    if (!settings.dispatchGoogleSheetUrl) {
      setSyncNotice('الصق رابط شيت فورم الخطوط الأول.');
      return;
    }
    setIsSyncing(true);
    setSyncNotice('جاري جلب ركاب فورم الخطوط...');
    try {
      const res = await fetchGoogleSheetRegistrations(settings.dispatchGoogleSheetUrl, settings);
      if (!res.success) {
        setSyncNotice(res.message);
        return;
      }
      if (res.registrations.length === 0) {
        // An empty sheet must not wipe the day's riders.
        setSyncNotice('مفيش ركاب في شيت فورم الخطوط.');
        return;
      }
      const { merged, added, updated, removed } = syncDispatchRegistrations(dispatchRegistrations, res.registrations);
      setDispatchRegistrations(merged);
      saveStoredDispatchData(selectedDate, merged);
      // Show the synced names: if the open line/time has none of them, jump
      // to the first synced rider's line/time instead of an empty table.
      const target = dispatchVisibilityTarget(
        res.registrations.length > 0 ? res.registrations : merged,
        selectedLineId,
        selectedSlot,
        settings
      );
      if (target) {
        if (target.lineId === 'line-mit-ghamr' || target.lineId === 'line-mit-elamel') {
          setSelectedLineId(target.lineId);
        }
        setSelectedSlot(target.timeSlot);
      }
      setSyncNotice(
        `فورم الخطوط: ${merged.length} راكب في تقسيم خطوط ${selectedDate}` +
        `${added > 0 ? `، اتضاف ${added}` : ''}` +
        `${updated > 0 ? `، اتعدل ${updated}` : ''}` +
        `${removed > 0 ? `، اتحذف ${removed}` : ''}` +
        `${res.skippedCount > 0 ? `، و${res.skippedCount} من غير موعد اتسابوا` : ''}.`
      );
    } catch {
      setSyncNotice('حدث خطأ أثناء مزامنة فورم الخطوط.');
    } finally {
      setIsSyncing(false);
    }
  };

  // فورم الاشتراك sync: subscription responses (data + receipt + personal
  // photo for the ID card) into form_registrations. Not lines, not ride times.
  const handleSyncSubscriptionForm = async () => {
    if (!settings.subscriptionFormGoogleSheetUrl) {
      setSyncNotice('الصق رابط شيت فورم الاشتراك الأول.');
      return;
    }
    setIsSyncing(true);
    setSyncNotice('جاري جلب ردود فورم الاشتراك...');
    try {
      const res = await fetchSubscriptionFormRegistrations(settings.subscriptionFormGoogleSheetUrl, selectedTermId);
      if (!res.success) {
        setSyncNotice(res.message);
        return;
      }
      const { fresh, duplicates } = dedupeFormRegistrations(res.registrations, formRegistrations);
      let added = 0;
      let failed = 0;
      for (const row of fresh) {
        try { await addFormRegistration(row); added += 1; } catch { failed += 1; }
      }
      await loadLedger();
      setSyncNotice(
        `فورم الاشتراك: اتضاف ${added} رد جديد` +
        `${duplicates + res.duplicateCount > 0 ? `، و${duplicates + res.duplicateCount} متكرر اتساب` : ''}` +
        `${failed > 0 ? `، وفشل ${failed}` : ''}.`
      );
    } catch {
      setSyncNotice('حدث خطأ أثناء مزامنة فورم الاشتراك.');
    } finally {
      setIsSyncing(false);
    }
  };

  // Create or link a subscription from a فورم الاشتراك response, carrying the
  // receipt + personal photo (for the ID card). No line, no ride time.
  const handleCreateOrLinkFromForm = async (row: FormRegistration) => {
    const match = rawSubscriptions.find((sub) =>
      (row.phone && sub.phone === row.phone) ||
      normalizeText(sub.student_name) === normalizeText(row.student_name));
    const ok = await confirmDialog({
      title: match ? 'ربط الرد باشتراك موجود' : 'إنشاء اشتراك من فورم الاشتراك',
      message: match
        ? `هيتربط رد ${row.student_name} باشتراكه الموجود، والصورة الشخصية والإيصال هيتنقلوا للاشتراك لو مش موجودين.`
        : `هيتعمل اشتراك جديد ل${row.student_name} ببياناته وصورته الشخصية وإيصال الدفع من الفورم. سعر الاشتراك والمدفوع هيبقوا صفر لحد ما تملاهم من الكشف. مفيش خط ولا ميعاد ركوب في الاشتراك.`,
      confirmText: match ? 'ربط' : 'إنشاء اشتراك',
      destructive: false,
    });
    if (!ok) return;
    try {
      let subscriptionId = match?.id;
      if (match) {
        await updateStudentSubscription(match.id, {
          receipt_url: match.receipt_url || row.receipt_url || '',
          photo_url: match.photo_url || row.photo_url || '',
          id_photo_url: match.id_photo_url || row.id_photo_url || '',
        });
      } else {
        const created = await addStudentSubscription(subscriptionFromFormRegistration(row, selectedTermId));
        subscriptionId = created.id;
      }
      await updateFormRegistration(row.id, {
        matched_subscription_id: subscriptionId || null,
        status: match ? 'متطابق' : 'اتعمل اشتراك',
      });
      await loadLedger();
      notifyInfo(match ? 'اتربط الرد بالاشتراك.' : 'اتعمل الاشتراك من فورم الاشتراك.');
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أعمل/أربط الاشتراك من الرد ده.'));
    }
  };

  // Upload Excel: Ahmed's term workbook is previewed first, never written blind.
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSyncing(true);
    setSyncNotice('جاري قراءة الملف...');
    setImportPreview(null);
    try {
      const refusal = validateSpreadsheetFile(file);
      if (refusal) throw new Error(refusal);
      const buffer = await file.arrayBuffer();
      if (!spreadsheetBytesLookValid(file.name, new Uint8Array(buffer.slice(0, 8192)))) {
        throw new Error('الملف ده مش ملف إكسيل حقيقي. اختار ملف xlsx أو xls أو csv سليم.');
      }
      const { read, utils } = await import('xlsx');
      const workbook = read(buffer, { type: 'array', cellDates: true });
      const sheets: Record<string, unknown[][]> = {};
      for (const name of workbook.SheetNames) {
        const rows = utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' }) as unknown[][];
        assertSheetSize(rows as any[][], name);
        sheets[name] = rows;
      }
      const parsed = parseUniversityWorkbook(sheets, selectedTermId);
      const total = parsed.subscriptions.length + parsed.withdrawals.length + parsed.expenses.length
        + parsed.externalDebts.length + parsed.formRegistrations.length;
      if (total > 0) {
        setImportPreview(parsed);
        setImportFileName(file.name);
        setSyncNotice('اتقرا الملف.');
      } else {
        const res = await parseUploadedFile(file, settings);
        if (res.success) {
          setSyncNotice(`تم قراءة (${res.registrations.length}) طالب من الملف.`);
          await importIntoLedger(res.registrations, 'الملف');
        } else {
          setSyncNotice(res.message);
        }
      }
    } catch (err: any) {
      setSyncNotice(arabicUserError(err, 'تعذر قراءة الملف. اتأكد إنه ملف اشتراكات سليم وحاول تاني.'));
    } finally {
      setIsSyncing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const importSummary = useMemo(() => {
    if (!importPreview) return null;
    const subs = dedupeImport(importPreview.subscriptions, rawSubscriptions);
    const w = dedupeImport(importPreview.withdrawals, withdrawals);
    const ex = dedupeImport(importPreview.expenses, uniExpenses);
    const debts = dedupeImport(importPreview.externalDebts, externalDebts);
    const form = dedupeFormRegistrations(importPreview.formRegistrations, formRegistrations);
    return { subs, w, ex, debts, form };
  }, [importPreview, rawSubscriptions, withdrawals, uniExpenses, externalDebts, formRegistrations]);

  const handleCommitImport = async () => {
    if (!importPreview || !importSummary) return;
    const freshCount = importSummary.subs.fresh.length + importSummary.w.fresh.length
      + importSummary.ex.fresh.length + importSummary.debts.fresh.length + importSummary.form.fresh.length;
    // Students the workbook marks «كارنيه طلع» get a real card on import;
    // a re-import with no fresh rows still completes any missing cards.
    const pendingCards = cardsUnavailable ? [] : planImportedCardIssues(rawSubscriptions, studentCards);
    if (freshCount === 0 && pendingCards.length === 0) {
      setSyncNotice('كل صفوف الملف موجودة في الترم ده بالفعل، مفيش حاجة تتضاف.');
      return;
    }
    const ok = await confirmDialog({
      title: 'استيراد ملف الترم',
      message: `هيتضاف ${freshCount} صف جديد ل${selectedTerm ? `${selectedTerm.name} ${selectedTerm.academic_year}` : 'الترم المختار'}، والمتكرر هيتساب، وهيتصدر كارنيه لكل طالب معلّم في الملف إنه طلعله كارنيه.`,
      confirmText: 'استيراد',
      destructive: false,
    });
    if (!ok) return;
    setIsImporting(true);
    let added = 0;
    let failed = 0;
    const createdSubs: StudentSubscription[] = [];
    const run = async (rows: unknown[], add: (row: any) => Promise<unknown>) => {
      for (const row of rows) {
        try { await add(row); added += 1; } catch { failed += 1; }
      }
    };
    await run(importSummary.subs.fresh, async (row) => {
      createdSubs.push(await addStudentSubscription(row));
    });
    await run(importSummary.w.fresh, (row) => addStudentWithdrawal(row));
    await run(importSummary.ex.fresh, (row) => addUniversityExpense(row));
    await run(importSummary.debts.fresh, (row) => addExternalDebt(row));
    await run(importSummary.form.fresh, (row) => addFormRegistration(row));
    let cardsIssued = 0;
    let cardsFailed = 0;
    if (!cardsUnavailable) {
      const plan = planImportedCardIssues([...rawSubscriptions, ...createdSubs], studentCards);
      for (const item of plan) {
        try {
          await issueStudentCard(item.subscriptionId, item.siblingIds);
          cardsIssued += 1;
        } catch { cardsFailed += 1; }
      }
    }
    await loadLedger();
    setIsImporting(false);
    setImportPreview(null);
    setSyncNotice(
      `خلص الاستيراد: اتضاف ${added} صف${failed > 0 ? `، وفشل ${failed}` : ''}` +
      `${cardsIssued > 0 ? `، واتصدر ${cardsIssued} كارنيه` : ''}` +
      `${cardsFailed > 0 ? `، وفشل إصدار ${cardsFailed} كارنيه` : ''}.`
    );
  };

  const dashboard = useMemo(
    () => buildUniversityDashboard({
      subscriptions: rawSubscriptions,
      withdrawals,
      expenses: uniExpenses,
      externalDebts,
      formRegistrations,
      // ID counts read the active cards, same as the checkbox; the flag is
      // only a fallback while the card tables are unreachable.
      activeCardSubscriptionIds: cardsUnavailable
        ? undefined
        : [...studentCards.values()]
            .filter((card) => card.status === 'active')
            .map((card) => card.subscription_id),
    }),
    [rawSubscriptions, withdrawals, uniExpenses, externalDebts, formRegistrations, studentCards, cardsUnavailable]
  );

  const saveWithdrawal = async () => {
    if (!withdrawalForm.name.trim()) return notifyError('اكتب اسم الطالب.');
    const payload = {
      term_id: selectedTermId,
      student_name: withdrawalForm.name.trim(),
      university: withdrawalForm.university,
      paid_amount: parseMoney(withdrawalForm.paid),
      refunded_amount: parseMoney(withdrawalForm.refunded),
      source_channel: withdrawalForm.source,
      date: withdrawalForm.date || null,
      notes: withdrawalForm.notes,
    };
    try {
      if (withdrawalForm.id) await updateStudentWithdrawal(withdrawalForm.id, payload);
      else await addStudentWithdrawal(payload);
      setWithdrawalForm({ id: '', name: '', university: '', paid: '', refunded: '', source: '', date: toLocalDateString(new Date()), notes: '' });
      await loadLedger();
      notifyInfo('اتحفظ سحب الاشتراك.');
    } catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحفظ سحب الاشتراك.')); }
  };

  const saveExpense = async () => {
    if (!parseMoney(expenseForm.amount)) return notifyError('اكتب مبلغ المصروف.');
    if (expenseForm.periodType === 'week') {
      if (!expenseForm.weekFrom || !expenseForm.weekTo) return notifyError('حدد الأسبوع من وإلى.');
      if (expenseForm.weekFrom > expenseForm.weekTo) return notifyError('تاريخ بداية الأسبوع بعد نهايته.');
    } else if (!expenseForm.date) return notifyError('حدد التاريخ.');
    const payload = {
      term_id: selectedTermId,
      category: expenseForm.category,
      description: expenseForm.description.trim() || expenseForm.category,
      amount: parseMoney(expenseForm.amount),
      marseille_amount: null,
      mohamed_amount: null,
      date: expenseForm.periodType === 'week' ? expenseForm.weekFrom : expenseForm.date,
      week_label: expenseForm.periodType === 'week' ? expenseWeekLabel(expenseForm.weekFrom, expenseForm.weekTo) : '',
      paid_by: expenseForm.paidBy,
      notes: expenseForm.notes,
    };
    try {
      if (expenseForm.id) await updateUniversityExpense(expenseForm.id, payload);
      else await addUniversityExpense(payload);
      setExpenseForm({ id: '', category: 'مصاريف الشركة', description: '', amount: '', periodType: 'date', date: toLocalDateString(new Date()), weekFrom: '', weekTo: '', paidBy: '', notes: '' });
      await loadLedger();
      notifyInfo('اتحفظ المصروف.');
    } catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحفظ المصروف.')); }
  };

  const saveDebt = async () => {
    if (!debtForm.title.trim() || !parseMoney(debtForm.amount)) return notifyError('اكتب الدين ومبلغه.');
    const payload = {
      term_id: selectedTermId,
      title: debtForm.title.trim(),
      amount: parseMoney(debtForm.amount),
      date: debtForm.date || null,
      notes: debtForm.notes,
      is_settled: debtForm.settled,
    };
    try {
      if (debtForm.id) await updateExternalDebt(debtForm.id, payload);
      else await addExternalDebt(payload);
      setDebtForm({ id: '', title: '', amount: '', date: '', notes: '', settled: false });
      await loadLedger();
      notifyInfo('اتحفظ الدين الخارجي.');
    } catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحفظ الدين.')); }
  };

  const recordRemainingPayment = async () => {
    if (!paymentRow || paymentBusyRef.current) return;
    const amount = parseMoney(paymentAmount);
    const refusal = remainingPaymentError(amount, paymentRow.remaining);
    if (refusal) return notifyError(refusal);
    const row = rawSubscriptions.find((r) => r.id === paymentRow.id);
    if (!row) return;
    paymentBusyRef.current = true;
    setIsPaymentBusy(true);
    try {
      await updateStudentSubscription(row.id, {
        paid_amount: Math.round(((Number(row.paid_amount) || 0) + amount) * 100) / 100,
        later_paid_amount: Math.round(((Number(row.later_paid_amount) || 0) + amount) * 100) / 100,
        last_payment_date: toLocalDateString(new Date()),
      });
      setPaymentRow(null);
      setPaymentAmount('');
      await loadLedger();
      await loadRemaining(remainingAsOf, remainingCollector);
      notifyInfo('اتسجلت الدفعة.');
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أسجل الدفعة.'));
    } finally {
      paymentBusyRef.current = false;
      setIsPaymentBusy(false);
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
    const studentMap = new Map(dispatchRegistrations.map((s) => [s.id, s]));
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
      uni: st.university === 'جامعة غير محددة' ? '' : st.university,
      type: st.subscriptionType || 'جامعي',
      price: st.price === undefined ? '' : String(st.price),
      paid: st.paid === undefined ? '' : String(st.paid),
      method: st.paymentMethod || '',
      receiver: st.collectedBy || '',
      card: isStudentCardIssued(st, registrations, studentCards, !cardsUnavailable),
      date: st.date || toLocalDateString(new Date()),
      notes: st.notes || '',
      source: st.sourceChannel || 'يدوي',
      status: st.registrationStatus || '',
      receiptUrl: st.receiptUrl || '',
      photoUrl: st.photoUrl || '',
      idPhotoUrl: st.idPhotoUrl || '',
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
      // A subscription has no line and no ride time; those are فورم الخطوط only.
      lineId: '',
      timeSlot: '',
      subscriptionType: studentForm.type,
      price,
      paid,
      remaining: subscriptionRemaining(price, paid),
      paymentMethod: studentForm.method.trim(),
      collectedBy: studentForm.receiver.trim(),
      idCardDelivered: studentForm.card,
      notes: studentForm.notes.trim(),
      termId: selectedTermId,
      sourceChannel: studentForm.source,
      registrationStatus: studentForm.status,
      receiptUrl: studentForm.receiptUrl,
      photoUrl: studentForm.photoUrl,
      idPhotoUrl: studentForm.idPhotoUrl,
    };

    setIsLedgerLoading(true);
    try {
      // Editing preserves later_paid_amount/import_key the form does not carry.
      const existing = editingId ? registrations.find((row) => row.id === editingId) : undefined;
      const payload = registrationToSubscription(mergeEditedRegistration(registration, existing));
      const issuedBefore = existing
        ? isStudentCardIssued(existing, registrations, studentCards, !cardsUnavailable)
        : false;
      let savedId = editingId || '';
      if (editingId) {
        await updateStudentSubscription(editingId, payload);
      } else {
        const created = await addStudentSubscription(payload);
        savedId = created.id;
      }
      // The form's card checkbox and student_cards stay one truth: toggling
      // it here issues/revokes the student's one active card.
      if (!cardsUnavailable && studentForm.card !== issuedBefore && savedId) {
        try {
          if (studentForm.card) {
            const siblings = existing
              ? duplicateStudentRows(existing, registrations).map((row) => row.id).filter((id) => id !== savedId)
              : [];
            await issueStudentCard(savedId, siblings);
          } else if (existing) {
            const holderId = activeCardForStudent(existing, registrations, studentCards)?.subscription_id || savedId;
            await revokeStudentCard(holderId, duplicateStudentRows(existing, registrations).map((row) => row.id));
          }
        } catch (cardErr: any) {
          notifyError(arabicUserError(cardErr, 'اتحفظ الطالب، بس الكارنيه ما اتعدلش.'));
        }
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

  const handleImageUpload = (field: 'receiptUrl' | 'photoUrl' | 'idPhotoUrl') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const refusal = validateImageFile(file, MAX_RECEIPT_IMAGE_BYTES);
    if (refusal) { notifyError(refusal); e.target.value = ''; return; }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!imageBytesLookValid(head)) {
      notifyError('الملف ده مش صورة حقيقية. اختار صورة PNG أو JPG أو WebP.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setField(field, String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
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

  // Official names sheet for تقسيم الخطوط: same company header/print style
  // as the rest of the project, but NO signature block at the bottom.
  const handlePrintDispatchNames = async (all: boolean) => {
    const riders = canonicalizeDispatchRiders(dispatchRegistrations, settings);
    const columns = [
      { header: 'م', width: '6%', align: 'center' as const, render: (_row: any, i: number) => String(i + 1) },
      { header: 'الاسم رباعي', width: '34%', key: 'studentName' },
      { header: 'رقم الموبايل', width: '20%', align: 'center' as const, key: 'phone' },
      { header: 'الجامعة', width: '22%', key: 'university' },
      { header: 'الموقف / مكان الركوب', width: '18%', key: 'station' },
    ];
    if (!all) {
      if (currentSlotStudents.length === 0) {
        notifyInfo('لا يوجد طلاب في الخط والميعاد ده للطباعة.');
        return;
      }
      await printOfficialReport({
        title: 'تقسيم الخطوط',
        hideSignatures: true,
        metaItems: [
          { label: 'التاريخ', value: formatDateArabic(selectedDate, true) },
          { label: 'الخط', value: currentLine.name },
          { label: 'الموعد', value: selectedSlot },
          { label: 'عدد الطلاب', value: `${currentSlotStudents.length} طالب` },
        ],
        tables: [{ columns, rows: currentSlotStudents, preserveOrder: true, normalBodyWeight: true }],
      });
      return;
    }
    if (riders.length === 0) {
      notifyInfo('لا يوجد ركاب في تقسيم الخطوط للطباعة.');
      return;
    }
    const tables = settings.lines.flatMap((line) =>
      settings.timeSlots
        .map((slot) => ({
          line,
          slot,
          rows: riders.filter((r) => r.lineId === line.id && r.timeSlot === slot.time),
        }))
        .filter((group) => group.rows.length > 0)
        .map((group) => ({
          title: `${group.line.name} — ميعاد ${group.slot.label} (${group.rows.length} طالب)`,
          columns,
          rows: group.rows,
          preserveOrder: true,
          normalBodyWeight: true,
        }))
    );
    await printOfficialReport({
      title: 'تقسيم الخطوط',
      hideSignatures: true,
      metaItems: [
        { label: 'التاريخ', value: formatDateArabic(selectedDate, true) },
        { label: 'إجمالي الطلاب', value: `${riders.length} طالب` },
      ],
      tables,
    });
  };

  // Export Excel
  const handleExportExcel = async () => {
    const { utils, writeFile } = await import('xlsx');
    if (activeMainTab === 'dispatch') {
      // فورم الخطوط export: riders per line/time, nothing financial.
      if (dispatchRegistrations.length === 0) {
        notifyInfo('لا يوجد ركاب في تقسيم الخطوط لتصديرهم.');
        return;
      }
      // Same order and labels as فورم الخطوط: line, name, phone, university,
      // station, time.
      const data = dispatchRegistrations.map((r, i) => ({
        'م': i + 1,
        'اختيار الخط': r.lineId === 'line-mit-ghamr' ? 'ميت غمر' : r.lineId === 'line-mit-elamel' ? 'ميت العامل' : '',
        'الاسم رباعي': r.studentName,
        'رقم الموبايل': r.phone,
        'الجامعة': r.university,
        'الموقف / مكان الركوب': r.station,
        'الموعد': r.timeSlot,
      }));
      const ws = utils.json_to_sheet(sanitizeSpreadsheetRecords(data));
      const wb = utils.book_new();
      utils.book_append_sheet(wb, ws, 'ركاب الخطوط');
      writeFile(wb, `تقسيم_الخطوط_${selectedDate}.xlsx`);
      return;
    }
    if (registrations.length === 0) {
      notifyInfo('لا توجد بيانات لتصديرها.');
      return;
    }
    // Subscription export: the financial registration only, no line or slot.
    const data = registrations.map((r, i) => {
      const amounts = effectiveSubscriptionAmounts(r.price, r.paid);
      return {
      'م': i + 1,
      'التاريخ': r.date || '',
      'الاسم': r.studentName,
      'الموبايل': r.phone,
      'الجامعة': r.university,
      'نوع الاشتراك': r.subscriptionType || '',
      'البلد': r.station,
      'سعر الاشتراك': amounts.price,
      'المدفوع': amounts.paid,
      'الباقي': amounts.remaining,
      'طريقة الدفع': r.paymentMethod || '',
      'المصدر': r.sourceChannel || '',
      'ID': isStudentCardIssued(r, registrations, studentCards, !cardsUnavailable) ? 'تم التسليم' : 'لم يُسلّم',
      };
    });
    const ws = utils.json_to_sheet(sanitizeSpreadsheetRecords(data));
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, 'اشتراكات الجامعة');
    writeFile(wb, `اشتراكات_الجامعة_${selectedDate}.xlsx`);
  };


  // Search looks at every subscription, then the table draws the first page of
  // what matched, so searching never hides a row that exists.
  // Workbook subscriptions have no photo_url; borrow the personal photo from
  // the matching فورم الاشتراك response (linked id, phone, then exact name).
  const formPhotoIndex = useMemo(() => buildFormPhotoIndex(formRegistrations), [formRegistrations]);
  const subscriptionPhotoUrl = (st: StudentRegistration) => resolveSubscriptionPhotoUrl(st, formPhotoIndex);


  // ID cards: unguessable QR token per student. Reissuing revokes the
  // old token atomically, so a copied old card stops verifying. Duplicate
  // ledger rows of one student share the one active card: the checkbox,
  // dashboard counts, Excel and the edit form all read it the same way.
  const siblingIdsOf = (st: StudentRegistration): string[] =>
    duplicateStudentRows(st, registrations).map((row) => row.id).filter((id) => id !== st.id);
  const issuedFor = (st: StudentRegistration): boolean =>
    isStudentCardIssued(st, registrations, studentCards, !cardsUnavailable);
  const activeCardFor = (st: StudentRegistration): StudentCard | undefined =>
    activeCardForStudent(st, registrations, studentCards);
  // One row per student: duplicate rows never issue/print a second card.
  const uniqueStudentRows = (rows: StudentRegistration[]): StudentRegistration[] => {
    const seen = new Set<string>();
    return rows.filter((row) => {
      const key = studentIdentityKey(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  // Keep the mirrored flag in step locally after issue/revoke.
  const syncLocalIdCardFlag = (st: StudentRegistration, delivered: boolean) => {
    const ids = new Set([st.id, ...siblingIdsOf(st)]);
    setRegistrations((prev) => prev.map((row) => (ids.has(row.id) ? { ...row, idCardDelivered: delivered } : row)));
    setRawSubscriptions((prev) => prev.map((row) => (ids.has(row.id) ? { ...row, id_card_delivered: delivered } : row)));
  };
  // Print-shop photo: his own, a duplicate row's, or the فورم الاشتراك
  // photo linked to any of his rows (Ahmed, 2026-12-22: a photo uploaded
  // on the form link must download with the file).
  const printShopPhotoUrl = (st: StudentRegistration): string => {
    const direct = subscriptionPhotoUrl(st);
    if (direct) return direct;
    for (const sibling of duplicateStudentRows(st, registrations)) {
      const photo = subscriptionPhotoUrl(sibling);
      if (photo) return photo;
    }
    return '';
  };
  const printableCard = (st: StudentRegistration, card: StudentCard): PrintableStudentCard => ({
    card,
    studentName: st.studentName,
    photoUrl: printShopPhotoUrl(st),
    university: st.university,
    subscriptionType: st.subscriptionType || '',
    town: st.station === 'غير محدد' ? '' : st.station,
    termLabel: selectedTerm
      ? `${selectedTerm.name} ${selectedTerm.academic_year}`.trim()
      : '',
  });

  const handleIssueCard = async (st: StudentRegistration) => {
    const existing = studentCards.get(st.id);
    const siblingCard = activeCardFor(st);
    if (siblingCard && siblingCard.subscription_id !== st.id) {
      notifyError('الطالب عنده كارنيه ساري بالفعل.');
      return;
    }
    if (existing?.status === 'active') {
      const ok = await confirmDialog({
        title: 'إعادة إصدار كارنيه',
        message: `هيتعمل كارنيه جديد لـ ${st.studentName} والكارنيه الحالي هيتلغي نهائيًا وأي نسخة منه مش هتتحقق.`,
        confirmText: 'إعادة إصدار',
      });
      if (!ok) return;
    }
    setIsCardBusy(true);
    try {
      const card = await issueStudentCard(st.id, siblingIdsOf(st));
      setStudentCards((prev) => new Map(prev).set(st.id, card));
      syncLocalIdCardFlag(st, true);
      notifyInfo(`اتعمل كارنيه ${st.studentName}.`);
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أصدر الكارنيه. حاول تاني.'));
    } finally {
      setIsCardBusy(false);
    }
  };

  const handleRevokeCard = async (st: StudentRegistration) => {
    const ok = await confirmDialog({
      title: 'إلغاء إصدار ID؟',
      message: `هيتلغي كارنيه ${st.studentName} نهائيًا ومش هيتحقق عند المسح.`,
      confirmText: 'إلغاء الإصدار',
    });
    if (!ok) return;
    setIsCardBusy(true);
    try {
      const holderId = activeCardFor(st)?.subscription_id || st.id;
      await revokeStudentCard(holderId, [st.id, ...siblingIdsOf(st)]);
      setStudentCards(await getStudentCards().catch(() => studentCards));
      syncLocalIdCardFlag(st, false);
      notifyInfo(`اتلغى كارنيه ${st.studentName}.`);
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر ألغي الكارنيه. حاول تاني.'));
    } finally {
      setIsCardBusy(false);
    }
  };

  // ID checkbox: checked = ID طلع. Unchecking is guarded by the confirm
  // dialog in handleRevokeCard, so an accidental click never revokes it;
  // cancelling keeps the box checked because it is controlled by status.
  const handleToggleCard = async (st: StudentRegistration, checked: boolean) => {
    if (isCardBusy || cardsUnavailable) return;
    if (checked) {
      await handleIssueCard(st);
    } else {
      await handleRevokeCard(st);
    }
  };

  const renderIdCheckbox = (st: StudentRegistration) => {
    const issued = issuedFor(st);
    return (
      <label
        className="inline-flex items-center gap-1.5 cursor-pointer select-none"
      >
        <input
          type="checkbox"
          checked={issued}
          disabled={isCardBusy || cardsUnavailable}
          onChange={(event) => handleToggleCard(st, event.target.checked)}
          className="h-4 w-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
          aria-label={`ID ${st.studentName}`}
        />
        <span className={issued ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
          {cardsUnavailable ? 'محتاج إعداد' : issued ? 'طلع' : 'لسه'}
        </span>
      </label>
    );
  };

  // Print-shop package: the shop prints the cards, so it gets one ZIP with
  // the manifest sheet, a QR PNG and the personal photo per shown student.
  const handleExportPrintShop = async () => {
    const rows = filteredLedgerRows;
    if (rows.length === 0) {
      notifyError('مفيش اشتراكات ظاهرة لتصديرها للمطبعة.');
      return;
    }
    const uniqueRows = uniqueStudentRows(rows);
    const missing = uniqueRows.filter((st) => !activeCardFor(st));
    const ok = await confirmDialog({
      title: 'تصدير للمطبعة',
      message: missing.length > 0
        ? `هيتصدر كارنيه جديد لـ ${missing.length} طالب من غير كارنيه ساري، وبعدين يتنزل ملف ZIP فيه بيانات وصور وQR لـ ${uniqueRows.length} طالب الظاهرين تبعته للمطبعة.`
        : `هيتنزل ملف ZIP فيه بيانات وصور وQR لـ ${uniqueRows.length} طالب الظاهرين تبعته للمطبعة.`,
      confirmText: 'تصدير للمطبعة',
      destructive: false,
    });
    if (!ok) return;
    setIsCardBusy(true);
    try {
      const next = new Map(studentCards);
      let issued = 0;
      for (const st of missing) {
        next.set(st.id, await issueStudentCard(st.id, siblingIdsOf(st)));
        syncLocalIdCardFlag(st, true);
        issued += 1;
        setCardProgress(`جاري إصدار الكارنيهات الناقصة: ${issued} من ${missing.length}`);
      }
      setStudentCards(next);
      const students: PrintShopStudent[] = uniqueRows
        .map((st) => {
          const card = activeCardForStudent(st, registrations, next);
          if (!card) return null;
          const printable = printableCard(st, card);
          return { ...printable };
        })
        .filter((item): item is PrintShopStudent => item !== null);
      if (students.length === 0) {
        notifyError('مفيش كارنيهات سارية لتصديرها للمطبعة.');
        return;
      }
      const result = await buildPrintShopZip(students, setCardProgress);
      downloadBlob(result.blob, result.fileName);
      notifyInfo(
        `اتنزل ملف المطبعة: ${result.total} طالب، ${issued} كارنيه جديد، ` +
        `${result.photosDownloaded} صورة شخصية` +
        (result.missingPhotos.length > 0
          ? `، و${result.missingPhotos.length} صورة غير متاحة.`
          : '.')
      );
    } catch (err: any) {
      notifyError(arabicUserError(err, 'مش قادر أكمل تصدير ملف المطبعة. حاول تاني.'));
    } finally {
      setIsCardBusy(false);
      setCardProgress('');
    }
  };

  // One student for the print shop: issue only when there is no active
  // card, then download that student's own ZIP with data, QR and photo.
  const handleDownloadPrintShopStudent = async (st: StudentRegistration) => {
    if (isCardBusy) return;
    setIsCardBusy(true);
    setPrintShopDownloadId(st.id);
    try {
      let card = activeCardFor(st);
      let issued = false;
      if (!card) {
        setCardProgress(`جاري إصدار كارنيه ${st.studentName}...`);
        card = await issueStudentCard(st.id, siblingIdsOf(st));
        issued = true;
        setStudentCards((prev) => new Map(prev).set(st.id, card as StudentCard));
        syncLocalIdCardFlag(st, true);
      }
      const result = await buildPrintShopStudentZip(
        { ...printableCard(st, card) },
        setCardProgress,
      );
      downloadBlob(result.blob, result.fileName);
      notifyInfo(
        `اتنزل ملف ${st.studentName} للمطبعة` +
        (issued ? ' بعد إصدار كارنيه جديد' : '') +
        (result.photoDownloaded ? '.' : '، والصورة الشخصية غير متاحة.')
      );
    } catch (err: any) {
      notifyError(arabicUserError(err, `مش قادر أنزل ملف ${st.studentName} للمطبعة. حاول تاني.`));
    } finally {
      setIsCardBusy(false);
      setPrintShopDownloadId('');
      setCardProgress('');
    }
  };

  const filteredLedgerRows = useMemo(() => {
    const term = searchTerm.trim();
    return registrations.filter((st) => {
      if (ledgerFilters.university && canonicalUniversity(st.university) !== ledgerFilters.university) return false;
      if (ledgerFilters.type && (st.subscriptionType || '') !== ledgerFilters.type) return false;
      if (ledgerFilters.source && (st.sourceChannel || '') !== ledgerFilters.source) return false;
      if (ledgerFilters.status) {
        const status = (st.registrationStatus || '').includes('سحب')
          ? (st.registrationStatus || '')
          : SUBSCRIPTION_STATUS_LABEL[subscriptionStatus(st.price, st.paid)];
        if (!status.includes(ledgerFilters.status)) return false;
      }
      if (!term) return true;
      const needle = normalizeText(term);
      return [st.studentName, st.phone || '', st.station, st.studentNumber || '', st.university || '', st.sourceChannel || '']
        .some((value) => normalizeText(value).includes(needle) || value.includes(term));
    });
  }, [registrations, searchTerm, ledgerFilters]);
  const ledgerPager = usePager(filteredLedgerRows, 50, true);
  const shownLedgerRows = ledgerPager.items;

  // A new search starts from the first page again.
  useEffect(() => {
    setLedgerRowLimit(200);
  }, [searchTerm]);

  return (
    <div className="uni-subs space-y-3 sm:space-y-5 pb-16 text-slate-800" dir="rtl">
      {/* Section header: term first, everything below is scoped to it. */}
      <div className="bg-white rounded-xl p-4 border border-line shadow-card space-y-3">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink sm:text-2xl">اشتراكات الجامعة</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold text-slate-600" htmlFor="academic-term">الترم</label>
            <select
              id="academic-term"
              value={selectedTermId}
              onChange={(e) => void changeTerm(e.target.value)}
              className="min-h-10 px-3 bg-canvas border border-line rounded-xl text-xs font-bold outline-none"
            >
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name} · {term.academic_year}{term.is_active ? ' (الحالي)' : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => { setTermForm({ name: '', year: '' }); setShowTermForm(!showTermForm); }}
              className="min-h-10 px-3 bg-slate-100 hover:bg-slate-200 text-ink rounded-xl text-xs font-bold border border-line">
              + إضافة ترم
            </button>
            {selectedTerm && !selectedTerm.is_active && (
              <button type="button" onClick={() => void handleActivateTerm()}
                className="min-h-10 px-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">
                خليه الترم الحالي
              </button>
            )}
            {activeMainTab === 'dispatch' && (
              <>
                <div className="flex w-full flex-wrap items-center bg-slate-100 p-1 rounded-xl border border-line text-xs font-bold sm:w-auto">
                  <button onClick={() => setSelectedDate(getTodayString())}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${selectedDate === getTodayString() ? 'bg-white text-ink shadow-card' : 'text-slate-600'}`}>
                    تشغيل اليوم
                  </button>
                  <button onClick={() => setSelectedDate(getTomorrowString())}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${selectedDate === getTomorrowString() ? 'bg-white text-ink shadow-card' : 'text-slate-600'}`}>
                    تشغيل الغد
                  </button>
                  <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)}
                    className="min-w-[8.5rem] flex-1 bg-transparent px-2 py-0.5 text-xs font-bold text-slate-700 outline-none cursor-pointer sm:flex-none" />
                </div>
                {/* توزيع الباصات متوقف مؤقتًا بطلب أحمد: الشاشة بتعرض عدد الطلاب وقائمتهم لكل خط وميعاد بس، والفريق بيقسم الباصات بنفسه. الكود متساب زي ما هو عشان يرجع لو احتجناه.
                <button onClick={handlePrintAllBuses}
                  className="min-h-10 px-3.5 bg-slate-100 hover:bg-slate-200 text-ink rounded-xl text-xs font-bold border border-slate-300">
                  طباعة أوراق اليوم
                </button>
                */}
              </>
            )}
          </div>
        </div>
        {showTermForm && (
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">اسم الترم</label>
              <input value={termForm.name} onChange={(e) => setTermForm({ ...termForm, name: e.target.value })} className="min-h-10 px-3 bg-canvas border border-line rounded-xl text-xs font-bold outline-none" />
            </div>
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">السنة الدراسية</label>
              <input value={termForm.year} onChange={(e) => setTermForm({ ...termForm, year: e.target.value })} className="min-h-10 px-3 bg-canvas border border-line rounded-xl text-xs font-bold outline-none" dir="ltr" />
            </div>
            <button type="button" onClick={() => void handleAddTerm()}
              className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">إضافة ترم جديد</button>
            <button type="button" onClick={() => void handleRenameTerm()}
              className="min-h-10 px-4 bg-white hover:bg-canvas text-ink rounded-xl text-xs font-bold border border-line">حفظ كتعديل للترم الحالي</button>
          </div>
        )}
      </div>

      {syncNotice && (
        <div className="p-3 rounded-xl bg-slate-100 border border-slate-300 text-xs font-medium text-slate-800 flex items-center justify-between">
          <span>{syncNotice}</span>
          <button onClick={() => setSyncNotice(null)} className="text-slate-500 hover:text-slate-800 font-bold px-1">×</button>
        </div>
      )}

      {/* Sub-tabs: university tabs first, then line division after the
          subscription form, set apart by a slim divider; actions far left. */}
      <div className="flex flex-wrap sm:flex-nowrap items-center border-b border-line bg-white rounded-t-xl px-2 sm:px-4 pt-1 sm:overflow-x-auto">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-0.5 sm:gap-1 sm:whitespace-nowrap">
          {([
            ['dashboard', 'لوحة التحكم'],
            ['all_students', `الاشتراكات (${registrations.length})`],
            ['remaining', 'البواقي'],
            ['withdrawals', 'سحب الاشتراك'],
            ['expenses', 'المصاريف'],
            ['sheet_connect', 'فورم الاشتراك'],
          ] as const).map(([id, label]) => (
            <button key={id} onClick={() => setActiveMainTab(id)}
              className={`py-2.5 sm:py-3 px-2 sm:px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
                activeMainTab === id ? 'border-brand-700 text-ink' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center sm:whitespace-nowrap ps-1 sm:ps-2">
          <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 rounded-full bg-gradient-to-b from-transparent via-slate-300 to-transparent" />
          <button onClick={() => setActiveMainTab('dispatch')}
            className={`py-2.5 sm:py-3 px-2 sm:px-4 text-xs font-bold border-b-2 transition cursor-pointer ${
              activeMainTab === 'dispatch' ? 'border-brand-700 text-ink' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}>
            تقسيم الخطوط
          </button>
        </div>
        <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2 ps-2 sm:flex-nowrap sm:whitespace-nowrap sm:ps-4 py-1 sm:py-0">
          {activeMainTab === 'all_students' && (
            <button onClick={openAddStudent}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md text-xs font-bold border border-line">
              + إضافة اشتراك
            </button>
          )}
          {activeMainTab === 'dispatch' && (
            <button onClick={async () => {
                if (await confirmDialog({ title: 'تصفير اليوم', message: 'هيتمسح ركاب اليوم ده من تقسيم الخطوط بس، الاشتراكات زي ما هي.', confirmText: 'تصفير' })) {
                  clearStoredDispatchData(selectedDate);
                  setBusTrips([]);
                  setDispatchRegistrations([]);
                }
              }}
              className="px-2.5 py-1 text-slate-600 hover:text-slate-800 text-xs font-medium">
              تصفير اليوم
            </button>
          )}
          <button onClick={() => void handleExportExcel().catch(() => notifyError('مش عارف أنزّل ملف الإكسل. حاول تاني.'))}
            className="download-action inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold">
            <Download className="w-3.5 h-3.5" aria-hidden /> تصدير Excel
          </button>
        </div>
      </div>

      {activeMainTab === 'dashboard' && (
        <UniversityDashboardPanel
          dashboard={dashboard}
          termLabel={selectedTerm ? `${selectedTerm.name} ${selectedTerm.academic_year}` : ''}
          onNavigate={(tab) => setActiveMainTab(tab)}
        />
      )}

      {activeMainTab === 'withdrawals' && (
        <WithdrawalsPanel
          rows={withdrawals}
          form={withdrawalForm}
          setForm={setWithdrawalForm}
          onSave={() => void saveWithdrawal()}
          onDelete={async (row) => {
            if (!(await confirmDialog({ title: 'حذف سحب اشتراك', message: `هيتحذف سحب ${row.student_name}.`, confirmText: 'حذف' }))) return;
            try { await deleteStudentWithdrawal(row.id); await loadLedger(); }
            catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحذف سحب الاشتراك.')); }
          }}
        />
      )}

      {activeMainTab === 'expenses' && (
        <ExpensesPanel
          expenses={uniExpenses}
          debts={externalDebts}
          expenseForm={expenseForm}
          setExpenseForm={setExpenseForm}
          onSaveExpense={() => void saveExpense()}
          onDeleteExpense={async (row) => {
            if (!(await confirmDialog({ title: 'حذف مصروف', message: `هيتحذف ${row.description || row.category} بمبلغ ${panelMoney(row.amount)}.`, confirmText: 'حذف' }))) return;
            try { await deleteUniversityExpense(row.id); await loadLedger(); }
            catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحذف المصروف.')); }
          }}
          debtForm={debtForm}
          setDebtForm={setDebtForm}
          onSaveDebt={() => void saveDebt()}
          onToggleDebtSettled={async (row, settled) => {
            setExternalDebts((rows) => rows.map((d) => (d.id === row.id ? { ...d, is_settled: settled } : d)));
            try { await updateExternalDebt(row.id, { is_settled: settled }); }
            catch (err: any) {
              setExternalDebts((rows) => rows.map((d) => (d.id === row.id ? { ...d, is_settled: row.is_settled } : d)));
              notifyError(arabicUserError(err, 'مش قادر أحدّث الدين.'));
            }
          }}
          onDeleteDebt={async (row) => {
            if (!(await confirmDialog({ title: 'حذف دين خارجي', message: `هيتحذف ${row.title}.`, confirmText: 'حذف' }))) return;
            try { await deleteExternalDebt(row.id); await loadLedger(); }
            catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحذف الدين.')); }
          }}
        />
      )}

      {/* ===================== TAB 1: LINE DISPATCH ===================== */}
      {activeMainTab === 'dispatch' && (
        <div className="space-y-4">
          <section className="bg-white rounded-xl p-4 border border-line space-y-3">
            <h2 className="text-sm font-bold text-ink">فورم الخطوط</h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                aria-label="رابط Google Sheet لفورم الخطوط"
                value={settings.dispatchGoogleSheetUrl}
                onChange={(e) => {
                  const updated = { ...settings, dispatchGoogleSheetUrl: e.target.value.trim() };
                  setSettings(updated);
                  saveDispatchSettings(updated);
                }}
                className="flex-1 px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-mono outline-none"
                dir="ltr"
              />
              <button onClick={() => void handleSyncDispatchSheet()} disabled={isSyncing}
                className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold disabled:opacity-50">
                {isSyncing ? 'جاري الفحص...' : 'مزامنة فورم الخطوط'}
              </button>
            </div>
            <p className="text-2xs text-slate-500">
              ركاب اليوم : {dispatchRegistrations.length} طالب .
            </p>
          </section>
          {/* Line Selection Buttons (Two Lines) */}
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <button
              onClick={() => setSelectedLineId('line-mit-ghamr')}
              className={`p-3.5 rounded-xl border text-right transition cursor-pointer ${
                selectedLineId === 'line-mit-ghamr'
                  ? 'bg-brand-800 text-white border-brand-700 shadow-card'
                  : 'bg-white text-slate-800 border-line hover:bg-canvas'
              }`}
            >
              <div className={`text-xs font-bold ${selectedLineId === 'line-mit-ghamr' ? 'text-brand-100' : 'text-slate-500'}`}>الخط الأول</div>
              <div className="text-sm font-bold mt-0.5">خط ميت غمر</div>
              <div className={`text-[11px] mt-1 ${selectedLineId === 'line-mit-ghamr' ? 'text-brand-100' : 'text-slate-500'}`}>
                إجمالي المسجلين:{' '}
                <strong className={selectedLineId === 'line-mit-ghamr' ? 'text-white' : 'text-ink'}>
                  {dispatchRegistrations.filter((r) => r.lineId === 'line-mit-ghamr').length} طالب
                </strong>
              </div>
            </button>

            <button
              onClick={() => setSelectedLineId('line-mit-elamel')}
              className={`p-3.5 rounded-xl border text-right transition cursor-pointer ${
                selectedLineId === 'line-mit-elamel'
                  ? 'bg-brand-800 text-white border-brand-700 shadow-card'
                  : 'bg-white text-slate-800 border-line hover:bg-canvas'
              }`}
            >
              <div className={`text-xs font-bold ${selectedLineId === 'line-mit-elamel' ? 'text-brand-100' : 'text-slate-500'}`}>الخط الثاني</div>
              <div className="text-sm font-bold mt-0.5">خط ميت العامل</div>
              <div className={`text-[11px] mt-1 ${selectedLineId === 'line-mit-elamel' ? 'text-brand-100' : 'text-slate-500'}`}>
                إجمالي المسجلين:{' '}
                <strong className={selectedLineId === 'line-mit-elamel' ? 'text-white' : 'text-ink'}>
                  {dispatchRegistrations.filter((r) => r.lineId === 'line-mit-elamel').length} طالب
                </strong>
              </div>
            </button>
          </div>

          {/* Time Slots Selector */}
          <div className="bg-white rounded-xl p-3 border border-line flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
           
              <div className="flex flex-wrap items-center gap-1.5">
                {settings.timeSlots.map((slot) => {
                  const countInSlot = dispatchRegistrations.filter(
                    (r) => r.lineId === selectedLineId && r.timeSlot === slot.time
                  ).length;
                  return (
                    <button
                      key={slot.id}
                      onClick={() => setSelectedSlot(slot.time)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                        selectedSlot === slot.time
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-canvas text-slate-700 border-line hover:bg-slate-100'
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
              <span className="font-bold text-ink">{currentSlotStudents.length} طالب</span>
            </div>
          </div>

          {/* Line Overview Stats (Universities & Stations breakdown) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Universities breakdown */}
            <div className="bg-white rounded-xl p-3.5 border border-line space-y-2">
              <span className="text-xs font-bold text-slate-500 block">توزيع الطلاب على الجامعات:</span>
              <div className="flex flex-wrap gap-1.5">
                {universityBreakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">لا يوجد تسجيلات في هذا الميعاد</span>
                ) : (
                  universityBreakdown.map((u) => (
                    <div
                      key={u.uni}
                      className="px-2.5 py-1 rounded-md bg-canvas border border-line text-xs font-bold text-slate-800 flex items-center gap-2"
                    >
                      <span>{u.uni}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-ink font-mono text-[11px]">
                        {u.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Stations breakdown */}
            <div className="bg-white rounded-xl p-3.5 border border-line space-y-2">
              <span className="text-xs font-bold text-slate-500 block">توزيع الطلاب على البلاد:</span>
              <div className="flex flex-wrap gap-1.5">
                {stationBreakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">لا يوجد تسجيلات في هذا الميعاد</span>
                ) : (
                  stationBreakdown.map((s) => (
                    <div
                      key={s.station}
                      className="px-2.5 py-1 rounded-md bg-canvas border border-line text-xs font-bold text-slate-800 flex items-center gap-2"
                    >
                      <span>{s.station}</span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-200 text-ink font-mono text-[11px]">
                        {s.count}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* قائمة طلاب الخط والميعاد المختارين: العدد والقائمة بس، من غير توزيع باصات. */}
          <section className="bg-white rounded-xl border border-line overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-line">
              <h3 className="text-sm font-bold text-ink">
                {currentLine.name} — ميعاد {selectedSlot}
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">
                  {currentSlotStudents.length} طالب
                </span>
                <button
                  onClick={() => void handlePrintDispatchNames(false)}
                  className="min-h-9 px-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold"
                >
                  طباعة الأسماء
                </button>
                <button
                  onClick={() => void handlePrintDispatchNames(true)}
                  className="min-h-9 px-3 bg-white hover:bg-canvas text-slate-700 border border-line rounded-xl text-xs font-bold"
                >
                  طباعة الكل
                </button>
              </div>
            </div>
            {currentSlotStudents.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">لا يوجد طلاب مسجلين في الخط والميعاد ده.</p>
            ) : (
              <div className="max-w-full overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-brand-800 text-white font-bold">
                    <tr>
                      <th className="py-2 px-3 whitespace-nowrap">م</th>
                      <th className="py-2 px-3 whitespace-nowrap">الاسم رباعي</th>
                      <th className="py-2 px-3 whitespace-nowrap">رقم الموبايل</th>
                      <th className="py-2 px-3 whitespace-nowrap">الجامعة</th>
                      <th className="py-2 px-3 whitespace-nowrap">الموقف / مكان الركوب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentSlotStudents.map((st, i) => (
                      <tr key={st.id} className="hover:bg-canvas">
                        <td className="py-2 px-3 font-mono text-slate-500">{i + 1}</td>
                        <td className="py-2 px-3 font-bold text-ink break-words">{st.studentName}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap" dir="ltr">{st.phone || '—'}</td>
                        <td className="py-2 px-3 break-words">{st.university || '—'}</td>
                        <td className="py-2 px-3 break-words">{st.station || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* توزيع الباصات متوقف مؤقتًا بطلب أحمد (2026-12-15): مفيش تحديد باصات في الشاشة، الفريق بيقسم الباصات بنفسه. الكود اللي جوه التعليق ده متساب زي ما هو ومش محذوف عشان يرجع لو احتجناه.
          Assigned vs Unassigned Tracker
          <div className="bg-white rounded-xl p-3 border border-line flex items-center justify-between text-xs font-bold">
            <div className="flex items-center gap-4">
              <span>
                الطلاب الموزعين على الباصات:{' '}
                <strong className="text-ink font-mono">{assignedStudentIdsInSlot.size}</strong> من{' '}
                <strong className="text-ink font-mono">{currentSlotStudents.length}</strong>
              </span>
              {currentSlotStudents.length - assignedStudentIdsInSlot.size > 0 && (
                <span className="text-slate-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  متبقي {currentSlotStudents.length - assignedStudentIdsInSlot.size} طالب بدون باص
                </span>
              )}
            </div>

            <button
              onClick={handleAddBus}
              className="px-3.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
            >
              + إضافة باص لهذا الخط
            </button>
          </div>

          Assigned Buses List
          <div className="space-y-3">
            {currentBuses.length === 0 ? (
              <div className="bg-white rounded-xl p-8 text-center border border-line text-xs text-slate-500">
              </div>
            ) : (
              currentBuses.map((bus) => {
                const busStudents = bus.studentIds
                  .map((id) => dispatchRegistrations.find((r) => r.id === id))
                  .filter(Boolean) as StudentRegistration[];

                return (
                  <div
                    key={bus.id}
                    className="bg-white rounded-xl p-4 border border-line space-y-3"
                  >
                    Bus Header
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={bus.busName}
                          onChange={(e) => handleUpdateBusField(bus.id, 'busName', e.target.value)}
                          className="font-bold text-sm text-ink px-2 py-1 bg-canvas border border-line rounded-md outline-none focus:bg-white"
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
                          className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                        >
                          طباعة الورقة
                        </button>
                        <button
                          onClick={() => handleDeleteBus(bus.id)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 rounded cursor-pointer"
                          title="حذف الباص"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    Bus Details Selectors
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
                          className="w-full px-2.5 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold text-slate-800 outline-none"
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
                          className="w-full px-2.5 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold text-slate-800 outline-none"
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
                          value={bus.targetUniversities ? bus.targetUniversities.join(' ، ') : ''}
                          onChange={(e) => {
                            const unis = e.target.value.split('،').map((u) => u.trim()).filter(Boolean);
                            handleUpdateBusField(bus.id, 'targetUniversities', unis);
                          }}
                          className="w-full px-2.5 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold text-slate-800 outline-none"
                        />
                      </div>
                    </div>

                    Preview of Students on this Bus
                    {busStudents.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1 text-[11px]">
                        {busStudents.map((st) => (
                          <span
                            key={st.id}
                            className="px-2 py-0.5 rounded bg-slate-100 border border-line text-slate-800 flex items-center gap-1 font-medium"
                          >
                            <span>{st.studentName}</span>
                            <span className="text-[11px] text-slate-500">({st.station})</span>
                            <button
                              onClick={() => handleToggleStudentOnBus(bus.id, st.id)}
                              className="text-slate-400 hover:text-slate-600 font-bold mr-0.5"
                              title="إزالة من هذا الباص"
                            >
                              ×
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
          */}
        </div>
      )}

      {/* ===================== TAB 2: THE LEDGER ===================== */}
      {activeMainTab === 'all_students' && (
        <div className="bg-white rounded-xl p-3 sm:p-4 border border-line space-y-3">
          <div className="uni-filter-bar flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-3">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <input placeholder="بحث..."
                type="text"
                value={searchTerm} aria-label="بحث"
                onChange={(e) => setSearchTerm(e.target.value)}
                className="col-span-2 sm:col-span-1 px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-medium w-full sm:w-72 outline-none min-h-10"
              />
              <select aria-label="الجامعة" value={ledgerFilters.university}
                onChange={(e) => setLedgerFilters({ ...ledgerFilters, university: e.target.value })}
                className="px-2 py-2 bg-canvas border border-line rounded-xl text-xs font-bold outline-none w-full sm:w-auto min-w-0 min-h-10">
                <option value="">كل الجامعات</option>
                {UNIVERSITY_NAMES.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <select aria-label="نوع الاشتراك" value={ledgerFilters.type}
                onChange={(e) => setLedgerFilters({ ...ledgerFilters, type: e.target.value })}
                className="px-2 py-2 bg-canvas border border-line rounded-xl text-xs font-bold outline-none w-full sm:w-auto min-w-0 min-h-10">
                <option value="">كل الأنواع</option>
                <option value="جامعي">جامعي</option><option value="سكن">سكن</option><option value="معيد">معيد</option>
              </select>
              <select aria-label="المصدر" value={ledgerFilters.source}
                onChange={(e) => setLedgerFilters({ ...ledgerFilters, source: e.target.value })}
                className="px-2 py-2 bg-canvas border border-line rounded-xl text-xs font-bold outline-none w-full sm:w-auto min-w-0 min-h-10">
                <option value="">كل المصادر</option>
                {SOURCE_CHANNELS.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
              <select aria-label="الحالة" value={ledgerFilters.status}
                onChange={(e) => setLedgerFilters({ ...ledgerFilters, status: e.target.value })}
                className="px-2 py-2 bg-canvas border border-line rounded-xl text-xs font-bold outline-none w-full sm:w-auto min-w-0 min-h-10">
                <option value="">كل الحالات</option>
                <option value="سدد">سدد بالكامل</option>
                <option value="باقي">عليه باقي</option>
                <option value="سحب">سحب اشتراك</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {isLedgerLoading ? (
                <BrandLoader barOnly label="جاري التحميل..." />
              ) : filteredLedgerRows.length !== registrations.length ? (
                <span className="text-xs text-slate-500 font-bold">
                  {`ظاهر ${shownLedgerRows.length} من ${filteredLedgerRows.length}`}
                </span>
              ) : null}
              {cardProgress ? (
                <span className="text-xs text-slate-500 font-bold">{cardProgress}</span>
              ) : null}
              <button
                onClick={handleExportPrintShop}
                disabled={isCardBusy}
                className="download-action inline-flex items-center justify-center gap-1.5 flex-1 sm:flex-none min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" aria-hidden /> تصدير للمطبعة
              </button>
              <button
                onClick={openAddStudent}
                className="flex-1 sm:flex-none min-h-10 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold"
              >
                + إضافة اشتراك
              </button>
            </div>
          </div>

          {ledgerError && (
            <div className="p-3 rounded-xl bg-canvas/70 border border-slate-100 text-xs font-bold text-rose-900">
              {ledgerError}
            </div>
          )}


          {/* The three numbers he reads first, the same three his sheet carries. */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
              <div className="text-2xs font-bold text-slate-500">إجمالي الاشتراكات</div>
              <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(ledgerTotals.price)}</div>
            </div>
            <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
              <div className="text-2xs font-bold text-slate-500">المتحصّل</div>
              <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(ledgerTotals.paid)}</div>
            </div>
            <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
              <div className="text-2xs font-bold text-slate-500">الباقي</div>
              <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(ledgerTotals.remaining)}</div>
            </div>
            <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
              <div className="text-2xs font-bold text-slate-500">عليهم باقي</div>
              <div className="break-words text-sm font-bold tabular-nums text-ink">{ledgerTotals.owing}</div>
            </div>
          </div>

          {collectorRows.length > 0 && (
            <div className="overflow-hidden border border-line rounded-xl">
              <table className="w-full table-fixed text-right text-[11px] sm:text-xs">
                <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold">
                  <tr>
                    <th className="py-1.5 px-2 break-words">المحصّل</th>
                    <th className="py-1.5 px-2 text-center">عدد الاشتراكات</th>
                    <th className="py-1.5 px-2 text-center">إجمالي الاشتراكات</th>
                    <th className="py-1.5 px-2 text-center">المتحصّل</th>
                    <th className="py-1.5 px-2 text-center">الباقي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {collectorRows.map((row) => (
                    <tr key={row.name} className="hover:bg-canvas">
                      <td className="py-1.5 px-2 font-bold text-ink">{row.name}</td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-600">{row.count}</td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700">
                        {moneyText(row.price)}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono text-slate-700">
                        {moneyText(row.paid)}
                      </td>
                      <td className="py-1.5 px-2 text-center font-mono font-bold text-ink">
                        {moneyText(row.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="hidden sm:block overflow-hidden border border-line rounded-xl">
            <table className="w-full table-fixed text-right text-[11px]">
              <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold">
                <tr>
                  <th className="py-2 px-1 w-[16%]">اسم الطالب</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[7%]">التاريخ</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[9%]">الموبايل</th>
                  <th className="py-2 px-1 w-[10%]">الجامعة</th>
                  <th className="py-2 px-1 text-center w-[5%]">النوع</th>
                  <th className="py-2 px-1 text-center w-[6%]">البلد</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[5.5%]">السعر</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[5.5%]">المدفوع</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[5.5%]">الباقي</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[7%]">الحالة</th>
                  <th className="py-2 px-1 w-[7%]">طريقة الدفع</th>
                  <th className="py-2 px-1 w-[6%]">المصدر</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[5%]">ID</th>
                  <th className="py-2 px-1 text-center whitespace-nowrap w-[5.5%]">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shownLedgerRows.map((st) => {
                    const amounts = effectiveSubscriptionAmounts(st.price, st.paid);
                    const remaining = amounts.remaining;
                    return (
                      <tr key={st.id} className="hover:bg-canvas">
                        <td className="py-2 px-1.5 font-bold text-ink break-words">
                          <span className="flex items-center gap-2">
                            {subscriptionPhotoUrl(st) ? (
                              <a href={subscriptionPhotoUrl(st)} target="_blank" rel="noreferrer" title="فتح الصورة الشخصية" className="shrink-0">
                                <StudentPhotoAvatar name={st.studentName} photoUrl={subscriptionPhotoUrl(st)} className="h-9 w-9" />
                              </a>
                            ) : (
                              <StudentPhotoAvatar name={st.studentName} photoUrl={subscriptionPhotoUrl(st)} className="h-9 w-9" />
                            )}
                            <span className="min-w-0">{st.studentName}</span>
                          </span>
                        </td>
                        <td className="py-2 px-1.5 text-center tabular-nums whitespace-nowrap">
                          {st.date || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center tabular-nums whitespace-nowrap dir-ltr">
                          {st.phone || '-'}
                        </td>
                        <td className="py-2 px-1.5 break-words text-slate-700">{st.university}</td>
                        <td className="py-2 px-1 text-center break-words text-slate-600">{st.subscriptionType || '-'}</td>
                        <td className="py-2 px-1 text-center break-words text-slate-800">{st.station}</td>
                        <td className="py-2 px-1.5 text-center tabular-nums whitespace-nowrap">
                          {moneyText(amounts.price)}
                        </td>
                        <td className="py-2 px-1.5 text-center tabular-nums whitespace-nowrap">
                          {moneyText(st.paid || 0)}
                        </td>
                        <td
                          className={`py-2 px-1.5 text-center tabular-nums whitespace-nowrap font-bold ${
                            remaining > 0 ? 'text-ink' : 'text-slate-400'
                          }`}
                        >
                          {moneyText(remaining)}
                        </td>
                        <td className="py-2 px-1.5 text-center whitespace-nowrap">
                          {SUBSCRIPTION_STATUS_LABEL[amounts.status]}
                        </td>
                        <td className="py-2 px-1.5 break-words text-slate-600">{st.paymentMethod || '-'}</td>
                        <td className="py-2 px-1.5 break-words text-slate-600">{st.sourceChannel || '-'}</td>
                        <td className="py-2 px-1.5 text-center whitespace-nowrap">
                          {renderIdCheckbox(st)}
                          {st.receiptUrl ? <a className="font-bold text-brand-700 px-1 text-2xs" href={st.receiptUrl} target="_blank" rel="noreferrer">إيصال</a> : null}
                        </td>
                        <td className="py-2 px-1.5 text-center whitespace-nowrap">
                          <button
                            onClick={() => handleDownloadPrintShopStudent(st)}
                            disabled={isCardBusy}
                            className="text-slate-500 hover:text-ink px-1 inline-flex items-center disabled:opacity-60"
                            title="تنزيل للمطبعة"
                            aria-label="تنزيل للمطبعة"
                          >
                            {printShopDownloadId === st.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => openEditStudent(st)}
                            className="text-slate-500 hover:text-ink px-1 inline-flex items-center"
                            title="تعديل"
                            aria-label="تعديل"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteStudent(st.id)}
                            className="text-slate-400 hover:text-slate-600 px-1 inline-flex items-center"
                            title="حذف"
                            aria-label="حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                {registrations.length === 0 && !isLedgerLoading && (
                  <tr>
                    <td colSpan={15} className="py-6 text-center text-slate-400 font-bold">
                      مفيش اشتراكات مسجلة لسه.
                    </td>
                  </tr>
                )}
                {registrations.length > 0 && filteredLedgerRows.length === 0 && (
                  <tr>
                    <td colSpan={15} className="py-6 text-center text-slate-400 font-bold">
                      مفيش اشتراك مطابق للبحث.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile: each subscription stacked vertically, gray line between students */}
          <div className="sm:hidden border border-slate-300 rounded-xl divide-y-2 divide-slate-300">
            {registrations.length === 0 && !isLedgerLoading && (
              <div className="py-6 text-center text-slate-400 font-bold text-xs">مفيش اشتراكات مسجلة لسه.</div>
            )}
            {registrations.length > 0 && filteredLedgerRows.length === 0 && (
              <div className="py-6 text-center text-slate-400 font-bold text-xs">مفيش اشتراك مطابق للبحث.</div>
            )}
            {shownLedgerRows.map((st) => {
              const amounts = effectiveSubscriptionAmounts(st.price, st.paid);
              const remaining = amounts.remaining;
              const status = amounts.status;
              return (
                <div key={st.id} className="p-3 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    {subscriptionPhotoUrl(st) ? (
                      <a href={subscriptionPhotoUrl(st)} target="_blank" rel="noreferrer" title="فتح الصورة الشخصية" className="shrink-0">
                        <StudentPhotoAvatar name={st.studentName} photoUrl={subscriptionPhotoUrl(st)} className="h-10 w-10" />
                      </a>
                    ) : (
                      <StudentPhotoAvatar name={st.studentName} photoUrl={subscriptionPhotoUrl(st)} className="h-10 w-10" />
                    )}
                    <span className="font-bold text-ink break-words min-w-0">{st.studentName}</span>
                  </div>
                  <div className="space-y-1 text-slate-600">
                    <div>التاريخ: <span className="tabular-nums">{st.date || '-'}</span></div>
                    <div>الحالة: {SUBSCRIPTION_STATUS_LABEL[status]}</div>
                    <div className="break-words">الجامعة: {st.university}</div>
                    <div className="break-words">النوع: {st.subscriptionType || '-'}</div>
                    <div className="break-words">البلد: {st.station}</div>
                    <div>الموبايل: <span className="font-mono dir-ltr">{st.phone || '-'}</span></div>
                    <div>السعر: <span className="tabular-nums">{moneyText(amounts.price)}</span></div>
                    <div>المدفوع: <span className="tabular-nums">{moneyText(st.paid || 0)}</span></div>
                    <div>الباقي: <span className={`tabular-nums ${remaining > 0 ? 'text-ink font-bold' : 'text-slate-400'}`}>{moneyText(remaining)}</span></div>
                    <div className="break-words">الدفع: {st.paymentMethod || '-'}</div>
                    <div className="break-words">المصدر: {st.sourceChannel || '-'}</div>
                    <div className="flex items-center gap-2">ID: {renderIdCheckbox(st)}{st.receiptUrl ? <a className="font-bold text-brand-700" href={st.receiptUrl} target="_blank" rel="noreferrer">إيصال</a> : null}</div>
                  </div>
                  <div className="flex items-center justify-end gap-1 pt-0.5">
                    <button onClick={() => handleDownloadPrintShopStudent(st)} disabled={isCardBusy} className="text-slate-600 hover:text-ink min-h-10 min-w-10 justify-center cursor-pointer inline-flex items-center disabled:opacity-60" title="تنزيل للمطبعة" aria-label="تنزيل للمطبعة">
                      {printShopDownloadId === st.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    </button>
                    <button onClick={() => openEditStudent(st)} className="text-slate-600 hover:text-ink min-h-10 min-w-10 justify-center cursor-pointer inline-flex items-center" title="تعديل" aria-label="تعديل">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDeleteStudent(st.id)} className="text-slate-500 hover:text-slate-700 min-h-10 min-w-10 justify-center cursor-pointer inline-flex items-center" title="حذف" aria-label="حذف">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pager pager={ledgerPager} simple />
        </div>
      )}

      {/* ===================== TAB 3: CONNECT GOOGLE SHEET ===================== */}
      {activeMainTab === 'remaining' && (
        <div className="bg-white rounded-xl p-4 border border-line space-y-3">
          <h3 className="text-sm font-bold text-ink">كشف البواقي</h3>

          <div className="uni-filter-bar grid grid-cols-2 items-end gap-2 rounded-xl border border-line bg-canvas p-3 sm:flex sm:flex-wrap sm:gap-3">
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">الباقي لغاية تاريخ</label>
              <input
                type="date"
                value={remainingAsOf}
                onChange={(e) => setRemainingAsOf(e.target.value)}
                className="w-full min-h-10 px-3 py-2 bg-white border border-line rounded-xl text-xs font-medium outline-none sm:w-auto"
              />
            </div>
            <div>
              <label className="block text-2xs font-bold text-slate-500 mb-1">المحصّل</label>
              <select
                value={remainingCollector}
                onChange={(e) => setRemainingCollector(e.target.value)}
                className="w-full sm:w-44 px-3 py-2 bg-white border border-line rounded-xl text-xs font-medium outline-none min-h-10"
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
              onClick={() =>
                void exportRemaining().catch(() =>
                  setRemainingError('مش عارف أنزّل ملف البواقي. حاول تاني.')
                )
              }
              disabled={remainingAllRows.length === 0}
              className="download-action inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" aria-hidden /> تصدير كل الطلبة
            </button>
          </div>

          {remainingError && (
            <div className="p-3 rounded-xl bg-canvas/70 border border-slate-100 text-xs font-bold text-rose-900">
              {remainingError}
            </div>
          )}

          {remainingLoaded && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
                  <div className="text-2xs font-bold text-slate-500">عليهم باقي</div>
                  <div className="break-words text-sm font-bold tabular-nums text-ink">{remainingTotals.count}</div>
                </div>
                <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
                  <div className="text-2xs font-bold text-slate-500">إجمالي الاشتراكات</div>
                  <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(remainingTotals.price)}</div>
                </div>
                <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
                  <div className="text-2xs font-bold text-slate-500">المدفوع منهم</div>
                  <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(remainingTotals.paid)}</div>
                </div>
                <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-2 shadow-card">
                  <div className="text-2xs font-bold text-slate-500">الباقي</div>
                  <div className="break-words text-sm font-bold tabular-nums text-ink">{moneyText(remainingTotals.remaining)}</div>
                </div>
              </div>

              {remainingCollectors.length > 1 && (
                <div className="max-w-full overflow-x-auto border border-line rounded-xl">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold">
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
                          className={`hover:bg-canvas cursor-pointer ${
                            remainingCollector === collector.name ? 'bg-slate-100' : ''
                          }`}
                          onClick={() => {
                            setRemainingCollector(collector.name);
                            void loadRemaining(remainingAsOf, collector.name);
                          }}
                        >
                          <td className="py-1.5 px-2 font-bold text-ink">{collector.name}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-600">{collector.count}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(collector.price)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(collector.paid)}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-ink">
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
                <div className="max-w-full overflow-x-auto border border-line rounded-xl">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold">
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
                        <th className="py-1.5 px-2 text-center">دفعة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {remainingRows.slice(0, remainingRowLimit).map((row, index) => (
                        <tr key={row.id} className="hover:bg-canvas">
                          <td className="py-1.5 px-2 font-mono text-slate-400">{index + 1}</td>
                          <td className="py-1.5 px-2 font-bold text-ink">{row.name}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-600">{row.phone}</td>
                          <td className="py-1.5 px-2 text-slate-600">{row.town}</td>
                          <td className="py-1.5 px-2 text-slate-600">{row.university}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-600">{dmy(row.date)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(row.price)}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-slate-700">{moneyText(row.paid)}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-ink">
                            {moneyText(row.remaining)}
                          </td>
                          <td className="py-1.5 px-2 text-slate-600">{row.collectedBy}</td>
                          <td className="py-1.5 px-2 text-center">
                            <button type="button" className="font-bold text-brand-700 hover:text-brand-800"
                              onClick={() => { setPaymentRow(row); setPaymentAmount(String(row.remaining)); }}>
                              تسجيل دفعة
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {remainingRows.length > remainingRowLimit && (
                    <div className="flex items-center justify-between gap-2 px-2 py-2 border-t border-line bg-canvas">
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
        <div className="space-y-4">
          <section className="bg-white rounded-xl p-4 sm:p-5 border border-line space-y-4">
            <h2 className="text-sm font-bold text-ink">فورم الاشتراك واستيراد ملف الترم</h2>
            <StudentRegistrationLink />
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700" htmlFor="subscription-form-sheet-url">رابط Google Sheet لردود فورم الاشتراك:</label>
              <input
                id="subscription-form-sheet-url"
                type="url"
                value={settings.subscriptionFormGoogleSheetUrl}
                onChange={(e) => {
                  const updated = { ...settings, subscriptionFormGoogleSheetUrl: e.target.value.trim() };
                  setSettings(updated);
                  saveDispatchSettings(updated);
                }}
                className="w-full px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-mono outline-none"
                dir="ltr"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void handleSyncSubscriptionForm()} disabled={isSyncing}
                className="min-h-10 flex-1 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold disabled:opacity-50 sm:flex-none">
                {isSyncing ? 'جاري الفحص...' : 'مزامنة ردود فورم الاشتراك'}
              </button>
              <button onClick={() => fileInputRef.current?.click()} disabled={isSyncing}
                className="min-h-10 flex-1 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold border border-line disabled:opacity-50 sm:flex-none">
                رفع ملف الترم Excel
              </button>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
            </div>

            {importPreview && importSummary && (
              <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4 space-y-3">
                <h3 className="text-xs font-bold text-ink">معاينة الاستيراد — {importFileName}</h3>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
                  {([
                    ['اشتراكات', importSummary.subs],
                    ['سحب اشتراك', importSummary.w],
                    ['مصاريف', importSummary.ex],
                    ['ديون خارجية', importSummary.debts],
                    ['ردود فورم', importSummary.form],
                  ] as const).map(([label, part]) => (
                    <div key={label} className="rounded-lg bg-white border border-line px-3 py-2">
                      <div className="text-2xs font-bold text-slate-500">{label}</div>
                      <div className="font-bold text-ink tabular-nums">{part.fresh.length} جديد</div>
                      <div className="text-2xs text-slate-500 tabular-nums">{part.duplicates} متكرر هيتساب</div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 text-2xs text-slate-600">
                  {Object.entries(importPreview.sheetCounts).map(([sheet, count]) => (
                    <span key={sheet} className="rounded-full bg-white border border-line px-2 py-1">{sheet}: {count}</span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={isImporting} onClick={() => void handleCommitImport()}
                    className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold disabled:opacity-50">
                    {isImporting ? 'جاري الاستيراد...' : 'تأكيد الاستيراد للترم'}
                  </button>
                  <button type="button" disabled={isImporting} onClick={() => setImportPreview(null)}
                    className="min-h-10 px-4 bg-white border border-line rounded-xl text-xs font-bold disabled:opacity-50">
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="bg-white rounded-xl border border-line overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
              <h3 className="text-sm font-bold text-ink">ردود فورم الاشتراك المحفوظة ({formRegistrations.length})</h3>
              <input placeholder="بحث..." value={formSearch} aria-label="بحث بالاسم أو الموبايل" onChange={(e) => setFormSearch(e.target.value)}
                className="min-w-0 px-3 py-2 bg-canvas border border-line rounded-xl text-xs font-medium w-full sm:w-64 outline-none min-h-10" />
            </div>
            {formRegistrations.length === 0 ? (
              <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش ردود فورم اشتراك محفوظة في الترم ده.</p>
            ) : (
              <>
              <div className="hidden sm:block max-w-full overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold sticky top-0"><tr>
                    <th className="py-2 px-3">الطالب</th><th className="py-2 px-3">الموبايل</th>
                    <th className="py-2 px-3">الجامعة</th><th className="py-2 px-3">النوع</th>
                    <th className="py-2 px-3">البلد</th><th className="py-2 px-3 text-center">الصورة الشخصية</th>
                    <th className="py-2 px-3 text-center">إيصال الدفع</th><th className="py-2 px-3 text-center">صورة البطاقة</th>
                    <th className="py-2 px-3 text-center">الحالة</th><th className="py-2 px-3 text-center">إجراءات</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {formRegistrations
                      .filter((row) => !formSearch.trim() || normalizeText(row.student_name).includes(normalizeText(formSearch)) || (row.phone || '').includes(formSearch.trim()))
                      .slice(0, 200)
                      .map((row) => (
                        <tr key={row.id} className="hover:bg-canvas">
                          <td className="py-2 px-3 font-bold text-ink">
                            <span className="flex items-center gap-2">
                              <StudentPhotoAvatar name={row.student_name} photoUrl={row.photo_url} className="h-9 w-9" />
                              <span className="min-w-0 break-words">{row.student_name}</span>
                            </span>
                          </td>
                          <td className="py-2 px-3 tabular-nums">{row.phone || '-'}</td>
                          <td className="py-2 px-3">{row.university || '-'}</td>
                          <td className="py-2 px-3">{row.subscription_type || '-'}</td>
                          <td className="py-2 px-3">{row.town || '-'}</td>
                          <td className="py-2 px-3 text-center">
                            {row.photo_url ? <a className="font-bold text-brand-700" href={row.photo_url} target="_blank" rel="noreferrer">فتح</a> : '-'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {row.receipt_url ? <a className="font-bold text-brand-700" href={row.receipt_url} target="_blank" rel="noreferrer">فتح</a> : '-'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {row.id_photo_url ? <a className="font-bold text-brand-700" href={row.id_photo_url} target="_blank" rel="noreferrer">فتح</a> : '-'}
                          </td>
                          <td className="py-2 px-3 text-center">{row.status || 'جديد'}</td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <button type="button" className="font-bold px-1 text-brand-700"
                              onClick={() => void handleCreateOrLinkFromForm(row)}>
                              {row.matched_subscription_id ? 'مربوط باشتراك' : 'ربط اشتراك'}
                            </button>
                            <button type="button" className="font-bold px-1 text-slate-400"
                              onClick={async () => {
                                if (!(await confirmDialog({ title: 'حذف رد فورم', message: `هيتحذف رد ${row.student_name}.`, confirmText: 'حذف' }))) return;
                                try { await deleteFormRegistration(row.id); await loadLedger(); }
                                catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحذف الرد.')); }
                              }}>
                              حذف
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile: each form response stacked vertically, gray line between students, like الاشتراكات */}
              <div className="sm:hidden max-h-[560px] overflow-y-auto divide-y-2 divide-slate-300">
                {formRegistrations
                  .filter((row) => !formSearch.trim() || normalizeText(row.student_name).includes(normalizeText(formSearch)) || (row.phone || '').includes(formSearch.trim()))
                  .slice(0, 200)
                  .map((row) => (
                    <div key={row.id} className="p-3 space-y-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        <StudentPhotoAvatar name={row.student_name} photoUrl={row.photo_url} className="h-10 w-10" />
                        <span className="font-bold text-ink break-words min-w-0">{row.student_name}</span>
                      </div>
                      <div className="space-y-1 text-slate-600">
                        <div>الموبايل: <span className="font-mono dir-ltr">{row.phone || '-'}</span></div>
                        <div className="break-words">الجامعة: {row.university || '-'}</div>
                        <div className="break-words">النوع: {row.subscription_type || '-'}</div>
                        <div className="break-words">البلد: {row.town || '-'}</div>
                        <div>الحالة: {row.status || 'جديد'}</div>
                        <div className="flex flex-wrap gap-3">
                          {row.photo_url ? <a className="font-bold text-brand-700" href={row.photo_url} target="_blank" rel="noreferrer">الصورة الشخصية</a> : null}
                          {row.receipt_url ? <a className="font-bold text-brand-700" href={row.receipt_url} target="_blank" rel="noreferrer">إيصال الدفع</a> : null}
                          {row.id_photo_url ? <a className="font-bold text-brand-700" href={row.id_photo_url} target="_blank" rel="noreferrer">صورة البطاقة</a> : null}
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button type="button" className="font-bold min-h-10 px-2 text-brand-700"
                          onClick={() => void handleCreateOrLinkFromForm(row)}>
                          {row.matched_subscription_id ? 'مربوط باشتراك' : 'ربط اشتراك'}
                        </button>
                        <button type="button" className="font-bold min-h-10 px-2 text-slate-500"
                          onClick={async () => {
                            if (!(await confirmDialog({ title: 'حذف رد فورم', message: `هيتحذف رد ${row.student_name}.`, confirmText: 'حذف' }))) return;
                            try { await deleteFormRegistration(row.id); await loadLedger(); }
                            catch (err: any) { notifyError(arabicUserError(err, 'مش قادر أحذف الرد.')); }
                          }}>
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
              </>
            )}
          </section>
        </div>
      )}

      {paymentRow && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-label="تسجيل دفعة">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 border border-line shadow-sm space-y-3 text-xs">
            <h3 className="font-bold text-sm text-ink">تسجيل دفعة — {paymentRow.name}</h3>
            <p className="text-slate-500">الباقي الحالي {moneyText(paymentRow.remaining)} من اشتراك {moneyText(paymentRow.price)}.</p>
            <div>
              <label className="block font-bold text-slate-700 mb-1" htmlFor="remaining-payment">مبلغ الدفعة</label>
              <input id="remaining-payment" type="number" min="0" step="0.01" dir="ltr" value={paymentAmount}
                disabled={isPaymentBusy}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="w-full px-3 py-2 bg-canvas border border-line rounded-xl outline-none font-mono font-bold" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" disabled={isPaymentBusy} onClick={() => setPaymentRow(null)} className="min-h-10 px-4 bg-slate-100 rounded-xl font-bold disabled:opacity-60">إلغاء</button>
              <button type="button" disabled={isPaymentBusy} onClick={() => void recordRemainingPayment()} className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl font-bold disabled:opacity-60">{isPaymentBusy ? 'جاري التسجيل...' : 'تسجيل'}</button>
            </div>
          </div>
        </div>
      )}

      {/* توزيع الباصات متوقف مؤقتًا بطلب أحمد: مودال تخصيص ركاب الباص متعلم عليه كتعليق ومتساب زي ما هو عشان يرجع لو احتجناه.
      MODAL: ASSIGN STUDENTS TO BUS
      {assignModalBus && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col border border-slate-300 shadow-sm">
            <div className="p-4 border-b border-line flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-ink">
                  تخصيص ركاب {assignModalBus.busName} ({currentLine.name} - ميعاد {selectedSlot})
                </h3>
                <p className="text-xs text-slate-500">
                  عدد الركاب الحاليين في هذا الباص:{' '}
                  <strong className="text-ink font-mono font-bold">
                    {assignModalBus.studentIds.length}
                  </strong>{' '}
                  طالب
                </p>
              </div>
              <button
                onClick={() => setAssignModalBus(null)}
                className="text-slate-400 hover:text-slate-800 font-bold px-2 py-1"
              >
                ×
              </button>
            </div>

            Quick add by university
            <div className="p-3 bg-canvas border-b border-line flex flex-wrap items-center gap-1.5 text-xs">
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

            Students Checklist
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
                        ? 'bg-slate-100 border-slate-800 font-bold text-ink'
                        : assignedOtherBus
                        ? 'bg-canvas/50 border-slate-100 text-slate-400 opacity-60'
                        : 'bg-white border-line hover:bg-canvas text-slate-800'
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
                        <span className="text-ink font-bold">في هذا الباص</span>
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

            <div className="p-3 border-t border-line flex justify-end gap-2 bg-canvas rounded-b-xl">
              <button
                onClick={() => setAssignModalBus(null)}
                className="px-4 py-1.5 bg-brand-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                تم والانتهاء
              </button>
            </div>
          </div>
        </div>
      )}

      */}

      {/* ===================== MODAL: ADD / EDIT A SUBSCRIPTION ===================== */}
      {isAddStudentOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-5 border border-slate-300 shadow-sm text-xs space-y-3 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <h3 className="font-bold text-sm text-ink">
                {editingId ? 'تعديل اشتراك' : 'إضافة اشتراك'}
              </h3>
              <button
                onClick={() => {
                  setIsAddStudentOpen(false);
                  setEditingId(null);
                }}
                className="text-slate-500 font-bold"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAddStudentSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم الطالب:</label>
                  <input
                    type="text"
                    required
                    value={studentForm.name}
                    onChange={(e) => setField('name', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الطالب (الكارنيه):</label>
                  <input
                    type="text"
                    value={studentForm.number}
                    onChange={(e) => setField('number', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الموبايل:</label>
                  <input
                    type="tel"
                    value={studentForm.phone}
                    onChange={(e) => setField('phone', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-mono"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الجامعة:</label>
                  <input
                    type="text"
                    list="student-universities"
                    value={studentForm.uni}
                    onChange={(e) => setField('uni', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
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
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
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
                    value={studentForm.station}
                    onChange={(e) => setField('station', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">سعر الاشتراك:</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={studentForm.price}
                    onChange={(e) => setField('price', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-mono font-bold"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المبلغ المدفوع:</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={studentForm.paid}
                    onChange={(e) => setField('paid', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-mono font-bold"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الباقي:</label>
                  <div className="w-full px-3 py-1.5 bg-slate-100 border border-line rounded-xl font-mono font-bold text-slate-700">
                    {moneyText(subscriptionRemaining(parseMoney(studentForm.price), parseMoney(studentForm.paid)))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة الدفع:</label>
                  <select
                    value={studentForm.method}
                    onChange={(e) => setField('method', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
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
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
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
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">المصدر / الشيت:</label>
                  <select value={studentForm.source} onChange={(e) => setField('source', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold">
                    {SOURCE_CHANNELS.map((source) => <option key={source} value={source}>{source}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">حالة التسجيل:</label>
                  <select value={studentForm.status} onChange={(e) => setField('status', e.target.value)}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold">
                    <option value="">تلقائي من المدفوع</option>
                    <option value="خالص">خالص</option>
                    <option value="عليه باقي">عليه باقي</option>
                    <option value="سحب اشتراك">سحب اشتراك</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">صورة إيصال الدفع:</label>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload('receiptUrl')}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold" />
                  {studentForm.receiptUrl ? <span className="text-2xs font-bold text-brand-700">فيه إيصال مرفق</span> : null}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الصورة الشخصية:</label>
                  <div className="flex items-center gap-2">
                    {studentForm.photoUrl ? (
                      <StudentPhotoAvatar name={studentForm.name} photoUrl={studentForm.photoUrl} className="h-11 w-11" />
                    ) : null}
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload('photoUrl')}
                      className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold" />
                  </div>
                  {studentForm.photoUrl ? <span className="text-2xs font-bold text-brand-700">فيه صورة شخصية مرفقة</span> : null}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">صورة بطاقة الهوية / البطاقة الجامعية:</label>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload('idPhotoUrl')}
                    className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-bold" />
                  {studentForm.idPhotoUrl ? <span className="text-2xs font-bold text-brand-700">فيه صورة بطاقة مرفقة</span> : null}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات:</label>
                <textarea
                  rows={2}
                  value={studentForm.notes}
                  onChange={(e) => setField('notes', e.target.value)}
                  className="w-full px-3 py-1.5 bg-canvas border border-line rounded-xl outline-none font-medium"
                />
              </div>

              <div className="pt-2 border-t border-line flex justify-end gap-2">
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
                  className="px-4 py-1.5 bg-brand-800 text-white rounded-xl font-bold disabled:opacity-50"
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
