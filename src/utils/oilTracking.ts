import type { OilChange, Vehicle } from '../types';

export type OilStatus = 'unset' | 'ok' | 'soon' | 'overdue';

export interface OilState {
  vehicle: Vehicle;
  intervalKm: number;
  lastChange: OilChange | null;
  drivenKm: number | null;
  remainingKm: number | null;
  status: OilStatus;
}

/** Ahmed, 2026-12-23: the three الجيوشي vehicles and MCV change every
 *  2,000 km, every other vehicle every 5,000 km. */
export function defaultOilIntervalKm(vehicleName: string): number {
  const name = (vehicleName || '').trim();
  if (name.includes('الجيوشي') || /mcv/i.test(name)) return 2000;
  return 5000;
}

/** «قريب» starts 500 km before the interval ends. */
export const OIL_SOON_KM = 500;

export function oilStateFor(vehicle: Vehicle, changes: OilChange[], routeKm = 0): OilState {
  const intervalKm =
    Number(vehicle.oil_interval_km) > 0
      ? Number(vehicle.oil_interval_km)
      : defaultOilIntervalKm(vehicle.name);
  const mine = changes
    .filter((c) => c.vehicle_id === vehicle.id)
    .sort((a, b) =>
      (b.date || '').localeCompare(a.date || '') ||
      (b.created_at || '').localeCompare(a.created_at || '')
    );
  const lastChange = mine[0] || null;
  if (!lastChange) {
    return { vehicle, intervalKm, lastChange, drivenKm: null, remainingKm: null, status: 'unset' };
  }
  // Ahmed, 2026-12-23: no odometer reading. The count is only the trips
  // after the recorded change date, each trip at its route distance,
  // starting again from zero until the vehicle's limit.
  const drivenKm = Math.max(0, Number(routeKm) || 0);
  const remainingKm = intervalKm - drivenKm;
  const status: OilStatus = remainingKm <= 0 ? 'overdue' : remainingKm <= OIL_SOON_KM ? 'soon' : 'ok';
  return { vehicle, intervalKm, lastChange, drivenKm, remainingKm, status };
}

const STATUS_ORDER: Record<OilStatus, number> = { overdue: 0, soon: 1, ok: 2, unset: 3 };

export function oilStatesSorted(
  vehicles: Vehicle[],
  changes: OilChange[],
  routeKmByVehicle: Map<string, number> = new Map()
): OilState[] {
  return vehicles
    .map((v) => oilStateFor(v, changes, routeKmByVehicle.get(v.id) || 0))
    .sort((a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.remainingKm ?? Number.MAX_SAFE_INTEGER) - (b.remainingKm ?? Number.MAX_SAFE_INTEGER) ||
      a.vehicle.name.localeCompare(b.vehicle.name, 'ar')
    );
}

export function oilDueCount(
  vehicles: Vehicle[],
  changes: OilChange[],
  routeKmByVehicle: Map<string, number> = new Map()
): number {
  return oilStatesSorted(vehicles, changes, routeKmByVehicle).filter(
    (s) => s.status === 'overdue' || s.status === 'soon'
  ).length;
}

export interface OilRouteDistance {
  id: string;
  origin: string;
  destination: string;
  round_trip_km: number;
  created_at?: string;
}

export const OIL_ORIGINS = ['ميت غمر', 'ميت العامل'] as const;
export const OIL_DESTINATIONS = ['الجامعات', 'اسكندرية', 'القاهرة'] as const;

/** Round-trip km fields. Ahmed, 2026-12-23: every distance field starts
 *  empty and he enters the numbers himself -- ميت غمر, ميت العامل,
 *  اسكندرية and القاهرة alike, no preset values. A university trip counts
 *  its origin line's entered average, not a per-university distance,
 *  because which university the vehicle went to is not fixed. Zero here
 *  means not entered yet; only stored rows carry a distance. */
export const OIL_ROUTE_DISTANCE_FIELDS: OilRouteDistance[] = [
  { id: 'ميت غمر|الجامعات', origin: 'ميت غمر', destination: 'الجامعات', round_trip_km: 0 },
  { id: 'ميت العامل|الجامعات', origin: 'ميت العامل', destination: 'الجامعات', round_trip_km: 0 },
  { id: 'المنصورة|اسكندرية', origin: 'المنصورة', destination: 'اسكندرية', round_trip_km: 0 },
  { id: 'المنصورة|القاهرة', origin: 'المنصورة', destination: 'القاهرة', round_trip_km: 0 },
];

