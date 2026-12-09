import type { Pager as PagerState } from '../services/usePager';

/** Quiet page bar. Shows nothing until a list is longer than one page. */
export default function Pager<T>({ pager }: { pager: PagerState<T> }) {
  if (pager.total <= 50) return null;
  const from = pager.offset + 1;
  const to = Math.min(pager.total, pager.offset + pager.size);
  const btn =
    'px-3 py-1 text-xs rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default';
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-t border-slate-100 text-xs text-slate-600 no-print"
      dir="rtl"
    >
      <span className="font-mono">
        {from} - {to} من {pager.total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} disabled={pager.page <= 1} onClick={() => pager.setPage(pager.page - 1)}>
          السابق
        </button>
        <span className="font-mono px-1">
          {pager.page} / {pager.pages}
        </span>
        <button
          type="button"
          className={btn}
          disabled={pager.page >= pager.pages}
          onClick={() => pager.setPage(pager.page + 1)}
        >
          التالي
        </button>
        <select
          value={pager.size}
          onChange={(e) => pager.setSize(Number(e.target.value) as 50 | 100)}
          className="mr-2 px-2 py-1 border border-slate-200 rounded-md bg-white text-xs"
          aria-label="عدد الصفوف في الصفحة"
        >
          <option value={50}>50 في الصفحة</option>
          <option value={100}>100 في الصفحة</option>
        </select>
      </div>
    </div>
  );
}
