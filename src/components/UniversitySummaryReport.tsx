import { useCallback, useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import {
  getAcademicTerms,
  getExternalDebts,
  getStudentSubscriptions,
  getStudentWithdrawals,
  getUniversityExpenses,
  getPostChequeWithdrawals,
} from '../services/database';
import {
  buildUniversityDashboard,
  DEFAULT_TERM_ID,
  type UniversityDashboard,
} from '../services/universitySubscriptions';
import { printOfficialReport } from '../utils/printReport';
import { formatCurrency, formatNumber } from '../utils/arabic';
import { arabicUserError } from '../services/notify';
import { BrandLoader } from './BrandLoader';
import type { AcademicTerm } from '../types';

/**
 * ملخص لوحة تحكم اشتراكات الجامعة داخل التقارير (للمالك فقط — التاب نفسها
 * لا تظهر إلا له). الأرقام من buildUniversityDashboard نفسها التي تغذي
 * لوحة التحكم، فالملخص المطبوع لا يختلف عن الشاشة أبدًا.
 */
export default function UniversitySummaryReport() {
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [termId, setTermId] = useState<string>(DEFAULT_TERM_ID);
  const [dashboard, setDashboard] = useState<UniversityDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError('');
    try {
      const [subscriptions, withdrawals, expenses, externalDebts, cheques] = await Promise.all([
        getStudentSubscriptions({ termId: id }),
        getStudentWithdrawals(id).catch(() => []),
        getUniversityExpenses(id).catch(() => []),
        getExternalDebts(id).catch(() => []),
        getPostChequeWithdrawals(id).catch(() => []),
      ]);
      setDashboard(buildUniversityDashboard({ subscriptions, withdrawals, expenses, externalDebts, chequeWithdrawals: cheques }));
    } catch (err) {
      setDashboard(null);
      setError(arabicUserError(err, 'مش قادر أقرا ملخص اشتراكات الجامعة. حاول تاني.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const loaded = await getAcademicTerms().catch(() => [] as AcademicTerm[]);
      setTerms(loaded);
      const active = [...loaded].sort((a, b) => (b.sort_order || 0) - (a.sort_order || 0))[0];
      const id = active?.id || DEFAULT_TERM_ID;
      setTermId(id);
      await load(id);
    })();
  }, [load]);

  const term = terms.find((t) => t.id === termId);
  const termLabel = term ? `${term.name} ${term.academic_year}`.trim() : '';
  const totals = dashboard?.totals;

  const handlePrint = async () => {
    if (!dashboard || !totals || printing) return;
    setPrinting(true);
    try {
      await printOfficialReport({
        title: 'ملخص لوحة تحكم اشتراكات الجامعة',
        period: termLabel || undefined,
        summaryCards: [
          { label: 'الاشتراكات', value: formatCurrency(totals.paid) },
          { label: 'المصاريف', value: formatCurrency(totals.expensesAndWithdrawals) },
          { label: 'البواقي', value: formatCurrency(totals.remaining) },
          { label: 'الصافي', value: formatCurrency(totals.net), highlight: true },
          { label: 'حساب البريد', value: formatCurrency(totals.postBalance) },
        ],
        tables: [
          {
            title: 'الاشتراكات حسب الجامعة',
            columns: [
              { header: 'الجامعة', key: 'name', align: 'right' },
              { header: 'طلبة', align: 'center', render: (r: any) => formatNumber(r.students) },
              { header: 'محصّل', align: 'left', render: (r: any) => formatCurrency(r.paid) },
              { header: 'بواقي', align: 'left', render: (r: any) => formatCurrency(r.remaining) },
            ],
            rows: dashboard.byUniversity,
          },
          {
            title: 'المصاريف',
            columns: [
              { header: 'البند', key: 'name', align: 'right' },
              { header: 'العدد', align: 'center', render: (r: any) => formatNumber(r.count) },
              { header: 'المبلغ', align: 'left', render: (r: any) => formatCurrency(r.amount) },
            ],
            rows: dashboard.expensesByCategory,
          },
        ],
      });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-line p-4 flex flex-wrap items-center justify-between gap-3">
        <select
          value={termId}
          onChange={(e) => { setTermId(e.target.value); void load(e.target.value); }}
          className="px-3 py-1.5 bg-canvas border border-line rounded-xl text-xs font-bold text-slate-800 focus:bg-white focus:border-brand-600 outline-hidden"
          aria-label="الترم"
        >
          {terms.length === 0 && <option value={DEFAULT_TERM_ID}>الترم الحالي</option>}
          {terms.map((t) => (
            <option key={t.id} value={t.id}>{`${t.name} ${t.academic_year}`.trim()}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void handlePrint()}
          disabled={printing || loading || !dashboard}
          className="download-action px-3.5 py-2 bg-brand-800 hover:bg-brand-900 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" />
          <span>طباعة الملخص</span>
        </button>
      </div>

      {loading ? (
        <BrandLoader />
      ) : error ? (
        <div className="bg-white rounded-xl border border-line p-4 text-xs font-bold text-red-600">{error}</div>
      ) : totals && dashboard ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'الاشتراكات', value: totals.paid, navy: false },
              { label: 'المصاريف', value: totals.expensesAndWithdrawals, navy: false },
              { label: 'البواقي', value: totals.remaining, navy: false },
              { label: 'الصافي', value: totals.net, navy: true },
              { label: 'حساب البريد', value: totals.postBalance, navy: false },
            ].map((card) => (
              <div
                key={card.label}
                className={`rounded-xl border p-4 ${card.navy ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-line text-ink'}`}
              >
                <div className={`text-2xs font-bold ${card.navy ? 'text-white/80' : 'text-slate-500'}`}>{card.label}</div>
                <div className="mt-1 text-lg font-bold tabular-nums">{formatCurrency(card.value)}</div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-line overflow-hidden">
              <div className="px-4 py-3 text-xs font-bold text-ink border-b border-line">الاشتراكات حسب الجامعة</div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-brand-800 text-white">
                    <th className="py-2 px-3 text-right font-bold">الجامعة</th>
                    <th className="py-2 px-3 text-center font-bold">طلبة</th>
                    <th className="py-2 px-3 text-left font-bold">محصّل</th>
                    <th className="py-2 px-3 text-left font-bold">بواقي</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.byUniversity.map((row) => (
                    <tr key={row.name} className="border-t border-line/60">
                      <td className="py-2 px-3 font-bold text-ink">{row.name}</td>
                      <td className="py-2 px-3 text-center tabular-nums">{formatNumber(row.students)}</td>
                      <td className="py-2 px-3 text-left tabular-nums">{formatCurrency(row.paid)}</td>
                      <td className="py-2 px-3 text-left tabular-nums">{formatCurrency(row.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-xl border border-line overflow-hidden">
              <div className="px-4 py-3 text-xs font-bold text-ink border-b border-line">المصاريف</div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-brand-800 text-white">
                    <th className="py-2 px-3 text-right font-bold">البند</th>
                    <th className="py-2 px-3 text-center font-bold">العدد</th>
                    <th className="py-2 px-3 text-left font-bold">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.expensesByCategory.map((row) => (
                    <tr key={row.name} className="border-t border-line/60">
                      <td className="py-2 px-3 font-bold text-ink">{row.name}</td>
                      <td className="py-2 px-3 text-center tabular-nums">{formatNumber(row.count)}</td>
                      <td className="py-2 px-3 text-left tabular-nums">{formatCurrency(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
