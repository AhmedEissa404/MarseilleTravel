import { formatCurrency, formatArabicDate, toArabicDigits } from './arabic';
import { toLocalDateString } from './dates';
import { toNumber } from './numbers';

/* =========================================================================
   Turning the change log into sentences.

   Kept apart from the screen so the wording can be tested on real log rows
   without a browser, and so the screen stays about layout.
   ========================================================================= */

export interface AuditEntryLike {
  id: number;
  at: string;
  actor_email: string;
  table_name: string;
  row_id: string;
  action: 'insert' | 'update' | 'delete';
  before_row: Record<string, any> | null;
  after_row: Record<string, any> | null;
  changed_columns: string[] | null;
  reason: string;
  group_id: string;
}

export interface AuditContext {
  /** «انت», an email, or «تعديل من غير مستخدم مسجّل». */
  actorLabel: (email: string, action: string) => string;
  driverName: (id?: string | null) => string;
  vehicleName: (id?: string | null) => string;
}

export interface DisplayEntry {
  key: string;
  at: string;
  sentence: string;
  rows: AuditEntryLike[];
}

const TABLE_LABELS: Record<string, string> = {
  operations: 'تشغيلة',
  driver_expenses: 'مصروف',
  driver_payments: 'دفعة / سلفة',
  weekly_settlements: 'تصفية أسبوع',
  wallet_transactions: 'حركة محفظة',
  maintenance: 'صيانة',
  hotel_work: 'شغل فندق',
  hotel_fuel: 'وقود فندق',
  hotel_vehicle_expenses: 'مصروف عربية فندق',
  hotel_driver_advances: 'سلفة فندق',
  fuel_station_payments: 'دفعة بنزينة',
  fuel_station_oil_entries: 'زيت بنزينة',
  external_weekly_settlements: 'كشف سيارات الخارج',
  trip_bookings: 'حجز رحلة',
  student_subscriptions: 'اشتراك طالب',
  app_users: 'صلاحيات مستخدم',
  // Tables the audit trigger does not cover yet (schema reset batch):
  universities: 'جامعة / خط',
  drivers: 'سواق',
  vehicles: 'عربية',
  trip_external_fleet: 'عربية خارج',
  fuel_station_settings: 'إعدادات البنزينة',
};

const COLUMN_LABELS: Record<string, string> = {
  driver_amount: 'مبلغ السواق',
  toll_amount: 'الكارتة',
  amount: 'المبلغ',
  date: 'التاريخ',
  is_settled: 'مقفولة',
  is_paid: 'مدفوعة',
  status: 'الحالة',
  driver_id: 'السواق',
  vehicle_id: 'العربية',
  university_id: 'الجامعة',
  operation_type: 'النوع',
  notes: 'ملاحظات',
  description: 'الوصف',
  payment_method: 'طريقة الدفع',
  type: 'النوع',
  name: 'الاسم',
  plate_number: 'رقم اللوحة',
  role: 'الدور',
  sections: 'الشاشات المسموحة',
  active: 'مفعّل',
  start_date: 'من تاريخ',
  end_date: 'إلى تاريخ',
  gross_due: 'الإجمالي',
  advances_deducted: 'السلف',
  advances_carried_over: 'المرحّل',
  net_paid: 'الصافي',
  settled_at: 'وقت التصفية',
  settled_by: 'اعتمدها',
  title: 'العنوان',
  period: 'الفترة',
  total_amount: 'الإجمالي',
  phone: 'التليفون',
};

const MONEY_COLUMNS = new Set([
  'driver_amount', 'toll_amount', 'amount', 'gross_due', 'advances_deducted',
  'advances_carried_over', 'net_paid', 'total_amount', 'price', 'cost',
  'oil_price', 'smoke_price_per_liter', 'salary', 'daily_rate', 'balance',
]);

export function columnLabel(column: string): string {
  return COLUMN_LABELS[column] || column;
}

export function tableLabel(table: string): string {
  return TABLE_LABELS[table] || table;
}

const SENSITIVE_COLUMNS = /(receipt|image|photo|watermark|password|token|secret|api_?key|signature)/i;

