import { useState, useEffect, lazy, Suspense } from 'react';
import Sidebar, { NavSection } from './components/Sidebar';
import Login from './components/Login';
import Footer from './components/Footer';
import HomeQuickView from './components/HomeQuickView';
import OfflineIndicator from './components/OfflineIndicator';
import { formatDateArabic, getTodayString } from './utils/arabic';
import { getPendingDriverExpensesCount } from './services/database';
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
const SettingsView = lazy(() => import('./components/SettingsView'));
const FuelStationView = lazy(() => import('./components/FuelStationView'));
const ExternalWeeklySettlementView = lazy(() => import('./components/ExternalWeeklySettlementView'));
const ManagerDashboardView = lazy(() => import('./components/ManagerDashboardView'));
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

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('marsilia_auth') === 'true';
  });

  const [userRole, setUserRole] = useState<string>(() => {
    return localStorage.getItem('marsilia_role') || (localStorage.getItem('marsilia_user') === 'manager' ? 'manager' : 'admin');
  });

  const [currentSection, setCurrentSection] = useState<NavSection>(() => {
    try {
      const isAuth = localStorage.getItem('marsilia_auth') === 'true';
      if (!isAuth) return 'home';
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
  const [isExternalWeeklyModalOpen, setIsExternalWeeklyModalOpen] = useState<boolean>(false);

  useEffect(() => {
    const handleOpenSupabaseModal = () => setIsSupabaseModalOpen(true);
    window.addEventListener('marsilia-open-supabase-modal', handleOpenSupabaseModal);
    return () => {
      window.removeEventListener('marsilia-open-supabase-modal', handleOpenSupabaseModal);
    };
  }, []);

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

  const toggleSidebarDesktop = () => {
    setIsSidebarOpenDesktop((prev) => !prev);
  };

  useEffect(() => {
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
  }, []);

  const handleLoginSuccess = () => {
    try {
      localStorage.removeItem('marsilia_current_section');
    } catch {}
    const role = localStorage.getItem('marsilia_role') || (localStorage.getItem('marsilia_user') === 'manager' ? 'manager' : 'admin');
    setUserRole(role);
    setCurrentSection('home');
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('marsilia_auth');
      localStorage.removeItem('marsilia_user');
      localStorage.removeItem('marsilia_role');
      localStorage.removeItem('marsilia_current_section');
    } catch {}
    setUserRole('admin');
    setCurrentSection('home');
    setIsAuthenticated(false);
  };

  const handleNavigateToWeekly = (driverId: string) => {
    setSelectedDriverForWeekly(driverId);
    changeSection('weekly_settlements');
  };

  if (!isAuthenticated) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  if (userRole === 'manager') {
    return (
      <Suspense fallback={<SectionLoading />}>
        <ManagerDashboardView onLogout={handleLogout} />
      </Suspense>
    );
  }

  const todayFormatted = formatDateArabic(getTodayString());

  // const sectionTitles: Record<NavSection, string> = {
  //   home: 'الرئيسية',
  //   universities: ' الجامعات',
  //   trips: 'الرحلات والمشاوير',
  //   drivers: 'السائقين والسيارات',
  //   weekly_settlements: 'حسابات السائقين الأسبوعية',
  //   driver_expenses: 'مصاريف السائقين',
  //   hotels: 'تشغيل الفنادق والجاز',
  //   maintenance: 'صيانة المركبات',
  //   invoices: 'الفواتير',
  //   wallet: 'المحفظة المالية',
  //   reports: 'التقارير والمطابقات',
  //   settings: 'إعدادات المنظومة والنسخ الاحتياطي',
  // };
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
    settings: 'الإعدادات',
  };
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
              currentSection === 'home'
                ? 'text-slate-900 bg-slate-100 font-bold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Home className="w-4 h-4" />
          </button>
          {currentSection !== 'home' && sectionTitles[currentSection] && (
            <>
              <div className="h-4 w-[1px] bg-slate-200" />
              <span className="text-xs font-semibold text-slate-700">{sectionTitles[currentSection]}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Pen Button for blank document */}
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


          {/* Settings Icon Button */}
          <button
            onClick={() => changeSection('settings')}
            title="إعدادات المنظومة"
            className={`p-1.5 rounded-md transition cursor-pointer ${
              currentSection === 'settings'
                ? 'text-slate-900 bg-slate-200 font-bold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="الإعدادات"
          >
            <Settings className="w-4 h-4" />
          </button>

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
          currentSection={currentSection}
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
        />

        {/* Dynamic Content Area */}
        <main className="flex-1 flex flex-col min-w-0 overflow-x-hidden w-full">
          {/* Top Desktop Navigation & Context Bar */}
          <div className="hidden lg:flex items-center justify-between px-8 py-3.5 bg-white border-b border-slate-200 sticky top-0 z-20">
            {/* Page Context */}
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <button
                onClick={() => changeSection('home')}
                title="الصفحة الرئيسية"
                aria-label="الرئيسية"
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  currentSection === 'home'
                    ? 'text-slate-900 bg-slate-100 font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Home className="w-4 h-4" />
              </button>
              {currentSection !== 'home' && sectionTitles[currentSection] && (
                <>
                  <div className="h-4 w-[1px] bg-slate-200" />
                  <span className="text-sm font-semibold text-slate-700">{sectionTitles[currentSection]}</span>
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


              {/* Settings Icon Button */}
              <button
                onClick={() => changeSection('settings')}
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  currentSection === 'settings'
                    ? 'text-slate-900 bg-slate-200 font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="إعدادات المنظومة"
                aria-label="الإعدادات"
              >
                <Settings className="w-4 h-4" />
              </button>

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
          <div className="flex-1 p-5 sm:p-7 max-w-7xl w-full mx-auto" key={`${currentSection}-${refreshTrigger}`}>
            <Suspense fallback={<SectionLoading />}>
            {currentSection === 'home' && (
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

            {currentSection === 'trip_booking' && <TripBookingView />}

            {currentSection === 'student_dispatch' && <StudentDispatchView />}

            {currentSection === 'universities' && <UniversitiesView />}

            {currentSection === 'fuel_station' && <FuelStationView />}

            {currentSection === 'drivers' && (
              <DriversView onNavigateToWeekly={handleNavigateToWeekly} />
            )}

            {currentSection === 'weekly_settlements' && (
              <WeeklySettlementView initialDriverId={selectedDriverForWeekly} />
            )}

            {currentSection === 'external_weekly' && <ExternalWeeklySettlementView />}

            {currentSection === 'driver_expenses' && <DriverExpensesView />}

            {currentSection === 'hotels' && <HotelsView />}

            {currentSection === 'maintenance' && <MaintenanceView />}

            {currentSection === 'wallet' && <WalletView />}

            {currentSection === 'reports' && <ReportsView />}

            {currentSection === 'settings' && <SettingsView />}
            </Suspense>
          </div>

          {/* Clean Muted Footer */}
          <Footer />
        </main>
      </div>

      {/* Connectivity Status Banner */}
      <OfflineIndicator />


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
      {isSupabaseModalOpen && (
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
