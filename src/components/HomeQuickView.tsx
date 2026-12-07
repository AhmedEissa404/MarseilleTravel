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

/**
 * How many tiles per row on a wide screen.
 *
 * Exact rows win (6 becomes two rows of three, not four and a two). Failing
 * that, any count that does not leave a single tile alone at the end. A lone
 * tile is the one thing that always looks broken.
 */
export function columnsForCount(count: number): 2 | 3 | 4 {
  if (count <= 1) return 4;
  if (count === 2) return 2;
  for (const columns of [4, 3] as const) {
    if (count % columns === 0) return columns;
  }
  for (const columns of [4, 3] as const) {
    if (count % columns !== 1) return columns;
  }
  return 2;
}

const COLUMN_CLASS: Record<2 | 3 | 4, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
};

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
  const columns = columnsForCount(tiles.length);
  const hasLonelyTileOnPhone = tiles.length > 1 && tiles.length % 2 === 1;

  const renderCard = (item: CardItem, index: number) => {
    const Icon = item.icon;
    const badge =
      item.id === 'driver_expenses' && pendingExpensesCount > 0 ? pendingExpensesCount : undefined;
    // On a phone the row is two wide; an odd count would leave one tile alone,
    // so the last tile takes the full width instead.
    const spansPhone = hasLonelyTileOnPhone && index === tiles.length - 1;

    return (
      <button
        key={item.id}
        onClick={() => onNavigate(item.id)}
        className={`relative flex flex-col items-center justify-center p-4 sm:p-5 rounded-2xl border border-slate-200 hover:border-slate-950 focus:border-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-950 active:border-slate-950 bg-white hover:bg-slate-50/70 transition-all duration-200 cursor-pointer group text-center shadow-xs hover:shadow-md ${
          spansPhone ? 'col-span-2 sm:col-span-1' : ''
        }`}
      >
        {badge !== undefined && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-mono font-bold border border-slate-800">
            {badge}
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

      {/* One grid, sized to what is actually open */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        {tiles.length === 0 ? (
          <div className="py-10 text-center text-sm font-semibold text-slate-400">
            مفيش شاشات مفتوحة للحساب ده. تواصل مع مسؤول المنظومة.
          </div>
        ) : (
          <div className={`grid grid-cols-2 ${COLUMN_CLASS[columns]} gap-3 sm:gap-4`}>
            {tiles.map(renderCard)}
          </div>
        )}
      </div>
    </div>
  );
}
