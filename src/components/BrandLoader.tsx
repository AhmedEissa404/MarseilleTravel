import { marsiliaLogo } from '../assets/images';

/**
 * The one loading look for the whole site: the round logo, «مارسيليا ترافيل»
 * and the navy bar — the same as the loader shown while the page itself
 * opens or refreshes. Page and section loads use the full size, small
 * in-card loads use `compact`, and places that already show the logo
 * (or have no room for it) use `barOnly` for just the navy bar.
 */
export function BrandLoader({
  label,
  compact = false,
  fullScreen = false,
  barOnly = false,
}: {
  label?: string;
  compact?: boolean;
  fullScreen?: boolean;
  barOnly?: boolean;
}) {
  const bar = (
    <div className={`h-[2px] overflow-hidden rounded-full bg-line ${compact || barOnly ? 'w-[96px]' : 'w-[112px]'}`}>
      <div className="app-loading-bar h-full w-2/5 rounded-full bg-brand-800" />
    </div>
  );

  if (barOnly) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5" dir="rtl" role="status" aria-label={label ?? 'مارسيليا ترافيل'}>
        {bar}
        {label ? <span className="text-xs font-bold text-muted">{label}</span> : null}
      </div>
    );
  }

  return (
    <div
      className={
        fullScreen
          ? 'min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-canvas'
          : `flex flex-col items-center justify-center ${compact ? 'gap-2.5 py-8' : 'gap-3 py-14'}`
      }
      dir="rtl"
      role="status"
      aria-label={label ?? 'مارسيليا ترافيل'}
    >
      <img
        src={marsiliaLogo}
        alt=""
        className={`${compact ? 'h-12 w-12' : 'h-16 w-16'} rounded-full object-cover`}
      />
      <div className={`${compact ? 'text-sm' : 'text-base'} font-bold text-brand-900`}>مارسيليا ترافيل</div>
      {bar}
      {label ? <div className="text-sm font-bold text-muted">{label}</div> : null}
    </div>
  );
}
