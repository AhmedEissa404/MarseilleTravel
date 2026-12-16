import {
  TripBooking,
  ExternalTripFleet,
  ClientStatementSummary,
  TripVehicleAssignment,
} from '../types/tripBooking';
import { Driver, Vehicle } from '../types';
import {
  getSupabase,
  isSupabaseConfigured,
  isTableMissing,
  markTableMissing,
  isTableMissingError,
  safeSupabaseInsert,
  safeSupabaseUpdate,
  safeSupabaseDelete,
  runPagedQuery,
} from './supabase';
import { sanitizeSpreadsheetRecords } from '../utils/fileGuards';

const STORAGE_KEY_TRIPS = 'marsilia_trip_bookings';
const STORAGE_KEY_EXTERNAL_FLEET = 'marsilia_trip_external_fleet';

// In-memory cache
let inMemoryTrips: TripBooking[] | null = null;
let inMemoryExternalFleet: ExternalTripFleet[] | null = null;

// Only the date and the destination are essential to book a trip.
// Everything else (client, vehicle, amounts, deposit, notes) is optional
// and can be filled in later from the booking edit screen.
export function validateTripBookingEssentials(input: {
  route?: string;
  tripStartDate?: string;
}): string | null {
  if (!input.tripStartDate) return 'يرجى تحديد تاريخ الرحلة';
  if (!input.route || !input.route.trim()) return 'يرجى كتابة خط السير أو وجهة الرحلة';
  return null;
}

// Remaining is always derived from total and deposit; a stored
// remainingAmount can be stale after either amount was edited elsewhere.
export function tripRemainingAmount(booking: {
  totalAmount?: number;
  depositAmount?: number;
}): number {
  return Math.max(0, (Number(booking.totalAmount) || 0) - (Number(booking.depositAmount) || 0));
}

// A vehicle with no primary driver stays driverless until the user picks
// one explicitly; never fall back to the first driver in the list.
export function resolvePrimaryTripDriver(
  vehicle: Pick<Vehicle, 'driver_id'>,
  drivers: Driver[]
): Driver | undefined {
  if (!vehicle.driver_id) return undefined;
  return drivers.find((d) => d.id === vehicle.driver_id);
}

// Day of week in Arabic
export function getArabicDayName(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return days[d.getDay()] || '';
    }
  } catch {
    // fallback
  }
  return '';
}

