import { useEffect, useMemo, useRef, useState } from 'react';
import { CarFront, GraduationCap, LayoutDashboard, Search, User, X } from 'lucide-react';
import { getDrivers, getUniversities, getVehicles } from '../services/database';
import {
  ACCESS_SECTION_GROUPS,
  ADMIN_ONLY_SECTION_IDS,
  sectionLabel,
} from '../services/accessControl';
import {
  buildDriverSearchItems,
  buildSectionSearchItems,
  buildUniversitySearchItems,
  buildVehicleSearchItems,
  filterSearchItemsByAccess,
  searchItems,
  type SearchItem,
  type SearchKind,
} from '../utils/globalSearch';
import type { NavSection } from './Sidebar';

/**
 * Calm command palette (top-bar button or Ctrl/Cmd+K).
 *
 * Searches the screens this person may open plus — only with the matching
 * section grant — drivers, vehicles (name and plate) and universities/lines.
 * Entity lists load lazily on first open and are cached for the session of
 * the palette; choosing a result only navigates to its section, never to a
 * fragile deep link. Owner-only screens appear solely when access.can()
 * already allows them, which in practice means the owner.
 */

const KIND_ICONS: Record<SearchKind, typeof Search> = {
  section: LayoutDashboard,
  driver: User,
  vehicle: CarFront,
  university: GraduationCap,
};

// sectionLabel knows the grouped screens plus audit/sheet/home; the student
// ledger is owner-only and deliberately absent from the groups, so its label
// is spelled out here (same wording as the sidebar).
const OWNER_ONLY_LABELS: Record<string, string> = {
  student_dispatch: 'اشتراكات الجامعة',
};

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
  can: (section: string) => boolean;
}

