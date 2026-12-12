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
import { useAccess } from '../context/AccessContext';
import { Card, EmptyState, PageHeader } from './ui/primitives';

interface HomeQuickViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenExternalWeekly?: () => void;
}

interface CardItem {
  id: NavSection;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

/**
 * The home screen, in the order of a working day: the trips and the money first,
 * the registries last. One list for everybody; the closed tiles are simply not
 * drawn, and the grid re-flows around whatever is left, so a person with six
 * screens gets six tiles with no holes and no lonely tile in the last row.
 */
const HOME_TILES: CardItem[] = [
  { id: 'universities', title: 'تشغيل مارسيليا', icon: MarseilleOperationsIcon },
  { id: 'trip_booking', title: 'حجز الرحلات', icon: TripBookingIcon },
  { id: 'student_dispatch', title: 'اشتراكات الجامعة', icon: StudentDispatchIcon },
  { id: 'external_weekly', title: 'سيارات الخارج', icon: ExternalCarsReportIcon },
  { id: 'driver_expenses', title: 'مصاريف السائقين', icon: DriverExpensesIcon },
  { id: 'weekly_settlements', title: 'الحسابات الأسبوعية', icon: WeeklySettlementsIcon },
  { id: 'wallet', title: 'المحفظة', icon: WalletCardsIcon },
  { id: 'fuel_station', title: 'حساب البنزينة', icon: FuelStationGasIcon },
  { id: 'hotels', title: 'الفنادق', icon: HotelsBuildingIcon },
  { id: 'reports', title: 'التقارير', icon: SystemReportsIcon },
  { id: 'maintenance', title: 'الصيانة', icon: MaintenanceBusIcon },
  { id: 'drivers', title: 'السائقين والسيارات', icon: DriversVehiclesIcon },
];

export default function HomeQuickView({ onNavigate }: HomeQuickViewProps) {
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

  const tiles = HOME_TILES.filter((tile) => can(tile.id));

  const hasLonelyTileOnPhone = tiles.length > 1 && tiles.length % 2 === 1;

  const renderCard = (item: CardItem, index: number) => {
    const Icon = item.icon;
    const badge =
      item.id === 'driver_expenses' && pendingExpensesCount > 0 ? pendingExpensesCount : undefined;
    const spansPhone = hasLonelyTileOnPhone && index === tiles.length - 1;
    return (
      <button
        key={item.id}
        onClick={() => onNavigate(item.id)}
        className={`group relative flex flex-col items-center justify-center rounded-2xl border border-line bg-surface p-4 text-center shadow-card transition-all duration-200 hover:border-brand-300 hover:bg-canvas/70 focus:border-brand-300 focus:outline-none sm:p-5 ${
          spansPhone ? 'col-span-2 sm:col-span-1' : ''
        }`}
      >
        {badge !== undefined ? (
          <span className="num absolute left-2.5 top-2.5 rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-bold text-brand-950">
            {badge}
          </span>
        ) : null}
        <span className="mb-2.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-canvas/70 p-1.5 transition-all duration-200 group-hover:scale-105 group-hover:bg-canvas sm:h-16 sm:w-16 sm:p-2">
          <Icon className="h-full w-full" />
        </span>
        <span className="text-xs font-bold text-ink sm:text-sm">{item.title}</span>
      </button>
    );
  };

  return (
    <div dir="rtl">
      <PageHeader
        title="الصفحة الرئيسية"
        subtitle="الشاشات المفتوحة لحسابك، مرتبة حسب شغل اليوم."
      />
      {tiles.length === 0 ? (
        <Card>
          <EmptyState
            title="لا توجد شاشات مفتوحة لهذا الحساب"
            hint="تواصل مع مسؤول المنظومة لفتح الأقسام التي تحتاجها."
          />
        </Card>
      ) : (
        <div className="mt-[6vh] grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
          {tiles.map(renderCard)}
        </div>
      )}
    </div>
  );
}