// Format date for display DD/MM/YYYY
export function formatDateDMY(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

// Convert DD/MM/YYYY to YYYY-MM-DD
export function parseDMYToISO(dmyStr: string): string {
  if (!dmyStr) return '';
  const parts = dmyStr.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return dmyStr;
}

// Check if a given date falls between trip start and return date (inclusive)
export function isDateWithinTrip(targetDate: string, startDate: string, endDate: string): boolean {
  if (!targetDate || !startDate) return false;
  const effectiveEnd = endDate || startDate;
  return targetDate >= startDate && targetDate <= effectiveEnd;
}

// Generate range of dates
export function generateDateRange(startDateStr: string, count: number): string[] {
  const dates: string[] = [];
  const [y, m, d] = startDateStr.split('-').map(Number);
  const current = new Date(y, m - 1, d);
  for (let i = 0; i < count; i++) {
    const yStr = current.getFullYear();
    const mStr = String(current.getMonth() + 1).padStart(2, '0');
    const dStr = String(current.getDate()).padStart(2, '0');
    dates.push(`${yStr}-${mStr}-${dStr}`);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

// --- LOCAL STORAGE HELPERS ---
function stripRemovedTripFields(t: any): TripBooking {
  return {
    id: t.id,
    tripStartDate: t.tripStartDate,
    tripEndDate: t.tripEndDate || t.tripStartDate,
    dayName: t.dayName || getArabicDayName(t.tripStartDate),
    route: t.route || '',
    clientName: t.clientName || '',
    vehiclesCount: Number(t.vehiclesCount) || 1,
    assignedVehicles: Array.isArray(t.assignedVehicles)
      ? t.assignedVehicles.map((v: any) => ({
          vehicleId: v.vehicleId || '',
          vehicleName: v.vehicleName || '',
          driverId: v.driverId || '',
          driverName: v.driverName || '',
          isExternal: Boolean(v.isExternal),
        }))
      : [],
    totalAmount: Number(t.totalAmount) || 0,
    depositAmount: Number(t.depositAmount) || 0,
    remainingAmount: tripRemainingAmount(t),
    status: t.status || 'confirmed',
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function getLocalTrips(): TripBooking[] {
  if (inMemoryTrips !== null) return [...inMemoryTrips];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRIPS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryTrips = parsed.map(stripRemovedTripFields);
        return [...parsed];
      }
    }
  } catch (err) {
    console.warn('Error reading trip bookings from storage:', err);
  }
  inMemoryTrips = [];
  return [];
}

function saveLocalTrips(trips: TripBooking[]): void {
  inMemoryTrips = [...trips];
  try {
    localStorage.setItem(STORAGE_KEY_TRIPS, JSON.stringify(trips));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-trips-changed'));
    }
  } catch (err) {
    console.warn('Error saving trip bookings to storage:', err);
  }
}

function getLocalExternalFleet(): ExternalTripFleet[] {
  if (inMemoryExternalFleet !== null) return [...inMemoryExternalFleet];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXTERNAL_FLEET);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryExternalFleet = parsed.map((f: any) => ({ id: f.id, driverName: f.driverName || '', vehicleName: f.vehicleName || '', createdAt: f.createdAt }));
        return [...parsed];
      }
    }
  } catch (err) {
    console.warn('Error reading external trip fleet from storage:', err);
  }
  inMemoryExternalFleet = [];
  return [];
}

function saveLocalExternalFleet(fleet: ExternalTripFleet[]): void {
  inMemoryExternalFleet = [...fleet];
  try {
    localStorage.setItem(STORAGE_KEY_EXTERNAL_FLEET, JSON.stringify(fleet));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-trip-fleet-changed'));
    }
  } catch (err) {
    console.warn('Error saving external trip fleet to storage:', err);
  }
}

// --- DATABASE OPERATIONS ---

