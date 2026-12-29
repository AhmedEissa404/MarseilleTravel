import { useState, useEffect, lazy, Suspense } from 'react';
import Sidebar, { NavSection } from './components/Sidebar';
import Login from './components/Login';
import HomeQuickView from './components/HomeQuickView';
import OfflineIndicator from './components/OfflineIndicator';
import { LoadingState, IconButton } from './components/ui/primitives';
import ToastHost from './components/ToastHost';
import DialogHost from './components/DialogHost';
import { installModalKeyboard } from './services/modalKeyboard';
import { AccessProvider, useAccess } from './context/AccessContext';
import { AccessRefused, ConfigErrorScreen, FullScreenLoading, SetPasswordScreen } from './components/AccessScreens';
import { formatDateArabic, getTodayString } from './utils/arabic';
import { getPendingDriverExpensesCount, getOilDueCount } from './services/database';
import { runDailyAutoBackup } from './services/autoBackup';
import { loadSystemPricingFromCloud } from './services/systemPricing';
import { Settings, Menu, Search, LogOut, ChevronLeft, ScanBarcode, ArrowRight } from 'lucide-react';
import GlobalSearch from './components/GlobalSearch';
import AppFooter from './components/AppFooter';
import InstallAppButton from './components/InstallAppButton';
import PageErrorBoundary from './components/PageErrorBoundary';
import VerifyCardView from './components/VerifyCardView';
import SupervisorView from './components/SupervisorView';
import { isRegisterPath } from './utils/registerForm';
import { cardTokenFromPath, isSupervisorPath, isVerifyPath } from './utils/studentCard';

