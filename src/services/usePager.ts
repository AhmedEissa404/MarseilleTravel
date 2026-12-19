import { useEffect, useState } from 'react';
import {
  applyTableDensity,
  hasTablePrefs,
  readTablePrefs,
  TABLE_PREFS_EVENT,
  writeTablePrefs,
  type TableDensity,
  type TablePageSize,
} from './tablePrefs';

export type PageSize = TablePageSize;

export interface Pager<T> {
  /** The rows to show on the current page. */
  items: T[];
  /** Number of rows before this page (for running numbers). */
  offset: number;
  total: number;
  page: number;
  pages: number;
  size: PageSize;
  density: TableDensity;
  setPage: (page: number) => void;
  setSize: (size: PageSize) => void;
  setDensity: (density: TableDensity) => void;
}

/**
 * Same paging everywhere: 50 or 100 rows a page. Only the rows shown are cut;
 * the caller keeps using the full list for totals, exports and printing.
 *
 * Page size and density start from this person's saved table preferences
 * (see tablePrefs.ts) and every change is saved back, so all screens — and
 * the next visit — agree. `initialSize` still applies until a preference
 * has been saved for this identity.
 */
export function usePager<T>(list: T[], initialSize: PageSize = 50, fixedSize = false): Pager<T> {
  const [page, setPageState] = useState(1);
  const [size, setSizeState] = useState<PageSize>(() =>
    fixedSize ? initialSize : hasTablePrefs() ? readTablePrefs().pageSize : initialSize
  );
  const [density, setDensityState] = useState<TableDensity>(() => readTablePrefs().density);
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(page, pages);

  useEffect(() => {
    if (page !== safePage) setPageState(safePage);
  }, [page, safePage]);

  // Density is a document-level switch (the compact CSS keys off it), and a
  // change made on any other table on screen arrives through the prefs event.
  useEffect(() => {
    applyTableDensity(density);
  }, [density]);

  useEffect(() => {
    const onPrefs = () => {
      const prefs = readTablePrefs();
      if (!fixedSize) setSizeState(prefs.pageSize);
      setDensityState(prefs.density);
    };
    window.addEventListener(TABLE_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(TABLE_PREFS_EVENT, onPrefs);
  }, []);

  const offset = (safePage - 1) * size;
  return {
    items: list.slice(offset, offset + size),
    offset,
    total,
    page: safePage,
    pages,
    size,
    density,
    setPage: (p) => setPageState(Math.min(Math.max(1, p), pages)),
    setSize: (s) => {
      setSizeState(s);
      setPageState(1);
      writeTablePrefs({ pageSize: s });
    },
    setDensity: (d) => {
      setDensityState(d);
      applyTableDensity(d);
      writeTablePrefs({ density: d });
    },
  };
}
