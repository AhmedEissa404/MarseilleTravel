import { useState, useEffect } from 'react';
import Sidebar, { NavSection } from './components/Sidebar';
import Login from './components/Login';
import Footer from './components/Footer';
import HomeQuickView from './components/HomeQuickView';
import UniversitiesView from './components/UniversitiesView';
import DriversView from './components/DriversView';
import DriverExpensesView from './components/DriverExpensesView';
import MaintenanceView from './components/MaintenanceView';
import WalletView from './components/WalletView';
import WeeklySettlementView from './components/WeeklySettlementView';
import HotelsView from './components/HotelsView';
import ReportsView from './components/ReportsView';
import SettingsView from './components/SettingsView';
import FuelStationView from './components/FuelStationView';
import OfflineIndicator from './components/OfflineIndicator';
import ThursdaySettlementModal from './components/ThursdaySettlementModal';
import CompanyDocumentModal from './components/CompanyDocumentModal';
import NotificationsModal from './components/NotificationsModal';
import SupabaseConnectModal from './components/SupabaseConnectModal';
import ExternalWeeklySettlementModal from './components/ExternalWeeklySettlementModal';
import ExternalWeeklySettlementView from './components/ExternalWeeklySettlementView';
import ManagerDashboardView from './components/ManagerDashboardView';
import StudentDispatchView from './components/StudentDispatchView';
import { formatDateArabic, getTodayString } from './utils/arabic';
import { getPendingDriverExpensesCount } from './services/database';
import { Bell, Settings, LogOut, PenLine, Home, Menu } from 'lucide-react';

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
  const [isThursdayModalOpen, setIsThursdayModalOpen] = useState<boolean>(false);
  const [isFreeDocModalOpen, setIsFreeDocModalOpen] = useState<boolean>(false);
  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState<boolean>(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState<boolean>(false);
  const [isExternalWeeklyModalOpen, setIsExternalWeeklyModalOpen] = useState<boolean>(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState<boolean>(false);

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

  useEffect(() => {
    const checkUnread = () => {
      try {
        const stored = localStorage.getItem('marsilia_read_notifications');
        const readList = stored ? JSON.parse(stored) : [];
        const today = new Date();
        const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
        const isEndOfMonthRead = readList.includes(`end-of-month-${monthKey}`);
        const isThursdayRead = readList.includes(`thursday-settlement-current`);
        const count = (!isEndOfMonthRead ? 1 : 0) + (!isThursdayRead ? 1 : 0);
        setUnreadNotificationsCount(count);
        setHasUnreadNotifications(count > 0);
      } catch {
        setUnreadNotificationsCount(0);
        setHasUnreadNotifications(false);
      }
    };

    checkUnread();
    window.addEventListener('marsilia-notifications-changed', checkUnread);
    window.addEventListener('storage', checkUnread);
    return () => {
      window.removeEventListener('marsilia-notifications-changed', checkUnread);
      window.removeEventListener('storage', checkUnread);
    };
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
    return <ManagerDashboardView onLogout={handleLogout} />;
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

          {/* Notifications & End of Month / Thursday Bell Button */}
          <button
            onClick={() => setIsNotificationsModalOpen(true)}
            title="الإشعارات والتقرير المالي لنهاية الشهر"
            className={`p-1.5 rounded-md transition cursor-pointer relative ${
              isNotificationsModalOpen
                ? 'text-slate-900 bg-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="الإشعارات"
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-xs">
                {unreadNotificationsCount}
              </span>
            )}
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

              {/* Notifications & End of Month / Thursday Bell Button */}
              <button
                onClick={() => setIsNotificationsModalOpen(true)}
                className={`p-1.5 rounded-md transition cursor-pointer relative ${
                  isNotificationsModalOpen
                    ? 'text-slate-900 bg-slate-200'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="الإشعارات والتقرير المالي لنهاية الشهر"
                aria-label="الإشعارات"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-xs">
                    {unreadNotificationsCount}
                  </span>
                )}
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
          </div>

          {/* Clean Muted Footer */}
          <Footer />
        </main>
      </div>

      {/* Connectivity Status Banner */}
      <OfflineIndicator />

      {/* Notifications & End of Month Financial Report Modal */}
      <NotificationsModal
        isOpen={isNotificationsModalOpen}
        onClose={() => setIsNotificationsModalOpen(false)}
        onOpenThursdaySettlement={() => {
          setIsNotificationsModalOpen(false);
          setIsThursdayModalOpen(true);
        }}
      />

      {/* Thursday Weekly Driver Settlement Modal */}
      <ThursdaySettlementModal
        isOpen={isThursdayModalOpen}
        onClose={() => setIsThursdayModalOpen(false)}
        onNavigateToWeekly={handleNavigateToWeekly}
      />

      {/* Free Company Document & Official Sheet Modal */}
      <CompanyDocumentModal
        isOpen={isFreeDocModalOpen}
        onClose={() => setIsFreeDocModalOpen(false)}
      />

      {/* Supabase Cloud Connection & Sync Modal */}
      <SupabaseConnectModal
        isOpen={isSupabaseModalOpen}
        onClose={() => setIsSupabaseModalOpen(false)}
      />

      {/* External Weekly Cars Excel Settlement Modal (Direct Print - Zero DB Storage) */}
      <ExternalWeeklySettlementModal
        isOpen={isExternalWeeklyModalOpen}
        onClose={() => setIsExternalWeeklyModalOpen(false)}
      />
    </div>
  );
}
