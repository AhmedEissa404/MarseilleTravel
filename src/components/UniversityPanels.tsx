import { useState } from 'react';
import type {
  ExternalDebt,
  StudentWithdrawal,
  UniversityExpense,
} from '../types';
import type { BreakdownRow, UniversityDashboard } from '../services/universitySubscriptions';
import { EXPENSE_CATEGORIES, SHARED_EXPENSE_CATEGORY, SOURCE_CHANNELS, expenseWeekRange, UNIVERSITY_NAMES } from '../services/universitySubscriptions';

export function moneyText(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-white px-3 py-3 shadow-card sm:px-4">
      <div className="text-2xs font-bold text-slate-500">{label}</div>
      <div className="mt-1 break-words text-base font-bold tabular-nums text-ink sm:text-lg">{value}</div>
      {hint ? <div className="mt-0.5 break-words text-2xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

function BreakdownTable({ title, rows, showWithdrawn = true }: { title: string; rows: BreakdownRow[]; showWithdrawn?: boolean }) {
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
                <th className="py-2 px-3 text-center">صافي المدفوع</th>
                {showWithdrawn ? <th className="py-2 px-3 text-center">المسحوب</th> : null}
                <th className="py-2 px-3 text-center">البواقي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.name} className="hover:bg-canvas">
                  <td className="py-2 px-3 font-bold text-ink break-words">{row.name}</td>
                  <td className="py-2 px-3 text-center tabular-nums">{row.students}</td>
                  <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.paid - row.withdrawn)}</td>
                  {showWithdrawn ? <td className="py-2 px-3 text-center tabular-nums">{moneyText(row.withdrawn)}</td> : null}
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

