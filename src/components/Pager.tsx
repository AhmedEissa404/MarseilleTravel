import type { Pager as PagerState } from '../services/usePager';
import type { TableDensity } from '../services/tablePrefs';

/**
 * Quiet page bar under a table: range, prev/next, rows-per-page and the
 * مريحة/مضغوطة density choice. Both choices are this person's saved table
 * preferences, so the bar appears once a list is long enough to be worth
 * adjusting (more than 10 rows), not only once it spills past a page.
 */
export default function Pager<T>({ pager, simple = false }: { pager: PagerState<T>; simple?: boolean }) {
  if (pager.total <= 10) return null;
  const from = pager.offset + 1;
  const to = Math.min(pager.total, pager.offset + pager.size);
  const btn =
    'min-h-10 px-3 py-1 text-xs rounded-md text-ink-soft hover:bg-canvas disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default';
  const densityBtn = (value: TableDensity) =>
    `min-h-10 px-2.5 py-1 text-xs rounded-md cursor-pointer transition ${
      pager.density === value
        ? 'bg-brand-700 text-white font-semibold'
        : 'text-ink-soft hover:bg-canvas'
    }`;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-1.5 border-t border-line text-xs text-muted no-print"
      dir="rtl"
    >
      <span className="font-mono">
        {from} - {to} من {pager.total}
      </span>
      <div className="flex flex-wrap items-center gap-1">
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
        {!simple && (<select
          value={pager.size}
          onChange={(e) => pager.setSize(Number(e.target.value) as 50 | 100)}
          className="min-h-10 mr-2 px-2 py-1 border border-line rounded-md bg-surface text-xs text-ink-soft cursor-pointer"
          aria-label="عدد الصفوف في الصفحة"
        >
          <option value={50}>50 في الصفحة</option>
          <option value={100}>100 في الصفحة</option>
        </select>)}
        {!simple && (<div
          className="mr-2 flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5"
          role="group"
          aria-label="كثافة الصفوف"
        >
          <button
            type="button"
            className={densityBtn('comfortable')}
            aria-pressed={pager.density === 'comfortable'}
            onClick={() => pager.setDensity('comfortable')}
          >
            مريحة
          </button>
          <button
            type="button"
            className={densityBtn('compact')}
            aria-pressed={pager.density === 'compact'}
            onClick={() => pager.setDensity('compact')}
          >
            مضغوطة
          </button>
        </div>)}
      </div>
    </div>
  );
}
