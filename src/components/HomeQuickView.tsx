import { useState, useEffect } from 'react';
import { NavSection } from './Sidebar';
import {
  MarseilleOperationsIcon,
  DriversVehiclesIcon,
  MaintenanceBusIcon,
  DriverExpensesIcon,
  WalletCardsIcon,
  WeeklySettlementsIcon,
  HotelsBuildingIcon,
  SystemReportsIcon,
  FuelStationGasIcon,
  ExternalCarsReportIcon,
  StudentDispatchIcon,
  TripBookingIcon,
} from './icons/HomeIllustrations';
import { getPendingDriverExpensesCount } from '../services/database';
import { marsiliaLogo } from '../assets/images';
import { useAccess } from '../context/AccessContext';

interface HomeQuickViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenExternalWeekly?: () => void;
}

interface CardItem {
  id: NavSection | 'external_weekly';
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  onClick?: () => void;
}

export default function HomeQuickView({ onNavigate, onOpenExternalWeekly }: HomeQuickViewProps) {
  const { can } = useAccess();
  const [pendingExpensesCount, setPendingExpensesCount] = useState<number>(0);

  useEffect(() => {
    let isMounted = true;
    const loadSummary = async () => {
      try {
        const pending = await getPendingDriverExpensesCount();
        if (isMounted) {
          setPendingExpensesCount(pending);
        }
      } catch (err) {
        console.error('Error loading pending expenses:', err);
      }
    };

    loadSummary();

    const handleUpdate = () => loadSummary();
    window.addEventListener('marsilia-expenses-changed', handleUpdate);
    window.addEventListener('marsilia_data_changed', handleUpdate);

    return () => {
      isMounted = false;
      window.removeEventListener('marsilia-expenses-changed', handleUpdate);
      window.removeEventListener('marsilia_data_changed', handleUpdate);
    };
  }, []);

  // المجموعة الأولى: العمليات والتشغيل وحجز الرحلات (4 كروت)
  const operationsCards: CardItem[] = [
    { id: 'universities', title: 'تشغيل مارسيليا', icon: MarseilleOperationsIcon },
    { id: 'trip_booking', title: 'حجز الرحلات', icon: TripBookingIcon },
    { id: 'student_dispatch', title: 'حجز وتشغيل الطلاب', icon: StudentDispatchIcon },
    { id: 'external_weekly', title: 'سيارات الخارج', icon: ExternalCarsReportIcon },
  ];

  // المجموعة الثانية: المالية والتسويات (4 كروت)
  const financeCards: CardItem[] = [
    {
      id: 'driver_expenses',
      title: 'مصاريف السائقين',
      icon: DriverExpensesIcon,
      badge: pendingExpensesCount > 0 ? pendingExpensesCount : undefined,
    },
    { id: 'weekly_settlements', title: 'الحسابات الأسبوعية', icon: WeeklySettlementsIcon },
    { id: 'wallet', title: 'المحفظة', icon: WalletCardsIcon },
    { id: 'fuel_station', title: 'حساب البنزينة', icon: FuelStationGasIcon },
  ];

  // المجموعة الثالثة: الأسطول والفنادق والتقارير (4 كروت)
  const fleetCards: CardItem[] = [
    { id: 'drivers', title: 'السائقين والسيارات', icon: DriversVehiclesIcon },
    { id: 'maintenance', title: 'الصيانة', icon: MaintenanceBusIcon },
    { id: 'hotels', title: 'الفنادق', icon: HotelsBuildingIcon },
    { id: 'reports', title: 'التقارير', icon: SystemReportsIcon },
  ];

  // Only the tiles this person can actually open. An empty row disappears with
  // its divider instead of leaving a gap.
  // A person with fewer screens gets fewer columns instead of one lonely tile in
  // a row of four.
  const columnsFor = (count: number) =>
    count >= 4 || count === 1 ? 'sm:grid-cols-4' : 'sm:grid-cols-3';

  const shownOperations = operationsCards.filter((card) => can(card.id));
  const shownFinance = financeCards.filter((card) => can(card.id));
  const shownFleet = fleetCards.filter((card) => can(card.id));

  const renderCard = (item: CardItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        onClick={() => {
          if (item.onClick) {
            item.onClick();
          } else {
            onNavigate(item.id as NavSection);
          }
        }}
        className="relative flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border border-slate-200 hover:border-slate-950 focus:border-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 active:border-slate-950 bg-white hover:bg-slate-50/70 transition-all duration-200 cursor-pointer group text-center shadow-xs hover:shadow-md"
      >
        {item.badge !== undefined && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-mono font-bold border border-slate-800">
            {item.badge}
          </span>
        )}

        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-50/70 group-hover:bg-slate-100/80 p-1.5 sm:p-2 flex items-center justify-center mb-2.5 transition-all duration-200 group-hover:scale-105">
          <Icon className="w-full h-full" />
        </div>

        <span className="text-xs sm:text-sm font-bold text-slate-800 group-hover:text-slate-900 transition-colors">
          {item.title}
        </span>
      </button>
    );
  };

  return (
    <div className="max-w-6xl mx-auto py-6 sm:py-8 space-y-6 select-none" dir="rtl">
      {/* Calm Header with Circular Company Logo */}
      <div className="text-center space-y-2 flex flex-col items-center">
        <div className="w-[90px] h-[90px] sm:w-[105px] sm:h-[105px] rounded-full bg-white border border-slate-200/80 shadow-md p-[2.5px] flex items-center justify-center overflow-hidden hover:scale-105 transition-transform duration-200">
          <img
            src={marsiliaLogo}
            alt="شعار مارسيليا تراڤيل"
            className="w-full h-full object-cover rounded-full"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/marsilia-logo.jpg';
            }}
          />
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          شركة مارسيليا تراڤيل
        </h1>
        <p className="text-sm sm:text-base font-semibold text-slate-500 tracking-wider">
          لخدمات النقل
        </p>
      </div>

      {/* الحاوية الرئيسية مقسمة لمجموعات متناسقة (كل 4 كروت معاً) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs space-y-6">
        {/* المجموعة الأولى: التشغيل وحجز الرحلات (4 كروت) */}
        {shownOperations.length > 0 && (
          <div className={`grid grid-cols-2 ${columnsFor(shownOperations.length)} gap-3 sm:gap-4`}>
            {shownOperations.map(renderCard)}
          </div>
        )}

        {/* فاصل بصري ناعم */}
        {shownOperations.length > 0 && shownFinance.length > 0 && <div className="border-t border-slate-100" />}

        {/* المجموعة الثانية: الماليات والتسويات (4 كروت) */}
        {shownFinance.length > 0 && (
          <div className={`grid grid-cols-2 ${columnsFor(shownFinance.length)} gap-3 sm:gap-4`}>
            {shownFinance.map(renderCard)}
          </div>
        )}

        {/* فاصل بصري ناعم */}
        {shownFinance.length > 0 && shownFleet.length > 0 && <div className="border-t border-slate-100" />}

        {/* المجموعة الثالثة: الأسطول والفنادق والتقارير (4 كروت) */}
        {shownFleet.length > 0 && (
          <div className={`grid grid-cols-2 ${columnsFor(shownFleet.length)} gap-3 sm:gap-4`}>
            {shownFleet.map(renderCard)}
          </div>
        )}
      </div>
    </div>
  );
}