export function UniversityDashboardPanel({ dashboard, termLabel }: { dashboard: UniversityDashboard; termLabel: string }) {
  const t = dashboard.totals;
  const maxExpense = Math.max(1, ...dashboard.expensesByCategory.map((e) => e.amount));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-ink">لوحة تحكم {termLabel}</h2>
        </div>
        <span className="text-xs font-bold text-slate-500">{t.registrations} تسجيل · {t.formRegistrations} رد فورم</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="إجمالي الاشتراكات" value={moneyText(t.paid)} hint={`منها ${moneyText(t.laterPaid)} اتدفعت بعد التسجيل`} />
        <Kpi label="إجمالي المصاريف والسحب" value={moneyText(t.expensesAndWithdrawals)} hint={`مصاريف ${moneyText(t.expenses)} · سحب ${moneyText(t.refunded)}`} />
        <Kpi label="الصافي" value={moneyText(t.net)} />
        <Kpi label="البواقي على الطلبة" value={moneyText(t.remaining)} hint={`على ${t.owingStudents} طالب`} />
        <Kpi label="عدد الطلاب" value={String(t.students)} hint={`${t.settledStudents} سددوا بالكامل`} />
        <Kpi label="الكارنيهات" value={`${t.idCardsDelivered} / ${t.students}`} hint={`لسه ${t.idCardsPending} ما استلموش`} />
        <Kpi label="حالات سحب الاشتراك" value={String(t.withdrawalsCount)} hint={`المتبقي معانا ${moneyText(t.withdrawalRemaining)}`} />
        <Kpi label="ديون خارجية" value={moneyText(t.externalDebts)} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <BreakdownTable title="حسب قناة التحصيل" rows={dashboard.byChannelGroup} />
        <BreakdownTable title="حسب المصدر / الشيت" rows={dashboard.bySource} />
        <BreakdownTable title="حسب الجامعة" rows={dashboard.byUniversity} />
        <BreakdownTable title="حسب نوع الاشتراك" rows={dashboard.byType} showWithdrawn={false} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-white rounded-xl border border-line overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-bold text-ink border-b border-line">المصاريف حسب البند</h3>
          {dashboard.expensesByCategory.length === 0 ? (
            <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش مصاريف مسجلة في الترم ده.</p>
          ) : (
            <div className="p-4 space-y-3">
              {dashboard.expensesByCategory.map((row) => (
                <div key={row.name}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-ink">{row.name} <span className="text-slate-400 font-medium">({row.count})</span></span>
                    <span className="tabular-nums font-bold">{moneyText(row.amount)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-canvas overflow-hidden">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, (row.amount / maxExpense) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-xl border border-line overflow-hidden">
          <h3 className="px-4 py-3 text-sm font-bold text-ink border-b border-line">حالة الطلبة</h3>
          <div className="divide-y divide-slate-100">
            {dashboard.byStatus.map((row) => (
              <div key={row.name} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <span className="font-bold text-ink">{row.name}</span>
                <span className="tabular-nums text-slate-600">
                  {row.students} طالب{row.remaining > 0 ? ` · باقي ${moneyText(row.remaining)}` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

const inputClass = 'w-full min-h-10 px-3 bg-canvas border border-line rounded-xl text-xs font-bold outline-none';
const labelClass = 'block text-2xs font-bold text-slate-500 mb-1';

export interface WithdrawalFormState { id: string; name: string; university: string; paid: string; refunded: string; source: string; date: string; notes: string }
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
          <div><label className={labelClass}>المصدر / الشيت</label>
            <select className={inputClass} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="">-</option>{SOURCE_CHANNELS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select></div>
          <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={labelClass}>ملاحظات</label><input className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={props.onSave} className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">حفظ</button>
          {form.id ? <button type="button" onClick={() => setForm({ id: '', name: '', university: '', paid: '', refunded: '', source: '', date: form.date, notes: '' })} className="min-h-10 px-4 bg-white border border-line rounded-xl text-xs font-bold">إلغاء التعديل</button> : null}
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
              <th className="py-2 px-3 text-center">المتبقي معانا</th><th className="py-2 px-3">المصدر</th>
              <th className="py-2 px-3 text-center">التاريخ</th><th className="py-2 px-3 text-center">إجراءات</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{rows.map((row) => (
              <tr key={row.id} className="hover:bg-canvas">
                <td className="py-2 px-3 font-bold text-ink">{row.student_name}</td>
                <td className="py-2 px-3">{row.university || '-'}</td>
                <td className="py-2 px-3 text-center tabular-nums">{moneyText(row.paid_amount)}</td>
                <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.refunded_amount)}</td>
                <td className="py-2 px-3 text-center tabular-nums">{moneyText((Number(row.paid_amount) || 0) - (Number(row.refunded_amount) || 0))}</td>
                <td className="py-2 px-3">{row.source_channel || '-'}</td>
                <td className="py-2 px-3 text-center tabular-nums">{row.date || '-'}</td>
                <td className="py-2 px-3 text-center whitespace-nowrap">
                  <button type="button" className="font-bold px-1" onClick={() => setForm({ id: row.id, name: row.student_name, university: row.university || '', paid: String(row.paid_amount ?? ''), refunded: String(row.refunded_amount ?? ''), source: row.source_channel || '', date: row.date || '', notes: row.notes || '' })}>تعديل</button>
                  <button type="button" className="font-bold px-1 text-slate-400" onClick={() => props.onDelete(row)}>حذف</button>
                </td>
              </tr>))}
            </tbody></table></div>
        )}
      </section>
    </div>
  );
}

export interface ExpenseFormState { id: string; category: string; description: string; amount: string; marseilleAmount: string; mohamedAmount: string; date: string; week: string; paidBy: string; notes: string }
export interface DebtFormState { id: string; title: string; amount: string; date: string; notes: string; settled: boolean }

export function ExpensesPanel(props: {
  expenses: UniversityExpense[];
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
  const { expenses: allExpenses, debts, expenseForm, setExpenseForm, debtForm, setDebtForm } = props;
  const [weekOffset, setWeekOffset] = useState<number | null>(0);
  const week = expenseWeekRange(new Date(), weekOffset ?? 0);
  const expenses = weekOffset === null ? allExpenses
    : allExpenses.filter((e) => e.date && e.date >= week.start && e.date <= week.end);
  const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  const byWeek = new Map<string, number>();
  for (const e of expenses) {
    const key = e.week_label || e.date || 'بدون أسبوع';
    byWeek.set(key, (byWeek.get(key) || 0) + (Number(e.amount) || 0));
  }
  return (
    <div className="space-y-4">
      <section className="uni-filter-bar bg-white rounded-xl border border-line p-3 sm:p-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setWeekOffset((weekOffset ?? 0) - 1)} className="min-h-10 flex-1 whitespace-nowrap px-3 rounded-xl border border-line bg-white hover:bg-canvas text-xs font-bold sm:flex-none">الأسبوع اللي قبله</button>
        <span className="order-first w-full text-center text-sm font-bold text-ink sm:order-none sm:w-auto sm:flex-1 sm:text-right">{weekOffset === null ? 'كل الأسابيع' : `الأسبوع من ${fmtDay(week.start)} إلى ${fmtDay(week.end)}`}</span>
        <button type="button" onClick={() => setWeekOffset((weekOffset ?? 0) + 1)} className="min-h-10 flex-1 whitespace-nowrap px-3 rounded-xl border border-line bg-white hover:bg-canvas text-xs font-bold sm:flex-none">الأسبوع اللي بعده</button>
        <button type="button" onClick={() => setWeekOffset(0)} className={`min-h-10 flex-1 whitespace-nowrap px-3 rounded-xl border text-xs font-bold sm:flex-none ${weekOffset === 0 ? 'bg-brand-700 text-white border-brand-700' : 'border-line bg-white hover:bg-canvas'}`}>الأسبوع الحالي</button>
        <button type="button" onClick={() => setWeekOffset(null)} className={`min-h-10 flex-1 whitespace-nowrap px-3 rounded-xl border text-xs font-bold sm:flex-none ${weekOffset === null ? 'bg-brand-700 text-white border-brand-700' : 'border-line bg-white hover:bg-canvas'}`}>الكل</button>
        <span className="w-full text-center text-xs tabular-nums sm:ms-auto sm:w-auto sm:text-right">إجمالي الأسبوع <strong>{moneyText(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</strong></span>
      </section>
      <section className="bg-white rounded-xl border border-line p-4 space-y-3">
        <h2 className="text-sm font-bold text-ink">{expenseForm.id ? 'تعديل مصروف' : 'إضافة مصروف'}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div><label className={labelClass}>البند</label>
            <select className={inputClass} value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}>
              {EXPENSE_CATEGORIES.filter((c) => c !== 'سحب الاشتراك').map((c) => <option key={c} value={c}>{c}</option>)}
            </select></div>
          <div><label className={labelClass}>البيان</label><input className={inputClass} value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} /></div>
          <div><label className={labelClass}>المبلغ</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={expenseForm.category === SHARED_EXPENSE_CATEGORY ? String((Number(expenseForm.marseilleAmount) || 0) + (Number(expenseForm.mohamedAmount) || 0) || '') : expenseForm.amount} readOnly={expenseForm.category === SHARED_EXPENSE_CATEGORY} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} /></div>
          {expenseForm.category === SHARED_EXPENSE_CATEGORY ? (<>
            <div><label className={labelClass}>مارسيليا بكام</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={expenseForm.marseilleAmount} onChange={(e) => setExpenseForm({ ...expenseForm, marseilleAmount: e.target.value })} /></div>
            <div><label className={labelClass}>محمد ممدوح بكام</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={expenseForm.mohamedAmount} onChange={(e) => setExpenseForm({ ...expenseForm, mohamedAmount: e.target.value })} /></div>
          </>) : null}
          <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={expenseForm.date} onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })} /></div>
          <div><label className={labelClass}>الأسبوع</label><input className={inputClass} value={expenseForm.week} onChange={(e) => setExpenseForm({ ...expenseForm, week: e.target.value })} /></div>
          <div><label className={labelClass}>مين دفع / استلم</label><input className={inputClass} value={expenseForm.paidBy} onChange={(e) => setExpenseForm({ ...expenseForm, paidBy: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={labelClass}>ملاحظات</label><input className={inputClass} value={expenseForm.notes} onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })} /></div>
        </div>
        <button type="button" onClick={props.onSaveExpense} className="min-h-10 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold">حفظ المصروف</button>
      </section>

      {expenses.some((e) => e.category === SHARED_EXPENSE_CATEGORY && (e.marseille_amount != null || e.mohamed_amount != null)) ? (
        <section className="bg-white rounded-xl border border-line p-4">
          <h3 className="text-sm font-bold text-ink mb-3">مارسيليا | محمد ممدوح</h3>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-line bg-canvas px-3 py-1.5 text-xs">مارسيليا · <strong className="tabular-nums">{moneyText(expenses.reduce((s, e) => s + (Number(e.marseille_amount) || 0), 0))}</strong></span>
            <span className="rounded-full border border-line bg-canvas px-3 py-1.5 text-xs">محمد ممدوح · <strong className="tabular-nums">{moneyText(expenses.reduce((s, e) => s + (Number(e.mohamed_amount) || 0), 0))}</strong></span>
          </div>
        </section>
      ) : null}

      {byWeek.size > 0 ? (
        <section className="bg-white rounded-xl border border-line p-4">
          <h3 className="text-sm font-bold text-ink mb-3">المصاريف بالأسبوع</h3>
          <div className="flex flex-wrap gap-2">
            {Array.from(byWeek.entries()).map(([week, amount]) => (
              <span key={week} className="rounded-full border border-line bg-canvas px-3 py-1.5 text-xs">
                {week} · <strong className="tabular-nums">{moneyText(amount)}</strong>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="flex flex-wrap justify-between gap-2 px-4 py-3 border-b border-line text-xs">
          <h3 className="font-bold text-ink">مصاريف الترم ({expenses.length})</h3>
          <span className="tabular-nums">الإجمالي <strong>{moneyText(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0))}</strong></span>
        </div>
        {expenses.length === 0 ? <p className="px-4 py-6 text-xs font-bold text-slate-400">مفيش مصاريف في الترم ده.</p> : (
          <div className="max-w-full overflow-x-auto max-h-[560px] overflow-y-auto"><table className="w-full text-right text-xs">
            <thead className="bg-brand-800 border-b border-brand-800 text-white font-bold sticky top-0"><tr>
              <th className="py-2 px-3">البند</th><th className="py-2 px-3">البيان</th>
              <th className="py-2 px-3 text-center">المبلغ</th><th className="py-2 px-3">الأسبوع / التاريخ</th>
              <th className="py-2 px-3">مين دفع</th><th className="py-2 px-3 text-center">إجراءات</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{expenses.map((row) => (
              <tr key={row.id} className="hover:bg-canvas">
                <td className="py-2 px-3 font-bold text-ink">{row.category}</td>
                <td className="py-2 px-3">{row.description || '-'}</td>
                <td className="py-2 px-3 text-center tabular-nums font-bold">{moneyText(row.amount)}{row.category === SHARED_EXPENSE_CATEGORY && (row.marseille_amount != null || row.mohamed_amount != null) ? <span className="block text-[11px] font-medium text-slate-500">مارسيليا {moneyText(row.marseille_amount || 0)} · محمد ممدوح {moneyText(row.mohamed_amount || 0)}</span> : null}</td>
                <td className="py-2 px-3">{row.week_label || row.date || '-'}</td>
                <td className="py-2 px-3">{row.paid_by || '-'}</td>
                <td className="py-2 px-3 text-center whitespace-nowrap">
                  <button type="button" className="font-bold px-1" onClick={() => setExpenseForm({ id: row.id, category: row.category, description: row.description || '', amount: String(row.amount ?? ''), marseilleAmount: row.marseille_amount != null ? String(row.marseille_amount) : '', mohamedAmount: row.mohamed_amount != null ? String(row.mohamed_amount) : '', date: row.date || '', week: row.week_label || '', paidBy: row.paid_by || '', notes: row.notes || '' })}>تعديل</button>
                  <button type="button" className="font-bold px-1 text-slate-400" onClick={() => props.onDeleteExpense(row)}>حذف</button>
                </td>
              </tr>))}
            </tbody></table></div>
        )}
      </section>

      <section className="bg-white rounded-xl border border-line p-4 space-y-3">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">ديون خارجية</h3>
          <span className="text-xs tabular-nums">غير المسدد <strong>{moneyText(debts.filter((d) => !d.is_settled).reduce((s, d) => s + (Number(d.amount) || 0), 0))}</strong></span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div><label className={labelClass}>الدين</label><input className={inputClass} value={debtForm.title} onChange={(e) => setDebtForm({ ...debtForm, title: e.target.value })} /></div>
          <div><label className={labelClass}>المبلغ</label><input className={inputClass} type="number" min="0" step="0.01" dir="ltr" value={debtForm.amount} onChange={(e) => setDebtForm({ ...debtForm, amount: e.target.value })} /></div>
          <div><label className={labelClass}>التاريخ</label><input className={inputClass} type="date" value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} /></div>
          <div><label className={labelClass}>ملاحظات</label><input className={inputClass} value={debtForm.notes} onChange={(e) => setDebtForm({ ...debtForm, notes: e.target.value })} /></div>
          <label className="flex items-end gap-2 pb-2 text-xs font-bold text-slate-700">
            <input type="checkbox" className="w-4 h-4" checked={debtForm.settled} onChange={(e) => setDebtForm({ ...debtForm, settled: e.target.checked })} />
            تم السداد
          </label>
        </div>
        <button type="button" onClick={props.onSaveDebt} className="min-h-10 px-4 bg-white hover:bg-canvas border border-line text-ink rounded-xl text-xs font-bold">حفظ الدين</button>
        {debts.length > 0 ? (
          <div className="divide-y divide-slate-100 border-t border-line">
            {debts.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <span className="font-bold text-ink">{row.title} {row.is_settled ? <span className="text-slate-400 font-medium">· تم السداد</span> : null}</span>
                <span className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 font-bold text-slate-700">
                    <input type="checkbox" className="w-4 h-4" checked={Boolean(row.is_settled)} onChange={(e) => props.onToggleDebtSettled(row, e.target.checked)} />
                    تم السداد
                  </label>
                  <strong className="tabular-nums">{moneyText(row.amount)}</strong>
                  <button type="button" className="font-bold" onClick={() => setDebtForm({ id: row.id, title: row.title, amount: String(row.amount ?? ''), date: row.date || '', notes: row.notes || '', settled: Boolean(row.is_settled) })}>تعديل</button>
                  <button type="button" className="font-bold text-slate-400" onClick={() => props.onDeleteDebt(row)}>حذف</button>
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
