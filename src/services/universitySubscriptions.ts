import type {
  ExternalDebtInput,
  FormRegistrationInput,
  StudentSubscription,
  StudentSubscriptionInput,
  StudentWithdrawal,
  StudentWithdrawalInput,
  UniversityExpense,
  UniversityExpenseInput,
} from '../types';
import { cleanPhoneNumber, normalizeText, parseMoney, parseSheetDate, parseSheetTimestamp } from './studentDispatchService';
import { effectiveSubscriptionAmounts } from '../utils/subscriptionAmounts';
import { studentIdentityKey } from '../utils/studentCard';

export const DEFAULT_TERM_ID = 'term-1-2026-2027';
export const DEFAULT_TERM = {
  id: DEFAULT_TERM_ID,
  name: 'الترم الأول',
  academic_year: '2026/2027',
  is_active: true,
  sort_order: 1,
};

export const LEDGER_SHEET_NAMES = [
  'هشام | نقدي',
  'بريد الدلتا',
  'بريد المنصورة الجديدة',
  'بريد حورس',
  'بريد المنصورة الأهلية',
  'بريد السكن والمعيدين',
  'هشام',
  'بسنت',
  'رضا شلبي',
  'انستا ايمن',
] as const;

export const SOURCE_CHANNELS = [...LEDGER_SHEET_NAMES, 'يدوي', 'فورم الاشتراك'] as const;
export const UNIVERSITY_NAMES = ['الدلتا', 'المنصورة الجديدة', 'المنصورة الأهلية', 'حورس'] as const;
export const SUBSCRIPTION_TYPES = ['جامعي', 'سكن', 'معيد'] as const;
export const EXPENSE_CATEGORIES = [
  'مصاريف الشركة',
  'مصاريف خارج الجامعة',
  'مارسيليا',
  'محمد ممدوح',
  'عربيات غير ثابتة',
  'مقابلات',
  'مصاريف',
  'عربيات ثابتة',
  'قبض مشرفين',
  'سحب الاشتراك',
] as const;

const LEGACY_SHARED_EXPENSE_CATEGORY = 'مارسيليا | محمد ممدوح';

/** The workbook's ديون خارجية sheet ends with an «الإجمالي» summary row;
 * it was seeded as a debt itself, double-counting the unpaid total.
 * Such a row is never a debt: exclude it everywhere and on re-import. */
export function isExternalDebtTotalRow(title?: string | null): boolean {
  const name = normalizeText(String(title || '')).replace(/[:：]/g, '').trim();
  return name === 'الاجمالي' || name === 'اجمالي' || name === 'المجموع' || name === 'total';
}
export function realExternalDebts<T extends { title?: string | null }>(debts: T[]): T[] {
  return (debts || []).filter((d) => !isExternalDebtTotalRow(d.title));
}

/**
 * Marseille and Mohamed Mamdouh are separate expense items. Rows saved
 * under the old combined item are shown under their own item: split rows
 * expand into their two amounts, and seeded rows follow their بيان
 * (قبض مارسيليا / محمد ممدوح). The stored row itself is untouched.
 */
export function separatedExpenseRows(expenses: UniversityExpense[]): UniversityExpense[] {
  const out: UniversityExpense[] = [];
  for (const expense of expenses) {
    if (expense.category !== LEGACY_SHARED_EXPENSE_CATEGORY) { out.push(expense); continue; }
    const marseille = expense.marseille_amount != null ? Number(expense.marseille_amount) || 0 : null;
    const mohamed = expense.mohamed_amount != null ? Number(expense.mohamed_amount) || 0 : null;
    if (marseille != null || mohamed != null) {
      if (marseille) out.push({ ...expense, category: 'مارسيليا', amount: marseille });
      if (mohamed) out.push({ ...expense, category: 'محمد ممدوح', amount: mohamed });
      if (!marseille && !mohamed) out.push(expense);
      continue;
    }
    const description = expense.description || '';
    if (description.includes('محمد ممدوح') && !description.includes('مارسيليا')) {
      out.push({ ...expense, category: 'محمد ممدوح' });
    } else if (description.includes('مارسيليا')) {
      out.push({ ...expense, category: 'مارسيليا' });
    } else {
      out.push(expense);
    }
  }
  return out;
}