export async function getTripBookings(): Promise<TripBooking[]> {
  const local = getLocalTrips();
  const client = getSupabase();

  if (!isSupabaseConfigured() || !client || isTableMissing('trip_bookings')) {
    return local;
  }

  try {
    const { data, error } = await runPagedQuery(
      client.from('trip_bookings').select('*').order('trip_start_date', { ascending: false })
    );

    if (error) {
      if (isTableMissingError(error)) {
        markTableMissing('trip_bookings');
      }
      return local;
    }

    if (Array.isArray(data)) {
      const mapped: TripBooking[] = data.map((row: any) => ({
        id: row.id,
        tripStartDate: row.trip_start_date,
        tripEndDate: row.trip_end_date || row.trip_start_date,
        dayName: row.day_name || getArabicDayName(row.trip_start_date),
        route: row.route,
        clientName: row.client_name || '',
        vehiclesCount: Number(row.vehicles_count) || 1,
        assignedVehicles: Array.isArray(row.assigned_vehicles) ? row.assigned_vehicles.map((v: any) => ({ vehicleId: v.vehicleId || '', vehicleName: v.vehicleName || '', driverId: v.driverId || '', driverName: v.driverName || '', isExternal: Boolean(v.isExternal) })) : [],
        totalAmount: Number(row.total_amount) || 0,
        depositAmount: Number(row.deposit_amount) || 0,
        remainingAmount: tripRemainingAmount({ totalAmount: Number(row.total_amount) || 0, depositAmount: Number(row.deposit_amount) || 0 }),
        status: row.status || 'confirmed',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      // Merge with local if any exist
      saveLocalTrips(mapped);
      return mapped;
    }
  } catch (e) {
    console.warn('Failed to fetch trip bookings from remote, using local:', e);
  }

  return local;
}

export async function saveTripBooking(booking: TripBooking): Promise<TripBooking> {
  const trips = getLocalTrips();
  const existingIndex = trips.findIndex((t) => t.id === booking.id);
  const updatedBooking: TripBooking = {
    ...booking,
    dayName: booking.dayName || getArabicDayName(booking.tripStartDate),
    remainingAmount: tripRemainingAmount(booking),
    updatedAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    trips[existingIndex] = updatedBooking;
  } else {
    trips.unshift(updatedBooking);
  }
  saveLocalTrips(trips);

  // Sync to Supabase
  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isTableMissing('trip_bookings')) {
    try {
      const payload = {
        id: updatedBooking.id,
        trip_start_date: updatedBooking.tripStartDate,
        trip_end_date: updatedBooking.tripEndDate,
        day_name: updatedBooking.dayName,
        route: updatedBooking.route,
        client_name: updatedBooking.clientName,
        client_phone: '',
        vehicles_count: updatedBooking.vehiclesCount,
        assigned_vehicles: updatedBooking.assignedVehicles || [],
        vehicle_rate: 0,
        total_amount: updatedBooking.totalAmount,
        deposit_amount: updatedBooking.depositAmount,
        deposit_receiver: '',
        remaining_amount: updatedBooking.remainingAmount,
        status: updatedBooking.status,
        notes: '',
        client_settlement_status: 'not_received',
        updated_at: updatedBooking.updatedAt,
      };

      if (existingIndex >= 0) {
        await safeSupabaseUpdate('trip_bookings', updatedBooking.id, payload);
      } else {
        await safeSupabaseInsert('trip_bookings', payload);
      }
    } catch (e) {
      console.warn('Error syncing trip booking to Supabase:', e);
    }
  }

  return updatedBooking;
}

export async function deleteTripBooking(id: string): Promise<boolean> {
  const trips = getLocalTrips().filter((t) => t.id !== id);
  saveLocalTrips(trips);

  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isTableMissing('trip_bookings')) {
    try {
      await safeSupabaseDelete('trip_bookings', id);
    } catch (e) {
      console.warn('Error deleting trip booking from Supabase:', e);
    }
  }
  return true;
}

// --- EXTERNAL FLEET OPERATIONS ---

export async function getExternalTripFleet(): Promise<ExternalTripFleet[]> {
  const local = getLocalExternalFleet();
  const client = getSupabase();

  if (!isSupabaseConfigured() || !client || isTableMissing('trip_external_fleet')) {
    return local;
  }

  try {
    const { data, error } = await runPagedQuery(
      client.from('trip_external_fleet').select('*').order('created_at', { ascending: false })
    );

    if (error) {
      if (isTableMissingError(error)) {
        markTableMissing('trip_external_fleet');
      }
      return local;
    }

    if (Array.isArray(data)) {
      const mapped: ExternalTripFleet[] = data.map((r: any) => ({
        id: r.id,
        driverName: r.driver_name,
        vehicleName: r.vehicle_name,
        createdAt: r.created_at,
      }));
      saveLocalExternalFleet(mapped);
      return mapped;
    }
  } catch (e) {
    console.warn('Error loading external fleet from Supabase:', e);
  }
  return local;
}

export async function saveExternalTripFleet(fleetItem: ExternalTripFleet): Promise<ExternalTripFleet> {
  const fleet = getLocalExternalFleet();
  const existingIdx = fleet.findIndex((f) => f.id === fleetItem.id);

  if (existingIdx >= 0) {
    fleet[existingIdx] = fleetItem;
  } else {
    fleet.unshift(fleetItem);
  }
  saveLocalExternalFleet(fleet);

  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isTableMissing('trip_external_fleet')) {
    try {
      const payload = {
        id: fleetItem.id,
        driver_name: fleetItem.driverName,
        driver_phone: '',
        vehicle_name: fleetItem.vehicleName,
        plate_number: '',
        notes: '',
      };
      if (existingIdx >= 0) {
        await safeSupabaseUpdate('trip_external_fleet', fleetItem.id, payload);
      } else {
        await safeSupabaseInsert('trip_external_fleet', payload);
      }
    } catch (e) {
      console.warn('Error saving external fleet item to Supabase:', e);
    }
  }

  return fleetItem;
}

