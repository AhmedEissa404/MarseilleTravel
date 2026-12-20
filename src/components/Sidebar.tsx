import {
  X,
  Home,
  Bus,
  Ticket,
  GraduationCap,
  Fuel,
  Wrench,
  ReceiptText,
  Wallet,
  CalendarRange,
  CarFront,
  CarTaxiFront,
  BarChart3,
  History,
  Building2,
  PenLine,
  type LucideIcon,
} from 'lucide-react';
import { marsiliaLogo } from '../assets/images';

export type NavSection =
  | 'home'
  | 'trip_booking'
  | 'student_dispatch'
  | 'supervisor'
  | 'reports'
  | 'universities'
  | 'fuel_station'
  | 'hotels'
  | 'drivers'
  | 'driver_expenses'
  | 'maintenance'
  | 'wallet'
  | 'weekly_settlements'
  | 'external_weekly'
  | 'audit_log'
  | 'settings';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
  /** Desktop sidebar visibility; toggled with the space bar, closed by default. */
  isOpenDesktop?: boolean;
  pendingExpensesCount?: number;
  /** Screens this person may open. Home is always allowed. */
  allowedSections?: Set<string>;
  isAdmin?: boolean;
  /** Opens the worksheet (ورقة العمل); shown to admins only, as before. */
  onOpenWorksheet?: () => void;
}

type NavItem = { id: NavSection; label: string; icon: LucideIcon; count?: number };
type NavGroup = { heading: string; items: NavItem[] };

/**
 * Predictable navigation: hidden on desktop until the space bar opens it,
 * a drawer on mobile,
 * grouped the way the work is grouped, one quiet active state.
 */
export default function Sidebar({
  currentSection,
  onSelectSection,
  isOpenMobile = false,
  onCloseMobile,
  isOpenDesktop = false,
  pendingExpensesCount = 0,
  allowedSections,
  isAdmin = false,
  onOpenWorksheet,
}: SidebarProps) {
  const groups: NavGroup[] = [
    {
      heading: 'التشغيل',
      items: [
        { id: 'home', label: 'الصفحة الرئيسية', icon: Home },
        { id: 'universities', label: 'تشغيل مارسيليا', icon: Bus },
        { id: 'student_dispatch', label: 'اشتراكات الجامعة', icon: GraduationCap },
        { id: 'trip_booking', label: 'حجز الرحلات', icon: Ticket },
        { id: 'hotels', label: 'الفنادق', icon: Building2 },
      ],
    },
    {
      heading: 'الحسابات',
      items: [
        { id: 'weekly_settlements', label: 'الحسابات الأسبوعية', icon: CalendarRange },
        { id: 'external_weekly', label: 'سيارات الخارج', icon: CarFront },
        { id: 'driver_expenses', label: 'مصاريف السائقين', icon: ReceiptText, count: pendingExpensesCount },
        { id: 'wallet', label: 'المحفظة', icon: Wallet },
        { id: 'fuel_station', label: 'حساب البنزينة', icon: Fuel },
      ],
    },
    {
      heading: 'الأسطول والتقارير',
      items: [
        { id: 'drivers', label: 'السائقين والسيارات', icon: CarTaxiFront },
        { id: 'maintenance', label: 'الصيانة', icon: Wrench },
        { id: 'reports', label: 'التقارير', icon: BarChart3 },
        { id: 'audit_log', label: 'سجل التعديلات', icon: History },
      ],
    },
  ];

  const visible = (items: NavItem[]) =>
    allowedSections
      ? items.filter((item) => item.id === 'home' || allowedSections.has(item.id))
      : items;

  const handleNav = (section: NavSection) => {
    // Only sections granted to this email open, even if a stale item is
    // somehow still rendered after a permission change.
    if (section !== 'home' && allowedSections && !allowedSections.has(section)) return;
    onSelectSection(section);
    onCloseMobile?.();
  };

  const renderItem = (item: NavItem) => {
    const active = currentSection === item.id;
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        onClick={() => handleNav(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
          active
            ? 'bg-brand-800 font-bold text-white'
            : 'font-medium text-ink-soft hover:bg-canvas hover:text-ink'
        }`}
      >
        {active ? (
          <span className="absolute inset-y-2 right-0 w-0.5 rounded-full bg-accent-500" aria-hidden />
        ) : null}
        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-white' : 'text-muted'}`} aria-hidden />
        <span className="truncate">{item.label}</span>
        {item.count !== undefined && item.count > 0 ? (
          <span className="num ms-auto rounded-full bg-accent-400 px-1.5 py-0.5 text-[11px] font-bold leading-none text-brand-950">
            {item.count}
          </span>
        ) : null}
      </button>
    );
  };

  const showWorksheet = isAdmin && Boolean(onOpenWorksheet);

  const renderWorksheet = () => (
    <button
      key="worksheet"
      type="button"
      onClick={() => {
        onOpenWorksheet?.();
        onCloseMobile?.();
      }}
      className="relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-canvas hover:text-ink"
    >
      <PenLine className="h-[18px] w-[18px] shrink-0 text-muted" aria-hidden />
      <span className="truncate">ورقة العمل</span>
    </button>
  );

  return (
    <>
      {isOpenMobile ? (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-brand-950/45 lg:hidden"
          aria-hidden
        />
      ) : null}

      <aside
        className={`no-print fixed inset-y-0 right-0 z-50 flex w-64 shrink-0 flex-col overflow-hidden border-l border-line bg-surface transition-all duration-200 lg:sticky lg:top-0 lg:h-screen ${
          isOpenMobile ? 'translate-x-0' : 'translate-x-full'
        } ${
          isOpenDesktop
            ? 'lg:w-64 lg:translate-x-0 lg:border-l'
            : 'lg:w-0 lg:translate-x-full lg:border-l-0'
        }`}
        dir="rtl"
        aria-label="التنقل الرئيسي"
      >
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <button
            onClick={() => handleNav('home')}
            className="flex min-w-0 items-center gap-2.5 text-start"
            aria-label="مارسيليا ترافيل — الرئيسية"
          >
            <img
              src={marsiliaLogo}
              alt=""
              className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
            />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[15px] font-bold text-ink">مارسيليا ترافيل</span>
            </span>
          </button>
          <button
            onClick={onCloseMobile}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-ink lg:hidden"
            aria-label="إغلاق القائمة"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {groups.map((group) => {
            const items = visible(group.items);
            const isAuditGroup = group.items.some((item) => item.id === 'audit_log');
            if (items.length === 0 && !(isAuditGroup && showWorksheet)) return null;
            const auditVisible = items.some((item) => item.id === 'audit_log');
            return (
              <div key={group.heading} className="mb-5 last:mb-0">
                <p className="px-3 pb-1.5 text-xs font-semibold text-muted">{group.heading}</p>
                <div className="space-y-0.5">
                  {items.flatMap((item) => [
                    renderItem(item),
                    ...(item.id === 'audit_log' && showWorksheet ? [renderWorksheet()] : []),
                  ])}
                  {isAuditGroup && showWorksheet && !auditVisible ? renderWorksheet() : null}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
