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
import * as XLSX from 'xlsx';
import { sanitizeSpreadsheetRecords } from '../utils/fileGuards';

const STORAGE_KEY_TRIPS = 'marsilia_trip_bookings';
const STORAGE_KEY_EXTERNAL_FLEET = 'marsilia_trip_external_fleet';

// In-memory cache
let inMemoryTrips: TripBooking[] | null = null;
let inMemoryExternalFleet: ExternalTripFleet[] | null = null;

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
function getLocalTrips(): TripBooking[] {
  if (inMemoryTrips !== null) return [...inMemoryTrips];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRIPS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryTrips = parsed;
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
        inMemoryExternalFleet = parsed;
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
        clientPhone: row.client_phone || '',
        vehiclesCount: Number(row.vehicles_count) || 1,
        assignedVehicles: Array.isArray(row.assigned_vehicles) ? row.assigned_vehicles : [],
        vehicleRate: Number(row.vehicle_rate) || 0,
        totalAmount: Number(row.total_amount) || 0,
        depositAmount: Number(row.deposit_amount) || 0,
        depositReceiver: row.deposit_receiver || '',
        remainingAmount: Number(row.remaining_amount) || 0,
        status: row.status || 'confirmed',
        notes: row.notes || '',
        clientSettlementStatus: row.client_settlement_status || 'not_received',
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
    remainingAmount: Math.max(0, (booking.totalAmount || 0) - (booking.depositAmount || 0)),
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
        client_phone: updatedBooking.clientPhone || '',
        vehicles_count: updatedBooking.vehiclesCount,
        assigned_vehicles: updatedBooking.assignedVehicles || [],
        vehicle_rate: updatedBooking.vehicleRate,
        total_amount: updatedBooking.totalAmount,
        deposit_amount: updatedBooking.depositAmount,
        deposit_receiver: updatedBooking.depositReceiver || '',
        remaining_amount: updatedBooking.remainingAmount,
        status: updatedBooking.status,
        notes: updatedBooking.notes || '',
        client_settlement_status: updatedBooking.clientSettlementStatus || 'not_received',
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
        driverPhone: r.driver_phone || '',
        vehicleName: r.vehicle_name,
        plateNumber: r.plate_number || '',
        notes: r.notes || '',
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
        driver_phone: fleetItem.driverPhone || '',
        vehicle_name: fleetItem.vehicleName,
        plate_number: fleetItem.plateNumber || '',
        notes: fleetItem.notes || '',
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
  const clientBookings = allBookings
    .filter((b) => b.clientName.trim().toLowerCase() === clientName.trim().toLowerCase())
    .sort((a, b) => a.tripStartDate.localeCompare(b.tripStartDate));

  const items: ClientStatementSummary['items'] = [];
  let totalOperation = 0;
  let totalDriverAdvance = 0;
  let totalReceived = 0;

  clientBookings.forEach((b) => {
    // If the booking has assigned vehicles with distinct advances:
    if (b.assignedVehicles && b.assignedVehicles.length > 0) {
      b.assignedVehicles.forEach((veh, vIdx) => {
        const opAmount = veh.vehicleRate || (b.vehiclesCount > 0 ? b.totalAmount / b.vehiclesCount : b.vehicleRate || 0);
        const drvAdv = veh.driverAdvance || 0;
        const remOp = Math.max(0, opAmount - drvAdv);

        totalOperation += opAmount;
        totalDriverAdvance += drvAdv;

        // If client settlement status is received, add to totalReceived
        if (b.clientSettlementStatus === 'received') {
          totalReceived += remOp;
        }

        items.push({
          index: items.length + 1,
          bookingId: b.id,
          date: b.tripStartDate,
          dayName: b.dayName,
          vehicleName: veh.vehicleName || `عربية ${vIdx + 1}`,
          driverName: veh.driverName || '',
          route: b.route,
          operationAmount: opAmount,
          driverAdvance: drvAdv,
          remainingOperation: remOp,
          status: b.clientSettlementStatus || 'not_received',
          notes: b.notes || '',
        });
      });
    } else {
      // Single row fallback
      const opAmount = b.totalAmount;
      const drvAdv = 0;
      const remOp = opAmount;

      totalOperation += opAmount;
      if (b.clientSettlementStatus === 'received') {
        totalReceived += remOp;
      }

      items.push({
        index: items.length + 1,
        bookingId: b.id,
        date: b.tripStartDate,
        dayName: b.dayName,
        vehicleName: 'غير محدد',
        driverName: '',
        route: b.route,
        operationAmount: opAmount,
        driverAdvance: drvAdv,
        remainingOperation: remOp,
        status: b.clientSettlementStatus || 'not_received',
        notes: b.notes || '',
      });
    }
  });

  // Calculate Net Remaining Balance: التشغيلة كلها - عهدة السواق - المستلم منه = المتبقي لينا عنده
  const netRemainingBalance = Math.max(0, totalOperation - totalDriverAdvance - totalReceived);

  return {
    clientName,
    totalTripsCount: clientBookings.length,
    totalOperationAmount: totalOperation,
    totalDriverAdvance,
    totalReceived,
    netRemainingBalance,
    items,
  };
}