export function formatAuditValue(
  column: string,
  value: unknown,
  ctx: AuditContext
): string {
  if (value === null || value === undefined || value === '') return 'فاضي';
  // Stored file/data-URL values and credential-shaped fields are never
  // printed into a sentence, even on the admin-only log screen.
  if (SENSITIVE_COLUMNS.test(column)) return 'قيمة محفوظة';
  if (typeof value === 'string' && /^data:/i.test(value)) return 'قيمة محفوظة';
  if (column === 'phone') {
    const digits = String(value).replace(/\D/g, '');
    return digits.length > 4 ? `•••${digits.slice(-4)}` : 'رقم محفوظ';
  }
  if (column === 'driver_id') return ctx.driverName(String(value)) || 'سواق مش معروف';
  if (column === 'vehicle_id') return ctx.vehicleName(String(value)) || 'عربية مش معروفة';
  if (column === 'date' || column === 'start_date' || column === 'end_date') {
    return formatArabicDate(String(value).slice(0, 10));
  }
  if (typeof value === 'boolean') return value ? 'أيوه' : 'لأ';
  if (MONEY_COLUMNS.has(column)) return formatCurrency(toNumber(value));
  if (Array.isArray(value)) return value.length ? value.join('، ') : 'فاضي';
  if (typeof value === 'object') return '—';
  const text = String(value);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

/** «تشغيلة يوم ٥ ديسمبر (أحمد محمود / أتوبيس ١)» */
export function recordLabel(
  row: Record<string, any> | null,
  table: string,
  ctx: AuditContext
): string {
  if (!row) return tableLabel(table);
  const when = row.date || row.start_date;
  const who = ctx.driverName(row.driver_id);
  const what = ctx.vehicleName(row.vehicle_id);
  const extra = [who, what].filter(Boolean).join(' / ');
  let label = tableLabel(table);
  if (table === 'app_users' && row.email) label += ` (${row.email})`;
  if (when) label += ` يوم ${formatArabicDate(String(when).slice(0, 10))}`;
  if (extra) label += ` (${extra})`;
  return label;
}

export function describeAuditEntry(entry: AuditEntryLike, ctx: AuditContext): string {
  const row = entry.after_row || entry.before_row;
  const who = ctx.actorLabel(entry.actor_email, entry.action);
  const record = recordLabel(row, entry.table_name, ctx);

  // When nobody was signed in, the sentence names that fact and then says what
  // happened. It never quietly reads as if the owner had done it.
  const anonymous = !entry.actor_email;
  // With a named person the sentence needs a verb; without one the label already
  // says what kind of change it was, so the rest is just the record.
  const lead = (withVerb: string, withoutVerb: string) =>
    anonymous ? `${who}: ${withoutVerb}` : `${who} ${withVerb}`;

  if (entry.action === 'delete') {
    const amount =
      row && row.amount !== undefined
        ? formatCurrency(toNumber(row.amount))
        : row && row.driver_amount !== undefined
          ? formatCurrency(toNumber(row.driver_amount))
          : '';
    return lead(
      `حذف ${record}${amount ? `: ${amount}` : ''}`,
      `${record}${amount ? ` — ${amount}` : ''}`
    );
  }

  if (entry.action === 'insert') {
    const amount =
      row && row.amount !== undefined
        ? formatCurrency(toNumber(row.amount))
        : row && row.driver_amount !== undefined
          ? formatCurrency(toNumber(row.driver_amount))
          : '';
    return lead(
      `أضاف ${record}${amount ? `: ${amount}` : ''}`,
      `${record}${amount ? ` — ${amount}` : ''}`
    );
  }

  const columns = (entry.changed_columns || []).filter((c) => c !== 'created_at');
  const names = columns.map(columnLabel).join(' و');
  const before = entry.before_row || {};
  const after = entry.after_row || {};

  if (columns.length === 1) {
    const c = columns[0];
    return lead(
      `عدّل ${names} في ${record}: كان ${formatAuditValue(c, before[c], ctx)}، بقى ${formatAuditValue(c, after[c], ctx)}`,
      `${names} في ${record}: كان ${formatAuditValue(c, before[c], ctx)}، بقى ${formatAuditValue(c, after[c], ctx)}`
    );
  }
  const parts = columns
    .slice(0, 3)
    .map((c) => `${columnLabel(c)}: ${formatAuditValue(c, before[c], ctx)} ← ${formatAuditValue(c, after[c], ctx)}`)
    .join(' • ');
  return lead(
    `عدّل ${names || 'السجل'} في ${record} — ${parts}`,
    `${names || 'السجل'} في ${record} — ${parts}`
  );
}

/**
 * One approval writes several rows on purpose. Read together, they are one
 * event, so they are said as one sentence.
 */
export function describeAuditGroup(rows: AuditEntryLike[], ctx: AuditContext): string {
  const settlementRow =
    rows.find((r) => r.table_name === 'weekly_settlements')?.after_row || null;
  const who = ctx.actorLabel(rows[0]?.actor_email || '', 'update');
  const opsCount = rows.filter((r) => r.table_name === 'operations').length;
  const expCount = rows.filter((r) => r.table_name === 'driver_expenses').length;
  const carried = rows
    .filter((r) => r.table_name === 'driver_payments' && r.action === 'insert')
    .reduce((sum, r) => sum + toNumber(r.after_row?.amount), 0);

  if (!settlementRow) {
    return `${who} عمل ${toArabicDigits(rows.length)} تغييرات في خطوة واحدة`;
  }

  const driver = ctx.driverName(settlementRow.driver_id) || 'سواق';
  const from = formatArabicDate(String(settlementRow.start_date).slice(0, 10));
  const to = formatArabicDate(String(settlementRow.end_date).slice(0, 10));
  const bits: string[] = [];
  if (opsCount) bits.push(`${toArabicDigits(opsCount)} تشغيلة اتقفلت`);
  if (expCount) bits.push(`${toArabicDigits(expCount)} مصروف اتدفع`);
  if (carried > 0) bits.push(`${formatCurrency(carried)} اتحوّلوا سلفة على الأسبوع الجاي`);
  bits.push('والسجل اتحفظ');
  return `${who} اعتمد تصفية أسبوع ${from} إلى ${to} ل${driver}: ${bits.join('، ')}.`;
}

/**
 * When it happened, in his clock.
 *
 * The log stores an instant; the database answers in UTC. Slicing the string
 * would quietly show him a time two hours behind, so a real timestamp is parsed
 * and shown in local time, and anything unparseable falls back to the digits it
 * came with.
 */
export function formatAuditWhen(at: string): { date: string; time: string } {
  const parsed = new Date(at);
  if (!Number.isNaN(parsed.getTime())) {
    const hh = String(parsed.getHours()).padStart(2, '0');
    const mm = String(parsed.getMinutes()).padStart(2, '0');
    return {
      date: formatArabicDate(toLocalDateString(parsed)),
      time: toArabicDigits(`${hh}:${mm}`),
    };
  }
  const clean = String(at || '').replace('T', ' ').slice(0, 16);
  return {
    date: formatArabicDate(clean.slice(0, 10)),
    time: toArabicDigits(clean.slice(11, 16)),
  };
}

/** Folds rows that share a group id into one entry, keeping the newest first. */
export function buildDisplayEntries(
  entries: AuditEntryLike[],
  ctx: AuditContext
): DisplayEntry[] {
  const out: DisplayEntry[] = [];
  const groups = new Map<string, DisplayEntry>();

  for (const entry of entries) {
    if (entry.group_id) {
      const existing = groups.get(entry.group_id);
      if (existing) {
        existing.rows.push(entry);
        continue;
      }
      const created: DisplayEntry = {
        key: `g-${entry.group_id}`,
        at: entry.at,
        sentence: '',
        rows: [entry],
      };
      groups.set(entry.group_id, created);
      out.push(created);
      continue;
    }
    out.push({
      key: `e-${entry.id}`,
      at: entry.at,
      sentence: describeAuditEntry(entry, ctx),
      rows: [entry],
    });
  }

  for (const item of out) {
    if (item.key.startsWith('g-')) item.sentence = describeAuditGroup(item.rows, ctx);
  }
  return out;
}