export function expenseWeekRange(reference: Date = new Date(), weekOffset = 0): { start: string; end: string } {
  const d = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7) + weekOffset * 7);
  const end = new Date(d); end.setDate(d.getDate() + 5);
  const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return { start: ymd(d), end: ymd(end) };
}

// An expense is either one day (date only) or a week range stored in
// week_label as «من YYYY-MM-DD إلى YYYY-MM-DD» with date = the range start,
// so sorting and existing rows keep working without a schema change.
export function expenseWeekLabel(from: string, to: string): string {
  return `من ${from} إلى ${to}`;
}

export function parseExpenseWeekLabel(label: unknown): { from: string; to: string } | null {
  const match = String(label ?? '').trim().match(/^من\s+(\d{4}-\d{2}-\d{2})\s+إلى\s+(\d{4}-\d{2}-\d{2})$/);
  return match ? { from: match[1], to: match[2] } : null;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function canonicalUniversity(raw: unknown): string {
  const text = normalizeText(String(raw ?? ''))
    .replace(/^جامعه\s+/, '')
    .replace(/^جامعة\s+/, '')
    .trim();
  if (!text) return 'غير محددة';
  if (text.includes('دلتا')) return 'الدلتا';
  if (text.includes('منصوره الجديده') || text.includes('منصورة الجديدة')) return 'المنصورة الجديدة';
  if (text.includes('اهليه') || text.includes('أهلية')) return 'المنصورة الأهلية';
  if (text.includes('حورس')) return 'حورس';
  return String(raw).trim();
}

export function channelGroup(source: unknown): string {
  const text = String(source ?? '').trim();
  if (text === 'هشام | نقدي') return 'بداية استلام احمد';
  if (text.startsWith('بريد') || text === 'انستا ايمن') return 'اشتراكات البريد وأيمن';
  if (['هشام', 'بسنت', 'رضا شلبي'].includes(text)) return 'اشتراكات هشام · بسنت · رضا';
  return text || 'غير محدد';
}

export function isWithdrawnSubscription(row: Pick<StudentSubscription, 'registration_status'>): boolean {
  return normalizeText(row.registration_status || '').includes('سحب');
}

export interface BreakdownRow {
  name: string;
  students: number;
  registrations: number;
  price: number;
  paid: number;
  remaining: number;
  withdrawn: number;
  idCards: number;
}

export interface UniversityDashboard {
  totals: {
    registrations: number;
    students: number;
    price: number;
    paid: number;
    laterPaid: number;
    remaining: number;
    owingStudents: number;
    settledStudents: number;
    idCardsDelivered: number;
    idCardsPending: number;
    withdrawalsCount: number;
    refunded: number;
    withdrawalRemaining: number;
    expenses: number;
    expensesAndWithdrawals: number;
    net: number;
    externalDebts: number;
    formRegistrations: number;
  };
  byChannelGroup: BreakdownRow[];
  bySource: BreakdownRow[];
  byUniversity: BreakdownRow[];
  byType: BreakdownRow[];
  byStatus: { name: string; students: number; paid: number; remaining: number }[];
  expensesByCategory: { name: string; count: number; amount: number }[];
}

function studentKey(row: StudentSubscription): string {
  // Shared identity with table totals/collector/remaining/cards: cleaned
  // name across collector sheets (the workbook's AG helper column), then
  // phone, then student number, then row id.
  return studentIdentityKey(row);
}

interface StudentGroup {
  rows: StudentSubscription[];
  paid: number;
  price: number;
  laterPaid: number;
  idCard: boolean;
  hasActive: boolean;
  primary: StudentSubscription;
}

/**
 * The workbook records the subscription price once (column H, only where a
 * balance is tracked) and later payments as extra rows in other collector
 * sheets, so remaining/status are judged per student across rows.
 */
function studentGroups(
  rows: StudentSubscription[],
  activeCardSubscriptionIds?: ReadonlySet<string>
): StudentGroup[] {
  const map = new Map<string, StudentGroup>();
  for (const row of rows) {
    const key = studentKey(row);
    let group = map.get(key);
    if (!group) {
      group = { rows: [], paid: 0, price: 0, laterPaid: 0, idCard: false, hasActive: false, primary: row };
      map.set(key, group);
    }
    group.rows.push(row);
    group.paid += Number(row.paid_amount) || 0;
    group.laterPaid += Number(row.later_paid_amount) || 0;
    // Single source of truth: when the card tables were read, an active
    // card in student_cards decides; the mirrored flag is only a fallback.
    group.idCard = group.idCard || (activeCardSubscriptionIds
      ? activeCardSubscriptionIds.has(row.id)
      : !!row.id_card_delivered);
    group.hasActive = group.hasActive || !isWithdrawnSubscription(row);
    if ((Number(row.amount) || 0) > group.price) {
      group.price = Number(row.amount) || 0;
      group.primary = row;
    }
  }
  for (const group of map.values()) {
    const initialOnPricedRows = group.rows
      .filter((r) => (Number(r.amount) || 0) > 0)
      .reduce((sum, r) => sum + Math.max(0, (Number(r.paid_amount) || 0) - (Number(r.later_paid_amount) || 0)), 0);
    if (group.price > 0 && initialOnPricedRows > 0) {
      group.laterPaid = Math.max(group.laterPaid, Math.max(0, group.paid - initialOnPricedRows));
    }
  }
  return [...map.values()].filter((g) => g.hasActive);
}

// Settled student: effective price = total paid, remaining = 0 (never دفع زيادة).
const groupAmounts = (g: StudentGroup) => effectiveSubscriptionAmounts(g.price, g.paid);
const groupRemaining = (g: StudentGroup) => groupAmounts(g).remaining;

function breakdown(
  rows: StudentSubscription[],
  withdrawals: StudentWithdrawal[],
  keyOf: (row: StudentSubscription) => string,
  withdrawalKeyOf?: (row: StudentWithdrawal) => string,
  activeCardSubscriptionIds?: ReadonlySet<string>
): BreakdownRow[] {
  const map = new Map<string, BreakdownRow & { keys: Set<string> }>();
  const get = (name: string) => {
    let item = map.get(name);
    if (!item) {
      item = {
        name, students: 0, registrations: 0, price: 0, paid: 0, remaining: 0,
        withdrawn: 0, idCards: 0, keys: new Set(),
      };
      map.set(name, item);
    }
    return item;
  };
  for (const row of rows) {
    const item = get(keyOf(row) || 'غير محدد');
    item.registrations += 1;
    item.paid += Number(row.paid_amount) || 0;
    if (!isWithdrawnSubscription(row)) item.keys.add(studentKey(row));
  }
  for (const group of studentGroups(rows, activeCardSubscriptionIds)) {
    const item = get(keyOf(group.primary) || 'غير محدد');
    item.price += groupAmounts(group).price;
    item.remaining += groupRemaining(group);
    if (group.idCard) item.idCards += 1;
  }
  if (withdrawalKeyOf) {
    for (const row of withdrawals) get(withdrawalKeyOf(row) || 'غير محدد').withdrawn += Number(row.refunded_amount) || 0;
  }
  return Array.from(map.values())
    .map(({ keys, ...item }) => ({
      ...item,
      students: keys.size,
      price: round2(item.price),
      paid: round2(item.paid),
      remaining: round2(item.remaining),
      withdrawn: round2(item.withdrawn),
    }))
    .sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name, 'ar'));
}

