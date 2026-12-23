import type { ComponentType, CSSProperties } from 'react';
import { ArrowUpLeft } from 'lucide-react';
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
 * then the numbered section cards. Everything fits the viewport height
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
      {/* Welcome band: logo inside thin route rings, one accent dot. */}
      <header className="relative mx-auto flex w-full max-w-4xl shrink-0 items-center gap-4 overflow-hidden px-1 py-[clamp(0.5rem,2.5dvh,1.75rem)] sm:gap-6">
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
            className="absolute inset-[-0.45rem] rounded-full border border-brand-200/80"
          />
          <span
            aria-hidden="true"
            className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-accent-400"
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
            <span aria-hidden="true" className="mx-2 inline-block h-1.5 w-1.5 rounded-full bg-accent-400 align-middle" />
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

        {/* Designed bus illustration (no photo): two Marseille buses on a route arc. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 120"
          className="relative mr-auto hidden h-[clamp(4rem,13dvh,6.5rem)] w-auto shrink-0 md:block"
          fill="none"
        >
          <path d="M6 104 C90 78 220 78 314 100" stroke="var(--color-brand-200)" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
          <circle cx="314" cy="100" r="4" fill="var(--color-accent-400)" />
          {/* rear bus */}
          <g opacity="0.45">
            <rect x="176" y="34" width="118" height="52" rx="12" fill="var(--color-brand-300)" />
            <rect x="186" y="44" width="20" height="18" rx="3" fill="#fff" />
            <rect x="212" y="44" width="20" height="18" rx="3" fill="#fff" />
            <rect x="238" y="44" width="20" height="18" rx="3" fill="#fff" />
            <rect x="264" y="44" width="20" height="18" rx="3" fill="#fff" />
            <circle cx="204" cy="90" r="9" fill="var(--color-brand-800)" />
            <circle cx="268" cy="90" r="9" fill="var(--color-brand-800)" />
          </g>
          {/* front bus */}
          <rect x="34" y="22" width="150" height="64" rx="14" fill="var(--color-brand-800)" />
          <rect x="34" y="66" width="150" height="7" fill="var(--color-accent-400)" />
          <rect x="46" y="33" width="24" height="22" rx="4" fill="#fff" />
          <rect x="76" y="33" width="24" height="22" rx="4" fill="#fff" />
          <rect x="106" y="33" width="24" height="22" rx="4" fill="#fff" />
          <rect x="136" y="33" width="24" height="22" rx="4" fill="#fff" />
          <rect x="162" y="33" width="14" height="34" rx="4" fill="var(--color-brand-100)" />
          <circle cx="68" cy="90" r="11" fill="var(--color-brand-950)" />
          <circle cx="68" cy="90" r="4.5" fill="#fff" />
          <circle cx="150" cy="90" r="11" fill="var(--color-brand-950)" />
          <circle cx="150" cy="90" r="4.5" fill="#fff" />
        </svg>
      </header>

      <nav aria-label="روابط سريعة" className="flex min-h-0 flex-1 items-center">
        <div style={gridStyle} className="home-quick-grid mx-auto grid w-full max-w-4xl auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
          {links.map((link, index) => {
            const Icon = QUICK_LINK_ICONS[link.id];
            const isPrimary = index === 0;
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
                className={`group relative flex min-h-0 flex-col items-center justify-center overflow-hidden rounded-2xl border p-3 text-center transition-all duration-200 focus:outline-none sm:p-5 ${
                  isPrimary
                    ? 'border-brand-800 bg-brand-800 text-white shadow-card hover:bg-brand-700 focus:border-accent-400'
                    : 'border-line bg-surface shadow-card hover:-translate-y-0.5 hover:border-accent-400 focus:border-accent-400'
                } ${spansPhone ? 'col-span-2 sm:col-span-1' : ''}`}
              >
                <span
                  aria-hidden="true"
                  className={`num absolute right-3 top-2.5 font-mono text-[11px] font-bold tracking-widest ${
                    isPrimary ? 'text-accent-300' : 'text-faint'
                  }`}
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <ArrowUpLeft
                  aria-hidden="true"
                  className={`absolute left-3 top-2.5 h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 ${
                    isPrimary ? 'text-accent-300' : 'text-faint group-hover:text-accent-500'
                  }`}
                />
                {badge !== undefined ? (
                  <span className="num absolute bottom-2.5 left-3 rounded-full bg-accent-400 px-2 py-0.5 text-[11px] font-bold text-brand-950">
                    {badge}
                  </span>
                ) : null}
                <span
                  className={`mb-2 flex h-[clamp(2.5rem,9dvh,4.25rem)] w-[clamp(2.5rem,9dvh,4.25rem)] shrink-0 items-center justify-center rounded-2xl p-1.5 transition-all duration-200 group-hover:scale-105 sm:mb-3 sm:p-2 ${
                    isPrimary ? 'bg-white/10' : 'bg-canvas/70 group-hover:bg-canvas'
                  }`}
                >
                  <Icon className="h-full w-full" />
                </span>
                <span
                  className={`block text-sm font-bold leading-snug sm:text-base ${
                    isPrimary ? 'text-white' : 'text-ink'
                  }`}
                >
                  {link.title}
                </span>
                <span
                  className={`num mt-1 flex items-center gap-1.5 text-[11px] font-semibold ${
                    isPrimary ? 'text-brand-100' : 'text-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${badge !== undefined ? 'bg-accent-400' : 'bg-success-700'}`}
                  />
                  {badge !== undefined ? `متابعة: ${badge}` : 'متاح'}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
