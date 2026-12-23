import type { OilChange, Vehicle } from '../types';

export type OilStatus = 'unset' | 'ok' | 'soon' | 'overdue';

export interface OilState {
  vehicle: Vehicle;
  intervalKm: number;
  lastChange: OilChange | null;
  currentOdometerKm: number | null;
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
      Number(b.odometer_km || 0) - Number(a.odometer_km || 0)
    );
  const lastChange = mine[0] || null;
  const currentOdometerKm =
    vehicle.current_odometer_km === null || vehicle.current_odometer_km === undefined
      ? null
      : Number(vehicle.current_odometer_km);
  if (!lastChange || (currentOdometerKm === null && routeKm <= 0)) {
    return { vehicle, intervalKm, lastChange, currentOdometerKm, drivenKm: null, remainingKm: null, status: 'unset' };
  }
  const manualDriven =
    currentOdometerKm !== null && Number.isFinite(currentOdometerKm)
      ? currentOdometerKm - Number(lastChange.odometer_km || 0)
      : 0;
  // Route km from operations and the hand-entered odometer both estimate
  // the same driving; take the larger so a change is never missed.
  const drivenKm = Math.max(manualDriven, routeKm);
  const remainingKm = intervalKm - drivenKm;
  const status: OilStatus = remainingKm <= 0 ? 'overdue' : remainingKm <= OIL_SOON_KM ? 'soon' : 'ok';
  return { vehicle, intervalKm, lastChange, currentOdometerKm, drivenKm, remainingKm, status };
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
export const OIL_DESTINATIONS = ['حورس', 'الدلتا', 'المنصورة الجديدة', 'المنصورة الأهلية', 'اسكندرية', 'القاهرة'] as const;

/** Round-trip road km, measured 2026-12-23 (one-way x2, rounded).
 *  Editable in the oil section; stored rows override these defaults. */
export const DEFAULT_OIL_ROUTE_DISTANCES: OilRouteDistance[] = [
  { id: 'ميت غمر|حورس', origin: 'ميت غمر', destination: 'حورس', round_trip_km: 230 },
  { id: 'ميت غمر|الدلتا', origin: 'ميت غمر', destination: 'الدلتا', round_trip_km: 207 },
  { id: 'ميت غمر|المنصورة الجديدة', origin: 'ميت غمر', destination: 'المنصورة الجديدة', round_trip_km: 211 },
  { id: 'ميت غمر|المنصورة الأهلية', origin: 'ميت غمر', destination: 'المنصورة الأهلية', round_trip_km: 211 },
  { id: 'ميت العامل|حورس', origin: 'ميت العامل', destination: 'حورس', round_trip_km: 180 },
  { id: 'ميت العامل|الدلتا', origin: 'ميت العامل', destination: 'الدلتا', round_trip_km: 157 },
  { id: 'ميت العامل|المنصورة الجديدة', origin: 'ميت العامل', destination: 'المنصورة الجديدة', round_trip_km: 161 },
  { id: 'ميت العامل|المنصورة الأهلية', origin: 'ميت العامل', destination: 'المنصورة الأهلية', round_trip_km: 161 },
  // Ahmed, 2026-12-23: +20 km allowance on these two trips only.
  { id: 'المنصورة|اسكندرية', origin: 'المنصورة', destination: 'اسكندرية', round_trip_km: 491 },
  { id: 'المنصورة|القاهرة', origin: 'المنصورة', destination: 'القاهرة', round_trip_km: 292 },
];

export function mergeOilRouteDistances(stored: OilRouteDistance[]): OilRouteDistance[] {
  const byId = new Map(stored.map((r) => [r.id, r]));
  return DEFAULT_OIL_ROUTE_DISTANCES.map((d) => {
    const s = byId.get(d.id);
    return s && Number(s.round_trip_km) > 0 ? { ...d, round_trip_km: Number(s.round_trip_km) } : d;
  });
}

function normalizeArabic(text: string): string {
  return (text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

/** Round-trip km for an operation description like «ميت العامل - حورس»
 *  or just «حورس» (origin defaults to ميت غمر). Null when the destination
 *  is not one of the four universities (e.g. plain «الجامعة»). */
export function routeKmForDescription(
  description: string,
  distances: OilRouteDistance[],
  vehicleOrigin?: string | null
): number | null {
  const text = normalizeArabic(description);
  if (!text) return null;
  let destination: string | null = null;
  if (text.includes('اسكندريه')) destination = 'اسكندرية';
  else if (text.includes('القاهره') || text.includes('قاهره')) destination = 'القاهرة';
  else if (text.includes('حورس')) destination = 'حورس';
  else if (text.includes('الدلتا') || text.includes('دلتا')) destination = 'الدلتا';
  else if (text.includes('المنصوره الجديده') || text.includes('منصوره جديده')) destination = 'المنصورة الجديدة';
  else if (text.includes('الاهليه') || text.includes('اهليه')) destination = 'المنصورة الأهلية';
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
  return row ? Number(row.round_trip_km) : null;
}

export interface RouteKmResult {
  km: number;
  countedOps: number;
  uncountedOps: number;
}

/** Km driven since the last oil change, from the vehicle's operations. */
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
