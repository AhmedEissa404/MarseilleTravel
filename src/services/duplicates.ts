import { normalizeArabicText } from '../utils/arabic';
import type { Vehicle, Operation } from '../types';

/** Plate written any way (spaces, dashes, Arabic letter forms) compares equal. */
export function plateKey(plate?: string | null): string {
  return normalizeArabicText(plate || '').replace(/[\s\-_.]/g, '');
}

/** The other vehicle that already has this plate, if any. */
export function findVehicleWithPlate(
  vehicles: Vehicle[],
  plate: string,
  excludeId?: string
): Vehicle | undefined {
  const key = plateKey(plate);
  if (!key) return undefined;
  return vehicles.find((v) => v.id !== excludeId && plateKey(v.plate_number) === key);
}

/**
 * A run that already looks the same: same day, driver, vehicle, line and amount.
 * Used to ask before saving, never to refuse (a second identical run in a day
 * can be real).
 */
export function findSameOperation(
  operations: Operation[],
  candidate: Pick<
    Operation,
    'date' | 'driver_id' | 'vehicle_id' | 'description' | 'operation_amount' | 'driver_amount'
  >,
  excludeId?: string
): Operation | undefined {
  const desc = normalizeArabicText(candidate.description || '');
  return operations.find(
    (o) =>
      o.id !== excludeId &&
      o.date === candidate.date &&
      o.driver_id === candidate.driver_id &&
      (o.vehicle_id || '') === (candidate.vehicle_id || '') &&
      normalizeArabicText(o.description || '') === desc &&
      Number(o.operation_amount || 0) === Number(candidate.operation_amount || 0) &&
      Number(o.driver_amount || 0) === Number(candidate.driver_amount || 0)
  );
}