// Every section is its own chunk: the app used to ship one 2.5 MB file, so opening
// the home screen meant downloading the reports, the hotels and the settings code
// too. Each view now loads the first time it is opened, and stays loaded after.
const UniversitiesView = lazy(() => import('./components/UniversitiesView'));
const DriversView = lazy(() => import('./components/DriversView'));
const DriverExpensesView = lazy(() => import('./components/DriverExpensesView'));
const MaintenanceView = lazy(() => import('./components/MaintenanceView'));
const OilView = lazy(() => import('./components/OilView'));
const WalletView = lazy(() => import('./components/WalletView'));
const WeeklySettlementView = lazy(() => import('./components/WeeklySettlementView'));
const HotelsView = lazy(() => import('./components/HotelsView'));
const ReportsView = lazy(() => import('./components/ReportsView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const FuelStationView = lazy(() => import('./components/FuelStationView'));
const ExternalWeeklySettlementView = lazy(() => import('./components/ExternalWeeklySettlementView'));
const StudentDispatchView = lazy(() => import('./components/StudentDispatchView'));
const TripBookingView = lazy(() => import('./components/TripBookingView'));
const CompanyDocumentModal = lazy(() => import('./components/CompanyDocumentModal'));
const ManagerDashboardView = lazy(() => import('./components/ManagerDashboardView'));
const ManagerReportsView = lazy(() => import('./components/ManagerReportsView'));
const SupabaseConnectModal = lazy(() => import('./components/SupabaseConnectModal'));

function SectionLoading() {
  return <LoadingState />;
}

function ModalLoading() {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30"
      role="status"
    >
      <div className="rounded-xl border border-line bg-surface px-10 shadow-card">
        <LoadingState compact />
      </div>
    </div>
  );
}

function AppShell() {
  const access = useAccess();

  // Every sign-in opens on the home page, on any device: the last section
  // is never restored from storage.
  const [currentSection, setCurrentSection] = useState<NavSection>('home');
  const [selectedDriverForWeekly, setSelectedDriverForWeekly] = useState<string>('');
  const [isOpenMobile, setIsOpenMobile] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [refreshTrigger] = useState(0);
  const [pendingExpensesCount, setPendingExpensesCount] = useState<number>(0);
  const [isFreeDocModalOpen, setIsFreeDocModalOpen] = useState<boolean>(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);

  useEffect(() => installModalKeyboard(), []);

  // Ctrl/Cmd+K opens the global search palette from anywhere in the shell.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [access.status]);

  // The space bar opens and closes the sidebar, as it used to. Typing in a
  // field, the document editor, or any open dialog keeps its spaces.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="dialog"]'
        )
      ) {
        return;
      }
      event.preventDefault();
      setIsSidebarOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [access.status]);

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

  const changeSection = (sec: NavSection) => {
    // Opening a section is governed by the signed-in email's permissions,
    // wherever the click came from: home quick links, sidebar, search, or
    // a stale card rendered before a grant was revoked.
    if (sec === 'universities' && !access.can(sec)) {
      // تشغيل مارسيليا card/sidebar entry opens the first tab this account
      // may open; each tab keeps its own permission.
      const firstTab = (['trip_booking', 'maintenance', 'oil', 'weekly_settlements', 'driver_expenses', 'fuel_station', 'drivers'] as NavSection[])
        .find((tab) => access.can(tab === 'oil' ? 'maintenance' : tab));
      if (!firstTab) return;
      setCurrentSection(firstTab);
      return;
    }
    if (sec !== 'home' && !access.can(sec === 'oil' ? 'maintenance' : sec)) return;
    // Supervisor scan is its own page with nothing but the scan.
    if (sec === 'supervisor') {
      window.location.assign('/supervisor');
      return;
    }
    setCurrentSection(sec);
  };

  // A screen this person may not open never stays on the page: a saved screen
  // from a previous session falls back to the home screen.
  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    if (!access.can(currentSection === 'oil' ? 'maintenance' : currentSection)) {
      setCurrentSection('home');
    }
  }, [access, currentSection]);

  useEffect(() => {
    if (access.status !== 'ready' && access.status !== 'local') return;
    let isMounted = true;
    const fetchPending = async () => {
      try {
        const [count, oilDue] = await Promise.all([
          getPendingDriverExpensesCount(),
          access.can('maintenance') ? getOilDueCount().catch(() => 0) : Promise.resolve(0),
        ]);
        if (isMounted) setPendingExpensesCount(count + oilDue);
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

  if (access.status === 'signedOut' || access.status === 'pending' || access.status === 'rejected') {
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
    home: 'الصفحة الرئيسية',
    trip_booking: 'حجز الرحلات',
    student_dispatch: 'اشتراكات الجامعة',
    supervisor: 'مسح كارنيهات الطلاب',
    universities: 'تشغيل مارسيليا',
    fuel_station: 'حساب البنزينة',
    drivers: 'السائقين والسيارات',
    weekly_settlements: 'الحسابات الأسبوعية',
    external_weekly: 'سيارات الخارج',
    driver_expenses: 'مصاريف السائقين',
    hotels: 'الفنادق',
    maintenance: 'الصيانة',
    oil: 'الزيت',
    wallet: 'المحفظة',
    reports: 'التقارير',
    audit_log: 'سجل التعديلات',
    settings: 'الإعدادات',
  };

  // What is actually drawn. The saved section may belong to someone else's
  // permissions; this makes sure a screen never renders without a grant.
  const activeSection: NavSection =
    currentSection !== 'supervisor' && access.can(currentSection === 'oil' ? 'maintenance' : currentSection)
      ? currentSection
      : 'home';

  // The home screen fits the viewport exactly: no page scroll there.
  const isHomeFit = activeSection === 'home' && !access.isManager;

  return (
    <div className={`flex w-full bg-canvas font-sans text-ink antialiased ${isHomeFit ? 'h-dvh overflow-hidden' : 'min-h-screen'}`} dir="rtl">
      <Sidebar
        currentSection={activeSection}
        onSelectSection={(sec) => {
          changeSection(sec);
          if (sec !== 'weekly_settlements') setSelectedDriverForWeekly('');
        }}
        isOpenMobile={isOpenMobile}
        isOpenDesktop={isSidebarOpen}
        onCloseMobile={() => setIsOpenMobile(false)}
        pendingExpensesCount={pendingExpensesCount}
        allowedSections={access.sections}
        isAdmin={access.isAdmin}
        onOpenWorksheet={() => setIsFreeDocModalOpen(true)}
      />
      {!isSidebarOpen ? (
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          aria-label="فتح القائمة الجانبية"
          title="فتح القائمة الجانبية"
          className="no-print fixed right-0 top-1/2 z-40 hidden h-16 w-5 -translate-y-1/2 items-center justify-center rounded-l-lg border border-r-0 border-line bg-surface text-muted shadow-card transition-colors hover:text-ink lg:flex"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
      ) : null}

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top bar: where you are, sync state, and the two global actions. */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <IconButton
              label="فتح القائمة"
              onClick={() => setIsOpenMobile(true)}
              className="relative lg:hidden"
            >
              <Menu className="h-5 w-5" />
              {pendingExpensesCount > 0 ? (
                <span className="absolute left-2 top-2 h-2 w-2 rounded-full bg-accent-500" aria-hidden />
              ) : null}
            </IconButton>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold text-ink">
                {activeSection === 'home' && access.isAdmin
                  ? 'الصفحة الرئيسية'
                  : ['universities', 'trip_booking', 'maintenance', 'oil', 'weekly_settlements', 'driver_expenses', 'fuel_station', 'drivers'].includes(activeSection)
                    ? 'تشغيل مارسيليا'
                    : sectionTitles[activeSection]}
              </p>
              {activeSection !== 'home' ? (
                <p className="hidden truncate text-xs text-muted sm:block">{todayFormatted}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <InstallAppButton />
            {access.can('supervisor') ? (
              <IconButton
                label="مسح كارنيهات الطلاب"
                onClick={() => window.location.assign('/supervisor')}
              >
                <ScanBarcode className="h-[18px] w-[18px]" aria-hidden />
              </IconButton>
            ) : null}
            {!access.isManager ? (
            <IconButton
              label="بحث"
              onClick={() => setIsSearchOpen(true)}
              aria-haspopup="dialog"
            >
              <Search className="h-[18px] w-[18px]" aria-hidden />
            </IconButton>
            ) : null}
            {access.can('settings') ? (
              <IconButton
                label="الإعدادات"
                onClick={() => changeSection('settings')}
                className={activeSection === 'settings' ? 'bg-brand-50 text-brand-800' : ''}
              >
                <Settings className="h-[18px] w-[18px]" />
              </IconButton>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-muted transition-colors hover:bg-danger-50 hover:text-danger-700"
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden />
            </button>
          </div>
        </header>

          {/* View Content */}
          <div className={isHomeFit ? 'mx-auto flex min-h-0 w-full max-w-[1440px] flex-1 flex-col px-4 py-3 sm:px-6 sm:py-4 lg:px-8' : 'mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8'} key={`${activeSection}-${refreshTrigger}`}>
            {/* One failing page never white-screens the shell: a stale chunk
                after a deploy reloads once by itself, anything else shows
                an Arabic message with retry/reload. */}
            {activeSection !== 'home' ? (
              <div className="no-print mb-4 flex justify-start">
                <button
                  type="button"
                  onClick={() => changeSection('home')}
                  aria-label="رجوع للصفحة الرئيسية"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-bold text-ink-soft transition-colors hover:text-ink"
                >
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  رجوع
                </button>
              </div>
            ) : null}
            <PageErrorBoundary resetKey={activeSection}>
            <Suspense fallback={<SectionLoading />}>
            {activeSection === 'home' &&
              (access.isManager ? (
                <ManagerReportsView />
              ) : access.isAdmin ? (
                <ManagerDashboardView
                  onNavigate={(sec) => {
                    changeSection(sec);
                    if (sec !== 'weekly_settlements') setSelectedDriverForWeekly('');
                  }}
                />
              ) : (
                <HomeQuickView
                  onNavigate={(sec) => {
                    changeSection(sec);
                    if (sec !== 'weekly_settlements') {
                      setSelectedDriverForWeekly('');
                    }
                  }}
                  onOpenExternalWeekly={() => changeSection('external_weekly')}
                />
              ))}

            {activeSection === 'student_dispatch' && <StudentDispatchView />}

            {['universities', 'trip_booking', 'maintenance', 'oil', 'weekly_settlements', 'driver_expenses', 'fuel_station', 'drivers'].includes(activeSection) && (
              <>
                <nav aria-label="تشغيل مارسيليا" className="mb-5 flex flex-wrap justify-center gap-1.5 pb-1">
                  {([
                    ['universities', 'التشغيل'],
                    ['trip_booking', 'حجز الرحلات'],
                    ['maintenance', 'الصيانة'],
                    ['oil', 'الزيت'],
                    ['weekly_settlements', 'الحسابات الأسبوعية'],
                    ['driver_expenses', 'مصاريف السائقين'],
                    ['fuel_station', 'حساب البنزينة'],
                    ['drivers', 'السائقين والسيارات'],
                  ] as [NavSection, string][])
                    .filter(([tab]) => access.can(tab === 'oil' ? 'maintenance' : tab))
                    .map(([tab, label]) => (
                      <button
                        key={tab}
                        type="button"
                        aria-current={activeSection === tab ? 'page' : undefined}
                        onClick={() => {
                          changeSection(tab);
                          if (tab !== 'weekly_settlements') setSelectedDriverForWeekly('');
                        }}
                        className={`shrink-0 rounded-lg px-3.5 py-2 text-sm font-bold transition-colors ${
                          activeSection === tab
                            ? 'bg-brand-800 text-white'
                            : 'border border-line bg-surface text-ink-soft hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                </nav>
                {activeSection === 'universities' && <UniversitiesView />}
                {activeSection === 'trip_booking' && <TripBookingView />}
                {activeSection === 'maintenance' && <MaintenanceView />}
                {activeSection === 'oil' && <OilView />}
                {activeSection === 'weekly_settlements' && (
                  <WeeklySettlementView initialDriverId={selectedDriverForWeekly} />
                )}
                {activeSection === 'driver_expenses' && <DriverExpensesView />}
                {activeSection === 'fuel_station' && <FuelStationView />}
                {activeSection === 'drivers' && (
                  <DriversView onNavigateToWeekly={handleNavigateToWeekly} />
                )}
              </>
            )}

            {activeSection === 'external_weekly' && <ExternalWeeklySettlementView />}

            {activeSection === 'hotels' && <HotelsView />}

            {activeSection === 'wallet' && <WalletView />}

            {activeSection === 'reports' && <ReportsView />}

            {activeSection === 'settings' && <SettingsView />}
            </Suspense>
            </PageErrorBoundary>
          </div>
        <AppFooter />
      </main>

      <GlobalSearch
        open={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        can={access.can}
        onNavigate={(sec) => {
          if (!access.can(sec)) return;
          changeSection(sec);
          if (sec !== 'weekly_settlements') setSelectedDriverForWeekly('');
        }}
      />

      {/* Connectivity Status Banner */}
      <OfflineIndicator />
      <ToastHost />
      <DialogHost />


      {/* Free Company Document & Official Sheet Modal - only loaded when opened */}
      {isFreeDocModalOpen && (
        <PageErrorBoundary compact onClose={() => setIsFreeDocModalOpen(false)}>
          <Suspense fallback={<ModalLoading />}>
            <CompanyDocumentModal
              isOpen={isFreeDocModalOpen}
              onClose={() => setIsFreeDocModalOpen(false)}
            />
          </Suspense>
        </PageErrorBoundary>
      )}

      {/* Supabase Cloud Connection & Sync Modal - only loaded when opened */}
      {isSupabaseModalOpen && access.isAdmin && (
        <PageErrorBoundary compact onClose={() => setIsSupabaseModalOpen(false)}>
          <Suspense fallback={<ModalLoading />}>
            <SupabaseConnectModal
              isOpen={isSupabaseModalOpen}
              onClose={() => setIsSupabaseModalOpen(false)}
            />
          </Suspense>
        </PageErrorBoundary>
      )}
    </div>
  );
}

export default function App() {
  // Public ID-card verification: a supervisor scanning a student's QR must
  // land on the verification page signed out, so this path bypasses the
  // whole auth gate. It can only call the verify RPC, which returns the
  // minimal card fields and logs the scan.
  if (typeof window !== 'undefined' && isVerifyPath(window.location.pathname)) {
    return <VerifyCardView token={cardTokenFromPath(window.location.pathname)} />;
  }
  // Supervisor scan page: its own login + permission gate, outside the
  // main shell, so a supervisor account never opens the operations app.
  if (typeof window !== 'undefined' && isSupervisorPath(window.location.pathname)) {
    return <SupervisorView />;
  }
  // Public student registration is the static register.html page (served at
  // /register), so students never download this app. If a host ever falls
  // back to the SPA shell for /register, send them to the static page.
  if (typeof window !== 'undefined' && isRegisterPath(window.location.pathname)) {
    window.location.replace('/register.html');
    return null;
  }
  return (
    <AccessProvider>
      <AppShell />
    </AccessProvider>
  );
}
