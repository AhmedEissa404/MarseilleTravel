import { normalizeArabicText } from './arabic';

/**
 * Pure logic behind the global search palette (Ctrl/Cmd+K).
 *
 * Everything here is DOM-free and unit-testable: text normalisation, token
 * matching, ranking and permission filtering. The component only renders what
 * these functions return, and entity/section lists are handed in by the caller
 * so this file never imports the database or the access service.
 */

export type SearchKind = 'section' | 'driver' | 'vehicle' | 'university';

export interface SearchItem {
  /** Unique across kinds, e.g. `driver:<id>`. */
  id: string;
  kind: SearchKind;
  title: string;
  subtitle?: string;
  /** Section opened when the item is chosen. */
  section: string;
  /** Extra text that should match but is not shown (plate, phone, …). */
  keywords?: string[];
}

export interface SearchGroup {
  kind: SearchKind;
  label: string;
  items: SearchItem[];
}

export const SEARCH_GROUP_LABELS: Record<SearchKind, string> = {
  section: 'الشاشات',
  driver: 'السائقين',
  vehicle: 'السيارات',
  university: 'الجامعات والخطوط',
};

const GROUP_ORDER: SearchKind[] = ['section', 'driver', 'vehicle', 'university'];

/**
 * Normalises text for search, extending normalizeArabicText (hamza forms,
 * taa marbuta, diacritics, tatweel, ى/ي) with:
 * - ؤ/ئ folded to و/ي and bare ء dropped («سائق» typed «سايق» still matches);
 * - Arabic-Indic (٠-٩) and Eastern (۰-۹) digits folded to Latin digits, so a
 *   plate typed either way matches;
 * - punctuation dropped, so plate separators («أ ب ج - ١٢٣») never block a match.
 */
export function normalizeSearchText(text?: string | null): string {
  return normalizeArabicText(text)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Space-free form: «ا ب ج 123» and «ابج123» are the same plate. */
function compact(text: string): string {
  return text.replace(/\s+/g, '');
}

function haystacks(item: SearchItem): { title: string; all: string; allCompact: string } {
  const title = normalizeSearchText(item.title);
  const all = [item.title, item.subtitle || '', ...(item.keywords || [])]
    .map((part) => normalizeSearchText(part))
    .filter(Boolean)
    .join(' ');
  return { title, all, allCompact: compact(all) };
}

/**
 * Scores one item against a query, or -1 when it does not match.
 * Every query token must match somewhere (title, subtitle or keywords,
 * spacing-insensitively); ranking prefers an exact/prefix title match over a
 * word-prefix, over a plain substring, over a subtitle/keyword-only match.
 */
export function scoreSearchItem(item: SearchItem, rawQuery: string): number {
  const query = normalizeSearchText(rawQuery);
  if (!query) return 0;
  const tokens = query.split(' ').filter(Boolean);
  const { title, all, allCompact } = haystacks(item);

  for (const token of tokens) {
    if (!all.includes(token) && !allCompact.includes(compact(token))) return -1;
  }

  const titleWords = title.split(' ').filter(Boolean);
  let score = 0;
  if (title === query || compact(title) === compact(query)) score += 100;
  else if (title.startsWith(query) || compact(title).startsWith(compact(query))) score += 80;
  else if (tokens.every((token) => titleWords.some((word) => word.startsWith(token)))) score += 60;
  else if (tokens.every((token) => title.includes(token) || compact(title).includes(compact(token))))
    score += 40;
  else score += 20;

  // Shorter titles are usually the closer match («أحمد» before «أحمد محمود علي»).
  score -= Math.min(title.length, 40) / 100;
  return score;
}

/**
 * Permission filter. Drivers and vehicles live behind the `drivers` section
 * (strictly — holding `maintenance` alone does not reveal the fleet list),
 * universities behind `universities`, and a section item only appears when
 * that section itself may be opened.
 */
export function filterSearchItemsByAccess(
  items: SearchItem[],
  can: (section: string) => boolean
): SearchItem[] {
  return items.filter((item) => {
    switch (item.kind) {
      case 'driver':
      case 'vehicle':
        return can('drivers');
      case 'university':
        return can('universities');
      case 'section':
        return can(item.section);
      default:
        return false;
    }
  });
}

/**
 * Ranked, grouped results. An empty query is the palette's resting state:
 * just the screens, so it doubles as a quick navigator without dumping every
 * driver and vehicle on open.
 */
export function searchItems(
  items: SearchItem[],
  rawQuery: string,
  limitPerGroup = 6
): SearchGroup[] {
  const query = normalizeSearchText(rawQuery);
  const pool = query ? items : items.filter((item) => item.kind === 'section');

  const scored = pool
    .map((item, index) => ({ item, index, score: query ? scoreSearchItem(item, query) : 0 }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const groups: SearchGroup[] = [];
  for (const kind of GROUP_ORDER) {
    const groupItems = scored
      .filter((entry) => entry.item.kind === kind)
      .slice(0, kind === 'section' && !query ? 20 : limitPerGroup)
      .map((entry) => entry.item);
    if (groupItems.length > 0) {
      groups.push({ kind, label: SEARCH_GROUP_LABELS[kind], items: groupItems });
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Item builders (structural inputs, so tests need no database types)
// ---------------------------------------------------------------------------

export interface SectionDefLike {
  id: string;
  label: string;
  /** Sidebar/access group title, shown as the subtitle when present. */
  group?: string;
}

/** Section items for the palette, de-duplicated and permission-filtered. */
export function buildSectionSearchItems(
  sections: SectionDefLike[],
  can: (section: string) => boolean
): SearchItem[] {
  const seen = new Set<string>();
  const items: SearchItem[] = [];
  for (const section of sections) {
    if (!section.id || seen.has(section.id) || !can(section.id)) continue;
    seen.add(section.id);
    items.push({
      id: `section:${section.id}`,
      kind: 'section',
      title: section.label,
      subtitle: section.group,
      section: section.id,
    });
  }
  return items;
}

export function buildDriverSearchItems(
  drivers: { id: string; name: string; phone?: string }[]
): SearchItem[] {
  return drivers
    .filter((driver) => driver.id && driver.name)
    .map((driver) => ({
      id: `driver:${driver.id}`,
      kind: 'driver' as const,
      title: driver.name,
      subtitle: driver.phone ? `سائق · ${driver.phone}` : 'سائق',
      section: 'drivers',
      keywords: driver.phone ? [driver.phone] : [],
    }));
}

export function buildVehicleSearchItems(
  vehicles: { id: string; name?: string; plate_number?: string }[]
): SearchItem[] {
  return vehicles
    .filter((vehicle) => vehicle.id && (vehicle.name || vehicle.plate_number))
    .map((vehicle) => ({
      id: `vehicle:${vehicle.id}`,
      kind: 'vehicle' as const,
      title: vehicle.name || vehicle.plate_number || '',
      subtitle: vehicle.plate_number ? `سيارة · ${vehicle.plate_number}` : 'سيارة',
      section: 'drivers',
      keywords: [vehicle.name || '', vehicle.plate_number || ''].filter(Boolean),
    }));
}

export function buildUniversitySearchItems(
  universities: { id: string; name: string; notes?: string }[]
): SearchItem[] {
  return universities
    .filter((university) => university.id && university.name)
    .map((university) => ({
      id: `university:${university.id}`,
      kind: 'university' as const,
      title: university.name,
      subtitle: 'جامعة / خط',
      section: 'universities',
      keywords: university.notes ? [university.notes] : [],
    }));
}