// --- EXCEL EXPORT ---

export function exportTripBookingsToExcel(bookings: TripBooking[], filename = 'حجوزات_رحلات_مارسيليا.xlsx') {
  const rows: any[] = [];

  bookings.forEach((b) => {
    // Generate assigned vehicles description
    const assignedStr = b.assignedVehicles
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
      'تشغيلة العربية': b.vehicleRate,
      'إجمالي التشغيلة': b.totalAmount,
      'العربون': b.depositAmount,
      'المستلم / طريقة العربون': b.depositReceiver,
      'المتبقي': b.remainingAmount,
      'الحالة': b.status === 'confirmed' ? 'مؤكد' : b.status === 'pending_deposit' ? 'ناقص' : b.status === 'completed' ? 'منتهي' : 'ملغي',
      'ملاحظات': b.notes,
    });
  });

  const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRecords(rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'حجوزات الرحلات');
  XLSX.writeFile(wb, filename);
}

// --- SUPABASE SQL MIGRATION STRING (NON-DESTRUCTIVE) ---
export const SUPABASE_TRIP_BOOKINGS_SQL = `-- ==============================================================================
-- سكيما قسم حجز الرحلات الخاصة والسياحة (Trip Bookings Schema)
-- استعلام مخصص وآمن تماماً للإضافة إلى قاعدة بيانات Supabase الحالية
-- لا يؤثر إطلاقاً على أي جداول أو بيانات موجودة مسبقاً (CREATE TABLE IF NOT EXISTS)
-- ==============================================================================

-- 1. جدول حجوزات الرحلات (trip_bookings)
create table if not exists trip_bookings (
  id text primary key default gen_random_uuid()::text,
  trip_start_date date not null,
  trip_end_date date not null,
  day_name text default '',
  route text not null,
  client_name text default '',
  client_phone text default '',
  vehicles_count integer default 1,
  assigned_vehicles jsonb default '[]'::jsonb,
  vehicle_rate numeric default 0,
  total_amount numeric default 0,
  deposit_amount numeric default 0,
  deposit_receiver text default '',
  remaining_amount numeric default 0,
  status text default 'confirmed',
  notes text default '',
  client_settlement_status text default 'not_received',
  created_at timestamp with time zone default timezone('utc'::text, now()),
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- 2. جدول أسطول وسائقي الرحلات الخارجيين (trip_external_fleet)
create table if not exists trip_external_fleet (
  id text primary key default gen_random_uuid()::text,
  driver_name text not null,
  driver_phone text default '',
  vehicle_name text not null,
  plate_number text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- تفعيل سياسات الأمان RLS المفتوحة للتطبيق (Full Access Policies)
alter table if exists trip_bookings enable row level security;
alter table if exists trip_external_fleet enable row level security;

create policy if not exists "Allow all on trip_bookings" on trip_bookings
  for all using (true) with check (true);

create policy if not exists "Allow all on trip_external_fleet" on trip_external_fleet
  for all using (true) with check (true);

-- فهارس تحسين سرعة البحث
create index if not exists idx_trip_bookings_dates on trip_bookings(trip_start_date, trip_end_date);
create index if not exists idx_trip_bookings_client on trip_bookings(client_name);
`;
