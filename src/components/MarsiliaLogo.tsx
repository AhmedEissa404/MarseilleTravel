import { marsiliaLogo } from '../assets/images';

interface MarsiliaLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  className?: string;
  showBadgeOnly?: boolean;
  alignTravel?: 'start' | 'center';
}

export default function MarsiliaLogo({
  variant = 'light',
  size = 'md',
  showSubtitle = false,
  className = '',
  showBadgeOnly = false,
  alignTravel = 'start',
}: MarsiliaLogoProps) {
  const isLight = variant === 'light'; // Light text on dark bg

  const scaleClasses = {
    sm: {
      container: 'w-7 h-7 sm:w-8 sm:h-8',
      title: 'text-xs sm:text-sm font-black tracking-wider',
      travel: 'text-[10px] sm:text-[10px] font-extrabold tracking-[0.26em]',
      sub: 'text-[10px]',
    },
    md: {
      container: 'w-9 h-9 sm:w-10 sm:h-10',
      title: 'text-base sm:text-lg font-black tracking-wider',
      travel: 'text-[10px] sm:text-[11px] font-extrabold tracking-[0.3em]',
      sub: 'text-[11px]',
    },
    lg: {
      container: 'w-12 h-12 sm:w-14 sm:h-14',
      title: 'text-xl sm:text-2xl font-black tracking-wider',
      travel: 'text-xs font-black tracking-[0.32em]',
      sub: 'text-xs',
    },
  }[size];

  // Official Marseilla Travel Brand Logo Image
  const badgeElement = (
    <div
      className={`${scaleClasses.container} rounded-full bg-slate-900 shrink-0 shadow-sm flex items-center justify-center ring-2 ${
        isLight ? 'ring-white/20' : 'border-slate-300/25'
      } overflow-hidden`}
    >
      <img
        src={marsiliaLogo}
        alt="Marseilla Travel Logo"
        className="w-full h-full object-cover"
      />
    </div>
  );

  if (showBadgeOnly) {
    return (
      <div className={`inline-flex select-none ${className}`} dir="ltr">
        {badgeElement}
      </div>
    );
  }

  const travelAlignment = alignTravel === 'center' ? 'text-center self-center' : 'text-left self-start';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`} dir="ltr">
      {badgeElement}

      {/* Typography: MARSEILLA on top, TRAVEL directly underneath */}
      <div className="flex flex-col text-left justify-center leading-none">
        <span
          className={`${scaleClasses.title} leading-none ${
            isLight ? 'text-white' : 'text-slate-900'
          }`}
          style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}
        >
          MARSEILLA
        </span>

        {/* TRAVEL placed underneath starting from the beginning (or centered if requested) */}
        <span
          className={`${scaleClasses.travel} uppercase leading-none mt-1 ${travelAlignment} ${
            isLight
              ? 'text-slate-700 drop-shadow-[0_0_8px_rgba(251,191,36,0.35)]'
              : 'text-slate-700'
          }`}
          style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}
        >
          TRAVEL
        </span>

        {showSubtitle && (
          <span
            className={`font-medium tracking-normal mt-1 leading-tight ${scaleClasses.sub} ${
              isLight ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            نظام إدارة التشغيل والحسابات
          </span>
        )}
      </div>
    </div>
  );
}
