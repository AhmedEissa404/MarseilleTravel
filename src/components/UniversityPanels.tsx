import { useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  ExternalDebt,
  PostChequeWithdrawal,
  StudentWithdrawal,
  UniversityExpense,
  UniversityExpenseItem,
} from '../types';
import type { BreakdownRow, UniversityDashboard } from '../services/universitySubscriptions';
import { expenseWeekRange, parseExpenseWeekLabel, realExternalDebts, UNIVERSITY_NAMES } from '../services/universitySubscriptions';

export function moneyText(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function BreakdownTable({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <section className="min-w-0 bg-white rounded-xl border border-line overflow-hidden">
      <h3 className="px-4 py-3 text-sm font-bold text-ink border-b border-line">{title}</h3>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش بيانات في الترم ده لسه.</p>
      ) : (
        <div className="max-w-full overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold">
              <tr>
                <th className="py-2 px-3">البند</th>
                <th className="py-2 px-3 text-center">طلبة</th>
                <th className="py-2 px-3 text-center">محصّل</th>
                <th className="py-2 px-3 text-center">البواقي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.name} className="hover:bg-canvas">
                  <td className="py-2 px-3 font-bold text-ink break-words">{row.name}</td>
                  <td className="py-2 px-3 text-center tabular-nums">{row.students}</td>
                  <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.paid - row.withdrawn)}</td>
                  <td className="py-2 px-3 text-center tabular-nums">{moneyText(row.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export type UniversityDashboardTab = 'all_students' | 'remaining' | 'expenses' | 'post_account';

export function UniversityDashboardPanel({ dashboard, termLabel, onNavigate }: { dashboard: UniversityDashboard; termLabel: string; onNavigate?: (tab: UniversityDashboardTab) => void }) {
  const t = dashboard.totals;
  const maxExpense = Math.max(1, ...dashboard.expensesByCategory.map((e) => e.amount));
  const money = [
    { label: 'الصافي', value: moneyText(t.net), hint: '', tab: undefined as UniversityDashboardTab | undefined, primary: true },
    { label: 'الاشتراكات', value: moneyText(t.paid), hint: '', tab: undefined, primary: false },
    { label: 'المصاريف', value: moneyText(t.expensesAndWithdrawals), hint: `مصاريف ${moneyText(t.expenses)} · سحب ${moneyText(t.refunded)}`, tab: undefined, primary: false },
    { label: 'البواقي', value: moneyText(t.remaining), hint: `على ${t.owingStudents} طالب`, tab: 'remaining' as UniversityDashboardTab, primary: false },
  ];
  const stats: { label: string; value: string; tab?: UniversityDashboardTab }[] = [
    { label: 'عدد الطلاب', value: `${t.students} · ${t.settledStudents} سددوا بالكامل` },
    { label: 'الكارنيهات', value: `طلع ${t.idCardsDelivered} · لسه ${t.idCardsPending}`, tab: 'all_students' },
    { label: 'سحب الاشتراك', value: `${t.withdrawalsCount} · المتبقي معانا ${moneyText(t.withdrawalRemaining)}` },
    { label: 'ديون خارجية غير مسددة', value: moneyText(t.externalDebts), tab: 'expenses' },
    { label: 'حساب البريد', value: moneyText(t.postBalance), tab: 'post_account' },
  ];
  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-ink">لوحة تحكم {termLabel}</h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {money.map((item) => {
          const content = (<>
            <div className={`text-2xs font-bold ${item.primary ? 'text-white/80' : 'text-slate-500'}`}>{item.label}</div>
            <div className={`mt-1 break-words font-bold tabular-nums ${item.primary ? 'text-2xl text-white sm:text-3xl' : 'text-base text-ink sm:text-lg'}`}>{item.value}</div>
            {item.hint ? <div className="mt-0.5 break-words text-2xs text-slate-500">{item.hint}</div> : null}
          </>);
          const className = `min-w-0 rounded-xl border px-3 py-3 text-right shadow-card sm:px-4 ${item.primary ? 'border-brand-800 bg-brand-800' : 'border-line bg-white'}`;
          return item.tab && onNavigate ? (
            <button key={item.label} type="button" onClick={() => onNavigate(item.tab!)} className={`${className} cursor-pointer transition hover:border-brand-600 hover:bg-canvas`}>{content}</button>
          ) : <div key={item.label} className={className}>{content}</div>;
        })}
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-line bg-white px-4 py-3 text-xs">
        {stats.map((item) => item.tab && onNavigate ? (
          <button key={item.label} type="button" onClick={() => onNavigate(item.tab!)} className="cursor-pointer text-right hover:text-brand-700">
            <span className="font-bold text-slate-500">{item.label}: </span><strong className="tabular-nums text-ink">{item.value}</strong>
          </button>
        ) : (
          <span key={item.label}><span className="font-bold text-slate-500">{item.label}: </span><strong className="tabular-nums text-ink">{item.value}</strong></span>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        <BreakdownTable title="حسب الجامعة" rows={dashboard.byUniversity} />
        <section className="bg-white rounded-xl border border-line overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-bold text-ink border-b border-line">المصاريف</h3>
          {dashboard.expensesByCategory.length === 0 ? (
            <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش مصاريف مسجلة في الترم ده.</p>
          ) : (
            <div className="p-4 space-y-2.5">
              {dashboard.expensesByCategory.map((row) => (
                <div key={row.name}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-ink">{row.name} <span className="text-slate-400 font-medium">({row.count})</span></span>
                    <span className="tabular-nums font-bold">{moneyText(row.amount)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-canvas overflow-hidden">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, (row.amount / maxExpense) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <details className="rounded-xl border border-line bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-ink">تفاصيل</summary>
        <div className="border-t border-line p-4">
          <BreakdownTable title="حسب نوع الاشتراك" rows={dashboard.byType} />
        </div>
      </details>
    </div>
  );
}

const inputClass = 'w-full min-h-10 px-3 bg-canvas border border-line rounded-xl text-xs font-bold outline-none';
const labelClass = 'block text-2xs font-bold text-slate-500 mb-1';

export interface WithdrawalFormState { id: string; name: string; university: string; paid: string; refunded: string; date: string; notes: string }
export function WithdrawalsPanel(props: {
  rows: StudentWithdrawal[];
  form: WithdrawalFormState;
  setForm: (form: WithdrawalFormState) => void;
  onSave: () => void;
  onDelete: (row: StudentWithdrawal) => void;
}) {
  const { rows, form, setForm } = props;
  const refunded = rows.reduce((s, r) => s + (Number(r.refunded_amount) || 0), 0);
  const remaining = rows.reduce((s, r) => s + ((Number(r.paid_amount) || 0) - (Number(r.refunded_amount) || 0)), 0);
  return (
    <div className="space-y-4">
      <section className="bg-white rounded-xl border border-line p-4 space-y-3">
        <h2 className="text-sm font-bold text-ink">{form.id ? 'تعديل سحب اشتراك' : 'تسجيل سحب اشتراك'}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div><label className={labelClass}>اسم الطالب</label><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className={labelClass}>الجامعة</label>
            <select className={inputClass} value={form.university} onChange={(e) => setForm({ ...form, university: e.target.value })}>
              <option value="">-</option>{UNIVERSITY_NAMES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select></div>
          <div><label className={labelClass}>المبلغ المدفوع</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} /></div>
          <div><label className={labelClass}>المبلغ المسترد</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={form.refunded} onChange={(e) => setForm({ ...form, refunded: e.target.value })} /></div>
          <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={labelClass}>ملاحظات</label><input className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={props.onSave} className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">حفظ</button>
          {form.id ? <button type="button" onClick={() => setForm({ id: '', name: '', university: '', paid: '', refunded: '', date: form.date, notes: '' })} className="min-h-10 px-4 bg-white border border-line rounded-xl text-xs font-bold">إلغاء التعديل</button> : null}
        </div>
      </section>

      <section className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="flex flex-wrap justify-between gap-2 px-4 py-3 border-b border-line text-xs">
          <h3 className="font-bold text-ink">حالات السحب ({rows.length})</h3>
          <span className="tabular-nums text-slate-600">إجمالي المسترد <strong>{moneyText(refunded)}</strong> · المتبقي معانا <strong>{moneyText(remaining)}</strong></span>
        </div>
        {rows.length === 0 ? <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش سحب اشتراك في الترم ده.</p> : (
          <div className="max-w-full overflow-x-auto"><table className="w-full text-right text-xs">
            <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold"><tr>
              <th className="py-2 px-3">الطالب</th><th className="py-2 px-3">الجامعة</th>
              <th className="py-2 px-3 text-center">المدفوع</th><th className="py-2 px-3 text-center">المسترد</th>
              <th className="py-2 px-3 text-center">المتبقي معانا</th>
              <th className="py-2 px-3 text-center">التاريخ</th><th className="py-2 px-3 text-center">إجراءات</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((row) => (
              <tr key={row.id} className="hover:bg-canvas">
                <td className="py-2 px-3 font-bold text-ink">{row.student_name}</td>
                <td className="py-2 px-3">{row.university || '-'}</td>
                <td className="py-2 px-3 text-center tabular-nums">{moneyText(row.paid_amount)}</td>
                <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.refunded_amount)}</td>
                <td className="py-2 px-3 text-center tabular-nums">{moneyText((Number(row.paid_amount) || 0) - (Number(row.refunded_amount) || 0))}</td>
                <td className="py-2 px-3 text-center tabular-nums">{row.date || '-'}</td>
                <td className="py-2 px-3 text-center whitespace-nowrap">
                  <button type="button" className="font-bold px-1" onClick={() => setForm({ id: row.id, name: row.student_name, university: row.university || '', paid: String(row.paid_amount ?? ''), refunded: String(row.refunded_amount ?? ''), date: row.date || '', notes: row.notes || '' })}>تعديل</button>
                  <button type="button" className="font-bold px-1 text-slate-400" onClick={() => props.onDelete(row)}>حذف</button>
                </td>
              </tr>))}
            </tbody></table></div>
        )}
      </section>
    </div>
  );
}

export interface ExpenseFormState { id: string; category: string; description: string; amount: string; periodType: 'date' | 'week'; date: string; weekFrom: string; weekTo: string; notes: string }
export interface DebtFormState { id: string; title: string; amount: string; date: string; notes: string; settled: boolean }

function PanelWindow({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-800/50 p-3 sm:p-4" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <section className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 bg-brand-800 px-4 py-3 text-white">
          <h2 className="text-sm font-bold">{title}</h2>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-bold text-white hover:bg-white/10">×</button>
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
      </section>
    </div>
  );
}

export function ExpensesPanel(props: {
  expenses: UniversityExpense[];
  items: UniversityExpenseItem[];
  onAddItem: (name: string, dateType: 'يومي' | 'أسبوعي') => void;
  onDeleteItem: (item: UniversityExpenseItem) => void;
  debts: ExternalDebt[];
  expenseForm: ExpenseFormState;
  setExpenseForm: (form: ExpenseFormState) => void;
  onSaveExpense: () => void;
  onDeleteExpense: (row: UniversityExpense) => void;
  debtForm: DebtFormState;
  setDebtForm: (form: DebtFormState) => void;
  onSaveDebt: () => void;
  onDeleteDebt: (row: ExternalDebt) => void;
  onToggleDebtSettled: (row: ExternalDebt, settled: boolean) => void;
}) {
  const { expenses, expenseForm, setExpenseForm, debtForm, setDebtForm } = props;
  const debts = realExternalDebts(props.debts);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [debtsOpen, setDebtsOpen] = useState(false);
  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemDateType, setItemDateType] = useState<'يومي' | 'أسبوعي'>('يومي');
  const expenseSubmittedRef = useRef(false);

  // The parent resets the form only after a successful save; close the
  // window then, and keep it open when validation/save fails.
  useEffect(() => {
    if (expenseFormOpen && expenseSubmittedRef.current && !expenseForm.id && !expenseForm.description && !expenseForm.amount) {
      expenseSubmittedRef.current = false;
      setExpenseFormOpen(false);
    }
  }, [expenseForm, expenseFormOpen]);

  const originalById = new Map(expenses.map((e) => [e.id, e]));
  const byCategory = new Map<string, UniversityExpense[]>();
  for (const item of props.items) byCategory.set(item.name, []);
  for (const e of expenses) {
    const key = e.category || 'مصاريف';
    byCategory.set(key, [...(byCategory.get(key) || []), e]);
  }
  for (const rows of byCategory.values()) {
    rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }
  const categoryOrder = Array.from(byCategory.keys());
  const itemByName = new Map(props.items.map((item) => [item.name, item]));
  const expensesTotal = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const openRows = openCategory ? (byCategory.get(openCategory) || []) : [];
  const openTotal = openRows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const unsettledDebts = debts.filter((d) => !d.is_settled).reduce((s, d) => s + (Number(d.amount) || 0), 0);

  const openAddExpense = (category?: string) => {
    expenseSubmittedRef.current = false;
    const name = category || expenseForm.category || props.items[0]?.name || '';
    const item = itemByName.get(name);
    const range = expenseWeekRange();
    setExpenseForm({
      ...expenseForm, id: '', category: name, description: '', amount: '', notes: '',
      periodType: item?.date_type === 'أسبوعي' ? 'week' : 'date',
      weekFrom: expenseForm.weekFrom || range.start, weekTo: expenseForm.weekTo || range.end,
    });
    setExpenseFormOpen(true);
  };
  const openEditExpense = (row: UniversityExpense) => {
    expenseSubmittedRef.current = false;
    const original = originalById.get(row.id) || row;
    const weekRange = parseExpenseWeekLabel(original.week_label);
    setExpenseForm({
      id: original.id, category: original.category, description: original.description || '', amount: String(original.amount ?? ''),
      periodType: weekRange || original.week_label ? 'week' : 'date',
      date: original.date || '',
      weekFrom: weekRange?.from || original.date || '',
      weekTo: weekRange?.to || '',
      notes: original.notes || '',
    });
    setOpenCategory(null);
    setExpenseFormOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-h-10 rounded-xl bg-brand-800 px-4 py-2.5 text-xs font-bold text-white">المصاريف</span>
        <button type="button" onClick={() => setDebtsOpen(true)} className="min-h-10 rounded-xl border border-line bg-white px-4 text-xs font-bold text-ink hover:bg-canvas">
          الديون الخارجية{debts.length ? ` (${debts.length})` : ''}
        </button>
        <span className="ms-auto flex flex-wrap items-center gap-3">
          <span className="text-xs tabular-nums">إجمالي مصاريف الترم ({expenses.length}) <strong>{moneyText(expensesTotal)}</strong></span>
          <button type="button" onClick={() => { setItemName(''); setItemDateType('يومي'); setItemFormOpen(true); }} className="min-h-10 rounded-xl border border-line bg-white px-4 text-xs font-bold text-ink hover:bg-canvas">إضافة بند</button>
          <button type="button" onClick={() => openAddExpense()} className="min-h-10 rounded-xl bg-brand-700 px-4 text-xs font-bold text-white hover:bg-brand-800">إضافة مصاريف</button>
        </span>
      </div>

      {categoryOrder.length === 0 ? (
        <section className="rounded-xl border border-line bg-white">
          <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش بنود مصاريف في الترم ده.</p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categoryOrder.map((category) => {
            const rows = byCategory.get(category) || [];
            const categoryTotal = rows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
            return (
              <button
                key={category}
                type="button"
                onClick={() => setOpenCategory(category)}
                className="rounded-xl border border-line bg-white p-4 text-right shadow-card transition hover:border-brand-600 hover:bg-canvas"
              >
                <span className="block text-sm font-bold text-ink">{category}{itemByName.get(category) ? <span className="text-xs font-bold text-slate-400"> · {itemByName.get(category)!.date_type}</span> : null}</span>
                <span className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{rows.length} مصروف</span>
                  <strong className="tabular-nums text-ink">{moneyText(categoryTotal)}</strong>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {openCategory ? (
        <PanelWindow title={openCategory} onClose={() => setOpenCategory(null)}>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { const c = openCategory; setOpenCategory(null); openAddExpense(c); }} className="min-h-10 rounded-xl bg-brand-700 px-4 text-xs font-bold text-white hover:bg-brand-800">إضافة مصاريف</button>
              {itemByName.get(openCategory) && openRows.length === 0 ? (
                <button type="button" onClick={() => { props.onDeleteItem(itemByName.get(openCategory)!); setOpenCategory(null); }} className="min-h-10 rounded-xl border border-line bg-white px-4 text-xs font-bold text-slate-500 hover:bg-canvas">حذف البند</button>
              ) : null}
            </div>
            <div className="max-w-full overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-right text-xs">
                <thead className="bg-brand-800 text-white font-bold"><tr>
                  <th className="py-2 px-3">البيان</th>
                  <th className="py-2 px-3 text-center">المبلغ</th>
                  <th className="py-2 px-3">الأسبوع / التاريخ</th>
                  <th className="py-2 px-3 text-center">إجراءات</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">{openRows.map((row) => (
                  <tr key={`${row.id}-${row.category}`} className="hover:bg-canvas">
                    <td className="py-2 px-3">{row.description || '-'}{row.notes ? <span className="block text-[11px] text-slate-500">{row.notes}</span> : null}</td>
                    <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.amount)}</td>
                    <td className="py-2 px-3">{row.week_label || row.date || '-'}{row.week_label && row.date && !parseExpenseWeekLabel(row.week_label) ? <span className="block text-[11px] text-slate-500 tabular-nums">{row.date}</span> : null}</td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <button type="button" className="font-bold px-1" onClick={() => openEditExpense(row)}>تعديل</button>
                      <button type="button" className="font-bold px-1 text-slate-400" onClick={() => props.onDeleteExpense(originalById.get(row.id) || row)}>حذف</button>
                    </td>
                  </tr>))}
                </tbody>
                <tfoot>
                  <tr className="bg-brand-800 font-bold text-white">
                    <td className="py-2 px-3">الإجمالي</td>
                    <td className="py-2 px-3 text-center tabular-nums">{moneyText(openTotal)}</td>
                    <td className="py-2 px-3" colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </PanelWindow>
      ) : null}

      {expenseFormOpen ? (
        <PanelWindow title={expenseForm.id ? 'تعديل مصروف' : 'إضافة مصاريف'} onClose={() => setExpenseFormOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className={labelClass}>البند</label>
                <select className={inputClass} value={expenseForm.category} onChange={(e) => { const item = itemByName.get(e.target.value); const range = expenseWeekRange(); setExpenseForm({ ...expenseForm, category: e.target.value, periodType: item?.date_type === 'أسبوعي' ? 'week' : 'date', weekFrom: expenseForm.weekFrom || range.start, weekTo: expenseForm.weekTo || range.end }); }}>
                  {props.items.map((item) => <option key={item.id} value={item.name}>{item.name} · {item.date_type}</option>)}
                  {!itemByName.has(expenseForm.category) && expenseForm.category ? <option value={expenseForm.category}>{expenseForm.category}</option> : null}
                </select></div>
              <div><label className={labelClass}>البيان</label><input className={inputClass} value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} /></div>
              <div><label className={labelClass}>المبلغ</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} /></div>
              {expenseForm.periodType === 'week' ? (
                <>
                  <div><label className={labelClass}>من</label><input className={inputClass} type="date" value={expenseForm.weekFrom} onChange={(e) => setExpenseForm({ ...expenseForm, weekFrom: e.target.value })} /></div>
                  <div><label className={labelClass}>إلى</label><input className={inputClass} type="date" value={expenseForm.weekTo} onChange={(e) => setExpenseForm({ ...expenseForm, weekTo: e.target.value })} /></div>
                </>
              ) : (
                <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={expenseForm.date} onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })} /></div>
              )}
              <div><label className={labelClass}>ملاحظات</label><input className={inputClass} value={expenseForm.notes} onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })} /></div>
            </div>
            <button type="button" onClick={() => { expenseSubmittedRef.current = true; props.onSaveExpense(); }} className="min-h-10 rounded-xl bg-brand-700 px-4 text-xs font-bold text-white hover:bg-brand-800">حفظ المصروف</button>
          </div>
        </PanelWindow>
      ) : null}

      {itemFormOpen ? (
        <PanelWindow title="إضافة بند" onClose={() => setItemFormOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className={labelClass}>البند</label><input className={inputClass} value={itemName} onChange={(e) => setItemName(e.target.value)} /></div>
              <div><label className={labelClass}>التاريخ</label>
                <div className="flex gap-2" role="group" aria-label="يومي أو أسبوعي">
                  {(['يومي', 'أسبوعي'] as const).map((kind) => (
                    <button key={kind} type="button" onClick={() => setItemDateType(kind)} className={`min-h-10 flex-1 rounded-xl px-4 text-xs font-bold ${itemDateType === kind ? 'bg-brand-800 text-white' : 'border border-line bg-white text-ink hover:bg-canvas'}`}>{kind}</button>
                  ))}
                </div></div>
            </div>
            <button type="button" onClick={() => { if (!itemName.trim()) return; props.onAddItem(itemName.trim(), itemDateType); setItemFormOpen(false); }} className="min-h-10 rounded-xl bg-brand-700 px-4 text-xs font-bold text-white hover:bg-brand-800">حفظ البند</button>
          </div>
        </PanelWindow>
      ) : null}

      {debtsOpen ? (
        <PanelWindow title="الديون الخارجية" onClose={() => setDebtsOpen(false)}>
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <span className="font-bold text-ink">ديون خارجية ({debts.length})</span>
              <span className="tabular-nums">غير المسدد <strong>{moneyText(unsettledDebts)}</strong></span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className={labelClass}>الدين</label><input className={inputClass} value={debtForm.title} onChange={(e) => setDebtForm({ ...debtForm, title: e.target.value })} /></div>
              <div><label className={labelClass}>المبلغ</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={debtForm.amount} onChange={(e) => setDebtForm({ ...debtForm, amount: e.target.value })} /></div>
              <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} /></div>
              <div><label className={labelClass}>ملاحظات</label><input className={inputClass} value={debtForm.notes} onChange={(e) => setDebtForm({ ...debtForm, notes: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" className="h-4 w-4" checked={debtForm.settled} onChange={(e) => setDebtForm({ ...debtForm, settled: e.target.checked })} />
                تم السداد
              </label>
            </div>
            <button type="button" onClick={props.onSaveDebt} className="min-h-10 rounded-xl border border-line bg-white px-4 text-xs font-bold text-ink hover:bg-canvas">حفظ الدين</button>
            {debts.length > 0 ? (
              <div className="divide-y divide-slate-100 border-t border-line">
                {debts.map((row) => (
                  <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <span className="font-bold text-ink">{row.title} {row.is_settled ? <span className="font-medium text-slate-400">· تم السداد</span> : null}</span>
                    <span className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 font-bold text-slate-700">
                        <input type="checkbox" className="h-4 w-4" checked={Boolean(row.is_settled)} onChange={(e) => props.onToggleDebtSettled(row, e.target.checked)} />
                        تم السداد
                      </label>
                      <strong className="tabular-nums">{moneyText(row.amount)}</strong>
                      <button type="button" className="font-bold" onClick={() => setDebtForm({ id: row.id, title: row.title, amount: String(row.amount ?? ''), date: row.date || '', notes: row.notes || '', settled: Boolean(row.is_settled) })}>تعديل</button>
                      <button type="button" className="font-bold text-slate-400" onClick={() => props.onDeleteDebt(row)}>حذف</button>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs font-bold text-slate-400">مفيش ديون خارجية في الترم ده.</p>
            )}
          </div>
        </PanelWindow>
      ) : null}
    </div>
  );
}


export interface ChequeFormState { id: string; date: string; chequeNumber: string; reason: string; withdrawnBy: string; amount: string }

export function PostAccountPanel(props: {
  paid: number;
  cheques: PostChequeWithdrawal[];
  form: ChequeFormState;
  setForm: (form: ChequeFormState) => void;
  onSave: () => void;
  onDelete: (row: PostChequeWithdrawal) => void;
}) {
  const { form, setForm } = props;
  const withdrawn = props.cheques.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const balance = Math.round((props.paid - withdrawn) * 100) / 100;
  const rows = [...props.cheques].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-brand-800 bg-brand-800 px-4 py-3 shadow-card">
          <div className="text-2xs font-bold text-white/80">حساب البريد</div>
          <div className="mt-1 break-words text-2xl font-bold tabular-nums text-white">{moneyText(balance)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-4 py-3 shadow-card">
          <div className="text-2xs font-bold text-slate-500">الاشتراكات المدفوعة</div>
          <div className="mt-1 break-words text-lg font-bold tabular-nums text-ink">{moneyText(props.paid)}</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-4 py-3 shadow-card">
          <div className="text-2xs font-bold text-slate-500">سحب الشيكات</div>
          <div className="mt-1 break-words text-lg font-bold tabular-nums text-ink">{moneyText(withdrawn)}</div>
        </div>
      </div>

      <section className="bg-white rounded-xl border border-line p-4 space-y-3">
        <h2 className="text-sm font-bold text-ink">{form.id ? 'تعديل سحب شيك' : 'سحب شيك'}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div><label className={labelClass}>رقم الشيك</label><input className={inputClass} value={form.chequeNumber} onChange={(e) => setForm({ ...form, chequeNumber: e.target.value })} /></div>
          <div><label className={labelClass}>المبلغ</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label className={labelClass}>سبب السحب</label><input className={inputClass} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
          <div><label className={labelClass}>مين سحبه</label><input className={inputClass} value={form.withdrawnBy} onChange={(e) => setForm({ ...form, withdrawnBy: e.target.value })} /></div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={props.onSave} className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">حفظ</button>
          {form.id ? <button type="button" onClick={() => setForm({ id: '', date: form.date, chequeNumber: '', reason: '', withdrawnBy: '', amount: '' })} className="min-h-10 px-4 bg-white border border-line rounded-xl text-xs font-bold">إلغاء التعديل</button> : null}
        </div>
      </section>

      <section className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="flex flex-wrap justify-between gap-2 px-4 py-3 border-b border-line text-xs">
          <h3 className="font-bold text-ink">الشيكات ({rows.length})</h3>
          <span className="tabular-nums text-slate-600">إجمالي السحب <strong>{moneyText(withdrawn)}</strong></span>
        </div>
        {rows.length === 0 ? <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش شيكات مسحوبة في الترم ده.</p> : (
          <div className="max-w-full overflow-x-auto"><table className="w-full text-right text-xs">
            <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold"><tr>
              <th className="py-2 px-3 text-center">التاريخ</th><th className="py-2 px-3">رقم الشيك</th>
              <th className="py-2 px-3">سبب السحب</th><th className="py-2 px-3">مين سحبه</th>
              <th className="py-2 px-3 text-center">المبلغ</th><th className="py-2 px-3 text-center">إجراءات</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((row) => (
              <tr key={row.id} className="hover:bg-canvas">
                <td className="py-2 px-3 text-center tabular-nums">{row.date || '-'}</td>
                <td className="py-2 px-3 font-bold text-ink">{row.cheque_number || '-'}</td>
                <td className="py-2 px-3">{row.reason || '-'}</td>
                <td className="py-2 px-3">{row.withdrawn_by || '-'}</td>
                <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.amount)}</td>
                <td className="py-2 px-3 text-center whitespace-nowrap">
                  <button type="button" className="font-bold px-1" onClick={() => setForm({ id: row.id, date: row.date || '', chequeNumber: row.cheque_number || '', reason: row.reason || '', withdrawnBy: row.withdrawn_by || '', amount: String(row.amount ?? '') })}>تعديل</button>
                  <button type="button" className="font-bold px-1 text-slate-400" onClick={() => props.onDelete(row)}>حذف</button>
                </td>
              </tr>))}
            </tbody></table></div>
        )}
      </section>
    </div>
  );
}
