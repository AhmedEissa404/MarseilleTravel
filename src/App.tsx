import { useState, useEffect, lazy, Suspense } from 'react';
import Sidebar, { NavSection } from './components/Sidebar';
import Login from './components/Login';
import HomeQuickView from './components/HomeQuickView';
import OfflineIndicator from './components/OfflineIndicator';
import ToastHost from './components/ToastHost';
import DialogHost from './components/DialogHost';
import { installModalKeyboard } from './services/modalKeyboard';
import { AccessProvider, useAccess } from './context/AccessContext';
import { AccessRefused, ConfigErrorScreen, FullScreenLoading, SetPasswordScreen } from './components/AccessScreens';
import { formatDateArabic, getTodayString } from './utils/arabic';
import { getPendingDriverExpensesCount } from './services/database';
import { runDailyAutoBackup } from './services/autoBackup';
import { loadSystemPricingFromCloud } from './services/systemPricing';
import { Settings, LogOut, PenLine, Home, Menu } from 'lucide-react';

// Every section is its own chunk: the app used to ship one 2.5 MB file, so opening
// the home screen meant downloading the reports, the hotels and the settings code
// too. Each view now loads the first time it is opened, and stays loaded after.
const UniversitiesView = lazy(() => import('./components/UniversitiesView'));
const DriversView = lazy(() => import('./components/DriversView'));
const DriverExpensesView = lazy(() => import('./components/DriverExpensesView'));
const MaintenanceView = lazy(() => import('./components/MaintenanceView'));
const WalletView = lazy(() => import('./components/WalletView'));
const WeeklySettlementView = lazy(() => import('./components/WeeklySettlementView'));
const HotelsView = lazy(() => import('./components/HotelsView'));
const ReportsView = lazy(() => import('./components/ReportsView'));
const AuditLogView = lazy(() => import('./components/AuditLogView'));
const SheetReconciliationView = lazy(() => import('./components/SheetReconciliationView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const FuelStationView = lazy(() => import('./components/FuelStationView'));
const ExternalWeeklySettlementView = lazy(() => import('./components/ExternalWeeklySettlementView'));
const StudentDispatchView = lazy(() => import('./components/StudentDispatchView'));
const TripBookingView = lazy(() => import('./components/TripBookingView'));
const CompanyDocumentModal = lazy(() => import('./components/CompanyDocumentModal'));
const SupabaseConnectModal = lazy(() => import('./components/SupabaseConnectModal'));

function SectionLoading() {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm font-bold text-slate-500">
      <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-slate-700 animate-spin" />
      <span>جاري التحميل…</span>
    </div>
  );
}

function AppShell() {
  const access = useAccess();

  const [currentSection, setCurrentSection] = useState<NavSection>(() => {
    try {
      const saved = localStorage.getItem('marsilia_current_section');
      if (saved === 'trips') return 'universities';
      return (saved as NavSection) || 'home';
    } catch {
      return 'home';
    }
  });
  const [selectedDriverForWeekly, setSelectedDriverForWeekly] = useState<string>('');
  const [isOpenMobile, setIsOpenMobile] = useState(false);
  const [isSidebarOpenDesktop, setIsSidebarOpenDesktop] = useState<boolean>(false);
  const [refreshTrigger] = useState(0);
  const [pendingExpensesCount, setPendingExpensesCount] = useState<number>(0);
  const [isFreeDocModalOpen, setIsFreeDocModalOpen] = useState<boolean>(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState<boolean>(false);

  useEffect(() => installModalKeyboard(), []);

  useEffect(() => {
    const handleOpenSupabaseModal = () => {
      // Connection settings, SQL and cloud sync are admin-only, whoever
      // dispatched the event.
      if (access.isAdmin) setIsSupabaseModalOpen(true);
    };
    window.addEventListener('marsilia-open-supabase-modal', handleOpenSupabaseModal);
    return () => {
      window.removeEventListener('marsilia-open-supabase-modal', handleOpenSupabaseModal);
    };
  }, [access.isAdmin]);

  // One safety copy of everything, the first time the app is opened each day.
  // It stays on this device: no Supabase call, no new permission, and it never
  // blocks the screen, so a slow disk cannot hold up the app.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    const timer = window.setTimeout(() => {
      void runDailyAutoBackup();
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [access.status]);

  // The fuel, smoke and oil prices are the ones he set. A device that has none of its
  // own (a new browser, a cleared profile) takes them back from the cloud row instead
  // of starting from the defaults. A device that already has them is left alone.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    void loadSystemPricingFromCloud();
  }, [access.status]);

  // Keyboard shortcut: Spacebar toggles the sidebar when not typing inside input/textarea fields
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        const target = document.activeElement as HTMLElement | null;
        if (!target) return;

        const tagName = target.tagName ? target.tagName.toUpperCase() : '';
        const isEditable =
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          target.isContentEditable ||
          target.getAttribute('contenteditable') === 'true' ||
          Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

        if (!isEditable) {
          e.preventDefault();
          if (window.innerWidth >= 1024) {
            setIsSidebarOpenDesktop((prev) => !prev);
          } else {
            setIsOpenMobile((prev) => !prev);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const changeSection = (sec: NavSection) => {
    setCurrentSection(sec);
    try {
      localStorage.setItem('marsilia_current_section', sec);
    } catch (e) {
      console.warn('Could not save section:', e);
    }
  };

  // A screen this person may not open never stays on the page: a saved screen
  // from a previous session falls back to the home screen.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    if (!access.can(currentSection)) {
      setCurrentSection('home');
      try {
        localStorage.setItem('marsilia_current_section', 'home');
      } catch {
        /* nothing to do */
      }
    }
  }, [access, currentSection]);

  const toggleSidebarDesktop = () => {
    setIsSidebarOpenDesktop((prev) => !prev);
  };

  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    let isMounted = true;
    const fetchPending = async () => {
      try {
        const count = await getPendingDriverExpensesCount();
        if (isMounted) setPendingExpensesCount(count);
      } catch (err) {
        console.error('Error in App pending count fetch:', err);
      }
    };

    fetchPending();

    const handleUpdate = () => fetchPending();
    window.addEventListener('marsilia-expenses-changed', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    const interval = setInterval(fetchPending, 10000);

    return () => {
      isMounted = false;
      window.removeEventListener('marsilia-expenses-changed', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearInterval(interval);
    };
  }, [access.status]);

  const handleLogout = async () => {
    try {
      localStorage.removeItem('marsilia_current_section');
      // The old client-side gate is gone. These three keys are only cleaned up now.
      localStorage.removeItem('marsilia_auth');
      localStorage.removeItem('marsilia_user');
      localStorage.removeItem('marsilia_role');
    } catch {}
    setCurrentSection('home');
    await access.signOut();
  };

  const handleNavigateToWeekly = (driverId: string) => {
    setSelectedDriverForWeekly(driverId);
    changeSection('weekly_settlements');
  };

  if (access.status === 'loading') {
    return <FullScreenLoading />;
  }

  if (access.status === 'configError') {
    return <ConfigErrorScreen />;
  }

  if (access.status === 'signedOut') {
    return <Login />;
  }

  if (access.status === 'denied') {
    return <AccessRefused message={access.message} email={access.email} onSignOut={handleLogout} />;
  }

  if (access.mustSetPassword) {
    return <SetPasswordScreen email={access.email} onSubmit={access.setPassword} />;
  }

  const todayFormatted = formatDateArabic(getTodayString());

  const sectionTitles: Record<NavSection, string> = {
    home: 'الرئيسية',
    trip_booking: 'حجز الرحلات',
    student_dispatch: 'حجز وتشغيل الطلاب',
    universities: 'تشغيل مارسيليا',
    fuel_station: 'حساب البنزينة',
    drivers: 'السائقين والسيارات',
    weekly_settlements: 'الحسابات الأسبوعية',
    external_weekly: 'سيارات الخارج',
    driver_expenses: 'مصاريف السائقين',
    hotels: 'الفنادق',
    maintenance: 'الصيانة',
    invoices: 'الفواتير',
    wallet: 'المحفظة',
    reports: 'التقارير',
    audit_log: 'سجل التعديلات',
    sheet_reconciliation: 'مطابقة الشيت',
    settings: 'الإعدادات',
  };

  // What is actually drawn. The saved section may belong to someone else's
  // permissions; this makes sure a screen never renders without a grant.
  const activeSection: NavSection = access.can(currentSection) ? currentSection : 'home';

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col antialiased text-slate-800 font-sans overflow-x-hidden w-full max-w-full" dir="rtl">
      {/* Mobile Top Header (Light, Clean, Functional) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white text-slate-800 px-3 py-2.5 flex items-center justify-between border-b border-slate-200 no-print">
        <div className="flex items-center gap-1.5">
          {/* زر الـ 3 شرط لفتح القائمة الجانبية في الموبايل */}
          <button
            onClick={() => setIsOpenMobile(true)}
            title="القائمة الجانبية"
            aria-label="القائمة الجانبية"
            className="p-1.5 rounded-md text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer relative"
          >
            <Menu className="w-5 h-5" />
            {pendingExpensesCount > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-slate-900 ring-2 ring-white" />
            )}
          </button>

          <button
            onClick={() => changeSection('home')}
            title="الصفحة الرئيسية"
            aria-label="الرئيسية"
            className={`p-1.5 rounded-md transition cursor-pointer ${
              activeSection === 'home'
                ? 'text-slate-900 bg-slate-100 font-bold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Home className="w-4 h-4" />
          </button>
          {activeSection !== 'home' && sectionTitles[activeSection] && (
            <>
              <div className="h-4 w-[1px] bg-slate-200" />
              <span className="text-xs font-semibold text-slate-700">{sectionTitles[activeSection]}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Pen Button for blank document */}
          {access.isAdmin && (
            <button
              onClick={() => setIsFreeDocModalOpen(true)}
              title="محرر وطباعة ورقة العمل"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                isFreeDocModalOpen
                  ? 'text-slate-900 bg-slate-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="محرر وطباعة"
            >
              <PenLine className="w-4 h-4" />
            </button>
          )}

          {/* Settings Icon Button */}
          {access.can('settings') && (
            <button
              onClick={() => changeSection('settings')}
              title="إعدادات المنظومة"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                activeSection === 'settings'
                  ? 'text-slate-900 bg-slate-200 font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              aria-label="الإعدادات"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {/* Logout Icon Button */}
          <button
            onClick={handleLogout}
            title="تسجيل الخروج"
            className="p-1.5 rounded-md text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            aria-label="تسجيل الخروج"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Layout Body */}
      <div className="flex flex-1 relative overflow-x-hidden w-full max-w-full">
        {/* Light Minimal Sidebar */}
        <Sidebar
          currentSection={activeSection}
          onSelectSection={(sec) => {
            changeSection(sec);
            if (sec !== 'weekly_settlements') {
              setSelectedDriverForWeekly('');
            }
          }}
          onLogout={handleLogout}
          isOpenMobile={isOpenMobile}
          onCloseMobile={() => setIsOpenMobile(false)}
          isOpenDesktop={isSidebarOpenDesktop}
          onToggleDesktop={toggleSidebarDesktop}
          onOpenDesktop={() => setIsSidebarOpenDesktop(true)}
          onCloseDesktop={() => setIsSidebarOpenDesktop(false)}
          pendingExpensesCount={pendingExpensesCount}
          onOpenExternalWeekly={() => changeSection('external_weekly')}
          allowedSections={access.sections}
          userLabel={access.displayName || access.email || ''}
        />

        {/* Dynamic Content Area */}
        <main className="flex-1 flex flex-col min-w-0 overflow-x-hidden w-full">
          {/* Top Desktop Navigation & Context Bar */}
          <div className="hidden lg:flex items-center justify-between px-8 py-3.5 bg-white border-b border-slate-200 sticky top-0 z-20 no-print">
            {/* Page Context */}
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <button
                onClick={() => changeSection('home')}
                title="الصفحة الرئيسية"
                aria-label="الرئيسية"
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  activeSection === 'home'
                    ? 'text-slate-900 bg-slate-100 font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Home className="w-4 h-4" />
              </button>
              {activeSection !== 'home' && sectionTitles[activeSection] && (
                <>
                  <div className="h-4 w-[1px] bg-slate-200" />
                  <span className="text-sm font-semibold text-slate-700">{sectionTitles[activeSection]}</span>
                </>
              )}
            </div>

            {/* Context Actions */}
            <div className="flex items-center gap-2">
              {/* Date */}
              <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium ml-1">
                <span>{todayFormatted}</span>
              </div>

              <div className="h-4 w-[1px] bg-slate-200" />

              {/* Pen Button for blank document */}
              {access.isAdmin && (
                <button
                  onClick={() => setIsFreeDocModalOpen(true)}
                  className={`p-1.5 rounded-md transition cursor-pointer ${
                    isFreeDocModalOpen
                      ? 'text-slate-900 bg-slate-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="محرر وطباعة ورقة العمل"
                  aria-label="محرر وطباعة"
                >
                  <PenLine className="w-4 h-4" />
                </button>
              )}

              {/* Settings Icon Button */}
              {access.can('settings') && (
                <button
                  onClick={() => changeSection('settings')}
                  className={`p-1.5 rounded-md transition cursor-pointer ${
                    activeSection === 'settings'
                      ? 'text-slate-900 bg-slate-200 font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="إعدادات المنظومة"
                  aria-label="الإعدادات"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}

              {/* Logout Icon Button */}
              <button
                onClick={handleLogout}
                className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-md transition cursor-pointer"
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* View Content */}
          <div className="flex-1 p-5 sm:p-7 max-w-7xl w-full mx-auto" key={`${activeSection}-${refreshTrigger}`}>
            <Suspense fallback={<SectionLoading />}>
            {activeSection === 'home' && (
              <HomeQuickView
                onNavigate={(sec) => {
                  changeSection(sec);
                  if (sec !== 'weekly_settlements') {
                    setSelectedDriverForWeekly('');
                  }
                }}
                onOpenExternalWeekly={() => changeSection('external_weekly')}
              />
            )}

            {activeSection === 'trip_booking' && <TripBookingView />}

            {activeSection === 'student_dispatch' && <StudentDispatchView />}

            {activeSection === 'universities' && <UniversitiesView />}

            {activeSection === 'fuel_station' && <FuelStationView />}

            {activeSection === 'drivers' && (
              <DriversView onNavigateToWeekly={handleNavigateToWeekly} />
            )}

            {activeSection === 'weekly_settlements' && (
              <WeeklySettlementView initialDriverId={selectedDriverForWeekly} />
            )}

            {activeSection === 'external_weekly' && <ExternalWeeklySettlementView />}

            {activeSection === 'driver_expenses' && <DriverExpensesView />}

            {activeSection === 'hotels' && <HotelsView />}

            {activeSection === 'maintenance' && <MaintenanceView />}

            {activeSection === 'wallet' && <WalletView />}

            {activeSection === 'reports' && <ReportsView />}

            {activeSection === 'sheet_reconciliation' && <SheetReconciliationView />}
            {activeSection === 'audit_log' && <AuditLogView />}

            {activeSection === 'settings' && <SettingsView />}
            </Suspense>
          </div>

        </main>
      </div>

      {/* Connectivity Status Banner */}
      <OfflineIndicator />
      <ToastHost />
      <DialogHost />


      {/* Free Company Document & Official Sheet Modal - only loaded when opened */}
      {isFreeDocModalOpen && (
        <Suspense fallback={null}>
          <CompanyDocumentModal
            isOpen={isFreeDocModalOpen}
            onClose={() => setIsFreeDocModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Supabase Cloud Connection & Sync Modal - only loaded when opened */}
      {isSupabaseModalOpen && access.isAdmin && (
        <Suspense fallback={null}>
          <SupabaseConnectModal
            isOpen={isSupabaseModalOpen}
            onClose={() => setIsSupabaseModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AccessProvider>
      <AppShell />
    </AccessProvider>
  );
}
