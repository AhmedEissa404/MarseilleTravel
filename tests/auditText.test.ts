import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAuditEntry, describeAuditGroup, buildDisplayEntries, formatAuditWhen } from '../src/utils/auditText';

const ctx = {
  actorLabel: (email: string, action: string) => {
    if (!email) {
      if (action === 'delete') return 'حذف من غير مستخدم مسجّل';
      if (action === 'insert') return 'إضافة من غير مستخدم مسجّل';
      return 'تعديل من غير مستخدم مسجّل';
    }
    return email === 'marseilliatravel.a@gmail.com' ? 'انت' : `مستخدم (${email})`;
  },
  driverName: (id?: string | null) => (id === 'd1' ? 'أحمد محمود' : ''),
  vehicleName: (id?: string | null) => (id === 'v1' ? 'أتوبيس 1' : ''),
};

const update = {
  id: 1, at: '2026-12-07T15:40:00Z', actor_email: 'marseilliatravel.a@gmail.com',
  table_name: 'operations', row_id: 'o1', action: 'update' as const,
  before_row: { id: 'o1', date: '2026-12-05', driver_id: 'd1', vehicle_id: 'v1', driver_amount: 500 },
  after_row: { id: 'o1', date: '2026-12-05', driver_id: 'd1', vehicle_id: 'v1', driver_amount: 650 },
  changed_columns: ['driver_amount'], reason: '', group_id: '',
};

test('a changed amount reads the way he says it', () => {
  const sentence = describeAuditEntry(update, ctx);
  assert.match(sentence, /^انت عدّل مبلغ السواق في تشغيلة/);
  assert.match(sentence, /كان ٥٠٠ ج\.م، بقى ٦٥٠ ج\.م/);
});

test('a change with nobody signed in is never attributed to him', () => {
  const anonymous = { ...update, actor_email: '' };
  const sentence = describeAuditEntry(anonymous, ctx);
  assert.match(sentence, /^تعديل من غير مستخدم مسجّل/);
  assert.doesNotMatch(sentence, /انت/);
});

test('a delete names the record and the amount', () => {
  const deleted = {
    ...update, id: 2, action: 'delete' as const, after_row: null, changed_columns: [],
    before_row: { id: 'p9', date: '2026-12-06', driver_id: 'd1', amount: 100 },
    table_name: 'driver_payments',
  };
  const sentence = describeAuditEntry(deleted, ctx);
  assert.match(sentence, /حذف دفعة \/ سلفة/);
  assert.match(sentence, /١٠٠ ج\.م/);
});

test('an approval is one sentence, not five row edits', () => {
  const rows = [
    { ...update, id: 10, group_id: 'g1', table_name: 'operations', changed_columns: ['is_settled'] },
    { ...update, id: 11, group_id: 'g1', table_name: 'operations', changed_columns: ['is_settled'] },
    { ...update, id: 12, group_id: 'g1', table_name: 'driver_expenses', changed_columns: ['is_paid', 'status'] },
    { ...update, id: 13, group_id: 'g1', table_name: 'driver_payments', action: 'insert' as const, after_row: { amount: 150 } },
    { ...update, id: 14, group_id: 'g1', table_name: 'weekly_settlements', action: 'insert' as const,
      after_row: { driver_id: 'd1', start_date: '2026-12-05', end_date: '2026-12-10' } },
  ];
  const sentence = describeAuditGroup(rows, ctx);
  assert.match(sentence, /اعتمد تصفية أسبوع/);
  assert.match(sentence, /٢ تشغيلة اتقفلت/);
  assert.match(sentence, /١ مصروف اتدفع/);
  assert.match(sentence, /١٥٠ ج\.م اتحوّلوا سلفة/);
  const display = buildDisplayEntries(rows, ctx);
  assert.equal(display.length, 1);
  assert.equal(display[0].rows.length, 5);
});

test('a UTC instant is shown on his clock, not two hours behind', () => {
  const when = formatAuditWhen('2026-12-07T13:27:41.123456+00:00');
  assert.equal(when.time, '١٥:٢٧');
});
