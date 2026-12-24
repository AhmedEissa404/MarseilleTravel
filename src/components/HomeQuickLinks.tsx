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
import { marsiliaLogo } from '../assets/images';
import { homeBuses } from '../assets/images/homeBuses';

const QUICK_LINK_ICONS: Record<HomeQuickLinkId, ComponentType<{ className?: string }>> = {
  universities: MarseilleOperationsIcon,
  student_dispatch: StudentDispatchIcon,
  external_weekly: ExternalCarsReportIcon,
  wallet: WalletCardsIcon,
  hotels: HotelsBuildingIcon,
  reports: SystemReportsIcon,
};

interface HomeQuickLinksProps {
  can: (section: string) => boolean;
  onNavigate: (section: NavSection) => void;
  pendingExpensesCount?: number;
  displayName?: string | null;
}

/**
 * Home: a calm welcome band built around the company logo ,
 * then the section cards. Everything fits the viewport height
 * left by the shell — the home page never scrolls.
 */
export default function HomeQuickLinks({
  can,
  onNavigate,
  pendingExpensesCount = 0,
  displayName,
}: HomeQuickLinksProps) {
  const links = homeQuickLinksForAccess(can);
  if (links.length === 0) return null;

  const now = new Date();
  const greeting = now.getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
  const dateLine = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const hasLonelyTileOnPhone = links.length > 1 && links.length % 2 === 1;
  const gridStyle = {
    '--hq-rows': Math.ceil(links.length / 2),
    '--hq-rows-sm': Math.ceil(links.length / 3),
  } as CSSProperties;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Welcome band: logo inside a complete grey circle. Header padding
          (px-4 / py >= 0.75rem) exceeds the circle's 0.45rem overhang so
          overflow-hidden never clips a piece of it. */}
      <header className="relative mx-auto flex w-full max-w-5xl shrink-0 items-center gap-3 overflow-hidden px-4 pb-[clamp(0.5rem,1.5dvh,1rem)] pt-[clamp(0.75rem,2.5dvh,1.75rem)] sm:gap-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 top-1/2 hidden h-56 w-56 -translate-y-1/2 rounded-full border border-brand-100 sm:block"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-8 top-1/2 hidden h-40 w-40 -translate-y-1/2 rounded-full border border-brand-100/70 sm:block"
        />
        <div className="relative shrink-0">
          <span
            aria-hidden="true"
            className="absolute inset-[-0.45rem] rounded-full border border-slate-300"
          />
          <img
            src={marsiliaLogo}
            alt="مارسيليا ترافيل"
            className="h-[clamp(3.25rem,10dvh,5.25rem)] w-[clamp(3.25rem,10dvh,5.25rem)] rounded-full object-cover ring-1 ring-line"
          />
        </div>
        <div className="relative min-w-0">
          <p className="num text-[11px] font-semibold tracking-wide text-muted sm:text-xs">
            {dateLine}
            <span aria-hidden="true" className="mx-2 inline-block h-1.5 w-1.5 rounded-full bg-black align-middle" />
            مارسيليا ترافيل لخدمات النقل
          </p>
          <h1 className="mt-1 truncate text-[clamp(1.35rem,4.5dvh,2.5rem)] font-extrabold leading-tight text-brand-900">
            {greeting}
            {displayName ? <span className="text-brand-600">، {displayName}</span> : null}
          </h1>
          {pendingExpensesCount > 0 ? (
            <p className="num mt-1 text-xs font-semibold text-muted sm:text-sm">
              متابعة معلقة: {pendingExpensesCount}
            </p>
          ) : null}
        </div>

        {/* Coaches cut out of their photo, standing on the home page
            floor: a soft elliptical shadow under the wheels and a
            hairline floor across the band ground them in the page. */}
        <figure
          aria-hidden="true"
          className="relative mr-auto w-[clamp(9.5rem,42vw,27rem)] shrink-0 self-end pb-2 md:w-[clamp(18rem,36vw,27rem)]"
        >
          <span className="absolute inset-x-4 bottom-1 h-3 rounded-[50%] bg-brand-950/25 blur-md md:inset-x-8 md:h-4" />
          <img
            src={homeBuses}
            alt=""
            className="relative block h-auto w-full select-none drop-shadow-[0_10px_14px_rgba(8,32,72,0.18)]"
            draggable={false}
          />
        </figure>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 bottom-0 h-px bg-gradient-to-l from-transparent via-brand-200 to-transparent"
        />
      </header>

      <nav aria-label="روابط سريعة" className="flex min-h-0 flex-1 items-center">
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
                className={`group relative flex min-h-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface p-3 text-center shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-800 focus:border-brand-800 focus:outline-none sm:p-5 ${spansPhone ? 'col-span-2 sm:col-span-1' : ''}`}
              >
                {badge !== undefined ? (
                  <span className="num absolute bottom-2.5 left-3 rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-bold text-brand-950">
                    {badge}
                  </span>
                ) : null}
                <span
                  className="mb-2 flex h-[clamp(2.5rem,9dvh,4.25rem)] w-[clamp(2.5rem,9dvh,4.25rem)] shrink-0 items-center justify-center rounded-2xl bg-canvas/70 p-1.5 transition-all duration-200 group-hover:scale-105 group-hover:bg-canvas sm:mb-3 sm:p-2"
                >
                  <Icon className="h-full w-full" />
                </span>
                <span
                  className="block text-sm font-bold leading-snug text-ink sm:text-base"
                >
                  {link.title}
                </span>
                {badge !== undefined ? (
                  <span
                    className="num mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-accent-400"
                    />
                    متابعة: {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