export function mergeOilRouteDistances(stored: OilRouteDistance[]): OilRouteDistance[] {
  const byId = new Map(stored.map((r) => [r.id, r]));
  const fields = OIL_ROUTE_DISTANCE_FIELDS.map((d) => {
    const s = byId.get(d.id);
    return s && Number(s.round_trip_km) > 0 ? { ...d, round_trip_km: Number(s.round_trip_km) } : d;
  });
  // Ahmed, 2026-12-23: he can add a field for a different trip a vehicle
  // may take; stored custom routes stay after the four empty fields.
  const fieldIds = new Set(OIL_ROUTE_DISTANCE_FIELDS.map((d) => d.id));
  const custom = stored.filter(
    (r) => !fieldIds.has(r.id) && r.origin?.trim() && r.destination?.trim() && Number(r.round_trip_km) > 0
  );
  return [...fields, ...custom];
}

export function isCustomOilRoute(row: OilRouteDistance): boolean {
  return !OIL_ROUTE_DISTANCE_FIELDS.some((d) => d.id === row.id);
}

function normalizeArabic(text: string): string {
  return (text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

/** Round-trip km for an operation description. Any university trip --
 *  «الجامعة» alone or a named university -- counts the origin line's
 *  average; اسكندرية and القاهرة keep their own distances. Null when the
 *  description names none of those. */
export function routeKmForDescription(
  description: string,
  distances: OilRouteDistance[],
  vehicleOrigin?: string | null
): number | null {
  const text = normalizeArabic(description);
  if (!text) return null;
  // A route Ahmed added himself: origin and destination both named in the
  // trip counts first, then a destination named on its own.
  const entered = distances.filter((d) => Number(d.round_trip_km) > 0 && d.destination?.trim());
  const byLongestDestination = [...entered].sort(
    (a, b) => normalizeArabic(b.destination).length - normalizeArabic(a.destination).length
  );
  const exact = byLongestDestination.find(
    (d) => isCustomOilRoute(d) &&
      text.includes(normalizeArabic(d.origin)) &&
      text.includes(normalizeArabic(d.destination))
  );
  if (exact) return Number(exact.round_trip_km);
  const customDestination = byLongestDestination.find(
    (d) => isCustomOilRoute(d) && text.includes(normalizeArabic(d.destination))
  );
  if (customDestination) return Number(customDestination.round_trip_km);
  let destination: string | null = null;
  if (text.includes('اسكندريه')) destination = 'اسكندرية';
  else if (text.includes('القاهره') || text.includes('قاهره')) destination = 'القاهرة';
  else if (
    text.includes('جامع') || text.includes('حورس') || text.includes('دلتا') ||
    text.includes('المنصوره الجديده') || text.includes('منصوره جديده') ||
    text.includes('اهليه')
  ) destination = 'الجامعات';
  if (!destination) return null;
  // The vehicle's own origin (set by Ahmed per vehicle) governs; an origin
  // written in the description is only a fallback.
  const origin =
    destination === 'اسكندرية' || destination === 'القاهرة'
      ? 'المنصورة'
      : vehicleOrigin === 'ميت العامل' || vehicleOrigin === 'ميت غمر'
      ? vehicleOrigin
      : text.includes('ميت العامل')
        ? 'ميت العامل'
        : 'ميت غمر';
  const row = distances.find((d) => d.origin === origin && d.destination === destination);
  // Not entered yet (empty field): the trip stays uncounted, never zero km.
  return row && Number(row.round_trip_km) > 0 ? Number(row.round_trip_km) : null;
}

export interface RouteKmResult {
  km: number;
  countedOps: number;
  uncountedOps: number;
}

/** Km driven since the last oil change, from the vehicle's operations.
 *  Trips on or before the change date belong to the previous period. */
export function routeKmSinceOilChange(
  vehicleId: string,
  lastChange: OilChange | null,
  operations: { vehicle_id: string; date: string; description: string }[],
  distances: OilRouteDistance[],
  vehicleOrigin?: string | null
): RouteKmResult {
  if (!lastChange) return { km: 0, countedOps: 0, uncountedOps: 0 };
  let km = 0;
  let countedOps = 0;
  let uncountedOps = 0;
  for (const op of operations) {
    if (op.vehicle_id !== vehicleId) continue;
    if ((op.date || '') <= (lastChange.date || '')) continue;
    const routeKm = routeKmForDescription(op.description, distances, vehicleOrigin);
    if (routeKm === null) uncountedOps += 1;
    else {
      km += routeKm;
      countedOps += 1;
    }
  }
  return { km, countedOps, uncountedOps };
}