export default function GlobalSearch({ open, onClose, onNavigate, can }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [entityItems, setEntityItems] = useState<SearchItem[]>([]);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  // Which permission shape the cached entities were loaded for; if grants
  // change mid-session the lists are fetched again under the new shape.
  const loadedForRef = useRef<string>('');

  const canDrivers = can('drivers');
  const canUniversities = can('universities');

  // Debounce typing so ranking runs once per pause, not per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Lazy entity load on first open (and again only if permissions changed).
  useEffect(() => {
    if (!open) return;
    const shape = `${canDrivers ? 'd' : '-'}${canUniversities ? 'u' : '-'}`;
    if (loadedForRef.current === shape && loadState !== 'error') return;
    if (!canDrivers && !canUniversities) {
      loadedForRef.current = shape;
      setEntityItems([]);
      setLoadState('ready');
      return;
    }
    let cancelled = false;
    setLoadState('loading');
    const jobs: Promise<SearchItem[]>[] = [];
    if (canDrivers) {
      jobs.push(getDrivers().then(buildDriverSearchItems));
      jobs.push(getVehicles().then(buildVehicleSearchItems));
    }
    if (canUniversities) {
      jobs.push(getUniversities().then(buildUniversitySearchItems));
    }
    Promise.allSettled(jobs).then((results) => {
      if (cancelled) return;
      const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const anyFailed = results.some((r) => r.status === 'rejected');
      setEntityItems(items);
      loadedForRef.current = anyFailed ? '' : shape;
      setLoadState(anyFailed && items.length === 0 ? 'error' : 'ready');
    });
    return () => {
      cancelled = true;
    };
    // loadState intentionally excluded: a failed load retries on next open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canDrivers, canUniversities]);

  // Focus the input on open, remember where focus was, lock body scroll.
  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setDebouncedQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [open]);

  const sectionItems = useMemo(
    () =>
      buildSectionSearchItems(
        [
          { id: 'home', label: sectionLabel('home') },
          ...ACCESS_SECTION_GROUPS.flatMap((group) =>
            group.sections.filter((section) => section.id !== 'supervisor').map((section) => ({
              id: section.id,
              label: sectionLabel(section.id),
              group: group.title,
            }))
          ),
          ...ADMIN_ONLY_SECTION_IDS.map((id) => ({
            id,
            label: OWNER_ONLY_LABELS[id] || sectionLabel(id),
            group: 'المنظومة',
          })),
        ],
        can
      ),
    [can]
  );

  const groups = useMemo(
    () =>
      searchItems(
        filterSearchItemsByAccess([...sectionItems, ...entityItems], can),
        debouncedQuery
      ),
    [sectionItems, entityItems, can, debouncedQuery]
  );

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery]);

  useEffect(() => {
    if (activeIndex >= flatItems.length) setActiveIndex(Math.max(0, flatItems.length - 1));
  }, [activeIndex, flatItems.length]);

  const activeItem = flatItems[activeIndex];

  useEffect(() => {
    if (!activeItem) return;
    document
      .getElementById(`global-search-option-${activeItem.id}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeItem]);

  if (!open) return null;

  const choose = (item: SearchItem | undefined) => {
    if (!item || !can(item.section)) return;
    onClose();
    onNavigate(item.section as NavSection);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => (flatItems.length ? (i + 1) % flatItems.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) =>
        flatItems.length ? (i - 1 + flatItems.length) % flatItems.length : 0
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(activeItem);
    }
  };

  // Screens are known instantly; only block on the entity load when
  // there is nothing else to show yet.
  const showLoading = loadState === 'loading' && flatItems.length === 0;
  const showEmpty = !showLoading && flatItems.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-brand-950/40 sm:px-4 sm:pt-[10vh]"
      dir="rtl"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="بحث سريع"
        className="flex max-h-[100dvh] w-full flex-col overflow-hidden border-line bg-surface shadow-card sm:max-h-[70vh] sm:max-w-xl sm:rounded-xl sm:border"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            type="text"
            role="combobox"
            aria-expanded={flatItems.length > 0}
            aria-controls="global-search-listbox"
            aria-activedescendant={
              activeItem ? `global-search-option-${activeItem.id}` : undefined
            }
            aria-label="ابحث عن شاشة أو سائق أو سيارة أو جامعة"
            placeholder="ابحث عن شاشة، سائق، سيارة، جامعة…"
            autoComplete="off"
            className="min-h-14 w-full bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق البحث"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {showLoading ? (
            <p className="px-3 py-8 text-center text-sm text-muted" role="status">
              جاري تحميل بيانات البحث…
            </p>
          ) : showEmpty ? (
            <p className="px-3 py-8 text-center text-sm text-muted" role="status">
              {loadState === 'error'
                ? 'تعذر تحميل بيانات البحث. اتأكد من الاتصال وحاول تاني.'
                : 'لا نتائج مطابقة. جرّب كلمة أقصر أو جزءًا من رقم اللوحة.'}
            </p>
          ) : (
            <div role="listbox" id="global-search-listbox" aria-label="نتائج البحث">
              {groups.map((group) => (
                <div key={group.kind} role="group" aria-label={group.label} className="mb-1">
                  <p className="px-3 pb-1 pt-2 text-xs font-bold text-muted">{group.label}</p>
                  {group.items.map((item) => {
                    const index = flatItems.indexOf(item);
                    const active = index === activeIndex;
                    const Icon = KIND_ICONS[item.kind];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        id={`global-search-option-${item.id}`}
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => choose(item)}
                        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start transition-colors ${
                          active ? 'bg-brand-50 text-brand-900' : 'text-ink hover:bg-canvas'
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            active ? 'bg-surface text-brand-700' : 'bg-canvas text-muted'
                          }`}
                        >
                          <Icon className="h-[18px] w-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{item.title}</span>
                          {item.subtitle ? (
                            <span className="block truncate text-xs text-muted">
                              {item.subtitle}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-muted sm:flex">
          <span>↑↓ للتنقل</span>
          <span>Enter للفتح</span>
          <span>Esc للإغلاق</span>
        </div>
      </div>
    </div>
  );
}
