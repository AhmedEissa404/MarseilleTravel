import type { ComponentType, CSSProperties } from 'react';
import type { NavSection } from './Sidebar';
import {
  MarseilleOperationsIcon,
  WalletCardsIcon,
  HotelsBuildingIcon,
  SystemReportsIcon,
  ExternalCarsReportIcon,
  StudentDispatchIcon,
} from './icons/HomeIllustrations';
import {
  canOpenHomeQuickLink,
  homeQuickLinksForAccess,
  type HomeQuickLinkId,
} from '../utils/homeQuickLinks';

const QUICK_LINK_ICONS: Record<HomeQuickLinkId, ComponentType<{ className?: string }>> = {
  universities: MarseilleOperationsIcon,
  student_dispatch: StudentDispatchIcon,
  external_weekly: ExternalCarsReportIcon,
  wallet: WalletCardsIcon,
  hotels: HotelsBuildingIcon,
  reports: SystemReportsIcon,
};

interface HomeQuickLinksProps {
  /** Whether the signed-in email may open a section. */
  can: (section: string) => boolean;
  onNavigate: (section: NavSection) => void;
  /** Pending driver-expenses count, shown on the operations card when it is visible. */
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
  // Rows on phone (2 columns) and on wider screens (3 columns), so the
  // grid can fill the space left on the home screen without scrolling
  // and without stretching a short list of cards over the whole height.
  const gridStyle = {
    '--hq-rows': Math.ceil(links.length / 2),
    '--hq-rows-sm': Math.ceil(links.length / 3),
  } as CSSProperties;

  return (
    <nav
      aria-label="روابط سريعة"
      className="flex min-h-0 flex-1 items-center"
    >
      <div style={gridStyle} className="home-quick-grid mx-auto grid w-full max-w-4xl auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
        {links.map((link, index) => {
          const Icon = QUICK_LINK_ICONS[link.id];
          const badge =
            link.id === 'universities' && pendingExpensesCount > 0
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
              className={`group relative flex min-h-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface p-3 text-center shadow-card transition-all duration-200 hover:border-brand-300 hover:bg-canvas/70 focus:border-brand-300 focus:outline-none sm:p-5 ${
                spansPhone ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              {badge !== undefined ? (
                <span className="num absolute left-2.5 top-2.5 rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-bold text-brand-950">
                  {badge}
                </span>
              ) : null}
              <span className="mb-2 flex h-[clamp(2.75rem,11dvh,5rem)] w-[clamp(2.75rem,11dvh,5rem)] shrink-0 items-center justify-center rounded-2xl bg-canvas/70 p-1.5 transition-all duration-200 group-hover:scale-105 group-hover:bg-canvas sm:mb-3 sm:p-2">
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
