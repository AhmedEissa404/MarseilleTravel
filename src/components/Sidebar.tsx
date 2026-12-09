import { useState, useEffect } from 'react';
import { getPendingDriverExpensesCount } from '../services/database';
import { marsiliaLogo } from '../assets/images';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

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
  | 'invoices'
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
  isOpenDesktop?: boolean;
  onToggleDesktop?: () => void;
  onOpenDesktop?: () => void;
  onCloseDesktop?: () => void;
  pendingExpensesCount?: number;
  onOpenExternalWeekly?: () => void;
  /** Screens this person may open. Home is always allowed. */
  allowedSections?: Set<string>;
  /** Shown at the bottom of the sidebar: the name or email that is signed in. */
  userLabel?: string;
}

export default function Sidebar({
  currentSection,
  onSelectSection,
  onLogout,
  isOpenMobile = false,
  onCloseMobile,
  isOpenDesktop = false,
  onToggleDesktop,
  onOpenDesktop,
  onCloseDesktop,
  pendingExpensesCount: propPendingCount,
  onOpenExternalWeekly,
  allowedSections,
  userLabel,
}: SidebarProps) {
  const [internalPendingCount, setInternalPendingCount] = useState<number>(propPendingCount || 0);

  useEffect(() => {
    if (propPendingCount !== undefined) {
      setInternalPendingCount(propPendingCount);
    }
  }, [propPendingCount]);

  useEffect(() => {
    const fetchCount = async () => {
      try {
        const count = await getPendingDriverExpensesCount();
        setInternalPendingCount(count);
      } catch (err) {
        console.error('Failed to load pending expenses count:', err);
      }
    };

    window.addEventListener('marsilia-expenses-changed', fetchCount);
    return () => {
      window.removeEventListener('marsilia-expenses-changed', fetchCount);
    };
  }, []);

  const pendingCount = propPendingCount !== undefined ? propPendingCount : internalPendingCount;

  type SidebarNavItem = {
    id: NavSection;
    label: string;
    iconSvg?: React.ReactNode;
    count?: number;
    onClick?: () => void;
  };

  // 1. الأقسام الأكثر استخداماً (الرئيسية في البداية، ثم تشغيل مارسيليا وحجز الرحلات وتشغيل الطلاب والصيانة ومصاريف السائقين والمحفظة)
  const primaryNavItems: SidebarNavItem[] = [
    { id: 'home', label: 'الرئيسية' },
    { id: 'universities', label: 'تشغيل مارسيليا' },
    { id: 'trip_booking', label: 'حجز الرحلات' },
    {
      id: 'student_dispatch',
      label: 'حجز وتشغيل الطلاب',
    },
    { id: 'fuel_station', label: 'حساب البنزينة' },
    { id: 'maintenance', label: 'الصيانة' },
    { id: 'driver_expenses', label: 'مصاريف السائقين', count: pendingCount },
    { id: 'wallet', label: 'المحفظة' },
  ];

  // 2. باقي الأقسام (تحت الخط الفاصل) - بدون أيقونات
  const secondaryNavItems: SidebarNavItem[] = [
    { id: 'weekly_settlements', label: 'الحسابات الأسبوعية' },
    { id: 'external_weekly', label: 'سيارات الخارج' },
    { id: 'drivers', label: 'السائقين والسيارات' },
    // الفواتير والمطالبات موقوفة مؤقتاً
    // { id: 'invoices', label: 'الفواتير والمطالبات' },
    { id: 'reports', label: 'التقارير' },
    { id: 'sheet_reconciliation', label: 'مطابقة الشيت' },
    { id: 'audit_log', label: 'سجل التعديلات' },
  ];

  // 3. قسم الفنادق (تحت خالص بعد التقارير بفاصل مستقل) - بدون أيقونات
  const bottomNavItems: SidebarNavItem[] = [
    { id: 'hotels', label: 'الفنادق' },
  ];

  // Only the screens this person was given are drawn. The database refuses the
  // rest anyway; this is what keeps the sidebar honest about it.
  const visibleItems = (items: SidebarNavItem[]) =>
    allowedSections ? items.filter((item) => item.id === 'home' || allowedSections.has(item.id)) : items;

  const shownPrimary = visibleItems(primaryNavItems);
  const shownSecondary = visibleItems(secondaryNavItems);
  const shownBottom = visibleItems(bottomNavItems);

  const handleNav = (section: NavSection) => {
    onSelectSection(section);
    if (onCloseMobile) onCloseMobile();
    if (onCloseDesktop) onCloseDesktop();
  };

  const renderNavItem = (item: SidebarNavItem) => {
    const isActive = currentSection === item.id;
    const hasCount = item.count !== undefined && item.count > 0;

    return (
      <button
        key={item.id}
        onClick={() => {
          if (item.onClick) {
            item.onClick();
          } else {
            handleNav(item.id as NavSection);
          }
        }}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs transition cursor-pointer text-right group ${
          isActive
            ? 'bg-slate-100 text-slate-950 font-bold border-r-[3px] border-slate-900 shadow-2xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
        }`}
      >
        <div className="flex items-center gap-2 truncate">
          {item.iconSvg}
          <span className="truncate">{item.label}</span>
        </div>

        {hasCount && (
          <span className="text-[11px] font-mono px-1.5 py-0.2 rounded bg-slate-200 text-slate-800 font-bold shrink-0">
            {item.count}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden backdrop-blur-xs transition-opacity"
        />
      )}

      {/* Desktop Backdrop when open to dismiss on click outside */}
      {isOpenDesktop && (
        <div
          onClick={onCloseDesktop}
          className="fixed inset-0 bg-slate-900/15 z-40 hidden lg:block backdrop-blur-2xs transition-opacity cursor-pointer"
        />
      )}

      {/* زر سهم لفتح القائمة على الشاشات الكبيرة في يمين الشاشة */}
      {!isOpenDesktop && onToggleDesktop && (
        <button
          onClick={onToggleDesktop}
          className="hidden lg:flex fixed top-1/2 -translate-y-1/2 right-0 z-40 items-center justify-center w-6 h-12 bg-white/95 hover:bg-white text-slate-700 hover:text-slate-950 border-y border-l border-slate-300/90 shadow-md rounded-l-lg transition-all duration-200 cursor-pointer group active:scale-95 no-print"
          title="فتح القائمة الجانبية (أو اضغط مسطرة Space)"
          aria-label="فتح القائمة الجانبية"
        >
          <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
        </button>
      )}

      <aside
        className={`fixed top-0 bottom-0 right-0 z-50 w-64 bg-white text-slate-800 flex flex-col border-l border-slate-200 shadow-sm transition-all duration-200 ease-in-out ${
          isOpenDesktop ? 'lg:translate-x-0 lg:visible' : 'lg:translate-x-full lg:invisible pointer-events-none'
        } ${isOpenMobile ? 'translate-x-0 visible pointer-events-auto' : 'translate-x-full invisible pointer-events-none'} no-print`}
        dir="rtl"
      >
        {/* Brand Zone */}
        <div className="h-18 px-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-3">
            {/* اللوجو الدائري المحاط بدائرة سوداء رفيعة أنيقة */}
            <div className="p-[2px] rounded-full border border-slate-900/80 shrink-0 flex items-center justify-center">
              <div className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center bg-white shadow-2xs">
                <img
                  src={marsiliaLogo}
                  alt="Marsilia Travel Logo"
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
            </div>

            {/* اسم المنظومة: Marseille بالأسود بحجم أكبر بدون بولد، وTravel بالبرتقالي تحتها بحروف متباعدة */}
            <div className="flex flex-col items-start justify-center" dir="ltr">
              <span className="font-bold text-slate-900 text-[17px] tracking-[0.15em] leading-tight select-none">
                MARSEILLE
              </span>
              <span className="text-slate-700 text-[15px] font-bold tracking-[0.35em] leading-tight mt-1 select-none">
                TRAVEL
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Desktop collapse button */}
            {onCloseDesktop && (
              <button
                onClick={onCloseDesktop}
                className="hidden lg:flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                aria-label="إغلاق القائمة"
                title="إغلاق القائمة (أو اضغط مسطرة Space)"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}

            {/* Mobile close button */}
            {onCloseMobile && (
              <button
                onClick={onCloseMobile}
                className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                aria-label="إغلاق القائمة"
                title="إغلاق القائمة"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Area */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {/* 1. الأقسام اليومية الشائعة */}
          {shownPrimary.map(renderNavItem)}

          {/* خط فاصل أنيق بين الأقسام */}
          {shownSecondary.length > 0 && <div className="my-2.5 pt-1 border-t border-slate-200" />}

          {/* 2. باقي الأقسام */}
          {shownSecondary.map(renderNavItem)}

          {/* خط فاصل أنيق قبل الفنادق */}
          {shownBottom.length > 0 && <div className="my-2.5 pt-1 border-t border-slate-200" />}

          {/* 3. قسم الفنادق في الأسفل */}
          {shownBottom.map(renderNavItem)}
        </nav>

        {/* User Identity at Bottom (Rounded Rectangle Card) */}
        <div className="p-3">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-slate-100/90 border border-slate-200/80 shadow-2xs">
            <div className="w-8 h-8 rounded-full bg-slate-200 border border-slate-300/70 text-slate-600 flex items-center justify-center shrink-0">
              <svg
                className="w-4 h-4 text-slate-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </div>
            <div className="truncate">
              <span className="block text-xs font-bold text-slate-900 truncate" dir="auto">
                {userLabel || 'مستخدم المنظومة'}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