export async function deleteExternalTripFleet(id: string): Promise<boolean> {
  const fleet = getLocalExternalFleet().filter((f) => f.id !== id);
  saveLocalExternalFleet(fleet);

  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isTableMissing('trip_external_fleet')) {
    try {
      await safeSupabaseDelete('trip_external_fleet', id);
    } catch (e) {
      console.warn('Error deleting external fleet item from Supabase:', e);
    }
  }
  return true;
}

// --- CLIENT STATEMENT AGGREGATION ---

export function computeClientStatement(
  clientName: string,
  allBookings: TripBooking[]
): ClientStatementSummary {
  // Cancelled bookings are not owed and never enter the statement.
  const clientBookings = allBookings
    .filter(
      (b) =>
        b.status !== 'cancelled' &&
        b.clientName.trim().toLowerCase() === clientName.trim().toLowerCase()
    )
    .sort((a, b) => a.tripStartDate.localeCompare(b.tripStartDate));

  const items: ClientStatementSummary['items'] = [];
  let totalOperation = 0;
  let totalDeposit = 0;

  clientBookings.forEach((b) => {
    totalOperation += b.totalAmount || 0;
    totalDeposit += b.depositAmount || 0;
    // Split by the booked vehicle count, not by how many vehicles happen
    // to be assigned yet; unassigned slots still carry their share.
    const assigned = b.assignedVehicles || [];
    const count = Math.max(1, Math.floor(Number(b.vehiclesCount) || 0) || assigned.length || 1);
    const perVehicle = (b.totalAmount || 0) / count;
    for (let vIdx = 0; vIdx < count; vIdx++) {
      const veh = assigned[vIdx];
      items.push({
        index: items.length + 1,
        bookingId: b.id,
        date: b.tripStartDate,
        dayName: b.dayName,
        vehicleName: veh?.vehicleName || `عربية ${vIdx + 1}`,
        driverName: veh?.driverName || '',
        route: b.route,
        operationAmount: perVehicle,
      });
    }
  });

  return {
    clientName,
    totalTripsCount: clientBookings.length,
    totalOperationAmount: totalOperation,
    totalDepositAmount: totalDeposit,
    netRemainingBalance: tripRemainingAmount({
      totalAmount: totalOperation,
      depositAmount: totalDeposit,
    }),
    items,
  };
}

// --- EXCEL EXPORT ---

export async function exportTripBookingsToExcel(bookings: TripBooking[], filename = 'حجوزات_رحلات_مارسيليا.xlsx'): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const rows: any[] = [];

  bookings.forEach((b) => {
    // Generate assigned vehicles description
    const assignedStr = b.assignedVehicles
      .filter((v) => v.vehicleName || v.driverName)
      .map((v, i) => `عربية ${i + 1}: ${v.vehicleName} - ${v.driverName}`)
      .join(' | ');

    rows.push({
      'تاريخ الرحلة': formatDateDMY(b.tripStartDate),
      'تاريخ الرجوع': formatDateDMY(b.tripEndDate),
      'اليوم': b.dayName,
      'خط السير / الوجهة': b.route,
      'العميل / الوسيط': b.clientName,
      'عدد العربيات': b.vehiclesCount,
      'السيارات والسائقين': assignedStr,
      'إجمالي التشغيلة': b.totalAmount,
      'العربون': b.depositAmount,
      'المتبقي': tripRemainingAmount(b),
      'الحالة': b.status === 'confirmed' ? 'مؤكد' : b.status === 'pending_deposit' ? 'ناقص' : b.status === 'completed' ? 'منتهي' : 'ملغي',
    });
  });

  const ws = utils.json_to_sheet(sanitizeSpreadsheetRecords(rows));
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, 'حجوزات الرحلات');
  writeFile(wb, filename);
}