/**
 * Dashboard definitions, mirroring the workbook's لوحة التحكم:
 * - إجمالي الاشتراكات = كل المدفوع في شيتات التحصيل (المدفوع + اللي اتدفع بعد التسجيل).
 * - من لا باقي عليه سعر اشتراكه الفعّال = كل ما دفعه بالظبط وباقيه صفر (لا «دفع زيادة»)؛
 *   والبواقي للاشتراكات غير المسحوبة فقط، ولا تقل عن صفر للطالب.
 * - المصاريف = مصاريف الترم المسجلة؛ سحب الاشتراك يعرض وحده ثم يجمع معها في الإجمالي.
 * - الصافي = إجمالي الاشتراكات - المصاريف - المبالغ المستردة في سحب الاشتراك.
 * - عدد الطلاب فريد بالاسم المنظّف عبر الشيتات كما في الملف، ومن سحب اشتراكه بالكامل لا يحسب طالبًا نشطًا.
 */
export function buildUniversityDashboard(input: {
  subscriptions: StudentSubscription[];
  withdrawals: StudentWithdrawal[];
  expenses: UniversityExpense[];
  externalDebts?: { amount: number; is_settled?: boolean; title?: string | null }[];
  formRegistrations?: unknown[];
  /** Subscription ids with an active card; omit only when cards are unreadable. */
  activeCardSubscriptionIds?: Iterable<string>;
}): UniversityDashboard {
  const rows = input.subscriptions || [];
  const withdrawals = input.withdrawals || [];
  const expenses = (input.expenses || []).filter((e) => normalizeText(e.category) !== normalizeText('سحب الاشتراك'));
  const activeCardIds = input.activeCardSubscriptionIds
    ? new Set(input.activeCardSubscriptionIds)
    : undefined;
  const groups = studentGroups(rows, activeCardIds);
  const owingGroups = groups.filter((g) => groupRemaining(g) > 0);
  const paid = round2(rows.reduce((s, r) => s + (Number(r.paid_amount) || 0), 0));
  const refunded = round2(withdrawals.reduce((s, r) => s + (Number(r.refunded_amount) || 0), 0));
  const expenseTotal = round2(expenses.reduce((s, r) => s + (Number(r.amount) || 0), 0));
  const idCards = groups.filter((g) => g.idCard).length;

  const statusMap = new Map<string, { name: string; keys: Set<string>; paid: number; remaining: number }>();
  for (const group of groups) {
    const remaining = groupRemaining(group);
    const name = remaining > 0 ? 'عليهم باقي' : 'سددوا بالكامل';
    const item = statusMap.get(name) || { name, keys: new Set<string>(), paid: 0, remaining: 0 };
    item.keys.add(studentKey(group.primary));
    item.paid += group.paid;
    item.remaining += remaining;
    statusMap.set(name, item);
  }
  const cardStatus = {
    name: 'طلعلهم كارنيه',
    keys: new Set(groups.filter((g) => g.idCard).map((g) => studentKey(g.primary))),
    paid: 0,
    remaining: 0,
  };

  const expenseMap = new Map<string, { name: string; count: number; amount: number }>();
  for (const expense of separatedExpenseRows(expenses)) {
    const name = expense.category?.trim() || 'غير محدد';
    const item = expenseMap.get(name) || { name, count: 0, amount: 0 };
    item.count += 1;
    item.amount += Number(expense.amount) || 0;
    expenseMap.set(name, item);
  }
  if (refunded > 0) {
    expenseMap.set('سحب الاشتراك', { name: 'سحب الاشتراك', count: withdrawals.length, amount: refunded });
  }

  return {
    totals: {
      registrations: rows.length,
      students: groups.length,
      price: round2(groups.reduce((s, g) => s + groupAmounts(g).price, 0)),
      paid,
      laterPaid: round2(groups.reduce((s, g) => s + g.laterPaid, 0)),
      remaining: round2(groups.reduce((s, g) => s + groupRemaining(g), 0)),
      owingStudents: owingGroups.length,
      settledStudents: Math.max(groups.length - owingGroups.length, 0),
      idCardsDelivered: idCards,
      idCardsPending: Math.max(groups.length - idCards, 0),
      withdrawalsCount: withdrawals.length,
      refunded,
      withdrawalRemaining: round2(withdrawals.reduce((s, r) => s + ((Number(r.paid_amount) || 0) - (Number(r.refunded_amount) || 0)), 0)),
      expenses: expenseTotal,
      expensesAndWithdrawals: round2(expenseTotal + refunded),
      net: round2(paid - expenseTotal - refunded),
      externalDebts: round2(realExternalDebts(input.externalDebts || []).filter((d) => !d.is_settled).reduce((s, d) => s + (Number(d.amount) || 0), 0)),
      formRegistrations: input.formRegistrations?.length || 0,
    },
    byChannelGroup: breakdown(rows, withdrawals, (r) => channelGroup(r.source_channel), (w) => channelGroup(w.source_channel), activeCardIds),
    bySource: breakdown(rows, withdrawals, (r) => r.source_channel || 'غير محدد', (w) => w.source_channel || 'غير محدد', activeCardIds),
    byUniversity: breakdown(rows, withdrawals, (r) => canonicalUniversity(r.university), (w) => canonicalUniversity(w.university), activeCardIds),
    byType: breakdown(rows, [], (r) => r.subscription_type?.trim() || 'غير محدد', undefined, activeCardIds),
    byStatus: [...statusMap.values(), cardStatus].map((s) => ({
      name: s.name, students: s.keys.size, paid: round2(s.paid), remaining: round2(s.remaining),
    })),
    expensesByCategory: Array.from(expenseMap.values())
      .map((e) => ({ ...e, amount: round2(e.amount) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

export function termScope<T extends { term_id?: string | null }>(rows: T[], termId: string): T[] {
  return rows.filter((row) => (row.term_id || DEFAULT_TERM_ID) === termId);
}

export interface WorkbookImport {
  subscriptions: StudentSubscriptionInput[];
  withdrawals: StudentWithdrawalInput[];
  expenses: UniversityExpenseInput[];
  externalDebts: ExternalDebtInput[];
  formRegistrations: FormRegistrationInput[];
  sheetCounts: Record<string, number>;
  skippedRows: number;
}

const cellText = (value: unknown) => String(value ?? '').trim();
const isFormulaText = (value: unknown) => typeof value === 'string' && value.trim().startsWith('=');

function headerIndex(rows: unknown[][], hints: string[]): number {
  const wanted = hints.map(normalizeText);
  for (let i = 0; i < Math.min(rows.length, 12); i += 1) {
    const cells = (rows[i] || []).map((c) => normalizeText(cellText(c)));
    if (wanted.every((hint) => cells.some((cell) => cell.includes(hint)))) return i;
  }
  return -1;
}

function importKey(parts: unknown[]): string {
  return parts.map((p) => normalizeText(cellText(p))).filter(Boolean).join('|').slice(0, 500);
}

/**
 * Parses Ahmed's term workbook by sheet name. Ledger sheets keep their sheet
 * name as source_channel; derived sheets (لوحة التحكم/استعلام/البواقي) are
 * deliberately not imported because the app derives them.
 */
export function parseUniversityWorkbook(
  sheets: Record<string, unknown[][]>,
  termId: string
): WorkbookImport {
  const out: WorkbookImport = {
    subscriptions: [], withdrawals: [], expenses: [], externalDebts: [], formRegistrations: [],
    sheetCounts: {}, skippedRows: 0,
  };

  for (const sheetName of LEDGER_SHEET_NAMES) {
    const rows = sheets[sheetName];
    if (!rows) continue;
    const head = headerIndex(rows, ['اسم الطالب', 'سعر الاشتراك']);
    if (head < 0) continue;
    let count = 0;
    for (let i = head + 1; i < rows.length; i += 1) {
      const r = rows[i] || [];
      const name = cellText(r[2]);
      if (!name || isFormulaText(r[2])) { if (r.some((c) => cellText(c))) out.skippedRows += 1; continue; }
      const initialPaid = parseMoney(r[10]);
      const laterPaid = parseMoney(r[11]);
      const withdrawn = cellText(r[14]).includes('سحب');
      const status = cellText(r[17]) && !isFormulaText(r[17]) ? cellText(r[17]) : withdrawn ? 'سحب اشتراك' : '';
      out.subscriptions.push({
        term_id: termId,
        date: parseSheetDate(r[1]) || new Date().toISOString().slice(0, 10),
        student_name: name,
        phone: cleanPhoneNumber(cellText(r[3])),
        student_number: '',
        university: canonicalUniversity(r[4]),
        subscription_type: cellText(r[5]) || 'جامعي',
        town: cellText(r[6]),
        time_slot: '',
        amount: parseMoney(r[7]),
        payment_method: cellText(r[8]),
        collected_by: cellText(r[9]),
        paid_amount: round2(initialPaid + laterPaid),
        later_paid_amount: laterPaid,
        source_channel: sheetName,
        id_card_delivered: ['✓', '✔', 'نعم', 'تم'].some((mark) => cellText(r[13]).includes(mark)),
        registration_status: status,
        notes: isFormulaText(r[18]) ? '' : cellText(r[18]),
        alert_note: isFormulaText(r[19]) ? '' : cellText(r[19]),
        receipt_url: /^https?:\/\//i.test(cellText(r[33])) ? cellText(r[33]) : '',
        photo_url: '',
        id_photo_url: '',
        import_key: importKey([sheetName, i + 1, name, r[3], r[1], r[7], initialPaid]),
      });
      count += 1;
    }
    out.sheetCounts[sheetName] = count;
  }

  const withdrawalRows = sheets['سحب الاشتراك'];
  if (withdrawalRows) {
    const head = headerIndex(withdrawalRows, ['اسم الطالب', 'المبلغ المسترد']);
    let count = 0;
    if (head >= 0) {
      for (let i = head + 1; i < withdrawalRows.length; i += 1) {
        const r = withdrawalRows[i] || [];
        const name = cellText(r[2]);
        if (!name || isFormulaText(r[2])) continue;
        const paid = parseMoney(r[4]);
        const refunded = parseMoney(r[5]);
        if (!paid && !refunded) continue;
        out.withdrawals.push({
          term_id: termId,
          date: parseSheetDate(r[1]) || null,
          student_name: name,
          university: canonicalUniversity(r[3]),
          paid_amount: paid,
          refunded_amount: refunded,
          notes: isFormulaText(r[7]) ? '' : cellText(r[7]),
          source_channel: isFormulaText(r[8]) ? '' : cellText(r[8]),
          import_key: importKey(['withdrawal', i + 1, name, r[1], paid, refunded]),
        });
        count += 1;
      }
    }
    out.sheetCounts['سحب الاشتراك'] = count;
  }

  const expenseRows = sheets['المصاريف'];
  if (expenseRows) {
    const blocks = [
      { category: 'مصاريف الشركة', desc: 0, amount: 1 },
      { category: 'مصاريف خارج الجامعة', desc: 3, amount: 4 },
      { category: 'مارسيليا | محمد ممدوح', week: 6, desc: 7, amount: 8 },
      { category: 'عربيات غير ثابتة', week: 11, amount: 12 },
      { category: 'مقابلات', week: 14, amount: 15 },
      { category: 'مصاريف', week: 17, amount: 18 },
      { category: 'عربيات ثابتة', week: 20, amount: 21 },
      { category: 'قبض مشرفين', desc: 26, amount: 27, paidByDesc: true },
    ] as const;
    let count = 0;
    for (let i = 5; i < Math.min(expenseRows.length, 57); i += 1) {
      const r = expenseRows[i] || [];
      for (const block of blocks) {
        const amount = parseMoney(r[block.amount]);
        if (!amount) continue;
        const description = 'desc' in block && block.desc !== undefined ? cellText(r[block.desc]) : '';
        if (description === 'الإجمالي') continue;
        const week = 'week' in block && block.week !== undefined ? cellText(r[block.week]) : '';
        out.expenses.push({
          term_id: termId,
          category: block.category === LEGACY_SHARED_EXPENSE_CATEGORY
            ? (description.includes('محمد ممدوح') && !description.includes('مارسيليا') ? 'محمد ممدوح' : 'مارسيليا')
            : block.category,
          description: description || block.category,
          amount,
          week_label: week,
          date: parseSheetDate(week) || null,
          paid_by: 'paidByDesc' in block && block.paidByDesc ? description : '',
          import_key: importKey(['expense', block.category, i + 1, description, week, amount]),
        });
        count += 1;
      }
    }
    out.sheetCounts['المصاريف'] = count;
  }

  const debtRows = sheets['ديون خارجية'];
  if (debtRows) {
    const head = headerIndex(debtRows, ['الديون', 'المبلغ']);
    let count = 0;
    if (head >= 0) {
      for (let i = head + 1; i < debtRows.length; i += 1) {
        const r = debtRows[i] || [];
        const title = cellText(r[1]);
        const amount = parseMoney(r[2]);
        if (!title || !amount || isFormulaText(r[1]) || isExternalDebtTotalRow(title)) continue;
        out.externalDebts.push({
          term_id: termId,
          title,
          amount,
          date: parseSheetDate(r[3]) || null,
          notes: cellText(r[4]),
          is_settled: cellText(r[4]).includes('تم السداد'),
          import_key: importKey(['debt', i + 1, title, amount]),
        });
        count += 1;
      }
    }
    out.sheetCounts['ديون خارجية'] = count;
  }

  const formRows = sheets['اشتراكات الفورم'];
  if (formRows) {
    const head = headerIndex(formRows, ['اسم الطالب', 'رقم الهاتف']);
    let count = 0;
    if (head >= 0) {
      for (let i = head + 1; i < formRows.length; i += 1) {
        const r = formRows[i] || [];
        const name = cellText(r[2]);
        if (!name || isFormulaText(r[2])) continue;
        const submitted = parseSheetTimestamp(r[0]);
        out.formRegistrations.push({
          term_id: termId,
          submitted_at: submitted,
          subscription_type: cellText(r[1]),
          student_name: name,
          town: cellText(r[3]),
          phone: cleanPhoneNumber(cellText(r[4])),
          university: canonicalUniversity(r[5]),
          receipt_date: parseSheetDate(r[6]) || null,
          receipt_url: /^https?:\/\//i.test(cellText(r[7])) ? cellText(r[7]) : '',
          photo_url: /^https?:\/\//i.test(cellText(r[8])) ? cellText(r[8]) : '',
          id_photo_url: /^https?:\/\//i.test(cellText(r[9])) ? cellText(r[9]) : '',
          declaration: cellText(r[10]),
          status: 'جديد',
          import_key: importKey(['form', submitted, name, cleanPhoneNumber(cellText(r[4]))]),
        });
        count += 1;
      }
    }
    out.sheetCounts['اشتراكات الفورم'] = count;
  }

  return out;
}

export function dedupeImport<T extends { import_key?: string }>(
  incoming: T[],
  existing: { import_key?: string | null }[]
): { fresh: T[]; duplicates: number } {
  const seen = new Set(existing.map((r) => r.import_key).filter(Boolean));
  const fresh: T[] = [];
  let duplicates = 0;
  for (const row of incoming) {
    const key = row.import_key || '';
    if (key && seen.has(key)) { duplicates += 1; continue; }
    if (key) seen.add(key);
    fresh.push(row);
  }
  return { fresh, duplicates };
}

/**
 * فورم الاشتراك sync dedupe. The 1,389 responses already in the ledger
 * came from his workbook seed with a different import_key shape, so key
 * equality alone re-adds every one of them. A response is the same one
 * when name + mobile match and the submitted day or an uploaded-file
 * link matches; a genuinely new response from the same student (new
 * day, new uploads) still comes in.
 */
export function dedupeFormRegistrations(
  incoming: FormRegistrationInput[],
  existing: {
    import_key?: string | null; student_name?: string | null; phone?: string | null;
    submitted_at?: string | null; photo_url?: string | null; receipt_url?: string | null;
  }[]
): { fresh: FormRegistrationInput[]; duplicates: number } {
  const { fresh: byKey, duplicates: keyDuplicates } = dedupeImport(incoming, existing);
  const identity = (name?: string | null, phone?: string | null) =>
    `${normalizeText(String(name || ''))}|${cleanPhoneNumber(String(phone || ''))}`;
  const day = (value?: string | null) => {
    const parsed = parseSheetTimestamp(value);
    return parsed ? parsed.slice(0, 10) : '';
  };
  const known = new Map<string, { days: Set<string>; links: Set<string> }>();
  for (const row of existing) {
    const key = identity(row.student_name, row.phone);
    if (!key.replace('|', '')) continue;
    const entry = known.get(key) || { days: new Set<string>(), links: new Set<string>() };
    const submittedDay = day(row.submitted_at);
    if (submittedDay) entry.days.add(submittedDay);
    for (const link of [row.photo_url, row.receipt_url]) {
      if (link && String(link).trim()) entry.links.add(String(link).trim());
    }
    known.set(key, entry);
  }
  const fresh: FormRegistrationInput[] = [];
  let duplicates = keyDuplicates;
  for (const row of byKey) {
    const entry = known.get(identity(row.student_name, row.phone));
    const sameDay = Boolean(entry && day(row.submitted_at) && entry.days.has(day(row.submitted_at)));
    const sameLink = Boolean(entry && [row.photo_url, row.receipt_url]
      .some((link) => link && entry.links.has(String(link).trim())));
    if (entry && (sameDay || sameLink)) { duplicates += 1; continue; }
    fresh.push(row);
  }
  return { fresh, duplicates };
}
