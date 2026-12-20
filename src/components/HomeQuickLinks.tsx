import type { ComponentType } from 'react';
import type { NavSection } from './Sidebar';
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
import {
  canOpenHomeQuickLink,
  homeQuickLinksForAccess,
  type HomeQuickLinkId,
} from '../utils/homeQuickLinks';

const QUICK_LINK_ICONS: Record<HomeQuickLinkId, ComponentType<{ className?: string }>> = {
  universities: MarseilleOperationsIcon,
  trip_booking: TripBookingIcon,
  student_dispatch: StudentDispatchIcon,
  external_weekly: ExternalCarsReportIcon,
  driver_expenses: DriverExpensesIcon,
  weekly_settlements: WeeklySettlementsIcon,
  wallet: WalletCardsIcon,
  fuel_station: FuelStationGasIcon,
  hotels: HotelsBuildingIcon,
  reports: SystemReportsIcon,
  maintenance: MaintenanceBusIcon,
  drivers: DriversVehiclesIcon,
};

interface HomeQuickLinksProps {
  /** Whether the signed-in email may open a section. */
  can: (section: string) => boolean;
  onNavigate: (section: NavSection) => void;
  /** Pending driver-expenses count, shown on that card when it is visible. */
  pendingExpensesCount?: number;
}

/**
 * The home-page quick links, shared by the admin and employee home screens
 * so both show the same names and obey the same per-email permissions:
 * a card is drawn only when the account is granted its section, and the
 * click re-checks the grant before navigating.
 */
export default function HomeQuickLinks({
  can,
  onNavigate,
  pendingExpensesCount = 0,
}: HomeQuickLinksProps) {
  const links = homeQuickLinksForAccess(can);
  if (links.length === 0) return null;

  const hasLonelyTileOnPhone = links.length > 1 && links.length % 2 === 1;

  return (
    <nav
      aria-label="روابط سريعة"
      className="flex min-h-[calc(100dvh-15rem)] items-center py-6 sm:min-h-[calc(100dvh-13rem)]"
    >
      <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
        {links.map((link, index) => {
          const Icon = QUICK_LINK_ICONS[link.id];
          const badge =
            link.id === 'driver_expenses' && pendingExpensesCount > 0
              ? pendingExpensesCount
              : undefined;
          const spansPhone = hasLonelyTileOnPhone && index === links.length - 1;
          return (
            <button
              key={link.id}
              type="button"
              aria-label={link.title}
              onClick={() => {
                if (canOpenHomeQuickLink(can, link.id)) onNavigate(link.id);
              }}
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
              <span className="block text-sm font-bold leading-snug text-ink sm:text-base">
                {link.title}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
