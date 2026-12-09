import { useEffect, useState } from 'react';

export type PageSize = 50 | 100;

export interface Pager<T> {
  /** The rows to show on the current page. */
  items: T[];
  /** Number of rows before this page (for running numbers). */
  offset: number;
  total: number;
  page: number;
  pages: number;
  size: PageSize;
  setPage: (page: number) => void;
  setSize: (size: PageSize) => void;
}

/**
 * Same paging everywhere: 50 or 100 rows a page. Only the rows shown are cut;
 * the caller keeps using the full list for totals, exports and printing.
 */
export function usePager<T>(list: T[], initialSize: PageSize = 50): Pager<T> {
  const [page, setPageState] = useState(1);
  const [size, setSizeState] = useState<PageSize>(initialSize);
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(page, pages);

  useEffect(() => {
    if (page !== safePage) setPageState(safePage);
  }, [page, safePage]);

  const offset = (safePage - 1) * size;
  return {
    items: list.slice(offset, offset + size),
    offset,
    total,
    page: safePage,
    pages,
    size,
    setPage: (p) => setPageState(Math.min(Math.max(1, p), pages)),
    setSize: (s) => {
      setSizeState(s);
      setPageState(1);
    },
  };
}
