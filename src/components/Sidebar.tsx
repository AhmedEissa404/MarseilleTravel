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
  Users,
  BarChart3,
  FileSpreadsheet,
  History,
  Building2,
  Settings,
  LogOut,
  type LucideIcon,
} from 'lucide-react';
import { marsiliaLogo } from '../assets/images';

export type NavSection =
  | 'home'
  | 'trip_booking'
  | 'student_dispatch'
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
  | 'sheet_reconciliation'
  | 'settings';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onLogout?: () => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
  pendingExpensesCount?: number;
  /** Screens this person may open. Home is always allowed. */
  allowedSections?: Set<string>;
  /** Shown at the bottom of the sidebar: the name or email that is signed in. */
  userLabel?: string;
  isAdmin?: boolean;
}

type NavItem = { id: NavSection; label: string; icon: LucideIcon; count?: number };
type NavGroup = { heading: string; items: NavItem[] };

/**
 * Predictable navigation: always visible on desktop, a drawer on mobile,
 * grouped the way the work is grouped, one quiet active state.
 */
export default function Sidebar({
  currentSection,
  onSelectSection,
  onLogout,
  isOpenMobile = false,
  onCloseMobile,
  pendingExpensesCount = 0,
  allowedSections,
  userLabel,
  isAdmin = false,
}: SidebarProps) {
  const groups: NavGroup[] = [
    {
      heading: 'التشغيل',
      items: [
        { id: 'home', label: isAdmin ? 'لوحة المدير' : 'الرئيسية', icon: Home },
        { id: 'universities', label: 'تشغيل مارسيليا', icon: Bus },
        { id: 'trip_booking', label: 'حجز الرحلات', icon: Ticket },
        { id: 'student_dispatch', label: 'حجز وتشغيل الطلاب', icon: GraduationCap },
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
        { id: 'drivers', label: 'السائقين والسيارات', icon: Users },
        { id: 'maintenance', label: 'الصيانة', icon: Wrench },
        { id: 'reports', label: 'التقارير', icon: BarChart3 },
        { id: 'sheet_reconciliation', label: 'مطابقة الشيت', icon: FileSpreadsheet },
        { id: 'audit_log', label: 'سجل التعديلات', icon: History },
      ],
    },
  ];

  const visible = (items: NavItem[]) =>
    allowedSections
      ? items.filter((item) => item.id === 'home' || allowedSections.has(item.id))
      : items;

  const handleNav = (section: NavSection) => {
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
            ? 'bg-brand-50 font-bold text-brand-800'
            : 'font-medium text-ink-soft hover:bg-canvas hover:text-ink'
        }`}
      >
        {active ? (
          <span className="absolute inset-y-2 right-0 w-0.5 rounded-full bg-accent-500" aria-hidden />
        ) : null}
        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand-700' : 'text-faint'}`} aria-hidden />
        <span className="truncate">{item.label}</span>
        {item.count !== undefined && item.count > 0 ? (
          <span className="num ms-auto rounded-full bg-accent-400 px-1.5 py-0.5 text-[11px] font-bold leading-none text-brand-950">
            {item.count}
          </span>
        ) : null}
      </button>
    );
  };

  const showSettings = !allowedSections || allowedSections.has('settings');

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
        className={`no-print fixed inset-y-0 right-0 z-50 flex w-64 shrink-0 flex-col border-l border-line bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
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
              <span className="block text-xs text-muted">منظومة التشغيل والحسابات</span>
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
            if (items.length === 0) return null;
            return (
              <div key={group.heading} className="mb-5 last:mb-0">
                <p className="px-3 pb-1.5 text-xs font-semibold text-muted">{group.heading}</p>
                <div className="space-y-0.5">{items.map(renderItem)}</div>
              </div>
            );
          })}
        </nav>

        {/* User + settings + logout */}
        <div className="shrink-0 border-t border-line p-3">
          {showSettings
            ? renderItem({ id: 'settings', label: 'الإعدادات', icon: Settings })
            : null}
          <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-canvas px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white" aria-hidden>
              {(userLabel || 'م').trim().charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-ink" dir="auto">
                {userLabel || 'مستخدم المنظومة'}
              </span>
              <span className="block text-xs text-muted">{isAdmin ? 'مدير' : 'موظف'}</span>
            </span>
            {onLogout ? (
              <button
                onClick={onLogout}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-50 hover:text-danger-700"
                aria-label="تسجيل الخروج"
                title="تسجيل الخروج"
              >
                <LogOut className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
