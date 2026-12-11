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
import { ChevronLeft } from 'lucide-react';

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
  { id: 'student_dispatch', title: 'حجز وتشغيل الطلاب', icon: StudentDispatchIcon },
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

  const renderCard = (item: CardItem) => {
    const Icon = item.icon;
    const badge =
      item.id === 'driver_expenses' && pendingExpensesCount > 0 ? pendingExpensesCount : undefined;
    return (
      <button
        key={item.id}
        onClick={() => onNavigate(item.id)}
        className="group flex min-h-[72px] w-full items-center gap-3.5 rounded-xl border border-line bg-surface px-4 py-3.5 text-start shadow-card transition-colors hover:border-brand-200 hover:bg-brand-50/50"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 p-1.5">
          <Icon className="h-full w-full" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">
          {item.title}
        </span>
        {badge !== undefined ? (
          <span className="num shrink-0 rounded-full bg-accent-400 px-2 py-0.5 text-xs font-bold text-brand-950">
            {badge} معلقة
          </span>
        ) : null}
        <ChevronLeft className="h-4 w-4 shrink-0 text-faint transition-transform group-hover:-translate-x-0.5" aria-hidden />
      </button>
    );
  };

  return (
    <div dir="rtl">
      <PageHeader
        title="الرئيسية"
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tiles.map(renderCard)}
        </div>
      )}
    </div>
  );
}
