import { sectionLabel } from '../services/accessControl';

/**
 * The twelve original home cards, in the order of a working day. Supervisor
 * scan is not a card: it is the barcode icon in the top navbar.
 * trips and money first, registries last. This is the single list both the
 * admin home and the employee home draw from, and the names come from
 * sectionLabel so a card can never drift from the sidebar/access labels or
 * lose its name again.
 */
export const HOME_QUICK_LINK_IDS = [
  'universities',
  'trip_booking',
  'student_dispatch',
  'external_weekly',
  'driver_expenses',
  'weekly_settlements',
  'wallet',
  'fuel_station',
  'hotels',
  'reports',
  'maintenance',
  'drivers',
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
  return HOME_QUICK_LINK_IDS.filter((id) => can(id)).map((id) => ({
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
  return (HOME_QUICK_LINK_IDS as readonly string[]).includes(id) && can(id);
}
