import { sectionLabel } from '../services/accessControl';

/**
 * Home cards. حجز الرحلات والصيانة والحسابات الأسبوعية ومصاريف السائقين
 * وحساب البنزينة والسائقين والسيارات are internal tabs inside تشغيل مارسيليا, not cards; the
 * تشغيل مارسيليا card shows when the account may open any of its tabs.
 * Supervisor scan is not a card: it is the barcode icon in the top navbar.
 */
export const OPERATIONS_TAB_IDS = [
  'universities',
  'trip_booking',
  'maintenance',
  'weekly_settlements',
  'driver_expenses',
  'fuel_station',
  'drivers',
] as const;
export const HOME_QUICK_LINK_IDS = [
  'universities',
  'student_dispatch',
  'external_weekly',
  'wallet',
  'hotels',
  'reports',
] as const;

export type HomeQuickLinkId = (typeof HOME_QUICK_LINK_IDS)[number];

export interface HomeQuickLink {
  id: HomeQuickLinkId;
  title: string;
}

type CanOpen = (section: string) => boolean;

/**
 * A quick link is drawn only for an account whose email was granted that
 * section. `can` already encodes the role rules: admins see every granted
 * screen, اشتراكات الجامعة stays the owner's alone, and staff see only the
 * sections on their account row.
 */
export function homeQuickLinksForAccess(can: CanOpen): HomeQuickLink[] {
  return HOME_QUICK_LINK_IDS.filter((id) =>
    id === 'universities'
      ? OPERATIONS_TAB_IDS.some((tab) => can(tab))
      : can(id)
  ).map((id) => ({
    id,
    title: sectionLabel(id),
  }));
}

/**
 * The click is guarded too, not just the drawing: if permissions changed
 * while the home page was open, a stale card still cannot open a section
 * the signed-in email is not granted.
 */
export function canOpenHomeQuickLink(can: CanOpen, id: string): boolean {
  if (!(HOME_QUICK_LINK_IDS as readonly string[]).includes(id)) return false;
  return id === 'universities'
    ? OPERATIONS_TAB_IDS.some((tab) => can(tab))
    : can(id);
}
