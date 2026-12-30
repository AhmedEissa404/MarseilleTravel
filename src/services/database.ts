import {
  supabase,
  getSupabase,
  isSupabaseConfigured,
  safeSupabaseInsert,
  safeSupabaseUpdate,
  safeSupabaseDelete,
  isTableMissing,
  markTableMissing,
  isTableMissingError,
  isNetworkOrFetchError,
  isSupabaseConnectionOffline,
  markSupabaseOffline,
  runPagedQuery,
  getQueuedWriteCount,
  enqueueWrite,
  getWriteQueueSnapshot,
} from './supabase';
import {
  University,
  Driver,
  Vehicle,
  Operation,
  DriverExpense,
  MaintenanceRecord,
  OilChange,
  WalletTransaction,
  DriverPayment,
  WeeklySettlementRecord,
  WeeklySettlementData,
  StudentSubscription,
  StudentSubscriptionInput,
  AcademicTerm,
  AcademicTermInput,
  StudentWithdrawal,
  StudentWithdrawalInput,
  UniversityExpense,
  UniversityExpenseInput,
  ExternalDebt,
  ExternalDebtInput,
  FormRegistration,
  FormRegistrationInput,
  UniversityExpenseItem,
  UniversityExpenseItemInput,
  PostChequeWithdrawal,
  PostChequeWithdrawalInput,
  HotelWorkRecord,
  HotelFuelRecord,
  HotelVehicleExpenseRecord,
  HotelDriverAdvance,
  FuelStationPayment,
  FuelStationOilEntry,
  FuelStationSettings,
} from '../types';
import { arabicUserError, logUserError } from './notify';
import { MAX_BACKUP_JSON_BYTES } from '../utils/fileGuards';
import { shouldAdoptRemoteFuelSettings } from '../utils/fuelSettingsSync';

/* =========================================================================
   WRITE OUTCOME
   A write that cannot reach the cloud is saved on the device and parked in the
   retry queue. It is not lost, but it is also not saved: the screen has to say
   which of the two happened instead of showing «تم» for both.
   ========================================================================= */

/** Take this before a write, and hand it to writeOutcome right after it. */
export function beginWrite(): number {
  return getQueuedWriteCount();
}

export type WriteOutcome = 'cloud' | 'queued';

/** Whether the write that just finished reached the cloud or was parked. */
export function writeOutcome(marker: number): WriteOutcome {
  return getQueuedWriteCount() > marker ? 'queued' : 'cloud';
}

export const QUEUED_SAVE_NOTICE =
  'اتحفظ على الجهاز — لسه ما وصلش للسحابة، هيتعاد لوحده أول ما النت يرجع';
export const QUEUED_DELETE_NOTICE =
  'اتشال من عندك — لسه ما اتشالش من السحابة، هيتمسح لوحده أول ما النت يرجع';

/** The line a screen shows after a save: the real success, or the queued truth. */
export function savedNotice(successText: string, outcome: WriteOutcome): string {
  return outcome === 'queued' ? QUEUED_SAVE_NOTICE : successText;
}

/** The line a screen shows after a delete. */
export function deletedNotice(successText: string, outcome: WriteOutcome): string {
  return outcome === 'queued' ? QUEUED_DELETE_NOTICE : successText;
}
import { normalizeArabicText } from '../utils/arabic';
import { filterBackupSettings } from './deviceData';
import { toNumber } from '../utils/numbers';
import { toLocalDateString } from '../utils/dates';
import { computeWalletLedger, isCreditWalletTx, getWalletBalance } from './walletLedger';
import {
  reconcileOperations,
  pendingOperationIds,
  pendingRowIds,
  reconcileCloudRows,
} from '../utils/operationSync';

// Storage keys for local fallback when Supabase keys are not provided
export const STORAGE_KEYS = {
  UNIVERSITIES: 'marsilia_universities',
  DRIVERS: 'marsilia_drivers',
  VEHICLES: 'marsilia_vehicles',
  OPERATIONS: 'marsilia_operations',
  DRIVER_EXPENSES: 'marsilia_driver_expenses',
  MAINTENANCE: 'marsilia_maintenance',
  OIL_CHANGES: 'marsilia_oil_changes',
  OIL_ROUTE_DISTANCES: 'marsilia_oil_route_distances',
  WALLET_TRANSACTIONS: 'marsilia_wallet_transactions',
  DRIVER_PAYMENTS: 'marsilia_driver_payments',
  WEEKLY_SETTLEMENTS: 'marsilia_weekly_settlements',
  SUBSCRIPTIONS: 'marsilia_student_subscriptions',
  HOTEL_WORK: 'marsilia_hotel_work',
  HOTEL_FUEL: 'marsilia_hotel_fuel',
  HOTEL_VEHICLE_EXPENSES: 'marsilia_hotel_vehicle_expenses',
  HOTEL_ADVANCES: 'marsilia_hotel_advances',
  HOTEL_DRIVERS: 'marsilia_hotel_drivers',
  FUEL_STATION_PAYMENTS: 'marsilia_fuel_station_payments',
  FUEL_STATION_OIL: 'marsilia_fuel_station_oil',
  FUEL_STATION_SETTINGS: 'marsilia_fuel_station_settings',
  DELETED_FUEL_PAYMENTS: 'marsilia_deleted_fuel_payment_ids',
  DELETED_FUEL_OIL: 'marsilia_deleted_fuel_oil_ids',
  DELETED_OPERATIONS: 'marsilia_deleted_operation_ids',
};

// In-memory cache to guarantee fast response
const memoryStore: Record<string, any[]> = {};

// Tombstones for deleted operations: a delete the cloud has not confirmed yet
// (offline or refused) must not let the row reappear on the next sync.
export function getDeletedOperationIds(): Set<string> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEYS.DELETED_OPERATIONS);
      if (raw) return new Set(JSON.parse(raw));
    }
  } catch {}
  return new Set();
}

function addDeletedOperationId(id: string): void {
  try {
    const ids = getDeletedOperationIds();
    ids.add(id);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.DELETED_OPERATIONS, JSON.stringify([...ids]));
    }
  } catch {}
}

export function removeDeletedOperationId(id: string): void {
  try {
    const ids = getDeletedOperationIds();
    if (!ids.delete(id)) return;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.DELETED_OPERATIONS, JSON.stringify([...ids]));
    }
  } catch {}
}


function getLocalRaw<T>(key: string): T[] | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch (err) {
    console.warn(`LocalStorage read warning for ${key}:`, err);
  }
  return null;
}

function setLocalRaw<T>(key: string, data: T[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(key, JSON.stringify(data));
    }
  } catch (err) {
    console.warn(`LocalStorage write warning for ${key}:`, err);
  }
}

function getLocal<T>(key: string, defaultVal: T[] = []): T[] {
  if (memoryStore[key] && Array.isArray(memoryStore[key])) {
    return [...memoryStore[key]];
  }
  const fromStorage = getLocalRaw<T>(key);
  if (fromStorage !== null) {
    memoryStore[key] = [...fromStorage];
    return [...fromStorage];
  }
  memoryStore[key] = [...defaultVal];
  return [...defaultVal];
}

function setLocal<T>(key: string, data: T[], broadcast = true): void {
  memoryStore[key] = [...data];
  setLocalRaw(key, data);
  invalidateCache(key);
  if (broadcast && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key } }));
  }
}

// -----------------------------------------------------------------------------
// IN-MEMORY FAST QUERY CACHE (Prevents slow UI waits on repetitive Supabase calls)
// -----------------------------------------------------------------------------
const queryTimeCache: Record<string, { timestamp: number; data: any[] }> = {};
const CACHE_TTL_MS = 45000; // 45 seconds, for lists that barely change
// Money moves between screens and between tabs, and a stale total read seconds after
// a write is worse than one extra fetch, so these lists get a much shorter life.
const MONEY_CACHE_TTL_MS = 3000;
const MONEY_CACHE_KEYS = new Set<string>([
  STORAGE_KEYS.OPERATIONS,
  STORAGE_KEYS.DRIVER_EXPENSES,
  STORAGE_KEYS.DRIVER_PAYMENTS,
  STORAGE_KEYS.WALLET_TRANSACTIONS,
  STORAGE_KEYS.FUEL_STATION_PAYMENTS,
  STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES,
]);

export function cacheTtlFor(key: string): number {
  return MONEY_CACHE_KEYS.has(key) ? MONEY_CACHE_TTL_MS : CACHE_TTL_MS;
}

let cachedPendingExpensesCount: { timestamp: number; count: number } | null = null;

// Another tab writing to this browser's storage means every copy held here is old.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', () => {
    invalidateCache();
  });
}

export function invalidateCache(key?: string): void {
  cachedPendingExpensesCount = null;
  if (key) {
    delete queryTimeCache[key];
  } else {
    for (const k in queryTimeCache) {
      delete queryTimeCache[k];
    }
  }
}

function getCached<T>(key: string): T[] | null {
  const item = queryTimeCache[key];
  if (item && Date.now() - item.timestamp < cacheTtlFor(key)) {
    return [...item.data];
  }
  return null;
}

function setCached<T>(key: string, data: T[]): void {
  queryTimeCache[key] = {
    timestamp: Date.now(),
    data: [...data],
  };
}

/**
 * Listens for the app's data-changed event and calls the handler once per burst.
 *
 * A single save fires several events (the local write, the sync result, the storage
 * event), and screens that read many tables used to reload every one of them on each
 * event. Passing keys narrows it to the tables a screen actually reads; passing null
 * keeps it for everything, which is right for the dashboard and the reports.
 */
export function subscribeDataChanged(
  keys: string[] | null,
  handler: () => void,
  options: { debounceMs?: number } = {}
): () => void {
  const debounceMs = options.debounceMs ?? 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const run = () => {
    if (debounceMs <= 0) {
      handler();
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      handler();
    }, debounceMs);
  };

  const listener = (event: Event) => {
    const detail = (event as CustomEvent).detail as { key?: string } | undefined;
    if (!keys || !detail || !detail.key) {
      run();
      return;
    }
    if (keys.includes(detail.key)) run();
  };

  if (typeof window === 'undefined') return () => {};
  window.addEventListener('marsilia_data_changed', listener);
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('marsilia_data_changed', listener);
  };
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {}
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function generateId(): string {
  return generateUUID();
}

/**
 * A row with no driver belongs to nobody: it never appears in that driver's weekly
 * account, so it is silently missing when the week is settled. Refuse to save one.
 */
function requireDriverId(driverId: string | undefined | null, label: string): void {
  if (!driverId || !String(driverId).trim()) {
    throw new Error(`اختر السائق أولاً: ${label} بدون سائق لا تظهر في حساب أي سائق`);
  }
}

/**
 * Returns the active Supabase client instance, dynamically initializing if needed.
 */
export function getActiveClient() {
  return getSupabase();
}

/* =========================================================================
   DEDUPLICATION & CONFLICT RESOLUTION ENGINE
   Prevents duplicate drivers, vehicles, and universities from appearing twice
   locally, in UI views (UniversitiesView, DriversView), or in Supabase.
   ========================================================================= */

export function isDriverEqual(a?: Partial<Driver> | null, b?: Partial<Driver> | null): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  const nameA = normalizeArabicText(a.name);
  const nameB = normalizeArabicText(b.name);
  return Boolean(nameA && nameB && nameA === nameB);
}

export function isVehicleEqual(a?: Partial<Vehicle> | null, b?: Partial<Vehicle> | null): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  const plateA = normalizeArabicText(a.plate_number);
  const plateB = normalizeArabicText(b.plate_number);
  const nameA = normalizeArabicText(a.name);
  const nameB = normalizeArabicText(b.name);
  // Both name and plate must be non-empty and match identically to be considered the same vehicle
  if (plateA && plateB && plateA === plateB && nameA && nameB && nameA === nameB) {
    return true;
  }
  return false;
}

export function isUniversityEqual(a?: Partial<University> | null, b?: Partial<University> | null): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  const nameA = normalizeArabicText(a.name);
  const nameB = normalizeArabicText(b.name);
  return Boolean(nameA && nameB && nameA === nameB);
}

export function deduplicateDrivers(drivers: Driver[]): {
  clean: Driver[];
  remap: Record<string, string>;
  duplicatesToDelete: string[];
} {
  const clean: Driver[] = [];
  const remap: Record<string, string> = {};
  const duplicatesToDelete: string[] = [];
  const seenIds = new Set<string>();

  for (const drv of drivers) {
    if (!drv || !drv.id) continue;
    if (seenIds.has(drv.id)) continue;
    seenIds.add(drv.id);
    clean.push({ ...drv });
  }

  return { clean, remap, duplicatesToDelete };
}

export function deduplicateVehicles(vehicles: Vehicle[]): {
  clean: Vehicle[];
  remap: Record<string, string>;
  duplicatesToDelete: string[];
} {
  const clean: Vehicle[] = [];
  const remap: Record<string, string> = {};
  const duplicatesToDelete: string[] = [];
  const seenIds = new Set<string>();

  for (const veh of vehicles) {
    if (!veh || !veh.id) continue;
    if (seenIds.has(veh.id)) continue;
    seenIds.add(veh.id);
    clean.push({ ...veh });
  }

  return { clean, remap, duplicatesToDelete };
}

export function deduplicateUniversities(unis: University[]): {
  clean: University[];
  remap: Record<string, string>;
  duplicatesToDelete: string[];
} {
  const clean: University[] = [];
  const remap: Record<string, string> = {};
  const duplicatesToDelete: string[] = [];
  const seenIds = new Set<string>();

  for (const u of unis) {
    if (!u || !u.id) continue;
    if (seenIds.has(u.id)) continue;
    seenIds.add(u.id);
    clean.push({ ...u });
  }

  return { clean, remap, duplicatesToDelete };
}

export function isOperationEqual(a: Operation, b: Operation): boolean {
  if (a.id === b.id) return true;
  if (!a.date || !b.date) return false;
  if (a.date !== b.date) return false;
  if (a.vehicle_id !== b.vehicle_id) return false;
  if (a.driver_id !== b.driver_id) return false;
  if (Number(a.operation_amount) !== Number(b.operation_amount)) return false;
  if (Number(a.driver_amount) !== Number(b.driver_amount)) return false;
  if (Number(a.toll_amount || 0) !== Number(b.toll_amount || 0)) return false;
  return false;
}

export function deduplicateOperations(operations: Operation[]): {
  clean: Operation[];
  remap: Record<string, string>;
  duplicatesToDelete: string[];
} {
  const clean: Operation[] = [];
  const remap: Record<string, string> = {};
  const duplicatesToDelete: string[] = [];
  const seenIds = new Set<string>();

  for (const op of operations) {
    if (!op || !op.id) continue;
    if (seenIds.has(op.id)) continue;
    seenIds.add(op.id);
    clean.push({ ...op });
  }

  return { clean, remap, duplicatesToDelete };
}

/**
 * Propagates remapped duplicate IDs across all related local and remote tables,
 * ensuring no orphaned references or duplicates remain anywhere in the system.
 */
export async function applyIdRemappings(
  driverRemap: Record<string, string> = {},
  vehicleRemap: Record<string, string> = {},
  uniRemap: Record<string, string> = {},
  driverDupsToDelete: string[] = [],
  vehicleDupsToDelete: string[] = [],
  uniDupsToDelete: string[] = []
): Promise<void> {
  const hasDriverRemap = Object.keys(driverRemap).length > 0;
  const hasVehicleRemap = Object.keys(vehicleRemap).length > 0;
  const hasUniRemap = Object.keys(uniRemap).length > 0;

  if (
    !hasDriverRemap &&
    !hasVehicleRemap &&
    !hasUniRemap &&
    driverDupsToDelete.length === 0 &&
    vehicleDupsToDelete.length === 0 &&
    uniDupsToDelete.length === 0
  ) {
    return;
  }

  // 1. Remap in operations
  if (hasDriverRemap || hasVehicleRemap || hasUniRemap) {
    const ops = getLocal<Operation>(STORAGE_KEYS.OPERATIONS, []);
    let opsChanged = false;
    ops.forEach((op) => {
      if (op.driver_id && driverRemap[op.driver_id]) {
        op.driver_id = driverRemap[op.driver_id];
        opsChanged = true;
      }
      if (op.vehicle_id && vehicleRemap[op.vehicle_id]) {
        op.vehicle_id = vehicleRemap[op.vehicle_id];
        opsChanged = true;
      }
      if (op.university_id && uniRemap[op.university_id]) {
        op.university_id = uniRemap[op.university_id];
        opsChanged = true;
      }
    });
    if (opsChanged) {
      setLocal(STORAGE_KEYS.OPERATIONS, ops, false);
    }

    // 2. Remap in vehicles
    const vehs = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES, []);
    let vehsChanged = false;
    vehs.forEach((v) => {
      if (v.driver_id && driverRemap[v.driver_id]) {
        v.driver_id = driverRemap[v.driver_id];
        vehsChanged = true;
      }
      if (v.university_id && uniRemap[v.university_id]) {
        v.university_id = uniRemap[v.university_id];
        vehsChanged = true;
      }
    });
    if (vehsChanged) {
      setLocal(STORAGE_KEYS.VEHICLES, vehs, false);
    }

    // 3. Remap in drivers
    const drvs = getLocal<Driver>(STORAGE_KEYS.DRIVERS, []);
    let drvsChanged = false;
    drvs.forEach((d) => {
      if (d.default_vehicle_id && vehicleRemap[d.default_vehicle_id]) {
        d.default_vehicle_id = vehicleRemap[d.default_vehicle_id];
        drvsChanged = true;
      }
    });
    if (drvsChanged) {
      setLocal(STORAGE_KEYS.DRIVERS, drvs, false);
    }

    // 4. Remap in driver_expenses
    const exps = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
    let expsChanged = false;
    exps.forEach((e) => {
      if (e.driver_id && driverRemap[e.driver_id]) {
        e.driver_id = driverRemap[e.driver_id];
        expsChanged = true;
      }
      if (e.vehicle_id && vehicleRemap[e.vehicle_id]) {
        e.vehicle_id = vehicleRemap[e.vehicle_id];
        expsChanged = true;
      }
    });
    if (expsChanged) setLocal(STORAGE_KEYS.DRIVER_EXPENSES, exps, false);

    // 5. Remap in driver_payments
    const pays = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
    let paysChanged = false;
    pays.forEach((p) => {
      if (p.driver_id && driverRemap[p.driver_id]) {
        p.driver_id = driverRemap[p.driver_id];
        paysChanged = true;
      }
    });
    if (paysChanged) setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, pays, false);

    // 6. Remap in maintenance
    const maints = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE, []);
    let maintsChanged = false;
    maints.forEach((m) => {
      if (m.vehicle_id && vehicleRemap[m.vehicle_id]) {
        m.vehicle_id = vehicleRemap[m.vehicle_id];
        maintsChanged = true;
      }
    });
    if (maintsChanged) setLocal(STORAGE_KEYS.MAINTENANCE, maints, false);

    // 8. Remap in wallet_transactions
    const wts = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS, []);
    let wtsChanged = false;
    wts.forEach((w) => {
      if (w.driver_id && driverRemap[w.driver_id]) {
        w.driver_id = driverRemap[w.driver_id];
        wtsChanged = true;
      }
    });
    if (wtsChanged) setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, wts, false);

    // 9. Remap in hotel records
    const hws = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK, []);
    let hwsChanged = false;
    hws.forEach((h) => {
      if (h.driver_id && driverRemap[h.driver_id]) {
        h.driver_id = driverRemap[h.driver_id];
        hwsChanged = true;
      }
    });
    if (hwsChanged) setLocal(STORAGE_KEYS.HOTEL_WORK, hws, false);

    const hfs = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL, []);
    let hfsChanged = false;
    hfs.forEach((h) => {
      if (h.driver_id && driverRemap[h.driver_id]) {
        h.driver_id = driverRemap[h.driver_id];
        hfsChanged = true;
      }
    });
    if (hfsChanged) setLocal(STORAGE_KEYS.HOTEL_FUEL, hfs, false);

    const hves = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, []);
    let hvesChanged = false;
    hves.forEach((h) => {
      if (h.vehicle_id && vehicleRemap[h.vehicle_id]) {
        h.vehicle_id = vehicleRemap[h.vehicle_id];
        hvesChanged = true;
      }
      if (h.driver_id && driverRemap[h.driver_id]) {
        h.driver_id = driverRemap[h.driver_id];
        hvesChanged = true;
      }
    });
    if (hvesChanged) setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, hves, false);

    // 10. Remap in fuel station oil
    const fsos = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL, []);
    let fsosChanged = false;
    fsos.forEach((f) => {
      if (f.vehicle_id && vehicleRemap[f.vehicle_id]) {
        f.vehicle_id = vehicleRemap[f.vehicle_id];
        fsosChanged = true;
      }
      if (f.driver_id && driverRemap[f.driver_id]) {
        f.driver_id = driverRemap[f.driver_id];
        fsosChanged = true;
      }
    });
    if (fsosChanged) setLocal(STORAGE_KEYS.FUEL_STATION_OIL, fsos, false);
  }

  // 11. Async Supabase cleanup and remapping
  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
    (async () => {
      try {
        for (const [oldId, newId] of Object.entries(driverRemap)) {
          await Promise.allSettled([
            client.from('operations').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('vehicles').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('driver_expenses').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('driver_payments').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('wallet_transactions').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('hotel_work').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('hotel_fuel').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('hotel_vehicle_expenses').update({ driver_id: newId }).eq('driver_id', oldId),
            client.from('fuel_station_oil_entries').update({ driver_id: newId }).eq('driver_id', oldId),
          ]);
        }

        for (const [oldId, newId] of Object.entries(vehicleRemap)) {
          await Promise.allSettled([
            client.from('operations').update({ vehicle_id: newId }).eq('vehicle_id', oldId),
            client.from('drivers').update({ default_vehicle_id: newId }).eq('default_vehicle_id', oldId),
            client.from('maintenance').update({ vehicle_id: newId }).eq('vehicle_id', oldId),
            client.from('driver_expenses').update({ vehicle_id: newId }).eq('vehicle_id', oldId),
            client.from('hotel_vehicle_expenses').update({ vehicle_id: newId }).eq('vehicle_id', oldId),
            client.from('fuel_station_oil_entries').update({ vehicle_id: newId }).eq('vehicle_id', oldId),
          ]);
        }

        for (const [oldId, newId] of Object.entries(uniRemap)) {
          await Promise.allSettled([
            client.from('operations').update({ university_id: newId }).eq('university_id', oldId),
            client.from('vehicles').update({ university_id: newId }).eq('university_id', oldId),
          ]);
        }

        if (driverDupsToDelete.length > 0) {
          await client.from('drivers').delete().in('id', driverDupsToDelete);
        }
        if (vehicleDupsToDelete.length > 0) {
          await client.from('vehicles').delete().in('id', vehicleDupsToDelete);
        }
        if (uniDupsToDelete.length > 0) {
          await client.from('universities').delete().in('id', uniDupsToDelete);
        }
      } catch (err: any) {
        console.warn('[Deduplication] Remote cleanup notice:', err);
      }
    })();
  }
}

let isCleaningRunning = false;
export async function cleanAndDeduplicateAll(): Promise<{
  driversRemoved: number;
  vehiclesRemoved: number;
  universitiesRemoved: number;
}> {
  return { driversRemoved: 0, vehiclesRemoved: 0, universitiesRemoved: 0 };
}

/**
 * Park a just-created row in the write queue when its cloud insert did not
 * land (offline, no client, or an error). The queued insert is the proof
 * mergeRemoteAndLocal needs to tell a genuinely unsynced row apart from a
 * stale cache copy of a row cleared/deleted in Supabase; without it the row
 * would be dropped as stale on the next sync. Skipped when safeSupabaseInsert
 * already queued the insert on a network error, so its cleaned payload is
 * kept and the row is never queued twice.
 */
function queuePendingInsert(table: string, item: { id: string }): void {
  if (pendingRowIds(table, getWriteQueueSnapshot().entries).has(item.id)) return;
  enqueueWrite({ table, op: 'insert', payload: item as unknown as Record<string, any> });
}

/**
 * Merges data returned from remote Supabase with locally stored items,
 * preventing duplicates by checking both IDs and canonical names/plates.
 *
 * The cloud is the record for every table: a cache-only row is kept and
 * re-uploaded only when the write queue proves this device still owes it to
 * the cloud (see queuePendingInsert). Any other cache-only row was cleared
 * or deleted in Supabase and is dropped instead of resurrecting.
 */
export function mergeRemoteAndLocal<T extends { id: string }>(
  remoteData: T[],
  localKey: string,
  tableName?: string
): T[] {
  const localList = getLocal<T>(localKey, []);

  // 1. DRIVERS
  if (tableName === 'drivers') {
    const rawRemote = (remoteData as unknown as Driver[]) || [];
    const rawLocal = (localList as unknown as Driver[]) || [];

    const remoteDedup = deduplicateDrivers(rawRemote);
    const cleanRemote = remoteDedup.clean;

    const unsyncedDrivers: Driver[] = [];
    const localRemap: Record<string, string> = { ...remoteDedup.remap };
    const pendingDriverIds = pendingRowIds('drivers', getWriteQueueSnapshot().entries);

    for (const locDrv of rawLocal) {
      if (!locDrv || !locDrv.name || !locDrv.name.trim()) continue;
      // Match on the id only. Two drivers can share a name, and matching on the
      // name used to rewrite one person's operations onto the other's account.
      const matchedRemote = cleanRemote.find((rem) => rem.id === locDrv.id);
      if (matchedRemote) {
        if (!matchedRemote.phone && locDrv.phone) matchedRemote.phone = locDrv.phone;
        if (!matchedRemote.default_vehicle_id && locDrv.default_vehicle_id) matchedRemote.default_vehicle_id = locDrv.default_vehicle_id;
        if (!matchedRemote.notes && locDrv.notes) matchedRemote.notes = locDrv.notes;
      } else if (pendingDriverIds.has(locDrv.id)) {
        unsyncedDrivers.push(locDrv);
      }
      // Otherwise the driver was cleared/deleted in Supabase: drop the stale
      // cache copy instead of resurrecting and re-uploading it.
    }

    const merged = [...cleanRemote, ...unsyncedDrivers];
    const finalDedup = deduplicateDrivers(merged);
    setLocal(localKey, finalDedup.clean as unknown as T[], false);

    applyIdRemappings(
      { ...localRemap, ...finalDedup.remap },
      {},
      {},
      [...remoteDedup.duplicatesToDelete, ...finalDedup.duplicatesToDelete],
      [],
      []
    );

    if (unsyncedDrivers.length > 0) {
      const client = getActiveClient();
      if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
        (async () => {
          try {
            await client.from('drivers').upsert(unsyncedDrivers, { onConflict: 'id' });
          } catch (err) {
            console.warn('[AutoSync] Driver upload notice:', err);
          }
        })();
      }
    }

    return finalDedup.clean as unknown as T[];
  }

  // 2. VEHICLES
  if (tableName === 'vehicles') {
    const rawRemote = (remoteData as unknown as Vehicle[]) || [];
    const rawLocal = (localList as unknown as Vehicle[]) || [];

    const remoteDedup = deduplicateVehicles(rawRemote);
    const cleanRemote = remoteDedup.clean;

    const unsyncedVehicles: Vehicle[] = [];
    const localRemap: Record<string, string> = { ...remoteDedup.remap };
    const pendingVehicleIds = pendingRowIds('vehicles', getWriteQueueSnapshot().entries);

    for (const locVeh of rawLocal) {
      if (!locVeh || !locVeh.name || !locVeh.name.trim()) continue;
      // Id only: two cars can share a name, and a name match moved one car's
      // work onto the other.
      const matchedRemote = cleanRemote.find((rem) => rem.id === locVeh.id);
      if (matchedRemote) {
        if (!matchedRemote.plate_number && locVeh.plate_number) matchedRemote.plate_number = locVeh.plate_number;
        if (!matchedRemote.driver_id && locVeh.driver_id) matchedRemote.driver_id = locVeh.driver_id;
        if (!matchedRemote.university_id && locVeh.university_id) matchedRemote.university_id = locVeh.university_id;
        if (!matchedRemote.notes && locVeh.notes) matchedRemote.notes = locVeh.notes;
      } else if (pendingVehicleIds.has(locVeh.id)) {
        unsyncedVehicles.push(locVeh);
      }
      // Otherwise the vehicle was cleared/deleted in Supabase: drop the stale
      // cache copy instead of resurrecting and re-uploading it.
    }

    const merged = [...cleanRemote, ...unsyncedVehicles];
    const finalDedup = deduplicateVehicles(merged);
    setLocal(localKey, finalDedup.clean as unknown as T[], false);

    applyIdRemappings(
      {},
      { ...localRemap, ...finalDedup.remap },
      {},
      [],
      [...remoteDedup.duplicatesToDelete, ...finalDedup.duplicatesToDelete],
      []
    );

    if (unsyncedVehicles.length > 0) {
      const client = getActiveClient();
      if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
        (async () => {
          try {
            await client.from('vehicles').upsert(unsyncedVehicles, { onConflict: 'id' });
          } catch (err) {
            console.warn('[AutoSync] Vehicle upload notice:', err);
          }
        })();
      }
    }

    return finalDedup.clean as unknown as T[];
  }

  // 3. UNIVERSITIES
  if (tableName === 'universities') {
    const rawRemote = (remoteData as unknown as University[]) || [];
    const rawLocal = (localList as unknown as University[]) || [];

    const remoteDedup = deduplicateUniversities(rawRemote);
    const cleanRemote = remoteDedup.clean;

    const unsyncedUnis: University[] = [];
    const localRemap: Record<string, string> = { ...remoteDedup.remap };
    const pendingUniIds = pendingRowIds('universities', getWriteQueueSnapshot().entries);

    for (const locUni of rawLocal) {
      if (!locUni || !locUni.name || !locUni.name.trim()) continue;
      // Id only, same reason as drivers and cars.
      const matchedRemote = cleanRemote.find((rem) => rem.id === locUni.id);
      if (matchedRemote) {
        if (!matchedRemote.notes && locUni.notes) matchedRemote.notes = locUni.notes;
      } else if (pendingUniIds.has(locUni.id)) {
        unsyncedUnis.push(locUni);
      }
      // Otherwise the university was cleared/deleted in Supabase: drop the
      // stale cache copy instead of resurrecting and re-uploading it.
    }

    const merged = [...cleanRemote, ...unsyncedUnis];
    const finalDedup = deduplicateUniversities(merged);
    setLocal(localKey, finalDedup.clean as unknown as T[], false);

    applyIdRemappings(
      {},
      {},
      { ...localRemap, ...finalDedup.remap },
      [],
      [],
      [...remoteDedup.duplicatesToDelete, ...finalDedup.duplicatesToDelete]
    );

    if (unsyncedUnis.length > 0) {
      const client = getActiveClient();
      if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
        (async () => {
          try {
            await client.from('universities').upsert(unsyncedUnis, { onConflict: 'id' });
          } catch (err) {
            console.warn('[AutoSync] University upload notice:', err);
          }
        })();
      }
    }

    return finalDedup.clean as unknown as T[];
  }

  // 4. OPERATIONS
  if (tableName === 'operations') {
    const rawRemote = (remoteData as unknown as Operation[]) || [];
    const rawLocal = (localList as unknown as Operation[]) || [];

    const remoteDedup = deduplicateOperations(rawRemote);
    const cleanRemote = remoteDedup.clean;

    // The cloud is the record: a cache-only operation is kept only when the
    // write queue proves this device still owes it to the cloud. Anything
    // else was cleared/deleted in Supabase and must not be resurrected or
    // re-uploaded (that is how cleared operations kept coming back).
    const { merged, toUpload } = reconcileOperations(
      cleanRemote,
      rawLocal.filter((op) => op && op.id && op.date),
      getDeletedOperationIds(),
      pendingOperationIds(getWriteQueueSnapshot().entries),
      isOperationEqual
    );
    const finalDedup = deduplicateOperations(merged);
    setLocal(localKey, finalDedup.clean as unknown as T[], false);

    if (toUpload.length > 0) {
      const client = getActiveClient();
      if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
        (async () => {
          try {
            await client.from('operations').upsert(toUpload, { onConflict: 'id' });
          } catch (err) {
            console.warn('[AutoSync] Operations upload notice:', err);
          }
        })();
      }
    }

    return finalDedup.clean as unknown as T[];
  }

  // 5. Other tables (maintenance, wallet_transactions, driver_payments,
  // weekly_settlements, hotel_work, hotel_fuel, hotel_vehicle_expenses,
  // hotel_driver_advances). Same rule as operations: a cache-only row is
  // kept and re-uploaded only when the write queue proves it pending;
  // anything else was cleared/deleted in Supabase and is dropped. Callers
  // only merge an unfiltered fetch of the whole table, so a row missing from
  // remoteData is really missing from the cloud.
  const pendingIds = tableName
    ? pendingRowIds(tableName, getWriteQueueSnapshot().entries)
    : new Set<string>();
  const { merged, toUpload } = reconcileCloudRows(
    remoteData || [],
    Array.isArray(localList) ? localList : [],
    pendingIds
  );
  setLocal(localKey, merged, false);

  if (toUpload.length > 0 && tableName) {
    const client = getActiveClient();
    if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
      (async () => {
        try {
          const { error } = await client.from(tableName).upsert(toUpload, { onConflict: 'id' });
          if (error) console.warn(`[AutoSync] Background upload for ${tableName}:`, error.message);
        } catch (err: any) {
          console.warn(`[AutoSync] Error uploading to ${tableName}:`, err);
        }
      })();
    }
  }

  return merged;
}


// No hardcoded default seed drivers/vehicles/operations - start clean!
export const DEFAULT_DRIVERS: Driver[] = [];
export const DEFAULT_VEHICLES: Vehicle[] = [];
export const DEFAULT_OPERATIONS: Operation[] = [];

/**
 * Purges any previous dummy sample data from local storage so user has a fresh start.
 */
export function purgeDummyData() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const dummyDriverIds = ['drv_reda', 'drv_ahmed', 'drv_tamer', 'drv_hassan', 'sample', 'dummy'];
      const dummyDriverNames = ['رضا فؤاد', 'أحمد كمال', 'تامر حسني', 'حسن شاكوش', 'محمود فؤاد'];

      const drivers = getLocalRaw<Driver>(STORAGE_KEYS.DRIVERS);
      if (drivers) {
        const filtered = drivers.filter(
          (d) => !dummyDriverIds.includes(d.id) && !dummyDriverNames.includes(d.name?.trim())
        );
        if (filtered.length !== drivers.length) {
          localStorage.setItem(STORAGE_KEYS.DRIVERS, JSON.stringify(filtered));
          memoryStore[STORAGE_KEYS.DRIVERS] = filtered;
        }
      }

      const vehicles = getLocalRaw<Vehicle>(STORAGE_KEYS.VEHICLES);
      if (vehicles && vehicles.some((v) => v.id.startsWith('veh_') || v.name?.includes('تجريبي'))) {
        const filtered = vehicles.filter((v) => !v.id.startsWith('veh_') && !v.name?.includes('تجريبي'));
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.VEHICLES] = filtered;
      }

      const ops = getLocalRaw<Operation>(STORAGE_KEYS.OPERATIONS);
      if (ops && ops.some((o) => o.id.startsWith('op_') || o.description?.includes('تجريبي'))) {
        const filtered = ops.filter((o) => !o.id.startsWith('op_') && !o.description?.includes('تجريبي'));
        localStorage.setItem(STORAGE_KEYS.OPERATIONS, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.OPERATIONS] = filtered;
      }

      const expenses = getLocalRaw<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
      if (expenses && expenses.some((e) => e.id.startsWith('exp_') || e.description?.includes('تجريبي'))) {
        const filtered = expenses.filter((e) => !e.id.startsWith('exp_') && !e.description?.includes('تجريبي'));
        localStorage.setItem(STORAGE_KEYS.DRIVER_EXPENSES, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.DRIVER_EXPENSES] = filtered;
      }

      const maint = getLocalRaw<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
      if (maint && maint.some((m) => m.id.startsWith('maint_'))) {
        const filtered = maint.filter((m) => !m.id.startsWith('maint_'));
        localStorage.setItem(STORAGE_KEYS.MAINTENANCE, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.MAINTENANCE] = filtered;
      }

      const wallet = getLocalRaw<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
      if (wallet && wallet.some((w) => w.id.startsWith('wal_') || w.id.startsWith('tx_'))) {
        const filtered = wallet.filter((w) => !w.id.startsWith('wal_') && !w.id.startsWith('tx_'));
        localStorage.setItem(STORAGE_KEYS.WALLET_TRANSACTIONS, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.WALLET_TRANSACTIONS] = filtered;
      }

      const hotelWork = getLocalRaw<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
      if (hotelWork && hotelWork.some((h) => h.id.startsWith('hw_') || dummyDriverNames.includes(h.worker_name || ''))) {
        const filtered = hotelWork.filter((h) => !h.id.startsWith('hw_') && !dummyDriverNames.includes(h.worker_name || ''));
        localStorage.setItem(STORAGE_KEYS.HOTEL_WORK, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.HOTEL_WORK] = filtered;
      }

      const hotelFuel = getLocalRaw<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
      if (hotelFuel && hotelFuel.some((f) => f.id.startsWith('hf_'))) {
        const filtered = hotelFuel.filter((f) => !f.id.startsWith('hf_'));
        localStorage.setItem(STORAGE_KEYS.HOTEL_FUEL, JSON.stringify(filtered));
        memoryStore[STORAGE_KEYS.HOTEL_FUEL] = filtered;
      }
    }
  } catch (e) {
    console.warn('Purge dummy data:', e);
  }
}
purgeDummyData();
cleanAndDeduplicateAll();

/**
 * Clear all drivers from both Supabase and local storage
 */
export async function clearAllDrivers(): Promise<boolean> {
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      await client.from('vehicles').update({ driver_id: null }).neq('id', '');
      await client.from('drivers').delete().neq('id', '');
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Failed clearing all drivers in Supabase:', e);
    }
  }
  setLocal(STORAGE_KEYS.DRIVERS, []);
  const vehList = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  vehList.forEach((v) => { v.driver_id = ''; });
  setLocal(STORAGE_KEYS.VEHICLES, vehList);
  return true;
}

/* =========================================================================
   UNIVERSITIES
   ========================================================================= */
export async function getUniversities(): Promise<University[]> {
  const cached = getCached<University>(STORAGE_KEYS.UNIVERSITIES);
  if (cached) return deduplicateUniversities(cached).clean;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('universities')) {
    try {
      const query = client
        .from('universities')
        .select('*')
        .order('name', { ascending: true });
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        const merged = mergeRemoteAndLocal<University>(data, STORAGE_KEYS.UNIVERSITIES, 'universities');
        const cleanUnis = deduplicateUniversities(merged).clean;
        setCached(STORAGE_KEYS.UNIVERSITIES, cleanUnis);
        return cleanUnis;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        console.warn('[Supabase] Offline/unreachable during getUniversities. Using local storage.');
      } else if (isTableMissingError(error)) {
        markTableMissing('universities');
        console.warn('[Supabase] Table "universities" not found in schema cache. Using local fallback.');
      } else if (error) {
        console.warn('Notice fetching universities from Supabase:', error.message || error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for universities:', err);
    }
  }
  const localList = getLocal<University>(STORAGE_KEYS.UNIVERSITIES, []);
  const cleanUnis = deduplicateUniversities(localList).clean.sort((a, b) =>
    a.name.localeCompare(b.name, 'ar')
  );
  setCached(STORAGE_KEYS.UNIVERSITIES, cleanUnis);
  return cleanUnis;
}

export async function createUniversity(
  item: Omit<University, 'id' | 'created_at'>
): Promise<University> {
  const normName = normalizeArabicText(item.name);
  if (!normName) throw new Error('اسم الجامعة مطلوب');

  const currentUnis = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
  const existing = currentUnis.find((u) => normalizeArabicText(u.name) === normName);
  if (existing) {
    if (item.notes && !existing.notes) {
      const updated = await updateUniversity(existing.id, { notes: item.notes.trim() });
      return updated || existing;
    }
    return existing;
  }

  const newItem: University = {
    ...item,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<University>('universities', newItem);
      if (!error && data) {
        const list = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
        if (!list.some((u) => isUniversityEqual(u, data))) {
          list.push(data);
          setLocal(STORAGE_KEYS.UNIVERSITIES, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
      } else if (error) {
        console.warn('Supabase notice inserting university:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('universities', newItem);
  const list = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
  if (!list.some((u) => isUniversityEqual(u, newItem))) {
    list.push(newItem);
    setLocal(STORAGE_KEYS.UNIVERSITIES, list);
  }
  return newItem;
}

export async function updateUniversity(
  id: string,
  updates: Partial<University>
): Promise<University | null> {
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<University>('universities', id, updates);
      if (!error && data) {
        const list = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
        const idx = list.findIndex((u) => u.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.UNIVERSITIES, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
      } else if (error) {
        console.warn('Supabase notice updating university:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  const list = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
  const index = list.findIndex((u) => u.id === id);
  if (index !== -1) {
    list[index] = { ...list[index], ...updates };
    setLocal(STORAGE_KEYS.UNIVERSITIES, list);
    return list[index];
  }
  return null;
}

export async function deleteUniversity(id: string): Promise<boolean> {
  const list = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
  const filtered = list.filter((u) => u.id !== id);
  setLocal(STORAGE_KEYS.UNIVERSITIES, filtered);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('universities', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

/* =========================================================================
   DRIVERS
   ========================================================================= */
export async function getDrivers(): Promise<Driver[]> {
  const cached = getCached<Driver>(STORAGE_KEYS.DRIVERS);
  if (cached) return deduplicateDrivers(cached).clean;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('drivers')) {
    try {
      const query = client
        .from('drivers')
        .select('*')
        .order('name', { ascending: true });
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        const merged = mergeRemoteAndLocal<Driver>(data, STORAGE_KEYS.DRIVERS, 'drivers');
        const cleanDrivers = deduplicateDrivers(merged).clean;
        setCached(STORAGE_KEYS.DRIVERS, cleanDrivers);
        return cleanDrivers;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        console.warn('[Supabase] Offline/unreachable during getDrivers. Using local storage.');
      } else if (isTableMissingError(error)) {
        markTableMissing('drivers');
        console.warn('[Supabase] Table "drivers" not found in schema cache. Using local fallback.');
      } else if (error) {
        console.warn('Notice fetching drivers from Supabase:', error.message || error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for drivers:', err);
    }
  }
  const localList = getLocal<Driver>(STORAGE_KEYS.DRIVERS, []);
  const cleanDrivers = deduplicateDrivers(localList).clean.sort((a, b) =>
    a.name.localeCompare(b.name, 'ar')
  );
  setCached(STORAGE_KEYS.DRIVERS, cleanDrivers);
  return cleanDrivers;
}

export async function createDriver(
  item: Omit<Driver, 'id' | 'created_at'>
): Promise<Driver> {
  const normName = normalizeArabicText(item.name);
  if (!normName) throw new Error('اسم السائق مطلوب');

  const currentDrivers = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
  const existing = currentDrivers.find((d) => normalizeArabicText(d.name) === normName);
  if (existing) {
    const updates: Partial<Driver> = {};
    if (item.phone && !existing.phone) updates.phone = item.phone.trim();
    if (item.default_vehicle_id && !existing.default_vehicle_id) updates.default_vehicle_id = item.default_vehicle_id;
    if (item.notes && !existing.notes) updates.notes = item.notes.trim();
    if (Object.keys(updates).length > 0) {
      const updated = await updateDriver(existing.id, updates);
      return updated || existing;
    }
    return existing;
  }

  const newItem: Driver = {
    ...item,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<Driver>('drivers', newItem);
      if (!error && data) {
        const list = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
        if (!list.some((d) => isDriverEqual(d, data))) {
          list.push(data);
          setLocal(STORAGE_KEYS.DRIVERS, list, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting driver:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('drivers', newItem);
  const list = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
  if (!list.some((d) => isDriverEqual(d, newItem))) {
    list.push(newItem);
    setLocal(STORAGE_KEYS.DRIVERS, list, true);
  }
  return newItem;
}

export async function updateDriver(
  id: string,
  updates: Partial<Driver>
): Promise<Driver | null> {
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<Driver>('drivers', id, updates);
      if (!error && data) {
        const list = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
        const idx = list.findIndex((d) => d.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.DRIVERS, list, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice updating driver:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  const list = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
  const index = list.findIndex((d) => d.id === id);
  if (index !== -1) {
    list[index] = { ...list[index], ...updates };
    setLocal(STORAGE_KEYS.DRIVERS, list, true);
    return list[index];
  }
  return null;
}

export async function deleteDriver(id: string): Promise<boolean> {
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      await client.from('vehicles').update({ driver_id: null }).eq('driver_id', id);
    } catch (e) {
      console.warn('Unlink vehicles failed:', e);
    }
    try {
      await safeSupabaseDelete('drivers', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  const list = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
  const filtered = list.filter((d) => d.id !== id);
  setLocal(STORAGE_KEYS.DRIVERS, filtered, true);

  const vehList = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  let changed = false;
  vehList.forEach((v) => {
    if (v.driver_id === id) {
      v.driver_id = '';
      changed = true;
    }
  });
  if (changed) setLocal(STORAGE_KEYS.VEHICLES, vehList, true);

  return true;
}

/* =========================================================================
   VEHICLES
   ========================================================================= */
export async function getVehicles(): Promise<Vehicle[]> {
  const cached = getCached<Vehicle>(STORAGE_KEYS.VEHICLES);
  if (cached) return deduplicateVehicles(cached).clean;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('vehicles')) {
    try {
      const query = client
        .from('vehicles')
        .select('*')
        .order('name', { ascending: true });
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        const merged = mergeRemoteAndLocal<Vehicle>(data, STORAGE_KEYS.VEHICLES, 'vehicles');
        const cleanVehicles = deduplicateVehicles(merged).clean;
        setCached(STORAGE_KEYS.VEHICLES, cleanVehicles);
        return cleanVehicles;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        console.warn('[Supabase] Offline/unreachable during getVehicles. Using local storage.');
      } else if (isTableMissingError(error)) {
        markTableMissing('vehicles');
        console.warn('[Supabase] Table "vehicles" not found in schema cache. Using local fallback.');
      } else if (error) {
        console.warn('Notice fetching vehicles from Supabase:', error.message || error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for vehicles:', err);
    }
  }
  const localList = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES, []);
  const cleanVehicles = deduplicateVehicles(localList).clean;
  setCached(STORAGE_KEYS.VEHICLES, cleanVehicles);
  return cleanVehicles;
}

export async function createVehicle(
  item: Omit<Vehicle, 'id' | 'created_at'>
): Promise<Vehicle> {
  const normName = normalizeArabicText(item.name);
  const normPlate = normalizeArabicText(item.plate_number);
  if (!normName && !normPlate) throw new Error('بيانات السيارة مطلوبة');

  const currentVehicles = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  const existing = currentVehicles.find((v) => {
    const vName = normalizeArabicText(v.name);
    const vPlate = normalizeArabicText(v.plate_number);
    if (normPlate && vPlate && normPlate === vPlate && normName && vName && normName === vName) {
      return true;
    }
    return false;
  });
  if (existing) {
    const updates: Partial<Vehicle> = {};
    if (item.plate_number && !existing.plate_number) updates.plate_number = item.plate_number.trim();
    if (item.driver_id && !existing.driver_id) updates.driver_id = item.driver_id;
    if (item.university_id && !existing.university_id) updates.university_id = item.university_id;
    if (item.notes && !existing.notes) updates.notes = item.notes.trim();
    if (Object.keys(updates).length > 0) {
      const updated = await updateVehicle(existing.id, updates);
      return updated || existing;
    }
    return existing;
  }

  const newItem: Vehicle = {
    ...item,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const list = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  if (!list.some((v) => v.id === newItem.id)) {
    list.push(newItem);
    setLocal(STORAGE_KEYS.VEHICLES, list, true);
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseInsert<Vehicle>('vehicles', newItem);
      if (!error && data) {
        const curList = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
        const idx = curList.findIndex((v) => v.id === newItem.id);
        if (idx !== -1) {
          curList[idx] = data;
          setLocal(STORAGE_KEYS.VEHICLES, curList, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting vehicle:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('vehicles', newItem);
  return newItem;
}

export async function updateVehicle(
  id: string,
  updates: Partial<Vehicle>
): Promise<Vehicle | null> {
  const list = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  const index = list.findIndex((v) => v.id === id);
  if (index !== -1) {
    list[index] = { ...list[index], ...updates };
    setLocal(STORAGE_KEYS.VEHICLES, list, true);
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseUpdate<Vehicle>('vehicles', id, updates);
      if (!error && data) {
        const curList = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
        const idx = curList.findIndex((v) => v.id === id);
        if (idx !== -1) {
          curList[idx] = data;
          setLocal(STORAGE_KEYS.VEHICLES, curList, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice updating vehicle:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return index !== -1 ? list[index] : null;
}

export async function deleteVehicle(id: string): Promise<boolean> {
  const list = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  const filtered = list.filter((v) => v.id !== id);
  setLocal(STORAGE_KEYS.VEHICLES, filtered, true);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('vehicles', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

/* =========================================================================
   OPERATIONS (University routes + External trips)
   ========================================================================= */
export async function getOperations(filters?: {
  vehicle_id?: string;
  driver_id?: string;
  university_id?: string;
  operation_type?: 'university' | 'trip';
  startDate?: string;
  endDate?: string;
  start_date?: string;
  end_date?: string;
  limit?: number;
  offset?: number;
  page?: number;
  pageSize?: number;
}): Promise<Operation[]> {
  const sDate = filters?.startDate || filters?.start_date;
  const eDate = filters?.endDate || filters?.end_date;
  const limit = filters?.limit || filters?.pageSize;
  const offset = filters?.offset ?? (filters?.page && limit ? (filters.page - 1) * limit : 0);

  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('operations')) {
    try {
      let query = client.from('operations').select('*').order('date', { ascending: true });
      if (filters?.vehicle_id) query = query.eq('vehicle_id', filters.vehicle_id);
      if (filters?.driver_id) query = query.eq('driver_id', filters.driver_id);
      if (filters?.university_id) query = query.eq('university_id', filters.university_id);
      if (filters?.operation_type) {
        if (filters.operation_type === 'university') {
          query = query.or('operation_type.eq.university,operation_type.is.null,operation_type.eq.');
        } else {
          query = query.eq('operation_type', filters.operation_type);
        }
      }
      if (sDate) query = query.gte('date', sDate);
      if (eDate) query = query.lte('date', eDate);
      const hasExplicitRange = limit !== undefined;
      if (hasExplicitRange) query = query.range(offset, offset + limit - 1);

      const { data, error } = hasExplicitRange ? await query : await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        const normalizedData = data.map((op: any) => {
          const jerricans = op.oil_jerricans !== undefined && op.oil_jerricans !== null && op.oil_jerricans !== ''
            ? op.oil_jerricans
            : op.oil_liters;
          return {
            ...op,
            oil_liters: jerricans,
            oil_jerricans: jerricans,
          } as Operation;
        });
        const deletedIds = getDeletedOperationIds();
        const cleanRemoteOps = deduplicateOperations(normalizedData).clean.filter((op) => !deletedIds.has(op.id));
        if (!filters?.vehicle_id && !filters?.driver_id && !filters?.university_id && !filters?.operation_type && !sDate && !eDate) {
          const merged = mergeRemoteAndLocal<Operation>(cleanRemoteOps, STORAGE_KEYS.OPERATIONS, 'operations');
          const cleanMerged = deduplicateOperations(merged).clean;
          setCached(STORAGE_KEYS.OPERATIONS, cleanMerged);
          return cleanMerged;
        }
        return cleanRemoteOps;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        console.warn('[Supabase] Offline/unreachable during getOperations. Using local storage.');
      } else if (isTableMissingError(error)) {
        markTableMissing('operations');
        console.warn('[Supabase] Table "operations" not found in schema cache. Using local fallback.');
      } else if (error) {
        console.warn('Notice fetching operations from Supabase:', error.message || error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for operations:', err);
    }
  }

  // Fallback to local storage
  const localList = getLocal<Operation>(STORAGE_KEYS.OPERATIONS, []);
  const deletedLocalIds = getDeletedOperationIds();
  const cleanLocal = deduplicateOperations(localList).clean.filter((op) => !deletedLocalIds.has(op.id));
  const filtered = cleanLocal
    .filter((op) => {
      if (filters?.vehicle_id && op.vehicle_id !== filters.vehicle_id) return false;
      if (filters?.driver_id && op.driver_id !== filters.driver_id) return false;
      if (filters?.university_id && op.university_id !== filters.university_id) return false;
      if (filters?.operation_type) {
        if (filters.operation_type === 'university') {
          if (op.operation_type && op.operation_type !== 'university') return false;
        } else if (op.operation_type !== filters.operation_type) {
          return false;
        }
      }
      if (sDate && op.date < sDate) return false;
      if (eDate && op.date > eDate) return false;
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return limit !== undefined ? filtered.slice(offset, offset + limit) : filtered;
}

export async function getTrips(): Promise<Operation[]> {
  return getOperations({ operation_type: 'trip' });
}

export async function createOperation(
  item: Omit<Operation, 'id' | 'net_operation' | 'created_at'>
): Promise<Operation> {
  // A row with no driver never appears in anyone's settlement, so it is refused
  // at the door instead of being saved into a corner.
  requireDriverId(item.driver_id, 'التشغيلة');
  const opAmount = Number(item.operation_amount) || 0;
  const drvAmount = Number(item.driver_amount) || 0;
  const toll = Number(item.toll_amount) || 0;
  const net = opAmount > 0 ? opAmount - (drvAmount + toll) : 0;

  const rawOil = item.oil_jerricans !== undefined && item.oil_jerricans !== null
    ? item.oil_jerricans
    : item.oil_liters;
  const oilVal = rawOil !== undefined && rawOil !== null ? String(rawOil) : undefined;

  const newItem: Operation = {
    ...item,
    fuel_liters: item.fuel_liters !== undefined && item.fuel_liters !== null ? Number(item.fuel_liters) : undefined,
    oil_liters: oilVal,
    oil_jerricans: oilVal,
    fuel_price_per_liter: item.fuel_price_per_liter !== undefined ? Number(item.fuel_price_per_liter) : undefined,
    fuel_smoke_per_liter: item.fuel_smoke_per_liter !== undefined ? Number(item.fuel_smoke_per_liter) : undefined,
    operation_amount: opAmount,
    driver_amount: drvAmount,
    toll_amount: toll,
    net_operation: net,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getSupabase();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<Operation>('operations', newItem);
      if (!error && data) {
        const curList = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
        curList.unshift(data);
        setLocal(STORAGE_KEYS.OPERATIONS, curList, true);
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting operation:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  // Fallback to local save. Queue the insert so sync can tell this row apart
  // from a stale cache copy of a row cleared in the cloud.
  queuePendingInsert('operations', newItem);
  const list = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.OPERATIONS, list, true);
  return newItem;
}

export async function updateOperation(
  id: string,
  updates: Partial<Operation>
): Promise<Operation | null> {
  const list = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
  const current = list.find((o) => o.id === id);

  const merged = { ...current, ...updates };
  requireDriverId(merged.driver_id, 'التشغيلة');
  const opAmount = Number(merged.operation_amount) || 0;
  const drvAmount = Number(merged.driver_amount) || 0;
  const toll = Number(merged.toll_amount) || 0;
  const net = opAmount > 0 ? opAmount - (drvAmount + toll) : 0;

  const updatedOil = updates.oil_jerricans !== undefined
    ? updates.oil_jerricans
    : updates.oil_liters;

  const finalUpdates: Partial<Operation> = {
    ...updates,
    net_operation: net,
  };

  if (updatedOil !== undefined) {
    finalUpdates.oil_liters = updatedOil !== null ? String(updatedOil) : undefined;
    finalUpdates.oil_jerricans = updatedOil !== null ? String(updatedOil) : undefined;
  }

  const index = list.findIndex((o) => o.id === id);
  if (index !== -1) {
    list[index] = { ...list[index], ...finalUpdates };
    setLocal(STORAGE_KEYS.OPERATIONS, list, true);
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseUpdate<Operation>('operations', id, finalUpdates);
      if (!error && data) {
        const curList = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
        const idx = curList.findIndex((o) => o.id === id);
        if (idx !== -1) {
          curList[idx] = data;
          setLocal(STORAGE_KEYS.OPERATIONS, curList, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice updating operation:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return index !== -1 ? list[index] : null;
}

/**
 * Deletes an operation.
 *
 * Returns whether the cloud confirmed the delete. A delete that only happened
 * on this device is parked in the retry queue, and the screen must not present
 * it as done.
 */
export async function deleteOperation(id: string): Promise<boolean> {
  addDeletedOperationId(id);
  const list = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
  const filtered = list.filter((o) => o.id !== id);
  setLocal(STORAGE_KEYS.OPERATIONS, filtered, true);

  const client = getActiveClient();
  let confirmed = true;
  if (isSupabaseConfigured() && client) {
    if (isSupabaseConnectionOffline()) {
      // The cloud is unreachable right now: park the delete instead of losing it.
      enqueueWrite({ table: 'operations', op: 'delete', targetId: id });
      confirmed = false;
    } else {
      try {
        const { success, error } = await safeSupabaseDelete('operations', id);
        confirmed = success;
        if (!success) {
          enqueueWrite({ table: 'operations', op: 'delete', targetId: id, error });
        }
      } catch (err) {
        if (isNetworkOrFetchError(err)) markSupabaseOffline();
        enqueueWrite({ table: 'operations', op: 'delete', targetId: id, error: err });
        confirmed = false;
      }
    }
  }

  return confirmed;
}

/* =========================================================================
   DRIVER EXPENSES (Out of pocket)
   ========================================================================= */
export async function getDriverExpenses(filterArg?: string | {
  driver_id?: string;
  vehicle_id?: string;
  startDate?: string;
  endDate?: string;
  start_date?: string;
  end_date?: string;
  limit?: number;
  offset?: number;
  page?: number;
  pageSize?: number;
}): Promise<DriverExpense[]> {
  const filters = typeof filterArg === 'string' ? { driver_id: filterArg } : filterArg;
  const sDate = filters?.startDate || filters?.start_date;
  const eDate = filters?.endDate || filters?.end_date;
  const limit = filters?.limit || filters?.pageSize;
  const offset = filters?.offset ?? (filters?.page && limit ? (filters.page - 1) * limit : 0);

  const cachedAll = getCached<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
  if (cachedAll) {
    const filtered = cachedAll
      .filter((exp) => {
        if (filters?.driver_id && exp.driver_id !== filters.driver_id) return false;
        if (filters?.vehicle_id && exp.vehicle_id !== filters.vehicle_id) return false;
        if (sDate && exp.date < sDate) return false;
        if (eDate && exp.date > eDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    return limit !== undefined ? filtered.slice(offset, offset + limit) : filtered;
  }

  let list: DriverExpense[] = [];

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('driver_expenses')) {
    try {
      let query = client.from('driver_expenses').select('*').order('date', { ascending: false });
      if (filters?.driver_id) query = query.eq('driver_id', filters.driver_id);
      if (filters?.vehicle_id) query = query.eq('vehicle_id', filters.vehicle_id);
      if (sDate) query = query.gte('date', sDate);
      if (eDate) query = query.lte('date', eDate);
      const hasExplicitRange = limit !== undefined;
      if (hasExplicitRange) query = query.range(offset, offset + limit - 1);

      const { data, error } = hasExplicitRange ? await query : await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        list = data;
        if (!filters?.driver_id && !filters?.vehicle_id && !sDate && !eDate) {
          setLocal(STORAGE_KEYS.DRIVER_EXPENSES, data);
          setCached(STORAGE_KEYS.DRIVER_EXPENSES, data);
        }
      } else {
        if (isNetworkOrFetchError(error)) {
          markSupabaseOffline();
          console.warn('[Supabase] Offline/unreachable during getDriverExpenses. Using local storage.');
        } else if (isTableMissingError(error)) {
          markTableMissing('driver_expenses');
          console.warn('[Supabase] Table "driver_expenses" not found in Supabase schema cache. Operating seamlessly using local offline storage.');
        } else if (error) {
          console.warn('Supabase query note for driver_expenses:', error.message || error);
        }
        list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
        setCached(STORAGE_KEYS.DRIVER_EXPENSES, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for driver_expenses:', err);
      list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
      setCached(STORAGE_KEYS.DRIVER_EXPENSES, list);
    }
  } else {
    list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
    setCached(STORAGE_KEYS.DRIVER_EXPENSES, list);
  }

  const filtered = list.filter((exp) => {
    if (filters?.driver_id && exp.driver_id !== filters.driver_id) return false;
    if (filters?.vehicle_id && exp.vehicle_id !== filters.vehicle_id) return false;
    if (sDate && exp.date < sDate) return false;
    if (eDate && exp.date > eDate) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));

  return limit !== undefined ? filtered.slice(offset, offset + limit) : filtered;
}

export async function createDriverExpense(
  item: Omit<DriverExpense, 'id' | 'created_at'>
): Promise<DriverExpense> {
  requireDriverId(item.driver_id, 'المصروف');
  const newItem: DriverExpense = {
    ...item,
    status: item.status || 'pending',
    amount: Number(item.amount) || 0,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  let created = newItem;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isTableMissing('driver_expenses')) {
    const { data, error } = await safeSupabaseInsert<DriverExpense>('driver_expenses', newItem);
    if (!error && data) {
      const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
      list.unshift(data);
      setLocal(STORAGE_KEYS.DRIVER_EXPENSES, list);
      created = data;
    } else {
      if (isTableMissingError(error)) {
        markTableMissing('driver_expenses');
      } else if (error) {
        console.warn('Notice inserting driver expense in Supabase:', error.message || error);
      }
      const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
      list.unshift(newItem);
      setLocal(STORAGE_KEYS.DRIVER_EXPENSES, list);
    }
  } else {
    const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
    list.unshift(newItem);
    setLocal(STORAGE_KEYS.DRIVER_EXPENSES, list);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
  }

  return created;
}

export async function updateDriverExpense(
  id: string,
  updates: Partial<DriverExpense>
): Promise<DriverExpense | null> {
  if (updates.amount !== undefined) {
    updates.amount = Number(updates.amount) || 0;
  }

  let result: DriverExpense | null = null;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isTableMissing('driver_expenses')) {
    const { data, error } = await safeSupabaseUpdate<DriverExpense>('driver_expenses', id, updates);
    if (!error && data) {
      const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
      const idx = list.findIndex((e) => e.id === id);
      if (idx !== -1) {
        list[idx] = data;
        setLocal(STORAGE_KEYS.DRIVER_EXPENSES, list);
      }
      result = data;
    } else {
      if (isTableMissingError(error)) {
        markTableMissing('driver_expenses');
      } else if (error) {
        console.warn('Notice updating driver expense in Supabase:', error.message || error);
      }
    }
  }

  if (!result) {
    const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
    const index = list.findIndex((e) => e.id === id);
    if (index !== -1) {
      list[index] = { ...list[index], ...updates };
      setLocal(STORAGE_KEYS.DRIVER_EXPENSES, list);
      result = list[index];
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
  }

  return result;
}

export async function deleteDriverExpense(id: string): Promise<boolean> {
  const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
  const filtered = list.filter((e) => e.id !== id);
  setLocal(STORAGE_KEYS.DRIVER_EXPENSES, filtered);

  const client = getActiveClient();
  let confirmed = true;
  if (isSupabaseConfigured() && client) {
    if (isSupabaseConnectionOffline()) {
      enqueueWrite({ table: 'driver_expenses', op: 'delete', targetId: id });
      confirmed = false;
    } else {
      try {
        const { success } = await safeSupabaseDelete('driver_expenses', id);
        confirmed = success;
      } catch (err) {
        if (isNetworkOrFetchError(err)) markSupabaseOffline();
        confirmed = false;
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
  }

  return confirmed;
}

export async function getPendingDriverExpensesCount(): Promise<number> {
  if (cachedPendingExpensesCount && Date.now() - cachedPendingExpensesCount.timestamp < 15000) {
    return cachedPendingExpensesCount.count;
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('driver_expenses')) {
    try {
      const { count, error } = await client
        .from('driver_expenses')
        .select('id', { count: 'exact', head: true })
        .eq('is_paid', false)
        .neq('status', 'paid');

      if (!error && count !== null) {
        cachedPendingExpensesCount = { timestamp: Date.now(), count };
        return count;
      }
    } catch {
      // fallback to local
    }
  }

  try {
    const list = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
    const count = list.filter((e) => e.status !== 'paid' && e.status !== 'approved' && e.is_paid !== true).length;
    cachedPendingExpensesCount = { timestamp: Date.now(), count };
    return count;
  } catch (err) {
    console.warn('Notice fetching pending driver expenses count:', err);
    return 0;
  }
}

/* =========================================================================
   MAINTENANCE (Workshop / Office records)
   ========================================================================= */
export async function getMaintenanceRecords(filters?: {
  vehicle_id?: string;
  startDate?: string;
  endDate?: string;
}): Promise<MaintenanceRecord[]> {
  let list: MaintenanceRecord[] = [];

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('maintenance').select('*').order('date', { ascending: false });
      if (filters?.vehicle_id) query = query.eq('vehicle_id', filters.vehicle_id);
      if (filters?.startDate) query = query.gte('date', filters.startDate);
      if (filters?.endDate) query = query.lte('date', filters.endDate);

      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        if (!filters?.vehicle_id && !filters?.startDate && !filters?.endDate) {
          list = mergeRemoteAndLocal<MaintenanceRecord>(data, STORAGE_KEYS.MAINTENANCE, 'maintenance');
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) {
          markSupabaseOffline();
          console.warn('[Supabase] Offline/unreachable during getMaintenanceRecords. Using local storage.');
        } else if (isTableMissingError(error)) {
          markTableMissing('maintenance');
          console.warn('[Supabase] Table "maintenance" not found. Using local storage.');
        } else if (error) {
          console.warn('Notice fetching maintenance records from Supabase:', error.message || error);
        }
        list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE, []);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for maintenance records:', err);
      list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE, []);
    }
  } else {
    list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE, []);
  }

  return list.filter((m) => {
    if (filters?.vehicle_id && m.vehicle_id !== filters.vehicle_id) return false;
    if (filters?.startDate && m.date < filters.startDate) return false;
    if (filters?.endDate && m.date > filters.endDate) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export async function createMaintenanceRecord(
  item: Omit<MaintenanceRecord, 'id' | 'created_at'>
): Promise<MaintenanceRecord> {
  const newItem: MaintenanceRecord = {
    ...item,
    workshop: item.workshop || '',
    type: item.type || item.description || '',
    description: item.description || '',
    amount: Number(item.amount) || 0,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  // Optimistic local save
  const list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.MAINTENANCE, list, true);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseInsert<MaintenanceRecord>('maintenance', newItem);
      if (!error && data) {
        const curList = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
        const idx = curList.findIndex((m) => m.id === newItem.id);
        if (idx !== -1) {
          curList[idx] = data;
          setLocal(STORAGE_KEYS.MAINTENANCE, curList, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting maintenance:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('maintenance', newItem);
  return newItem;
}

export async function updateMaintenanceRecord(
  id: string,
  updates: Partial<MaintenanceRecord>
): Promise<MaintenanceRecord | null> {
  if (updates.amount !== undefined) {
    updates.amount = Number(updates.amount) || 0;
  }

  const list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
  const index = list.findIndex((m) => m.id === id);
  if (index !== -1) {
    list[index] = { ...list[index], ...updates };
    setLocal(STORAGE_KEYS.MAINTENANCE, list, true);
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseUpdate<MaintenanceRecord>('maintenance', id, updates);
      if (!error && data) {
        const curList = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
        const idx = curList.findIndex((m) => m.id === id);
        if (idx !== -1) {
          curList[idx] = data;
          setLocal(STORAGE_KEYS.MAINTENANCE, curList, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice updating maintenance:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return index !== -1 ? list[index] : null;
}

export async function deleteMaintenanceRecord(id: string): Promise<boolean> {
  const list = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
  const filtered = list.filter((m) => m.id !== id);
  setLocal(STORAGE_KEYS.MAINTENANCE, filtered, true);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('maintenance', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}


/* =========================================================================
   OIL CHANGES (غيارات الزيت بالكيلومترات)
   ========================================================================= */
export async function getOilChanges(): Promise<OilChange[]> {
  let list: OilChange[] = [];
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const query = client.from('vehicle_oil_changes').select('*').order('date', { ascending: false });
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        list = mergeRemoteAndLocal<OilChange>(data, STORAGE_KEYS.OIL_CHANGES, 'vehicle_oil_changes');
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        else if (isTableMissingError(error)) markTableMissing('vehicle_oil_changes');
        list = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES, []);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      list = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES, []);
    }
  } else {
    list = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES, []);
  }
  return list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export async function createOilChange(
  item: Omit<OilChange, 'id' | 'created_at'>
): Promise<OilChange> {
  const newItem: OilChange = {
    ...item,
    notes: item.notes || '',
    id: generateId(),
    created_at: new Date().toISOString(),
  };
  const list = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.OIL_CHANGES, list, true);
  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { data, error } = await safeSupabaseInsert<OilChange>('vehicle_oil_changes', newItem);
      if (!error && data) {
        const cur = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES);
        const idx = cur.findIndex((c) => c.id === newItem.id);
        if (idx !== -1) { cur[idx] = data; setLocal(STORAGE_KEYS.OIL_CHANGES, cur, true); }
        return data;
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }
  queuePendingInsert('vehicle_oil_changes', newItem);
  return newItem;
}

export async function deleteOilChange(id: string): Promise<boolean> {
  const list = getLocal<OilChange>(STORAGE_KEYS.OIL_CHANGES);
  setLocal(STORAGE_KEYS.OIL_CHANGES, list.filter((c) => c.id !== id), true);
  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try { await safeSupabaseDelete('vehicle_oil_changes', id); }
    catch (err) { if (isNetworkOrFetchError(err)) markSupabaseOffline(); }
  }
  return true;
}

/** Interval + origin live on the vehicle; the RPC lets the oil section
 *  update just those two columns. */
export async function setVehicleOilState(
  vehicleId: string,
  oilIntervalKm: number | null,
  oilOrigin?: string | null
): Promise<void> {
  const list = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  const idx = list.findIndex((v) => v.id === vehicleId);
  if (idx !== -1) {
    list[idx] = { ...list[idx], oil_interval_km: oilIntervalKm, ...(oilOrigin !== undefined ? { oil_origin: oilOrigin } : {}) };
    setLocal(STORAGE_KEYS.VEHICLES, list, true);
  }
  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      const { error } = await client.rpc('set_vehicle_oil_state', {
        p_vehicle_id: vehicleId,
        p_oil_interval_km: oilIntervalKm,
        p_oil_origin: oilOrigin ?? null,
      });
      if (error && isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }
}

export async function getOilRouteDistances(): Promise<import('../utils/oilTracking').OilRouteDistance[]> {
  const { mergeOilRouteDistances } = await import('../utils/oilTracking');
  let stored: import('../utils/oilTracking').OilRouteDistance[] = [];
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await runPagedQuery(client.from('oil_route_distances').select('*'));
      if (!error && Array.isArray(data)) {
        stored = data;
        setLocal(STORAGE_KEYS.OIL_ROUTE_DISTANCES, stored, false);
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        else if (isTableMissingError(error)) markTableMissing('oil_route_distances');
        stored = getLocal(STORAGE_KEYS.OIL_ROUTE_DISTANCES, []);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      stored = getLocal(STORAGE_KEYS.OIL_ROUTE_DISTANCES, []);
    }
  } else {
    stored = getLocal(STORAGE_KEYS.OIL_ROUTE_DISTANCES, []);
  }
  return mergeOilRouteDistances(stored);
}

export async function saveOilRouteDistances(
  rows: import('../utils/oilTracking').OilRouteDistance[]
): Promise<void> {
  setLocal(STORAGE_KEYS.OIL_ROUTE_DISTANCES, rows, true);
  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      // Clearing a field or deleting an added route must stick in the cloud
      // too, not only on this device.
      const ids = rows.map((r) => r.id);
      const deleteQuery = client.from('oil_route_distances').delete();
      const { error: deleteError } = ids.length
        ? await deleteQuery.not('id', 'in', `(${ids.map((id) => `"${id.replace(/"/g, '')}"`).join(',')})`)
        : await deleteQuery.neq('id', '');
      if (deleteError && isNetworkOrFetchError(deleteError)) markSupabaseOffline();
      if (rows.length) {
        const { error } = await client.from('oil_route_distances').upsert(rows, { onConflict: 'id' });
        if (error && isNetworkOrFetchError(error)) markSupabaseOffline();
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }
}

export async function getOilDueCount(): Promise<number> {
  const [vehicles, changes, distances, operations] = await Promise.all([
    getVehicles(), getOilChanges(), getOilRouteDistances(), getOperations(),
  ]);
  const { oilDueCount, oilStateFor, routeKmSinceOilChange } = await import('../utils/oilTracking');
  const routeKmByVehicle = new Map<string, number>();
  for (const v of vehicles) {
    const last = oilStateFor(v, changes).lastChange;
    routeKmByVehicle.set(v.id, routeKmSinceOilChange(v.id, last, operations, distances, v.oil_origin).km);
  }
  return oilDueCount(vehicles, changes, routeKmByVehicle);
}

/* =========================================================================
   STUDENT SUBSCRIPTIONS (اشتراكات الطلبة)
   ========================================================================= */

/**
 * The subscriptions of a period, oldest first.
 *
 * These are the lines his statement prints by name: who paid, how much, and on
 * which day. Nothing else in the app holds them, so this table is the only
 * source for the subscriptions half of his statement.
 */
/* =========================================================================
   STUDENT SUBSCRIPTIONS (the ledger: one row per registration)
   ========================================================================= */

/** The student ledger is money, so it lives in Supabase only.
 *
 * Every other table here keeps a browser copy and pushes up the rows the cloud
 * does not have yet. For money that is exactly how a deleted row comes back and
 * a total stops matching the database, so the ledger keeps no local copy at
 * all: when the database cannot be reached the screen says so and refuses to
 * save, instead of saving into the browser and looking settled.
 */
export const STUDENT_LEDGER_OFFLINE_MESSAGE =
  'مش قادر أوصل لقاعدة البيانات. اشتراكات الطلبة بتتحفظ في السحابة بس، فمحتاج نت عشان تفتحها أو تحفظ فيها.';

export const STUDENT_LEDGER_MISSING_TABLE_MESSAGE =
  'جدول اشتراكات الطلبة مش موجود في قاعدة البيانات. متشغّلش ملف السكيما الكامل لو المشروع شغال وفيه بيانات؛ محتاج ملف migration إضافي. كلّم صاحب المنظومة.';

/** The remainder is computed by the database; sending it back is rejected. */
export function stripComputedSubscriptionFields(
  row: Partial<StudentSubscription>
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...row };
  delete copy.remaining_amount;
  delete copy.created_at;
  return copy;
}

function subscriptionError(error: any): Error {
  if (isTableMissingError(error)) return new Error(STUDENT_LEDGER_MISSING_TABLE_MESSAGE);
  if (isNetworkOrFetchError(error)) return new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  logUserError('student-subscriptions', error);
  return new Error(arabicUserError(error, 'قاعدة البيانات رفضت العملية. راجع البيانات وحاول تاني.'));
  return new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
}

export async function getStudentSubscriptions(filters?: {
  from?: string;
  to?: string;
  termId?: string;
}): Promise<StudentSubscription[]> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  }

  const query = client
    .from('student_subscriptions')
    .select('*')
    .order('date', { ascending: false })
    .order('student_name', { ascending: true });
  const { data, error } = await runPagedQuery(query);
  if (error) {
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    if (isTableMissingError(error)) markTableMissing('student_subscriptions');
    throw subscriptionError(error);
  }

  const from = filters?.from;
  const to = filters?.to;
  return ((data || []) as StudentSubscription[])
    .filter((row) => (!from || row.date >= from) && (!to || row.date <= to))
    .filter((row) => !filters?.termId || (row.term_id || 'term-1-2026-2027') === filters.termId)
    .sort((a, b) => b.date.localeCompare(a.date) || a.student_name.localeCompare(b.student_name));
}

export async function addStudentSubscription(
  input: StudentSubscriptionInput
): Promise<StudentSubscription> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  }

  const row = stripComputedSubscriptionFields({
    ...input,
    id: input.id || generateId(),
    student_name: String(input.student_name || '').trim(),
    amount: Number(input.amount) || 0,
    paid_amount: Number(input.paid_amount) || 0,
  });

  const { data, error } = await safeSupabaseInsert<StudentSubscription>('student_subscriptions', row);
  if (error || !data) {
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    throw subscriptionError(error);
  }
  return data;
}

export async function updateStudentSubscription(
  id: string,
  updates: Partial<StudentSubscription>
): Promise<StudentSubscription> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  }

  const clean: Record<string, unknown> = stripComputedSubscriptionFields(updates);
  if (clean.student_name !== undefined) clean.student_name = String(clean.student_name).trim();
  if (clean.amount !== undefined) clean.amount = Number(clean.amount) || 0;
  if (clean.paid_amount !== undefined) clean.paid_amount = Number(clean.paid_amount) || 0;

  const { data, error } = await safeSupabaseUpdate<StudentSubscription>(
    'student_subscriptions',
    id,
    clean
  );
  if (error || !data) {
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    throw subscriptionError(error);
  }
  return data;
}

export async function deleteStudentSubscription(id: string): Promise<boolean> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  }

  const { success, error } = await safeSupabaseDelete('student_subscriptions', id);
  if (!success) {
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    throw subscriptionError(error);
  }
  return true;
}

/* =========================================================================
   UNIVERSITY SUBSCRIPTIONS: terms, withdrawals, expenses, debts, form rows
   Owner-only money like the student ledger: cloud only, no browser copy.
   Terms are the one exception for reading: before the final schema is run
   (or offline) the section still opens on the seeded first term, and a term
   added then is remembered on this device until the table exists.
   ========================================================================= */

const LOCAL_TERMS_KEY = 'marsilia_academic_terms_local';
// The first term was deleted with all its data (2026-12-31); the fallback
// is the second term, never the deleted one. Rows with no term_id are old
// first-term rows, so they map to the deleted id and stay hidden.
export const DELETED_FIRST_TERM_ID = 'term-1-2026-2027';
export const DEFAULT_ACADEMIC_TERM: AcademicTerm = {
  id: 'term-2-2026-2027',
  name: 'الترم الثاني',
  academic_year: '2026/2027',
  is_active: true,
  sort_order: 2,
};

function readLocalTerms(): AcademicTerm[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_TERMS_KEY) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) {
      const kept = (parsed as AcademicTerm[]).filter((t) => t.id !== DELETED_FIRST_TERM_ID);
      if (kept.length > 0) return kept;
    }
  } catch { /* fall through to the seed */ }
  return [{ ...DEFAULT_ACADEMIC_TERM }];
}

function writeLocalTerms(terms: AcademicTerm[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LOCAL_TERMS_KEY, JSON.stringify(terms));
  } catch { /* device memory is best effort */ }
}

export async function getAcademicTerms(): Promise<AcademicTerm[]> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client || isTableMissing('academic_terms')) return readLocalTerms();
  const query = client.from('academic_terms').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  const { data, error } = await runPagedQuery(query);
  if (error) {
    if (isTableMissingError(error)) markTableMissing('academic_terms');
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    return readLocalTerms();
  }
  const rows = (data || []) as AcademicTerm[];
  if (rows.length === 0) return readLocalTerms();
  writeLocalTerms(rows);
  return rows;
}

export async function saveAcademicTerm(input: AcademicTermInput): Promise<AcademicTerm> {
  const row: AcademicTerm = {
    ...input,
    id: input.id || generateId(),
    name: String(input.name || '').trim(),
    academic_year: String(input.academic_year || '').trim(),
    sort_order: Number(input.sort_order) || 1,
  };
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isTableMissing('academic_terms')) {
    const { data, error } = await safeSupabaseInsert<AcademicTerm>('academic_terms', { ...row });
    if (!error && data) {
      const terms = readLocalTerms().filter((t) => t.id !== row.id);
      writeLocalTerms([...terms, data].sort((a, b) => a.sort_order - b.sort_order));
      return data;
    }
    if (isTableMissingError(error)) markTableMissing('academic_terms');
    else if (!isNetworkOrFetchError(error)) throw subscriptionError(error);
  }
  const terms = readLocalTerms().filter((t) => t.id !== row.id);
  const next = [...terms, row].sort((a, b) => a.sort_order - b.sort_order);
  writeLocalTerms(next);
  return row;
}

async function listOwnerTable<T>(table: string, termId?: string): Promise<T[]> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  if (isTableMissing(table)) return [];
  const query = client.from(table).select('*').order('created_at', { ascending: false });
  const { data, error } = await runPagedQuery(query);
  if (error) {
    if (isTableMissingError(error)) { markTableMissing(table); return []; }
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    throw subscriptionError(error);
  }
  const rows = (data || []) as (T & { term_id?: string | null })[];
  return termId ? rows.filter((r) => (r.term_id || DELETED_FIRST_TERM_ID) === termId) : rows;
}

async function insertOwnerRow<T>(table: string, input: Record<string, unknown>): Promise<T> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  const row = { ...input, id: (input.id as string) || generateId() };
  delete (row as any).remaining_amount;
  delete (row as any).created_at;
  delete (row as any).updated_at;
  const { data, error } = await safeSupabaseInsert<T>(table, row);
  if (error || !data) {
    if (isTableMissingError(error)) markTableMissing(table);
    if (isNetworkOrFetchError(error)) markSupabaseOffline();
    throw subscriptionError(error);
  }
  return data;
}

async function updateOwnerRow<T>(table: string, id: string, updates: Record<string, unknown>): Promise<T> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  const clean = { ...updates };
  delete (clean as any).remaining_amount;
  delete (clean as any).created_at;
  const { data, error } = await safeSupabaseUpdate<T>(table, id, clean);
  if (error || !data) throw subscriptionError(error);
  return data;
}

async function deleteOwnerRow(table: string, id: string): Promise<boolean> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) throw new Error(STUDENT_LEDGER_OFFLINE_MESSAGE);
  const { success, error } = await safeSupabaseDelete(table, id);
  if (!success) throw subscriptionError(error);
  return true;
}

export const getStudentWithdrawals = (termId?: string) => listOwnerTable<StudentWithdrawal>('student_withdrawals', termId);
export const addStudentWithdrawal = (input: StudentWithdrawalInput) => insertOwnerRow<StudentWithdrawal>('student_withdrawals', { ...input });
export const updateStudentWithdrawal = (id: string, updates: Partial<StudentWithdrawal>) => updateOwnerRow<StudentWithdrawal>('student_withdrawals', id, { ...updates });
export const deleteStudentWithdrawal = (id: string) => deleteOwnerRow('student_withdrawals', id);

export const getUniversityExpenses = (termId?: string) => listOwnerTable<UniversityExpense>('university_expenses', termId);
export const addUniversityExpense = (input: UniversityExpenseInput) => insertOwnerRow<UniversityExpense>('university_expenses', { ...input });
export const updateUniversityExpense = (id: string, updates: Partial<UniversityExpense>) => updateOwnerRow<UniversityExpense>('university_expenses', id, { ...updates });
export const deleteUniversityExpense = (id: string) => deleteOwnerRow('university_expenses', id);

export const getExternalDebts = (termId?: string) => listOwnerTable<ExternalDebt>('external_debts', termId);
export const addExternalDebt = (input: ExternalDebtInput) => insertOwnerRow<ExternalDebt>('external_debts', { ...input });
export const updateExternalDebt = (id: string, updates: Partial<ExternalDebt>) => updateOwnerRow<ExternalDebt>('external_debts', id, { ...updates });
export const deleteExternalDebt = (id: string) => deleteOwnerRow('external_debts', id);

export const getUniversityExpenseItems = (termId?: string) => listOwnerTable<UniversityExpenseItem>('university_expense_items', termId);
export const addUniversityExpenseItem = (input: UniversityExpenseItemInput) => insertOwnerRow<UniversityExpenseItem>('university_expense_items', { ...input });
export const updateUniversityExpenseItem = (id: string, updates: Partial<UniversityExpenseItem>) => updateOwnerRow<UniversityExpenseItem>('university_expense_items', id, { ...updates });
export const deleteUniversityExpenseItem = (id: string) => deleteOwnerRow('university_expense_items', id);

export const getPostChequeWithdrawals = (termId?: string) => listOwnerTable<PostChequeWithdrawal>('post_cheque_withdrawals', termId);
export const addPostChequeWithdrawal = (input: PostChequeWithdrawalInput) => insertOwnerRow<PostChequeWithdrawal>('post_cheque_withdrawals', { ...input });
export const updatePostChequeWithdrawal = (id: string, updates: Partial<PostChequeWithdrawal>) => updateOwnerRow<PostChequeWithdrawal>('post_cheque_withdrawals', id, { ...updates });
export const deletePostChequeWithdrawal = (id: string) => deleteOwnerRow('post_cheque_withdrawals', id);

export const getFormRegistrations = (termId?: string) => listOwnerTable<FormRegistration>('form_registrations', termId);
export const addFormRegistration = (input: FormRegistrationInput) => insertOwnerRow<FormRegistration>('form_registrations', { ...input });
export const updateFormRegistration = (id: string, updates: Partial<FormRegistration>) => updateOwnerRow<FormRegistration>('form_registrations', id, { ...updates });
export const deleteFormRegistration = (id: string) => deleteOwnerRow('form_registrations', id);

/* =========================================================================
   WALLET TRANSACTIONS (Cumulative Running Balance)
   ========================================================================= */
// The rule itself lives in walletLedger.ts, together with the running-balance maths,
// so the wallet screen, the reports and this layer cannot drift apart.
export { isCreditWalletTx, getWalletBalance } from './walletLedger';

function ensureWalletOrderSeq(list: WalletTransaction[]): WalletTransaction[] {
  let maxSeq = 0;
  for (const t of list) {
    if (typeof t.order_seq === 'number' && t.order_seq > maxSeq) {
      maxSeq = t.order_seq;
    }
  }
  let modified = false;
  const result = list.map((t) => {
    if (typeof t.order_seq !== 'number') {
      modified = true;
      maxSeq += 1;
      return { ...t, order_seq: maxSeq };
    }
    return t;
  });
  if (modified) {
    setLocalRaw(STORAGE_KEYS.WALLET_TRANSACTIONS, result);
    memoryStore[STORAGE_KEYS.WALLET_TRANSACTIONS] = [...result];
  }
  return result;
}

export async function getWalletTransactions(filters?: {
  type?: 'in' | 'out';
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  page?: number;
  pageSize?: number;
}): Promise<WalletTransaction[]> {
  const limit = filters?.limit || filters?.pageSize;
  const offset = filters?.offset ?? (filters?.page && limit ? (filters.page - 1) * limit : 0);

  let rawList = ensureWalletOrderSeq(getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS, []));

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const query = client
        .from('wallet_transactions')
        .select('*')
        .order('date', { ascending: true })
        .order('created_at', { ascending: true });
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        const merged = mergeRemoteAndLocal<WalletTransaction>(data, STORAGE_KEYS.WALLET_TRANSACTIONS, 'wallet_transactions');
        rawList = ensureWalletOrderSeq(merged);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  // Always sort: primary by date (e.g. 14 then 15), secondary strictly by entry order (order_seq)
  const sorted = [...rawList].sort((a, b) => {
    const cmpDate = (a.date || '').localeCompare(b.date || '');
    if (cmpDate !== 0) return cmpDate;
    return (a.order_seq || 0) - (b.order_seq || 0);
  });

  // Balances are rebuilt from the rows by the one shared ledger helper. Never clamp:
  // a negative balance is real money owed.
  const mapped = computeWalletLedger(sorted).rows;

  let filtered = mapped;
  if (filters?.type) {
    filtered = filtered.filter((t) =>
      filters.type === 'in' ? isCreditWalletTx(t) : !isCreditWalletTx(t)
    );
  }
  if (filters?.startDate) {
    filtered = filtered.filter((t) => t.date >= filters.startDate!);
  }
  if (filters?.endDate) {
    filtered = filtered.filter((t) => t.date <= filters.endDate!);
  }

  return limit !== undefined ? filtered.slice(offset, offset + limit) : filtered;
}

export async function getCurrentWalletBalance(): Promise<number> {
  const txs = await getWalletTransactions();
  if (txs.length === 0) return 0;
  return txs[txs.length - 1].balance_after ?? 0;
}

export async function createWalletTransaction(
  item: Omit<WalletTransaction, 'id' | 'balance_after' | 'created_at'>
): Promise<WalletTransaction> {
  const rawList = ensureWalletOrderSeq(getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS, []));
  const maxSeq = rawList.reduce((max, t) => Math.max(max, t.order_seq || 0), 0);
  const amt = toNumber(item.amount);
  const fee = toNumber(item.service_fee);
  const isCredit = isCreditWalletTx(item);
  // The balance is computed from the rows already loaded here, instead of fetching the
  // whole wallet again just to read one number.
  const currentBalance = computeWalletLedger(rawList).balance;
  const newBalance = isCredit ? currentBalance + amt - fee : currentBalance - (amt + fee);

  const newItem: WalletTransaction = {
    ...item,
    amount: amt,
    service_fee: fee,
    order_seq: maxSeq + 1,
    balance_after: newBalance,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<WalletTransaction>('wallet_transactions', newItem);
      if (!error && data) {
        rawList.push(data);
        setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, rawList, true);
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting wallet transaction:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('wallet_transactions', newItem);
  rawList.push(newItem);
  setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, rawList, true);
  return newItem;
}

export async function updateWalletTransaction(
  id: string,
  updates: Partial<WalletTransaction>
): Promise<WalletTransaction | null> {
  if (updates.amount !== undefined) {
    updates.amount = Number(updates.amount) || 0;
  }
  if (updates.service_fee !== undefined) {
    updates.service_fee = Number(updates.service_fee) || 0;
  }

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<WalletTransaction>('wallet_transactions', id, updates);
      if (!error && data) {
        const list = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
        const idx = list.findIndex((w) => w.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, list, true);
        }
        return data;
      }
      if (error) {
        console.warn('Supabase notice updating wallet transaction:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  const list = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
  const idx = list.findIndex((w) => w.id === id);
  if (idx !== -1) {
    list[idx] = { ...list[idx], ...updates };
    setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, list, true);
    return list[idx];
  }
  return null;
}

export async function deleteWalletTransaction(id: string): Promise<boolean> {
  const client = getActiveClient();
  let confirmed = true;
  if (isSupabaseConfigured() && client) {
    if (isSupabaseConnectionOffline()) {
      enqueueWrite({ table: 'wallet_transactions', op: 'delete', targetId: id });
      confirmed = false;
    } else {
      try {
        const { success } = await safeSupabaseDelete('wallet_transactions', id);
        confirmed = success;
      } catch (err) {
        if (isNetworkOrFetchError(err)) markSupabaseOffline();
        confirmed = false;
      }
    }
  }

  const list = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
  const filtered = list.filter((w) => w.id !== id);
  setLocal(STORAGE_KEYS.WALLET_TRANSACTIONS, filtered, true);
  return confirmed;
}

/* =========================================================================
   DRIVER PAYMENTS (Linked to Wallet or direct cash)
   ========================================================================= */
export async function getDriverPayments(filterArg?: string | {
  driver_id?: string;
  startDate?: string;
  endDate?: string;
  start_date?: string;
  end_date?: string;
}): Promise<DriverPayment[]> {
  const filters = typeof filterArg === 'string' ? { driver_id: filterArg } : filterArg;
  const sDate = filters?.startDate || filters?.start_date;
  const eDate = filters?.endDate || filters?.end_date;

  const cachedAll = getCached<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
  if (cachedAll) {
    return cachedAll
      .filter((p) => {
        if (filters?.driver_id && p.driver_id !== filters.driver_id) return false;
        if (sDate && p.date < sDate) return false;
        if (eDate && p.date > eDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  let list: DriverPayment[] = [];

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('driver_payments').select('*').order('date', { ascending: false });
      if (filters?.driver_id) query = query.eq('driver_id', filters.driver_id);
      if (sDate) query = query.gte('date', sDate);
      if (eDate) query = query.lte('date', eDate);

      const { data, error } = await runPagedQuery(query);
      if (!error && data) {
        if (!filters?.driver_id && !sDate && !eDate) {
          list = mergeRemoteAndLocal<DriverPayment>(data, STORAGE_KEYS.DRIVER_PAYMENTS, 'driver_payments');
          setCached(STORAGE_KEYS.DRIVER_PAYMENTS, list);
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) {
          markSupabaseOffline();
          console.warn('[Supabase] Offline/unreachable during getDriverPayments. Using local storage.');
        } else if (isTableMissingError(error)) {
          markTableMissing('driver_payments');
          console.warn('[Supabase] Table "driver_payments" not found. Using local storage.');
        } else if (error) {
          console.warn('Notice fetching driver payments from Supabase:', error.message || error);
        }
        list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
        setCached(STORAGE_KEYS.DRIVER_PAYMENTS, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for driver payments:', err);
      list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
      setCached(STORAGE_KEYS.DRIVER_PAYMENTS, list);
    }
  } else {
    list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
    setCached(STORAGE_KEYS.DRIVER_PAYMENTS, list);
  }

  return list.filter((p) => {
    if (filters?.driver_id && p.driver_id !== filters.driver_id) return false;
    if (sDate && p.date < sDate) return false;
    if (eDate && p.date > eDate) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export async function createDriverPayment(
  item: Omit<DriverPayment, 'id' | 'created_at'>,
  _driverName?: string
): Promise<DriverPayment> {
  requireDriverId(item.driver_id, 'الدفعة');
  const amt = toNumber(item.amount);

  const newItem: DriverPayment = {
    ...item,
    amount: amt,
    wallet_transaction_id: item.wallet_transaction_id,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<DriverPayment>('driver_payments', newItem);
      if (!error && data) {
        const list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
        list.unshift(data);
        setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, list, true);
        return data;
      }
      if (error) {
        console.warn('Supabase notice inserting driver payment:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  queuePendingInsert('driver_payments', newItem);
  const list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, list, true);
  return newItem;
}

export async function updateDriverPayment(
  id: string,
  updates: Partial<DriverPayment>
): Promise<DriverPayment | null> {
  if (updates.amount !== undefined) {
    updates.amount = Number(updates.amount) || 0;
  }

  let result: DriverPayment | null = null;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isTableMissing('driver_payments')) {
    const { data, error } = await safeSupabaseUpdate<DriverPayment>('driver_payments', id, updates);
    if (!error && data) {
      const list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
      const idx = list.findIndex((p) => p.id === id);
      if (idx !== -1) {
        list[idx] = data;
        setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, list, true);
      }
      result = data;
    } else {
      if (isTableMissingError(error)) {
        markTableMissing('driver_payments');
      } else if (error) {
        console.warn('Notice updating driver payment in Supabase:', error.message || error);
      }
    }
  }

  if (!result) {
    const list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
    const index = list.findIndex((p) => p.id === id);
    if (index !== -1) {
      list[index] = { ...list[index], ...updates };
      setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, list, true);
      result = list[index];
    }
  }

  return result;
}

export async function deleteDriverPayment(id: string): Promise<boolean> {
  const client = getActiveClient();
  let confirmed = true;
  if (isSupabaseConfigured() && client) {
    if (isSupabaseConnectionOffline()) {
      enqueueWrite({ table: 'driver_payments', op: 'delete', targetId: id });
      confirmed = false;
    } else {
      try {
        const { success } = await safeSupabaseDelete('driver_payments', id);
        confirmed = success;
      } catch (err) {
        if (isNetworkOrFetchError(err)) markSupabaseOffline();
        confirmed = false;
      }
    }
  }

  const list = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
  const filtered = list.filter((p) => p.id !== id);
  setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, filtered, true);
  return confirmed;
}

/* =========================================================================
   WEEKLY SETTLEMENT PERSISTENCE & HISTORY
   ========================================================================= */
export async function getWeeklySettlements(): Promise<WeeklySettlementRecord[]> {
  const cached = getCached<WeeklySettlementRecord>(STORAGE_KEYS.WEEKLY_SETTLEMENTS);
  if (cached) return cached;

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline() && !isTableMissing('weekly_settlements')) {
    try {
      const { data, error } = await runPagedQuery<WeeklySettlementRecord>(
        client.from('weekly_settlements').select('*').order('settled_at', { ascending: false })
      );
      if (!error && Array.isArray(data)) {
        const merged = mergeRemoteAndLocal<WeeklySettlementRecord>(
          data,
          STORAGE_KEYS.WEEKLY_SETTLEMENTS,
          'weekly_settlements'
        );
        setCached(STORAGE_KEYS.WEEKLY_SETTLEMENTS, merged);
        return merged;
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        console.warn('[Supabase] Offline/unreachable during getWeeklySettlements. Using local storage.');
      } else if (isTableMissingError(error)) {
        markTableMissing('weekly_settlements');
        console.warn('[Supabase] Table "weekly_settlements" missing. Run the SQL in the Supabase setup screen.');
      } else if (error) {
        console.warn('Notice fetching weekly settlements from Supabase:', error.message || error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('Offline fallback for weekly settlements:', err);
    }
  }

  const localList = getLocal<WeeklySettlementRecord>(STORAGE_KEYS.WEEKLY_SETTLEMENTS, []);
  setCached(STORAGE_KEYS.WEEKLY_SETTLEMENTS, localList);
  return localList;
}

/**
 * Saves a weekly settlement to Supabase and to the device.
 *
 * The settlement is the record of money paid to a driver, so it is written to the
 * cloud first and only mirrored locally. When the write cannot reach Supabase the
 * safe wrappers park it in the durable write queue, and `synced: false` tells the
 * caller it must not report a clean save.
 */
export async function createWeeklySettlement(
  item: Omit<WeeklySettlementRecord, 'id' | 'created_at'>
): Promise<WeeklySettlementRecord & { synced?: boolean }> {
  const newItem: WeeklySettlementRecord = {
    ...item,
    id: `settle_${item.driver_id}_${item.start_date}_${item.end_date}`,
    created_at: new Date().toISOString(),
  };

  let synced = false;
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<WeeklySettlementRecord>('weekly_settlements', newItem);
      if (!error && data) {
        synced = true;
      } else if (error) {
        console.warn('Supabase notice inserting weekly settlement:', error);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  if (!synced) queuePendingInsert('weekly_settlements', newItem);

  const list = getLocal<WeeklySettlementRecord>(STORAGE_KEYS.WEEKLY_SETTLEMENTS, []);
  // Remove any existing settlement for same driver and range
  const filtered = list.filter(
    (s) => !(s.driver_id === item.driver_id && s.start_date === item.start_date && s.end_date === item.end_date)
  );
  filtered.push(newItem);
  setLocal(STORAGE_KEYS.WEEKLY_SETTLEMENTS, filtered, true);
  return { ...newItem, synced };
}

/* =========================================================================
   APPROVING A WEEK
   ========================================================================= */

export interface SettleDriverWeekInput {
  driverId: string;
  startDate: string;
  endDate: string;
  operationIds: string[];
  expenseIds: string[];
  paymentUpdates: { id: string; amount: number; notes?: string }[];
  grossDue: number;
  advancesDeducted: number;
  carriedOver: number;
  netPaid: number;
  notes?: string;
  nextWeekDate: string;
  settledAt: string;
}

export interface SettleDriverWeekResult {
  ok: boolean;
  message: string;
  settlement?: WeeklySettlementRecord;
  carriedPaymentId?: string;
  counts?: { operations: number; expenses: number; payments: number };
}

/**
 * Approves one driver's week.
 *
 * This is the moment money stops being provisional: the week's operations are
 * marked settled, its expenses marked paid, what is left over is carried into
 * the next week as a named advance, and the settlement row is written. All of
 * it happens inside one database transaction (settle_driver_week), so a
 * half-approved week cannot exist.
 *
 * Nothing is written on this device unless the cloud confirms it. A settlement
 * that exists only in this browser is a settlement nobody can prove, so a
 * missing connection is reported as a refusal, never as a quiet local save.
 */
export async function settleDriverWeek(
  input: SettleDriverWeekInput
): Promise<SettleDriverWeekResult> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    return {
      ok: false,
      message: 'الموافقة على التصفية محتاجة الاتصال بالسحابة، وربط السحابة مش متظبط على الجهاز ده.',
    };
  }
  if (isSupabaseConnectionOffline()) {
    return {
      ok: false,
      message: 'مفيش اتصال بالسحابة دلوقتي. التصفية مش بتتحفظ على الجهاز لوحده، جرب تاني لما النت يرجع.',
    };
  }

  try {
    const { data, error } = await client.rpc('settle_driver_week', {
      p_driver_id: input.driverId,
      p_start_date: input.startDate,
      p_end_date: input.endDate,
      p_operation_ids: input.operationIds,
      p_expense_ids: input.expenseIds,
      p_payment_updates: input.paymentUpdates,
      p_gross_due: input.grossDue,
      p_advances_deducted: input.advancesDeducted,
      p_carried_over: input.carriedOver,
      p_net_paid: input.netPaid,
      p_notes: input.notes || '',
      p_next_week_date: input.nextWeekDate,
      p_settled_at: input.settledAt,
    });

    if (error) {
      const raw = `${error.code || ''} ${error.message || ''}`;
      if (/PGRST202|Could not find the function|schema cache/i.test(raw)) {
        return {
          ok: false,
          message:
            'دالة التصفية مش موجودة في قاعدة البيانات. متشغّلش ملف السكيما الكامل لو المشروع شغال وفيه بيانات؛ محتاج ملف migration إضافي. كلّم صاحب المنظومة.',
        };
      }
      if (raw.includes('متصفّى قبل كده')) {
        return { ok: false, message: error.message || 'الأسبوع ده متصفّى قبل كده.' };
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        return {
          ok: false,
          message: 'الاتصال بالسحابة اتقطع قبل ما التصفية تتسجل. مفيش حاجة اتغيرت، جرب تاني.',
        };
      }
      console.warn('settle_driver_week failed:', error);
      return {
        ok: false,
        message: arabicUserError(error, 'التصفية ما اتحفظتش. مفيش حاجة اتغيرت، جرب تاني.'),
      };
    }

    const payload = (data || {}) as {
      settlement?: WeeklySettlementRecord;
      carried_payment_id?: string;
      operations_updated?: number;
      expenses_updated?: number;
      payments_updated?: number;
    };
    const settlement = payload.settlement;
    if (!settlement) {
      return {
        ok: false,
        message: 'السحابة ردت من غير تسوية محفوظة، فمفيش حاجة اتسجلت. جرب تاني.',
      };
    }

    // The cloud is the record now; mirror it here so the screens agree with it.
    const settlements = getLocal<WeeklySettlementRecord>(
      STORAGE_KEYS.WEEKLY_SETTLEMENTS,
      []
    ).filter(
      (s) =>
        !(
          s.driver_id === settlement.driver_id &&
          s.start_date === settlement.start_date &&
          s.end_date === settlement.end_date
        )
    );
    settlements.push(settlement);
    setLocal(STORAGE_KEYS.WEEKLY_SETTLEMENTS, settlements, true);

    if (input.operationIds.length > 0) {
      const ops = getLocal<Operation>(STORAGE_KEYS.OPERATIONS, []);
      const opSet = new Set(input.operationIds);
      let touched = false;
      for (const op of ops) {
        if (opSet.has(op.id) && !op.is_settled) {
          op.is_settled = true;
          touched = true;
        }
      }
      if (touched) setLocal(STORAGE_KEYS.OPERATIONS, ops, false);
    }

    if (input.expenseIds.length > 0) {
      const exps = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
      const expSet = new Set(input.expenseIds);
      let touched = false;
      for (const exp of exps) {
        if (expSet.has(exp.id) && (!exp.is_paid || exp.status !== 'paid')) {
          exp.is_paid = true;
          exp.status = 'paid';
          touched = true;
        }
      }
      if (touched) setLocal(STORAGE_KEYS.DRIVER_EXPENSES, exps, false);
    }

    invalidateCache(STORAGE_KEYS.WEEKLY_SETTLEMENTS);
    invalidateCache(STORAGE_KEYS.DRIVER_PAYMENTS);

    return {
      ok: true,
      settlement,
      carriedPaymentId: payload.carried_payment_id,
      counts: {
        operations: payload.operations_updated || 0,
        expenses: payload.expenses_updated || 0,
        payments: payload.payments_updated || 0,
      },
      message: 'اتسجلت التصفية في السحابة.',
    };
  } catch (err) {
    if (isNetworkOrFetchError(err)) {
      markSupabaseOffline();
      return {
        ok: false,
        message: 'الاتصال بالسحابة اتقطع قبل ما التصفية تتسجل. مفيش حاجة اتغيرت، جرب تاني.',
      };
    }
    console.error('settle_driver_week threw:', err);
    return { ok: false, message: 'حصل خطأ غير متوقع والتصفية ما اتحفظتش. جرب تاني.' };
  }
}

/* =========================================================================
   THE CHANGE LOG
   ========================================================================= */

export interface AuditEntry {
  id: number;
  at: string;
  actor_email: string;
  table_name: string;
  row_id: string;
  action: 'insert' | 'update' | 'delete';
  before_row: Record<string, any> | null;
  after_row: Record<string, any> | null;
  changed_columns: string[] | null;
  reason: string;
  group_id: string;
}

export interface AuditLogResult {
  ok: boolean;
  message?: string;
  entries: AuditEntry[];
  hasMore: boolean;
}

/**
 * Reads the change log, newest first.
 *
 * The log lives only in the cloud: it is written by database triggers, so a
 * copy on this device would be a different record and would invite the reader to
 * trust it. When it cannot be read the screen says so instead of showing a
 * short, reassuring list.
 */
export async function getAuditLog(
  options: {
    limit?: number;
    includeAdditions?: boolean;
    onlyDeletes?: boolean;
    tables?: string[];
  } = {}
): Promise<AuditLogResult> {
  const limit = Math.max(10, Math.min(500, options.limit ?? 50));
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    return {
      ok: false,
      entries: [],
      hasMore: false,
      message: 'سجل التعديلات محتاج الاتصال بالسحابة، وربط السحابة مش متظبط على الجهاز ده.',
    };
  }
  if (isSupabaseConnectionOffline()) {
    return {
      ok: false,
      entries: [],
      hasMore: false,
      message: 'مفيش اتصال بالسحابة دلوقتي. السجل بيتقرأ من السحابة، جرب تاني لما النت يرجع.',
    };
  }
  if (isTableMissing('audit_log')) {
    return {
      ok: false,
      entries: [],
      hasMore: false,
      message: 'جدول سجل التدقيق مش موجود في قاعدة البيانات. متشغّلش ملف السكيما الكامل لو المشروع شغال وفيه بيانات؛ محتاج ملف migration إضافي. كلّم صاحب المنظومة.',
    };
  }

  try {
    let query = client
      .from('audit_log')
      .select('*')
      .order('id', { ascending: false })
      .limit(limit + 1);
    if (options.onlyDeletes) {
      query = query.eq('action', 'delete');
    } else if (!options.includeAdditions) {
      query = query.in('action', ['update', 'delete']);
    }
    if (options.tables && options.tables.length > 0) {
      query = query.in('table_name', options.tables);
    }
    const { data, error } = await query;

    if (error) {
      if (isTableMissingError(error)) {
        markTableMissing('audit_log');
        return {
          ok: false,
          entries: [],
          hasMore: false,
          message:
            'جدول سجل التدقيق مش موجود في قاعدة البيانات. متشغّلش ملف السكيما الكامل لو المشروع شغال وفيه بيانات؛ محتاج ملف migration إضافي. كلّم صاحب المنظومة.',
        };
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        return {
          ok: false,
          entries: [],
          hasMore: false,
          message: 'مفيش اتصال بالسحابة دلوقتي. السجل بيتقرأ من السحابة، جرب تاني لما النت يرجع.',
        };
      }
      return {
        ok: false,
        entries: [],
        hasMore: false,
        message: arabicUserError(error, 'مش قادر أقرأ السجل دلوقتي. حاول تاني.'),
      };
    }

    const rows = (data || []) as AuditEntry[];
    return { ok: true, entries: rows.slice(0, limit), hasMore: rows.length > limit };
  } catch (err) {
    if (isNetworkOrFetchError(err)) {
      markSupabaseOffline();
      return {
        ok: false,
        entries: [],
        hasMore: false,
        message: 'مفيش اتصال بالسحابة دلوقتي. السجل بيتقرأ من السحابة، جرب تاني لما النت يرجع.',
      };
    }
    console.error('getAuditLog failed:', err);
    return { ok: false, entries: [], hasMore: false, message: 'حصل خطأ غير متوقع وأنا بقرأ السجل.' };
  }
}


export interface ClearLogResult {
  ok: boolean;
  message: string;
  deleted: number;
}

/**
 * Deletes every audit-log row (Ahmed, 2026-12-21, as a space precaution).
 * The database function re-checks that the caller is the owner; the trash
 * restore data goes with it, which the confirmation dialog says plainly.
 */
export async function clearAuditLog(): Promise<ClearLogResult> {
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    return { ok: false, deleted: 0, message: 'حذف السجل محتاج الاتصال بالسحابة.' };
  }
  if (isSupabaseConnectionOffline()) {
    return { ok: false, deleted: 0, message: 'مفيش اتصال بالسحابة دلوقتي. جرب تاني لما النت يرجع.' };
  }
  try {
    const { data, error } = await client.rpc('clear_audit_log');
    if (error) {
      const raw = `${error.code || ''} ${error.message || ''}`;
      if (/PGRST202|Could not find the function|schema cache/i.test(raw)) {
        return {
          ok: false,
          deleted: 0,
          message: 'دالة حذف السجل مش موجودة في قاعدة البيانات. شغّل ملف تحديث حذف السجلات مرة واحدة في Supabase.',
        };
      }
      if (isNetworkOrFetchError(error)) {
        markSupabaseOffline();
        return { ok: false, deleted: 0, message: 'مفيش اتصال بالسحابة دلوقتي. جرب تاني لما النت يرجع.' };
      }
      return { ok: false, deleted: 0, message: arabicUserError(error, 'السجل ما اتحذفش. حاول تاني.') };
    }
    const deleted = Number(data) || 0;
    return { ok: true, deleted, message: `اتحذف سجل التعديلات كله (${deleted} سطر).` };
  } catch (err) {
    if (isNetworkOrFetchError(err)) {
      markSupabaseOffline();
      return { ok: false, deleted: 0, message: 'مفيش اتصال بالسحابة دلوقتي. جرب تاني لما النت يرجع.' };
    }
    console.error('clearAuditLog failed:', err);
    return { ok: false, deleted: 0, message: 'حصل خطأ غير متوقع وأنا بحذف السجل.' };
  }
}

/**
 * The records the trash may put back.
 *
 * Only rows that stand on their own. Bringing back a driver or a car without the
 * records that pointed at it would leave those records orphaned, so that is
 * deliberately not offered here.
 */
export const RESTORABLE_TABLES = [
  'operations',
  'driver_expenses',
  'driver_payments',
  'maintenance',
  'wallet_transactions',
  'hotel_work',
  'hotel_fuel',
  'hotel_vehicle_expenses',
  'hotel_driver_advances',
  'fuel_station_payments',
  'fuel_station_oil_entries',
];

const TABLE_STORAGE_KEYS: Record<string, string> = {
  operations: STORAGE_KEYS.OPERATIONS,
  driver_expenses: STORAGE_KEYS.DRIVER_EXPENSES,
  driver_payments: STORAGE_KEYS.DRIVER_PAYMENTS,
  maintenance: STORAGE_KEYS.MAINTENANCE,
  wallet_transactions: STORAGE_KEYS.WALLET_TRANSACTIONS,
  hotel_work: STORAGE_KEYS.HOTEL_WORK,
  hotel_fuel: STORAGE_KEYS.HOTEL_FUEL,
  hotel_vehicle_expenses: STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES,
  hotel_driver_advances: STORAGE_KEYS.HOTEL_ADVANCES,
  fuel_station_payments: STORAGE_KEYS.FUEL_STATION_PAYMENTS,
  fuel_station_oil_entries: STORAGE_KEYS.FUEL_STATION_OIL,
};

export interface RestoreResult {
  ok: boolean;
  message: string;
}

/**
 * Puts a deleted record back exactly as it was.
 *
 * The row comes from the change log, which stored it whole at the moment of
 * deletion. The read paths are untouched by this: nothing was ever hidden, the
 * record simply stopped existing, and this makes it exist again. The insert is
 * itself recorded, so a restore is as visible as the delete it answers.
 */
export async function restoreDeletedRow(entry: AuditEntry): Promise<RestoreResult> {
  if (entry.action !== 'delete' || !entry.before_row) {
    return { ok: false, message: 'السطر ده مش محذوف، مفيش حاجة أرجّعها.' };
  }
  if (!RESTORABLE_TABLES.includes(entry.table_name)) {
    return { ok: false, message: 'النوع ده مش بيترجع من هنا.' };
  }
  const row = entry.before_row as Record<string, any>;
  const id = row.id ? String(row.id) : '';
  if (!id) {
    return { ok: false, message: 'السطر ده مش فيه رقم، مش هينفع أرجّعه بأمان.' };
  }

  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    return { ok: false, message: 'الاسترجاع محتاج اتصال بالسحابة.' };
  }
  if (isSupabaseConnectionOffline()) {
    return { ok: false, message: 'مفيش اتصال بالسحابة دلوقتي، جرب تاني لما النت يرجع.' };
  }

  try {
    const { data: existing, error: readError } = await client
      .from(entry.table_name)
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (readError && isNetworkOrFetchError(readError)) {
      markSupabaseOffline();
      return { ok: false, message: 'مفيش اتصال بالسحابة دلوقتي، جرب تاني لما النت يرجع.' };
    }
    if (existing) {
      return { ok: false, message: 'السطر ده موجود بالفعل، مش محتاج استرجاع.' };
    }

    const { error } = await safeSupabaseInsert(entry.table_name, row);
    if (error) {
      console.warn('restore insert failed:', error);
      return {
        ok: false,
        message: arabicUserError(error, 'الاسترجاع ما نجحش. حاول تاني.'),
      };
    }

    const key = TABLE_STORAGE_KEYS[entry.table_name];
    if (key) {
      invalidateCache(key);
      window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key } }));
    }

    return { ok: true, message: 'رجع زي ما كان.' };
  } catch (err) {
    if (isNetworkOrFetchError(err)) {
      markSupabaseOffline();
      return { ok: false, message: 'مفيش اتصال بالسحابة دلوقتي، جرب تاني لما النت يرجع.' };
    }
    console.error('restoreDeletedRow failed:', err);
    return { ok: false, message: 'حصل خطأ غير متوقع وأنا برجّع السطر.' };
  }
}

/**
 * Puts back a row the screen still holds in memory, by id, through the same
 * path the change log uses. Nothing about the row changes: same id, same fields.
 */
export async function restoreRowById(
  table: string,
  row: Record<string, any>
): Promise<RestoreResult> {
  if (!row || !row.id) {
    return { ok: false, message: 'السطر ده مش فيه رقم، مش هينفع أرجّعه بأمان.' };
  }
  const result = await restoreDeletedRow({
    action: 'delete',
    table_name: table,
    before_row: row,
  } as unknown as AuditEntry);
  if (result.ok && table === 'operations') removeDeletedOperationId(row.id);
  return result;
}

export async function deleteWeeklySettlement(id: string): Promise<boolean> {
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      await safeSupabaseDelete('weekly_settlements', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  const list = getLocal<WeeklySettlementRecord>(STORAGE_KEYS.WEEKLY_SETTLEMENTS, []);
  const filtered = list.filter((s) => s.id !== id);
  setLocal(STORAGE_KEYS.WEEKLY_SETTLEMENTS, filtered, true);
  return true;
}

export interface BatchSettlementParams {
  driverId: string;
  driverName?: string;
  startDate: string;
  endDate: string;
  operationIds: string[];
  expenseIds: string[];
  paymentUpdates?: { id: string; amount: number; notes?: string }[];
  carriedOverAdvance?: {
    amount: number;
    nextWeekDate: string;
    description: string;
    notes: string;
  };
  settlementRecord: Omit<WeeklySettlementRecord, 'id' | 'created_at'>;
}

/**
 * High-performance atomic weekly driver settlement.
 * Eliminates sequential network loops, removes UI flickering ("رعشة"),
 * batches database requests via SQL IN (...) and updates local state in a single event.
 */
// Not called anywhere. The live path is settleDriverWeek below (the settlement
// approval added in 01ff8a8); this routine is kept only because nothing in the
// repo is deleted, and reading it as live code would be a mistake.
export async function batchSettleDriverWeek(
  params: BatchSettlementParams
): Promise<WeeklySettlementRecord & { synced?: boolean }> {
  const {
    driverId,
    startDate,
    endDate,
    operationIds,
    expenseIds,
    paymentUpdates,
    carriedOverAdvance,
    settlementRecord,
  } = params;

  // 1. In-memory & local batch update for operations (Zero event spam)
  if (operationIds.length > 0) {
    const ops = getLocal<Operation>(STORAGE_KEYS.OPERATIONS, []);
    const opSet = new Set(operationIds);
    let opsModified = false;
    for (const op of ops) {
      if (opSet.has(op.id) && !op.is_settled) {
        op.is_settled = true;
        opsModified = true;
      }
    }
    if (opsModified) {
      setLocal(STORAGE_KEYS.OPERATIONS, ops, false);
    }
  }

  // 2. In-memory & local batch update for driver expenses
  if (expenseIds.length > 0) {
    const exps = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES, []);
    const expSet = new Set(expenseIds);
    let expModified = false;
    for (const exp of exps) {
      if (expSet.has(exp.id) && (!exp.is_paid || exp.status !== 'paid')) {
        exp.is_paid = true;
        exp.status = 'paid';
        expModified = true;
      }
    }
    if (expModified) {
      setLocal(STORAGE_KEYS.DRIVER_EXPENSES, exps, false);
    }
  }

  // 3. In-memory & local update for payments
  const payments = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS, []);
  if (paymentUpdates && paymentUpdates.length > 0) {
    for (const upd of paymentUpdates) {
      const target = payments.find((p) => p.id === upd.id);
      if (target) {
        target.amount = upd.amount;
        if (upd.notes) target.notes = upd.notes;
      }
    }
  }

  let createdAdvance: DriverPayment | null = null;
  if (carriedOverAdvance && carriedOverAdvance.amount > 0) {
    const newAdv: DriverPayment = {
      id: generateId(),
      driver_id: driverId,
      amount: carriedOverAdvance.amount,
      date: carriedOverAdvance.nextWeekDate,
      payment_method: 'نقدي',
      description: carriedOverAdvance.description,
      notes: carriedOverAdvance.notes,
      created_at: new Date().toISOString(),
    };
    payments.unshift(newAdv);
    createdAdvance = newAdv;
  }
  setLocal(STORAGE_KEYS.DRIVER_PAYMENTS, payments, false);

  // 4. Record settlement
  const settlements = getLocal<WeeklySettlementRecord>(STORAGE_KEYS.WEEKLY_SETTLEMENTS, []);
  const newSettlement: WeeklySettlementRecord = {
    ...settlementRecord,
    id: `settle_${driverId}_${startDate}_${endDate}`,
    created_at: new Date().toISOString(),
  };
  const filteredSettlements = settlements.filter(
    (s) => !(s.driver_id === driverId && s.start_date === startDate && s.end_date === endDate)
  );
  filteredSettlements.push(newSettlement);
  setLocal(STORAGE_KEYS.WEEKLY_SETTLEMENTS, filteredSettlements, false);

  // Invalidate in-memory caches
  invalidateCache(STORAGE_KEYS.OPERATIONS);
  invalidateCache(STORAGE_KEYS.DRIVER_EXPENSES);
  invalidateCache(STORAGE_KEYS.DRIVER_PAYMENTS);

  // 5. Push the settlement to Supabase and wait for the answer.
  // The old version fired this off in the background and returned success no matter
  // what happened, so a settlement could exist only on this device. Failures are now
  // queued for automatic retry and reported through the write queue banner.
  let synced = false;
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const remoteTasks: Promise<any>[] = [];

      if (operationIds.length > 0) {
        remoteTasks.push(
          (async () => {
            const res = await client.from('operations').update({ is_settled: true }).in('id', operationIds);
            if (res.error) {
              // Retry row by row so a failed batch still lands (and gets queued).
              for (const opId of operationIds) {
                await safeSupabaseUpdate('operations', opId, { is_settled: true });
              }
            }
          })()
        );
      }

      if (expenseIds.length > 0) {
        remoteTasks.push(
          (async () => {
            const res = await client
              .from('driver_expenses')
              .update({ is_paid: true, status: 'paid' })
              .in('id', expenseIds);
            if (res.error) {
              for (const expId of expenseIds) {
                await safeSupabaseUpdate('driver_expenses', expId, { is_paid: true, status: 'paid' });
              }
            }
          })()
        );
      }

      if (paymentUpdates && paymentUpdates.length > 0) {
        for (const upd of paymentUpdates) {
          remoteTasks.push(safeSupabaseUpdate('driver_payments', upd.id, { amount: upd.amount, notes: upd.notes }));
        }
      }

      if (createdAdvance) {
        remoteTasks.push(safeSupabaseInsert('driver_payments', createdAdvance));
      }

      remoteTasks.push(safeSupabaseInsert('weekly_settlements', newSettlement));

      const results = await Promise.all(remoteTasks);
      synced = results.every((r: any) => !r?.error);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      console.warn('[BatchSettlement] Remote sync notice:', err);
    }
  }

  if (!synced) {
    // The advance/settlement exist only on this device until the queue
    // replays them; queueing is also what keeps the next merge from
    // dropping them as stale cache. Re-upserting an identical row that did
    // land is harmless (same id, same payload).
    if (createdAdvance) queuePendingInsert('driver_payments', createdAdvance);
    queuePendingInsert('weekly_settlements', newSettlement);
  }

  // Broadcast single event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed'));
  }

  return { ...newSettlement, synced };
}

/* =========================================================================
   DYNAMIC WEEKLY SETTLEMENT CALCULATOR
   ========================================================================= */
export async function calculateWeeklySettlement(
  driverId: string,
  startDate: string,
  endDate: string
): Promise<WeeklySettlementData | null> {
  const drivers = await getDrivers();
  const driver = drivers.find((d) => d.id === driverId);
  if (!driver) return null;

  const universityOperations = await getOperations({
    driver_id: driverId,
    operation_type: 'university',
    startDate,
    endDate,
  });

  const tripOperations = await getOperations({
    driver_id: driverId,
    operation_type: 'trip',
    startDate,
    endDate,
  });

  const driverExpenses = await getDriverExpenses({
    driver_id: driverId,
    startDate,
    endDate,
  });

  const driverPayments = await getDriverPayments({
    driver_id: driverId,
    startDate,
    endDate,
  });

  const totalUniversityPay = universityOperations.reduce(
    (sum, op) => sum + (Number(op.driver_amount) || 0),
    0
  );

  const totalTripPay = tripOperations.reduce(
    (sum, op) => sum + (Number(op.driver_amount) || 0),
    0
  );

  const totalTolls = [...universityOperations, ...tripOperations].reduce(
    (sum, op) => sum + (Number(op.toll_amount) || 0),
    0
  );

  const totalExpensesReimbursement = driverExpenses.reduce(
    (sum, exp) => sum + (Number(exp.amount) || 0),
    0
  );

  const totalEntitled = totalUniversityPay + totalTripPay + totalTolls + totalExpensesReimbursement;

  const totalPaid = driverPayments.reduce(
    (sum, pay) => sum + (Number(pay.amount) || 0),
    0
  );

  const remainingBalance = totalEntitled - totalPaid;

  return {
    driver,
    startDate,
    endDate,
    universityOperations,
    tripOperations,
    driverExpenses,
    driverPayments,
    totalUniversityPay,
    totalTripPay,
    totalTolls,
    totalExpensesReimbursement,
    totalEntitled,
    totalPaid,
    remainingBalance,
  };
}

/* =========================================================================
   HOTEL WORK (شغل الفنادق: أيام العمل واليومية وحسابات المستحقات والقبض)
   ========================================================================= */
export async function getHotelWorkRecords(filters?: {
  worker_name?: string;
  hotel_name?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
}): Promise<HotelWorkRecord[]> {
  const cachedAll = getCached<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  if (cachedAll) {
    return cachedAll
      .filter((rec) => {
        if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
          return false;
        }
        if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
          return false;
        }
        if (filters?.status && filters.status !== 'all' && rec.status !== filters.status) {
          return false;
        }
        if (filters?.startDate && rec.start_date < filters.startDate) {
          return false;
        }
        if (filters?.endDate && rec.end_date > filters.endDate) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.start_date.localeCompare(a.start_date));
  }

  let list: HotelWorkRecord[] = [];

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('hotel_work').select('*').order('start_date', { ascending: false });
      if (filters?.hotel_name) query = query.eq('hotel_name', filters.hotel_name);
      if (filters?.status) query = query.eq('status', filters.status);
      if (filters?.startDate) query = query.gte('start_date', filters.startDate);
      if (filters?.endDate) query = query.lte('end_date', filters.endDate);

      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        if (!filters?.hotel_name && !filters?.status && !filters?.startDate && !filters?.endDate) {
          list = mergeRemoteAndLocal<HotelWorkRecord>(data, STORAGE_KEYS.HOTEL_WORK, 'hotel_work');
          setCached(STORAGE_KEYS.HOTEL_WORK, list);
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK, []);
        setCached(STORAGE_KEYS.HOTEL_WORK, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK, []);
      setCached(STORAGE_KEYS.HOTEL_WORK, list);
    }
  } else {
    list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK, []);
    setCached(STORAGE_KEYS.HOTEL_WORK, list);
  }

  return list.filter((rec) => {
    if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
      return false;
    }
    if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
      return false;
    }
    if (filters?.status && filters.status !== 'all' && rec.status !== filters.status) {
      return false;
    }
    if (filters?.startDate && rec.start_date < filters.startDate) {
      return false;
    }
    if (filters?.endDate && rec.end_date > filters.endDate) {
      return false;
    }
    return true;
  }).sort((a, b) => b.start_date.localeCompare(a.start_date));
}

export async function createHotelWorkRecord(
  item: Omit<HotelWorkRecord, 'id' | 'total_amount' | 'remaining_amount' | 'created_at'>
): Promise<HotelWorkRecord> {
  const days = Number(item.days_count) > 0 ? Number(item.days_count) : 1;
  const rate = Number(item.daily_rate) || 0;
  const total = days * rate;
  const paid = Number(item.paid_amount) || 0;
  const remaining = Math.max(0, total - paid);

  let status: HotelWorkRecord['status'] = 'pending';
  if (remaining <= 0 && total > 0) {
    status = 'paid';
  } else if (paid > 0) {
    status = 'partially_paid';
  }

  const newItem: HotelWorkRecord = {
    ...item,
    days_count: days,
    daily_rate: rate,
    total_amount: total,
    paid_amount: paid,
    remaining_amount: remaining,
    status: item.status || status,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<HotelWorkRecord>('hotel_work', newItem);
      if (!error && data) {
        const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
        list.unshift(data);
        setLocal(STORAGE_KEYS.HOTEL_WORK, list);
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_work insert failed:', e);
    }
  }

  queuePendingInsert('hotel_work', newItem);
  const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.HOTEL_WORK, list);
  return newItem;
}

export async function updateHotelWorkRecord(
  id: string,
  updates: Partial<HotelWorkRecord>
): Promise<HotelWorkRecord | null> {
  const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const merged = { ...current, ...updates };
  const days = Number(merged.days_count) > 0 ? Number(merged.days_count) : 1;
  const rate = Number(merged.daily_rate) || 0;
  const total = days * rate;
  let paid = Number(merged.paid_amount) || 0;
  let remaining = Math.max(0, total - paid);

  let status = merged.status;
  if (updates.status === 'paid') {
    status = 'paid';
    paid = total;
    remaining = 0;
  } else if (updates.status === 'pending') {
    status = 'pending';
    paid = 0;
    remaining = total;
  } else if (remaining <= 0 && total > 0) {
    status = 'paid';
  } else if (paid > 0 && remaining > 0) {
    status = 'partially_paid';
  } else if (paid === 0) {
    status = 'pending';
  }

  const finalUpdates: Partial<HotelWorkRecord> = {
    ...updates,
    days_count: days,
    daily_rate: rate,
    total_amount: total,
    paid_amount: paid,
    remaining_amount: remaining,
    status,
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<HotelWorkRecord>('hotel_work', id, finalUpdates);
      if (!error && data) {
        const idx = list.findIndex((r) => r.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.HOTEL_WORK, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_work update failed:', e);
    }
  }

  const idx = list.findIndex((r) => r.id === id);
  if (idx !== -1) {
    list[idx] = { ...list[idx], ...finalUpdates };
    setLocal(STORAGE_KEYS.HOTEL_WORK, list);
    return list[idx];
  }
  return null;
}

export async function deleteHotelWorkRecord(id: string): Promise<boolean> {
  const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  const filtered = list.filter((r) => r.id !== id);
  setLocal(STORAGE_KEYS.HOTEL_WORK, filtered);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('hotel_work', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

export async function payHotelWorkRecord(
  id: string,
  paymentAmount: number,
  payoutDate?: string,
  notes?: string
): Promise<HotelWorkRecord | null> {
  const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const newPaid = (current.paid_amount || 0) + Number(paymentAmount);
  const newRemaining = Math.max(0, current.total_amount - newPaid);
  const newStatus: HotelWorkRecord['status'] = newRemaining <= 0 ? 'paid' : 'partially_paid';

  const updates: Partial<HotelWorkRecord> = {
    paid_amount: newPaid,
    remaining_amount: newRemaining,
    status: newStatus,
    payout_date: payoutDate || current.payout_date || toLocalDateString(),
    notes: notes ? (current.notes ? `${current.notes} | ${notes}` : notes) : current.notes,
  };

  return updateHotelWorkRecord(id, updates);
}

export async function toggleHotelWorkPayment(id: string): Promise<HotelWorkRecord | null> {
  const list = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const isCurrentlyPaid = current.status === 'paid' || current.remaining_amount <= 0;
  const newStatus: HotelWorkRecord['status'] = isCurrentlyPaid ? 'pending' : 'paid';
  const total = (Number(current.days_count) || 1) * (Number(current.daily_rate) || 0);

  return updateHotelWorkRecord(id, {
    status: newStatus,
    paid_amount: newStatus === 'paid' ? total : 0,
    remaining_amount: newStatus === 'paid' ? 0 : total,
  });
}

/* =========================================================================
   HOTEL FUEL (تفويل الجاز / السولار لعمل الفنادق)
   ========================================================================= */
export async function getHotelFuelRecords(filters?: {
  worker_name?: string;
  hotel_name?: string;
  startDate?: string;
  endDate?: string;
}): Promise<HotelFuelRecord[]> {
  const cachedAll = getCached<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
  if (cachedAll) {
    return cachedAll
      .filter((rec) => {
        if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
          return false;
        }
        if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
          return false;
        }
        if (filters?.startDate && rec.date < filters.startDate) {
          return false;
        }
        if (filters?.endDate && rec.date > filters.endDate) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  let list: HotelFuelRecord[] = [];

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('hotel_fuel').select('*').order('date', { ascending: false });
      if (filters?.hotel_name) query = query.eq('hotel_name', filters.hotel_name);
      if (filters?.startDate) query = query.gte('date', filters.startDate);
      if (filters?.endDate) query = query.lte('date', filters.endDate);

      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        if (!filters?.hotel_name && !filters?.startDate && !filters?.endDate) {
          list = mergeRemoteAndLocal<HotelFuelRecord>(data, STORAGE_KEYS.HOTEL_FUEL, 'hotel_fuel');
          setCached(STORAGE_KEYS.HOTEL_FUEL, list);
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL, []);
        setCached(STORAGE_KEYS.HOTEL_FUEL, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL, []);
      setCached(STORAGE_KEYS.HOTEL_FUEL, list);
    }
  } else {
    list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL, []);
    setCached(STORAGE_KEYS.HOTEL_FUEL, list);
  }

  return list.filter((rec) => {
    if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
      return false;
    }
    if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
      return false;
    }
    if (filters?.startDate && rec.date < filters.startDate) {
      return false;
    }
    if (filters?.endDate && rec.date > filters.endDate) {
      return false;
    }
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export async function createHotelFuelRecord(
  item: Omit<HotelFuelRecord, 'id' | 'created_at'>
): Promise<HotelFuelRecord> {
  const liters = Number(item.fuel_liters) || 0;
  const price = Number(item.fuel_price_per_liter) || 0;
  const total = Number(item.total_cost) > 0 ? Number(item.total_cost) : liters * price;

  const newItem: HotelFuelRecord = {
    ...item,
    fuel_liters: liters,
    fuel_price_per_liter: price > 0 ? price : (liters > 0 ? total / liters : 0),
    total_cost: total,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<HotelFuelRecord>('hotel_fuel', newItem);
      if (!error && data) {
        const list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
        list.unshift(data);
        setLocal(STORAGE_KEYS.HOTEL_FUEL, list);
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_fuel insert failed:', e);
    }
  }

  queuePendingInsert('hotel_fuel', newItem);
  const list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.HOTEL_FUEL, list);
  return newItem;
}

export async function updateHotelFuelRecord(
  id: string,
  updates: Partial<HotelFuelRecord>
): Promise<HotelFuelRecord | null> {
  const list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const merged = { ...current, ...updates };
  const liters = Number(merged.fuel_liters) || 0;
  const price = Number(merged.fuel_price_per_liter) || 0;
  const total = updates.total_cost !== undefined ? Number(updates.total_cost) : (liters * price || merged.total_cost);

  const finalUpdates: Partial<HotelFuelRecord> = {
    ...updates,
    fuel_liters: liters,
    fuel_price_per_liter: price,
    total_cost: total,
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<HotelFuelRecord>('hotel_fuel', id, finalUpdates);
      if (!error && data) {
        const idx = list.findIndex((r) => r.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.HOTEL_FUEL, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_fuel update failed:', e);
    }
  }

  const idx = list.findIndex((r) => r.id === id);
  if (idx !== -1) {
    list[idx] = { ...list[idx], ...finalUpdates };
    setLocal(STORAGE_KEYS.HOTEL_FUEL, list);
    return list[idx];
  }
  return null;
}

export async function deleteHotelFuelRecord(id: string): Promise<boolean> {
  const list = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
  const filtered = list.filter((r) => r.id !== id);
  setLocal(STORAGE_KEYS.HOTEL_FUEL, filtered);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('hotel_fuel', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

/* =========================================================================
   HOTEL VEHICLE EXPENSES (مصاريف وطلبات سيارات الفنادق)
   ========================================================================= */

export async function getHotelVehicleExpenses(filters?: {
  hotel_name?: string;
  vehicle_name?: string;
  startDate?: string;
  endDate?: string;
}): Promise<HotelVehicleExpenseRecord[]> {
  const cachedAll = getCached<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
  if (cachedAll) {
    return cachedAll.filter((rec) => {
      if (filters?.hotel_name && filters.hotel_name !== 'all' && rec.hotel_name !== filters.hotel_name) return false;
      if (filters?.vehicle_name && !rec.vehicle_name.toLowerCase().includes(filters.vehicle_name.toLowerCase().trim())) return false;
      if (filters?.startDate && rec.date < filters.startDate) return false;
      if (filters?.endDate && rec.date > filters.endDate) return false;
      return true;
    });
  }

  let list: HotelVehicleExpenseRecord[] = [];
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('hotel_vehicle_expenses').select('*').order('date', { ascending: false });
      if (filters?.hotel_name && filters.hotel_name !== 'all') {
        query = query.eq('hotel_name', filters.hotel_name);
      }
      if (filters?.startDate) {
        query = query.gte('date', filters.startDate);
      }
      if (filters?.endDate) {
        query = query.lte('date', filters.endDate);
      }
      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        if (!filters?.hotel_name && !filters?.startDate && !filters?.endDate) {
          list = mergeRemoteAndLocal<HotelVehicleExpenseRecord>(data, STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, 'hotel_vehicle_expenses');
          setCached(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, []);
        setCached(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, []);
      setCached(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
    }
  } else {
    list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, []);
    setCached(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
  }

  return list.filter((rec) => {
    if (filters?.hotel_name && filters.hotel_name !== 'all' && rec.hotel_name !== filters.hotel_name) return false;
    if (filters?.vehicle_name && !rec.vehicle_name.toLowerCase().includes(filters.vehicle_name.toLowerCase().trim())) return false;
    if (filters?.startDate && rec.date < filters.startDate) return false;
    if (filters?.endDate && rec.date > filters.endDate) return false;
    return true;
  });
}

export async function createHotelVehicleExpense(
  item: Omit<HotelVehicleExpenseRecord, 'id' | 'created_at'>
): Promise<HotelVehicleExpenseRecord> {
  const newItem: HotelVehicleExpenseRecord = {
    ...item,
    amount: Number(item.amount) || 0,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<HotelVehicleExpenseRecord>('hotel_vehicle_expenses', newItem);
      if (!error && data) {
        const list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
        list.unshift(data);
        setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_vehicle_expenses insert failed:', e);
    }
  }

  queuePendingInsert('hotel_vehicle_expenses', newItem);
  const list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
  return newItem;
}

export async function updateHotelVehicleExpense(
  id: string,
  updates: Partial<HotelVehicleExpenseRecord>
): Promise<HotelVehicleExpenseRecord | null> {
  const list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const finalUpdates: Partial<HotelVehicleExpenseRecord> = {
    ...updates,
    amount: updates.amount !== undefined ? Number(updates.amount) || 0 : current.amount,
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<HotelVehicleExpenseRecord>('hotel_vehicle_expenses', id, finalUpdates);
      if (!error && data) {
        const idx = list.findIndex((r) => r.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
    }
  }

  const idx = list.findIndex((r) => r.id === id);
  if (idx !== -1) {
    list[idx] = { ...list[idx], ...finalUpdates };
    setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list);
    return list[idx];
  }
  return null;
}

export async function deleteHotelVehicleExpense(id: string): Promise<boolean> {
  const list = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
  const filtered = list.filter((r) => r.id !== id);
  setLocal(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, filtered);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('hotel_vehicle_expenses', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

/* =========================================================================
   HOTEL DRIVER ADVANCES (سلف سائقي وعمال الفنادق)
   ========================================================================= */
export async function getHotelDriverAdvances(filters?: {
  worker_name?: string;
  hotel_name?: string;
  startDate?: string;
  endDate?: string;
}): Promise<HotelDriverAdvance[]> {
  const cachedAll = getCached<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES);
  if (cachedAll) {
    return cachedAll
      .filter((rec) => {
        if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
          return false;
        }
        if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
          return false;
        }
        if (filters?.startDate && rec.date < filters.startDate) {
          return false;
        }
        if (filters?.endDate && rec.date > filters.endDate) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  let list: HotelDriverAdvance[] = [];
  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      let query = client.from('hotel_driver_advances').select('*').order('date', { ascending: false });
      if (filters?.hotel_name) query = query.eq('hotel_name', filters.hotel_name);
      if (filters?.startDate) query = query.gte('date', filters.startDate);
      if (filters?.endDate) query = query.lte('date', filters.endDate);

      const { data, error } = await runPagedQuery(query);
      if (!error && Array.isArray(data)) {
        if (!filters?.hotel_name && !filters?.startDate && !filters?.endDate) {
          list = mergeRemoteAndLocal<HotelDriverAdvance>(data, STORAGE_KEYS.HOTEL_ADVANCES, 'hotel_driver_advances');
          setCached(STORAGE_KEYS.HOTEL_ADVANCES, list);
        } else {
          list = data;
        }
      } else {
        if (isNetworkOrFetchError(error)) markSupabaseOffline();
        list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES, []);
        setCached(STORAGE_KEYS.HOTEL_ADVANCES, list);
      }
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
      list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES, []);
      setCached(STORAGE_KEYS.HOTEL_ADVANCES, list);
    }
  } else {
    list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES, []);
    setCached(STORAGE_KEYS.HOTEL_ADVANCES, list);
  }

  return list
    .filter((rec) => {
      if (filters?.worker_name && !rec.worker_name.toLowerCase().includes(filters.worker_name.toLowerCase().trim())) {
        return false;
      }
      if (filters?.hotel_name && rec.hotel_name !== filters.hotel_name) {
        return false;
      }
      if (filters?.startDate && rec.date < filters.startDate) {
        return false;
      }
      if (filters?.endDate && rec.date > filters.endDate) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function createHotelDriverAdvance(
  item: Omit<HotelDriverAdvance, 'id' | 'created_at'>
): Promise<HotelDriverAdvance> {
  const newItem: HotelDriverAdvance = {
    ...item,
    amount: Number(item.amount) || 0,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseInsert<HotelDriverAdvance>('hotel_driver_advances', newItem);
      if (!error && data) {
        const list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES);
        list.unshift(data);
        setLocal(STORAGE_KEYS.HOTEL_ADVANCES, list);
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_driver_advances insert failed:', e);
    }
  }

  queuePendingInsert('hotel_driver_advances', newItem);
  const list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES);
  list.unshift(newItem);
  setLocal(STORAGE_KEYS.HOTEL_ADVANCES, list);
  return newItem;
}

export async function updateHotelDriverAdvance(
  id: string,
  updates: Partial<HotelDriverAdvance>
): Promise<HotelDriverAdvance | null> {
  const list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES);
  const current = list.find((r) => r.id === id);
  if (!current) return null;

  const finalUpdates: Partial<HotelDriverAdvance> = {
    ...updates,
    amount: updates.amount !== undefined ? Number(updates.amount) || 0 : current.amount,
  };

  const client = getActiveClient();
  if (isSupabaseConfigured() && client && !isSupabaseConnectionOffline()) {
    try {
      const { data, error } = await safeSupabaseUpdate<HotelDriverAdvance>('hotel_driver_advances', id, finalUpdates);
      if (!error && data) {
        const idx = list.findIndex((r) => r.id === id);
        if (idx !== -1) {
          list[idx] = data;
          setLocal(STORAGE_KEYS.HOTEL_ADVANCES, list);
        }
        return data;
      }
      if (isNetworkOrFetchError(error)) markSupabaseOffline();
    } catch (e) {
      if (isNetworkOrFetchError(e)) markSupabaseOffline();
      console.warn('Supabase hotel_driver_advances update failed:', e);
    }
  }

  const idx = list.findIndex((r) => r.id === id);
  if (idx !== -1) {
    const updated = { ...list[idx], ...finalUpdates };
    list[idx] = updated;
    setLocal(STORAGE_KEYS.HOTEL_ADVANCES, list);
    return updated;
  }
  return null;
}

export async function deleteHotelDriverAdvance(id: string): Promise<boolean> {
  const list = getLocal<HotelDriverAdvance>(STORAGE_KEYS.HOTEL_ADVANCES);
  const filtered = list.filter((r) => r.id !== id);
  setLocal(STORAGE_KEYS.HOTEL_ADVANCES, filtered);

  const client = getActiveClient();
  if (isSupabaseConfigured() && client) {
    try {
      await safeSupabaseDelete('hotel_driver_advances', id);
    } catch (err) {
      if (isNetworkOrFetchError(err)) markSupabaseOffline();
    }
  }

  return true;
}

/* =========================================================================
   FULL SYSTEM BACKUP / RESTORE / DIAGNOSTICS
   ========================================================================= */

export interface SystemBackupData {
  appName: string;
  version: string;
  exportDate: string;
  exportDateFormatted: string;
  timestamp: number;
  periodFilter?: string;
  totalRecords: number;
  counts: {
    universities: number;
    drivers: number;
    vehicles: number;
    operations: number;
    driverExpenses: number;
    maintenance: number;
    walletTransactions: number;
    driverPayments: number;
    hotelWork: number;
    hotelFuel: number;
    hotelVehicleExpenses: number;
    fuelStationPayments?: number;
    fuelStationOil?: number;
  };
  data: {
    universities: University[];
    drivers: Driver[];
    vehicles: Vehicle[];
    operations: Operation[];
    driverExpenses: DriverExpense[];
    maintenance: MaintenanceRecord[];
    walletTransactions: WalletTransaction[];
    driverPayments: DriverPayment[];
    hotelWork: HotelWorkRecord[];
    hotelFuel: HotelFuelRecord[];
    hotelVehicleExpenses: HotelVehicleExpenseRecord[];
    fuelStationPayments?: FuelStationPayment[];
    fuelStationOil?: FuelStationOilEntry[];
  };
  settings: Record<string, any>;
}

export function getLocalDataCounts(): {
  universities: number;
  drivers: number;
  vehicles: number;
  operations: number;
  driverExpenses: number;
  maintenance: number;
  walletTransactions: number;
  driverPayments: number;
  hotelWork: number;
  hotelFuel: number;
  hotelVehicleExpenses: number;
  fuelStationPayments: number;
  fuelStationOil: number;
  total: number;
} {
  const counts = {
    universities: getLocal<University>(STORAGE_KEYS.UNIVERSITIES).length,
    drivers: getLocal<Driver>(STORAGE_KEYS.DRIVERS).length,
    vehicles: getLocal<Vehicle>(STORAGE_KEYS.VEHICLES).length,
    operations: getLocal<Operation>(STORAGE_KEYS.OPERATIONS).length,
    driverExpenses: getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES).length,
    maintenance: getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE).length,
    walletTransactions: getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS).length,
    driverPayments: getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS).length,
    hotelWork: getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK).length,
    hotelFuel: getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL).length,
    hotelVehicleExpenses: getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES).length,
    fuelStationPayments: getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS).length,
    fuelStationOil: getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL).length,
    total: 0,
  };
  counts.total =
    counts.universities +
    counts.drivers +
    counts.vehicles +
    counts.operations +
    counts.driverExpenses +
    counts.maintenance +
    counts.walletTransactions +
    counts.driverPayments +
    counts.hotelWork +
    counts.hotelFuel +
    counts.hotelVehicleExpenses +
    counts.fuelStationPayments +
    counts.fuelStationOil;
  return counts;
}

export interface BackupDateFilter {
  startDate?: string;
  endDate?: string;
  periodLabel?: string;
}

export function getFullLocalBackup(filter?: BackupDateFilter): SystemBackupData {
  const counts = getLocalDataCounts();
  const now = new Date();

  // Collect auxiliary local settings through the allowlist only: the custom
  // Supabase connection, permission memory, write queue, Google tokens and
  // auth leftovers never enter a backup file (see deviceData.ts).
  let settings: Record<string, any> = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const collected: Record<string, string | null> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) collected[key] = localStorage.getItem(key);
      }
      settings = filterBackupSettings(collected);
    } catch {
      // ignore
    }
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const formattedDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  let allUniversities = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
  let allDrivers = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
  let allVehicles = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
  let allOperations = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
  let allDriverExpenses = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
  let allMaintenance = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
  let allWalletTransactions = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
  let allDriverPayments = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
  let allHotelWork = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
  let allHotelFuel = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
  let allHotelVehicleExpenses = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
  let allFuelStationPayments = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS);
  let allFuelStationOil = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL);

  if (filter?.startDate || filter?.endDate) {
    const sDate = filter.startDate || '';
    const eDate = filter.endDate || '9999-12-31';

    allOperations = allOperations.filter((op) => (!sDate || op.date >= sDate) && (!eDate || op.date <= eDate));
    allDriverExpenses = allDriverExpenses.filter((exp) => (!sDate || exp.date >= sDate) && (!eDate || exp.date <= eDate));
    allMaintenance = allMaintenance.filter((m) => (!sDate || m.date >= sDate) && (!eDate || m.date <= eDate));
    allWalletTransactions = allWalletTransactions.filter((tx) => (!sDate || tx.date >= sDate) && (!eDate || tx.date <= eDate));
    allDriverPayments = allDriverPayments.filter((dp) => (!sDate || dp.date >= sDate) && (!eDate || dp.date <= eDate));
    allHotelWork = allHotelWork.filter((hw) => (!sDate || hw.end_date >= sDate) && (!eDate || hw.start_date <= eDate));
    allHotelFuel = allHotelFuel.filter((hf) => (!sDate || hf.date >= sDate) && (!eDate || hf.date <= eDate));
    allHotelVehicleExpenses = allHotelVehicleExpenses.filter((hve) => (!sDate || hve.date >= sDate) && (!eDate || hve.date <= eDate));
    allFuelStationPayments = allFuelStationPayments.filter((fsp) => (!sDate || fsp.date >= sDate) && (!eDate || fsp.date <= eDate));
    allFuelStationOil = allFuelStationOil.filter((fso) => (!sDate || fso.date >= sDate) && (!eDate || fso.date <= eDate));
  }

  const filteredCounts = {
    universities: allUniversities.length,
    drivers: allDrivers.length,
    vehicles: allVehicles.length,
    operations: allOperations.length,
    driverExpenses: allDriverExpenses.length,
    maintenance: allMaintenance.length,
    walletTransactions: allWalletTransactions.length,
    driverPayments: allDriverPayments.length,
    hotelWork: allHotelWork.length,
    hotelFuel: allHotelFuel.length,
    hotelVehicleExpenses: allHotelVehicleExpenses.length,
    fuelStationPayments: allFuelStationPayments.length,
    fuelStationOil: allFuelStationOil.length,
  };

  const totalFilteredRecords =
    filteredCounts.universities +
    filteredCounts.drivers +
    filteredCounts.vehicles +
    filteredCounts.operations +
    filteredCounts.driverExpenses +
    filteredCounts.maintenance +
    filteredCounts.walletTransactions +
    filteredCounts.driverPayments +
    filteredCounts.hotelWork +
    filteredCounts.hotelFuel +
    filteredCounts.hotelVehicleExpenses +
    filteredCounts.fuelStationPayments +
    filteredCounts.fuelStationOil;

  return {
    appName: 'Marsilia Travel',
    version: '1.0.0',
    exportDate: now.toISOString(),
    exportDateFormatted: formattedDate,
    timestamp: now.getTime(),
    periodFilter: filter?.periodLabel || (filter?.startDate || filter?.endDate ? `${filter?.startDate || ''} - ${filter?.endDate || ''}` : 'all'),
    totalRecords: totalFilteredRecords,
    counts: filteredCounts,
    data: {
      universities: allUniversities,
      drivers: allDrivers,
      vehicles: allVehicles,
      operations: allOperations,
      driverExpenses: allDriverExpenses,
      maintenance: allMaintenance,
      walletTransactions: allWalletTransactions,
      driverPayments: allDriverPayments,
      hotelWork: allHotelWork,
      hotelFuel: allHotelFuel,
      hotelVehicleExpenses: allHotelVehicleExpenses,
      fuelStationPayments: allFuelStationPayments,
      fuelStationOil: allFuelStationOil,
    },
    settings,
  };
}

export function downloadLocalBackupJson(
  filter?: BackupDateFilter,
  customFilename?: string
): {
  success: boolean;
  filename: string;
  totalRecords: number;
} {
  const backup = getFullLocalBackup(filter);
  const jsonString = JSON.stringify(backup, null, 2);

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
  
  let labelPart = '';
  if (filter?.periodLabel) {
    labelPart = `_${filter.periodLabel.replace(/[\/\s:]+/g, '-')}`;
  } else if (filter?.startDate || filter?.endDate) {
    labelPart = `_${filter.startDate || 'start'}_to_${filter.endDate || 'end'}`;
  }
  
  const filename = customFilename || `marsilia_backup${labelPart}_${dateStr}.json`;

  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    success: true,
    filename,
    totalRecords: backup.totalRecords,
  };
}

export interface SystemSectionItem {
  id: string;
  name: string;
  description: string;
  storageKeys: string[];
  remoteTables: string[];
}

export const SYSTEM_SECTIONS: SystemSectionItem[] = [
  {
    id: 'operations',
    name: 'الرحلات والتشغيل',
    description: 'تشغيل الجامعات والمشاوير والرحلات الخارجية',
    storageKeys: [STORAGE_KEYS.OPERATIONS],
    remoteTables: ['operations'],
  },
  {
    id: 'driver_expenses',
    name: 'مصاريف وعُهد السائقين',
    description: 'الكارتات ومصاريف الطريق والعهد المسجلة للسائقين',
    storageKeys: [STORAGE_KEYS.DRIVER_EXPENSES],
    remoteTables: ['driver_expenses'],
  },
  {
    id: 'maintenance',
    name: 'سجلات الصيانة والورش',
    description: 'سجلات الصيانة الدورية وقطع الغيار لسيارات الأسطول',
    storageKeys: [STORAGE_KEYS.MAINTENANCE],
    remoteTables: ['maintenance'],
  },
  {
    id: 'drivers',
    name: 'السائقين والسلف',
    description: 'بيانات السائقين وسجلات السلف والدفعات المالية',
    storageKeys: [STORAGE_KEYS.DRIVERS, STORAGE_KEYS.DRIVER_PAYMENTS],
    remoteTables: ['driver_payments', 'drivers'],
  },
  {
    id: 'vehicles',
    name: 'سيارات وأتوبيسات الأسطول',
    description: 'بيانات السيارات وأرقام اللوحات',
    storageKeys: [STORAGE_KEYS.VEHICLES],
    remoteTables: ['vehicles'],
  },
  {
    id: 'hotels',
    name: 'شغل الفنادق وتفويل الجاز',
    description: 'سجلات تشغيل السائقين بالفنادق وتفويل الوقود ومصاريف سيارات الفندق',
    storageKeys: [STORAGE_KEYS.HOTEL_WORK, STORAGE_KEYS.HOTEL_FUEL, STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES],
    remoteTables: ['hotel_work', 'hotel_fuel', 'hotel_vehicle_expenses'],
  },
  {
    id: 'fuel_station',
    name: 'حساب محطة الوقود والزيوت',
    description: 'دفعات محطة البنزين وسحب الزيوت وجرد الحساب',
    storageKeys: [STORAGE_KEYS.FUEL_STATION_PAYMENTS, STORAGE_KEYS.FUEL_STATION_OIL, STORAGE_KEYS.FUEL_STATION_SETTINGS],
    remoteTables: ['fuel_station_payments', 'fuel_station_oil_entries'],
  },
  {
    id: 'wallet',
    name: 'الخزينة والمعاملات المالية',
    description: 'حركات الإيداع والسحب وتغذية الخزينة',
    storageKeys: [STORAGE_KEYS.WALLET_TRANSACTIONS],
    remoteTables: ['wallet_transactions'],
  },
  {
    id: 'universities',
    name: 'خطوط الجامعات والطلاب',
    description: 'بيانات وأسعار خطوط الجامعات',
    storageKeys: [STORAGE_KEYS.UNIVERSITIES],
    remoteTables: ['universities'],
  },
];

/**
 * Downloads a backup specifically for a single selected section with clean naming
 */
export function downloadSectionBackupJson(
  sectionId: string,
  filter?: BackupDateFilter
): { success: boolean; filename: string; totalRecords: number } {
  const section = SYSTEM_SECTIONS.find((s) => s.id === sectionId);
  if (!section) {
    return downloadLocalBackupJson(filter);
  }

  const fullBackup = getFullLocalBackup(filter);
  let sectionData: any = {};
  let recordCount = 0;

  switch (sectionId) {
    case 'operations':
      sectionData = { operations: fullBackup.data.operations };
      recordCount = fullBackup.counts.operations;
      break;
    case 'driver_expenses':
      sectionData = { driverExpenses: fullBackup.data.driverExpenses };
      recordCount = fullBackup.counts.driverExpenses;
      break;
    case 'maintenance':
      sectionData = { maintenance: fullBackup.data.maintenance };
      recordCount = fullBackup.counts.maintenance;
      break;
    case 'drivers':
      sectionData = {
        drivers: fullBackup.data.drivers,
        driverPayments: fullBackup.data.driverPayments,
      };
      recordCount = fullBackup.counts.drivers + fullBackup.counts.driverPayments;
      break;
    case 'vehicles':
      sectionData = { vehicles: fullBackup.data.vehicles };
      recordCount = fullBackup.counts.vehicles;
      break;
    case 'hotels':
      sectionData = {
        hotelWork: fullBackup.data.hotelWork,
        hotelFuel: fullBackup.data.hotelFuel,
        hotelVehicleExpenses: fullBackup.data.hotelVehicleExpenses,
      };
      recordCount =
        fullBackup.counts.hotelWork +
        fullBackup.counts.hotelFuel +
        fullBackup.counts.hotelVehicleExpenses;
      break;
    case 'fuel_station':
      sectionData = {
        fuelStationPayments: fullBackup.data.fuelStationPayments,
        fuelStationOil: fullBackup.data.fuelStationOil,
        settings: fullBackup.settings,
      };
      recordCount =
        (fullBackup.counts.fuelStationPayments || 0) +
        (fullBackup.counts.fuelStationOil || 0);
      break;
    case 'wallet':
      sectionData = { walletTransactions: fullBackup.data.walletTransactions };
      recordCount = fullBackup.counts.walletTransactions;
      break;
    case 'universities':
      sectionData = { universities: fullBackup.data.universities };
      recordCount = fullBackup.counts.universities;
      break;
    default:
      sectionData = fullBackup.data;
      recordCount = fullBackup.totalRecords;
      break;
  }

  const exportPayload = {
    app: 'Marseille Travel',
    sectionId: section.id,
    sectionName: section.name,
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    filter: filter || { periodLabel: 'كامل_السجلات' },
    totalRecords: recordCount,
    data: sectionData,
  };

  const jsonString = JSON.stringify(exportPayload, null, 2);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  let labelPart = '';
  if (filter?.periodLabel) {
    labelPart = `_${filter.periodLabel.replace(/[\/\s:]+/g, '-')}`;
  } else if (filter?.startDate || filter?.endDate) {
    labelPart = `_${filter.startDate || 'بداية'}_إلى_${filter.endDate || 'نهاية'}`;
  }

  const cleanName = section.name.replace(/\s+/g, '_');
  const filename = `نسخة_احتياطية_${cleanName}${labelPart}_${dateStr}.json`;

  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    success: true,
    filename,
    totalRecords: recordCount,
  };
}

export async function restoreBackupFromJson(
  jsonContent: string,
  mode: 'replace' | 'merge' = 'replace'
): Promise<{
  success: boolean;
  message: string;
  restoredCounts: Record<string, number>;
  uploadedCounts?: Record<string, number>;
  failedTables?: string[];
  synced: boolean;
}> {
  try {
    if (!jsonContent || jsonContent.length > MAX_BACKUP_JSON_BYTES) {
      throw new Error('ملف النسخة كبير أوي أو فاضي ومش هيتقرا.');
    }
    const parsed = JSON.parse(jsonContent);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('الملف ده مش ملف نسخة احتياطية سليم.');
    }
    const data = parsed.data || parsed;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('الملف ده مش ملف نسخة احتياطية سليم.');
    }
    const restoredCounts: Record<string, number> = {};

    const tableMapping: Record<string, { key: string; list: any[] }> = {
      universities: { key: STORAGE_KEYS.UNIVERSITIES, list: data.universities || [] },
      drivers: { key: STORAGE_KEYS.DRIVERS, list: data.drivers || [] },
      vehicles: { key: STORAGE_KEYS.VEHICLES, list: data.vehicles || [] },
      operations: { key: STORAGE_KEYS.OPERATIONS, list: data.operations || [] },
      driverExpenses: { key: STORAGE_KEYS.DRIVER_EXPENSES, list: data.driverExpenses || [] },
      maintenance: { key: STORAGE_KEYS.MAINTENANCE, list: data.maintenance || [] },
      walletTransactions: { key: STORAGE_KEYS.WALLET_TRANSACTIONS, list: data.walletTransactions || [] },
      driverPayments: { key: STORAGE_KEYS.DRIVER_PAYMENTS, list: data.driverPayments || [] },
      hotelWork: { key: STORAGE_KEYS.HOTEL_WORK, list: data.hotelWork || [] },
      hotelFuel: { key: STORAGE_KEYS.HOTEL_FUEL, list: data.hotelFuel || [] },
      hotelVehicleExpenses: { key: STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, list: data.hotelVehicleExpenses || [] },
      fuelStationPayments: { key: STORAGE_KEYS.FUEL_STATION_PAYMENTS, list: data.fuelStationPayments || [] },
      fuelStationOil: { key: STORAGE_KEYS.FUEL_STATION_OIL, list: data.fuelStationOil || [] },
    };

    let totalRestored = 0;
    for (const [entityName, info] of Object.entries(tableMapping)) {
      if (Array.isArray(info.list)) {
        if (mode === 'replace') {
          setLocal(info.key, info.list);
          restoredCounts[entityName] = info.list.length;
          totalRestored += info.list.length;
        } else {
          const existing = getLocal<any>(info.key);
          const existingMap = new Map(existing.map((item) => [item.id, item]));
          info.list.forEach((item) => {
            if (item && item.id) {
              existingMap.set(item.id, item);
            }
          });
          const merged = Array.from(existingMap.values());
          setLocal(info.key, merged);
          restoredCounts[entityName] = merged.length;
          totalRestored += info.list.length;
        }
      }
    }

    // Settings are restored through the same allowlist as export. A backup
    // (old, foreign, or hand-edited) cannot plant a Supabase connection,
    // permission memory, a write queue, or any other foreign key on this
    // device; such keys are ignored, the operational data still restores.
    if (parsed.settings && typeof parsed.settings === 'object') {
      const allowedSettings = filterBackupSettings(parsed.settings);
      if (typeof window !== 'undefined' && window.localStorage) {
        for (const [sKey, sVal] of Object.entries(allowedSettings)) {
          localStorage.setItem(sKey, sVal);
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
      window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { action: 'restore' } }));
      window.dispatchEvent(new Event('storage'));
    }

    // The backup file is a copy of the cloud, so the restore has to reach the
    // cloud as well. Restoring the browser copy alone leaves this device showing
    // rows nobody else has, and the next cloud read drops them again.
    const uploadPlan: Array<{ entity: string; table: string; label: string; list: any[] }> = [
      { entity: 'universities', table: 'universities', label: 'الجامعات', list: data.universities || [] },
      { entity: 'drivers', table: 'drivers', label: 'السائقين', list: data.drivers || [] },
      { entity: 'vehicles', table: 'vehicles', label: 'السيارات', list: data.vehicles || [] },
      { entity: 'operations', table: 'operations', label: 'التشغيلات', list: data.operations || [] },
      { entity: 'driverExpenses', table: 'driver_expenses', label: 'مصاريف السائقين', list: data.driverExpenses || [] },
      { entity: 'driverPayments', table: 'driver_payments', label: 'مدفوعات السائقين', list: data.driverPayments || [] },
      { entity: 'maintenance', table: 'maintenance', label: 'الصيانة', list: data.maintenance || [] },
      { entity: 'walletTransactions', table: 'wallet_transactions', label: 'المحفظة', list: data.walletTransactions || [] },
      { entity: 'hotelWork', table: 'hotel_work', label: 'شغل الفنادق', list: data.hotelWork || [] },
      { entity: 'hotelFuel', table: 'hotel_fuel', label: 'بنزين الفنادق', list: data.hotelFuel || [] },
      { entity: 'hotelVehicleExpenses', table: 'hotel_vehicle_expenses', label: 'مصاريف سيارات الفنادق', list: data.hotelVehicleExpenses || [] },
      { entity: 'fuelStationPayments', table: 'fuel_station_payments', label: 'حساب البنزينة', list: data.fuelStationPayments || [] },
      { entity: 'fuelStationOil', table: 'fuel_station_oil_entries', label: 'الزيوت', list: data.fuelStationOil || [] },
    ];

    const uploadedCounts: Record<string, number> = {};
    const failedTables: string[] = [];
    const restoreClient = getSupabase();
    const cloudAvailable = isSupabaseConfigured() && !!restoreClient && !isSupabaseConnectionOffline();

    if (cloudAvailable && restoreClient) {
      try {
        for (const entry of uploadPlan) {
          if (!Array.isArray(entry.list) || entry.list.length === 0) continue;
          let uploaded = 0;
          for (let i = 0; i < entry.list.length; i += 200) {
            const batch = entry.list
              .slice(i, i + 200)
              .filter((row) => row && row.id)
              .map((row) => {
                const clean: Record<string, any> = {};
                for (const [k, v] of Object.entries(row)) {
                  if (v !== undefined) clean[k] = v;
                }
                return clean;
              });
            if (batch.length === 0) continue;
            if (isTableMissing(entry.table)) {
              failedTables.push(entry.label);
              break;
            }
            const { error } = await restoreClient.from(entry.table).upsert(batch, { onConflict: 'id' });
            if (error) {
              if (isTableMissingError(error)) markTableMissing(entry.table);
              failedTables.push(entry.label);
              break;
            }
            uploaded += batch.length;
          }
          uploadedCounts[entry.entity] = uploaded;
        }
      } catch {
        // The device copy is already restored; report the cloud side honestly
        // instead of pretending the whole restore failed.
        failedTables.push('السحابة');
      }
    }

    const synced = cloudAvailable && failedTables.length === 0;
    let message: string;
    if (!cloudAvailable) {
      message = `تم استرجاع ${totalRestored} سجلاً على هذا الجهاز فقط: مفيش اتصال بقاعدة البيانات، فالسحابة زي ما هي.`;
    } else if (failedTables.length > 0) {
      message = `تم استرجاع ${totalRestored} سجلاً على الجهاز، لكن ما اترفعش للسحابة: ${failedTables.join('، ')}. جرّب الاسترجاع تاني والسحابة متاحة.`;
    } else {
      message = `تم استرجاع ${totalRestored} سجلاً ورفعهم للسحابة. الحذف مش بيتم في السحابة: الاسترجاع بيكتب فوق الموجود.`;
    }

    return {
      success: true,
      message,
      restoredCounts,
      uploadedCounts,
      failedTables,
      synced,
    };
  } catch (err: any) {
    return {
      success: false,
      message: arabicUserError(err, 'فشل استرجاع النسخة: الملف غير صالح أو تالف.'),
      restoredCounts: {},
      synced: false,
    };
  }
}

export async function exportAllDataAsJson(): Promise<string> {
  const backup = getFullLocalBackup();
  return JSON.stringify(backup, null, 2);
}

export async function clearAllLocalData(): Promise<void> {
  // Clear all STORAGE_KEYS in memory store
  Object.values(STORAGE_KEYS).forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
    memoryStore[k] = [];
  });

  // Clear all operational marsilia_* keys in localStorage, preserving only login and Supabase config
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          key.startsWith('marsilia_') &&
          key !== 'marsilia_auth' &&
          key !== 'marsilia_user' &&
          key !== 'marsilia_custom_supabase_url' &&
          key !== 'marsilia_custom_supabase_anon_key' &&
          key !== 'marsilia_settings_auth_unlocked'
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch {}
      });
    } catch {}
  }

  // Invalidate in-memory query time cache
  invalidateCache();

  // Reset fuel station settings
  setLocalRaw(STORAGE_KEYS.FUEL_STATION_SETTINGS, [{
    ...DEFAULT_FUEL_STATION_SETTINGS,
    opening_balance: 0,
  }]);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { action: 'clear' } }));
    window.dispatchEvent(new Event('storage'));
  }
}

/**
 * Drops every in-memory copy of operational data. Sign-out purges storage,
 * but without this the next person on the same tab would still be served
 * the previous person's rows from memory.
 */
export function purgeLocalMemoryCaches(): void {
  for (const key of Object.keys(memoryStore)) {
    memoryStore[key] = [];
  }
  invalidateCache();
}

/**
 * Deletes all records from all remote Supabase tables when connected.
 */
export async function wipeAllRemoteSupabaseData(): Promise<{ success: boolean; errors: string[] }> {
  const errors: string[] = [];
  const client = getActiveClient();
  if (!isSupabaseConfigured() || !client) {
    return { success: true, errors: [] };
  }

  const tables = [
    'hotel_vehicle_expenses',
    'hotel_fuel',
    'hotel_work',
    'weekly_settlements',
    'external_weekly_settlements',
    'driver_payments',
    'driver_expenses',
    'wallet_transactions',
    'maintenance',
    'operations',
    'fuel_station_payments',
    'fuel_station_oil_entries',
    'vehicles',
    'drivers',
    'universities',
  ];

  for (const table of tables) {
    try {
      const { error } = await client.from(table).delete().neq('id', '___force_delete_all_ids___');
      if (error && !isTableMissingError(error)) {
        console.warn(`Error wiping remote table ${table}:`, error);
        logUserError('sync', error); errors.push(`${table}: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`);
      }
    } catch (e: any) {
      errors.push(`${table}: ${e?.message || e}`);
    }
  }

  return { success: errors.length === 0, errors };
}

/**
 * Comprehensive system data wipe: cleans local memory/localStorage and optionally wipes remote Supabase tables.
 */
export async function wipeAllSystemData(includeRemoteSupabase: boolean = true): Promise<{
  success: boolean;
  message: string;
  remoteErrors?: string[];
}> {
  await clearAllLocalData();
  let remoteErrors: string[] = [];

  if (includeRemoteSupabase && isSupabaseConfigured() && getActiveClient()) {
    const res = await wipeAllRemoteSupabaseData();
    remoteErrors = res.errors;
  }

  invalidateCache();

  return {
    success: true,
    message: includeRemoteSupabase && isSupabaseConfigured()
      ? 'تم تفريغ وحذف جميع البيانات من الذاكرة المحلية وقاعدة بيانات Supabase بنجاح!'
      : 'تم تفريغ وحذف جميع البيانات المحلية بنجاح!',
    remoteErrors,
  };
}

/**
 * Wipes data specifically for a single selected section only
 */
export async function wipeSectionData(
  sectionId: string,
  includeRemoteSupabase: boolean = true
): Promise<{ success: boolean; message: string; remoteErrors?: string[] }> {
  const section = SYSTEM_SECTIONS.find((s) => s.id === sectionId);
  if (!section) {
    return { success: false, message: 'القسم المطلوب غير موجود في النظام' };
  }

  // 1. Remove keys from local storage
  if (typeof window !== 'undefined' && window.localStorage) {
    section.storageKeys.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
  }

  // Invalidate query cache
  invalidateCache();

  // 2. Clear remote tables if requested
  const remoteErrors: string[] = [];
  if (includeRemoteSupabase && isSupabaseConfigured()) {
    const client = getActiveClient();
    if (client) {
      for (const table of section.remoteTables) {
        try {
          const { error } = await client.from(table).delete().neq('id', '___force_delete_all_ids___');
          if (error && !isTableMissingError(error)) {
            logUserError('sync', error); remoteErrors.push(`${table}: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`);
          }
        } catch (e: any) {
          remoteErrors.push(`${table}: ${e?.message || e}`);
        }
      }
    }
  }

  // 3. Dispatch events to refresh UI views
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { action: 'clear_section', sectionId } }));
    window.dispatchEvent(new Event('storage'));
  }

  return {
    success: true,
    message: `تم مسح وتفريغ سجلات قسم «${section.name}» بنجاح دون المساس بباقي الأقسام!`,
    remoteErrors,
  };
}

// -----------------------------------------------------------------------------
// GAS STATION ACCOUNTING (حساب البنزينة ومحطة الوقود)
// -----------------------------------------------------------------------------

export const DEFAULT_FUEL_STATION_SETTINGS: FuelStationSettings = {
  station_name: 'محطة موبيل اجا',
  opening_balance: 0,
  opening_balance_date: '',
  fuel_price_per_liter: 20.5,
  smoke_price_per_liter: 0.20,
  oil_price_per_jerrican: 0,
  oil_price_small_jerrican: 0,
};

// Helper tombstone functions to prevent deleted items from being resurrected by remote Supabase sync
function getDeletedPaymentIds(): Set<string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(STORAGE_KEYS.DELETED_FUEL_PAYMENTS);
      if (raw) return new Set(JSON.parse(raw));
    }
  } catch {}
  return new Set();
}

function addDeletedPaymentId(id: string): void {
  try {
    const s = getDeletedPaymentIds();
    s.add(id);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.DELETED_FUEL_PAYMENTS, JSON.stringify([...s]));
    }
  } catch {}
}

function removeDeletedPaymentId(id: string): void {
  try {
    const s = getDeletedPaymentIds();
    s.delete(id);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.DELETED_FUEL_PAYMENTS, JSON.stringify([...s]));
    }
  } catch {}
}

function getDeletedOilIds(): Set<string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(STORAGE_KEYS.DELETED_FUEL_OIL);
      if (raw) return new Set(JSON.parse(raw));
    }
  } catch {}
  return new Set();
}

function addDeletedOilId(id: string): void {
  try {
    const s = getDeletedOilIds();
    s.add(id);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.DELETED_FUEL_OIL, JSON.stringify([...s]));
    }
  } catch {}
}

function removeDeletedOilId(id: string): void {
  try {
    const s = getDeletedOilIds();
    s.delete(id);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.DELETED_FUEL_OIL, JSON.stringify([...s]));
    }
  } catch {}
}

export async function getFuelStationSettings(): Promise<FuelStationSettings> {
  let localResult: FuelStationSettings = { ...DEFAULT_FUEL_STATION_SETTINGS };
  // A price typed on this device must not be replaced by the cloud copy: the cloud
  // write can be refused, and then the old number would come back on the next read.
  let fuelPriceSetHere = false;
  let smokePriceSetHere = false;
  let hasLocalSettings = false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem(STORAGE_KEYS.FUEL_STATION_SETTINGS);
      if (saved) {
        hasLocalSettings = true;
        const parsed = JSON.parse(saved);
        localResult = {
          ...DEFAULT_FUEL_STATION_SETTINGS,
          ...parsed,
        };
      }
      // Sync with unified system pricing keys if set
      const unifiedFuel = localStorage.getItem('marsilia_fuel_price');
      if (unifiedFuel && !isNaN(Number(unifiedFuel))) {
        localResult.fuel_price_per_liter = Number(unifiedFuel);
        fuelPriceSetHere = true;
        hasLocalSettings = true;
      }
      const unifiedSmoke = localStorage.getItem('marsilia_smoke_per_liter');
      if (unifiedSmoke && !isNaN(Number(unifiedSmoke))) {
        localResult.smoke_price_per_liter = Number(unifiedSmoke);
        smokePriceSetHere = true;
        hasLocalSettings = true;
      }
      const unifiedOil = localStorage.getItem('marsilia_oil_can_price');
      if (unifiedOil && !isNaN(Number(unifiedOil))) {
        localResult.oil_price_per_jerrican = Number(unifiedOil);
        hasLocalSettings = true;
      }
      const unifiedSmallOil =
        localStorage.getItem('marsilia_oil_small_can_price') ||
        localStorage.getItem('marsilia_oil_small_price');
      if (unifiedSmallOil && !isNaN(Number(unifiedSmallOil))) {
        localResult.oil_price_small_jerrican = Number(unifiedSmallOil);
        hasLocalSettings = true;
      }
    }
  } catch (err) {
    console.warn('Error reading fuel station settings:', err);
  }

  // If remote Supabase is configured and local has not been explicitly customized, sync remote
  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
    try {
      const query = client
        .from('fuel_station_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      // Single-row read: it must not be paged.
      const { data, error } = await query;
      if (!error && data) {
        const remoteSettings: FuelStationSettings = {
          station_name: data.station_name || localResult.station_name,
          opening_balance: Number(data.opening_balance) || 0,
          opening_balance_date: data.opening_balance_date || localResult.opening_balance_date,
          fuel_price_per_liter: fuelPriceSetHere
            ? localResult.fuel_price_per_liter
            : (Number(data.fuel_price_per_liter) || localResult.fuel_price_per_liter || 20.5),
          smoke_price_per_liter: smokePriceSetHere
            ? localResult.smoke_price_per_liter
            : (data.smoke_price_per_liter !== undefined ? Number(data.smoke_price_per_liter) : (localResult.smoke_price_per_liter ?? 0.20)),
          oil_price_per_jerrican: localResult.oil_price_per_jerrican || Number(data.oil_price_per_jerrican) || 0,
          oil_price_small_jerrican: localResult.oil_price_small_jerrican || Number(data.oil_price_small_jerrican) || 0,
        };
        // A device with nothing saved (prices purged on sign-out) adopts the
        // cloud row, prices included, even when its opening-balance date is
        // empty; otherwise factory defaults masquerade as changed prices.
        if (shouldAdoptRemoteFuelSettings({
          hasLocalSettings,
          localOpeningBalanceDate: localResult.opening_balance_date,
          remoteOpeningBalanceDate: remoteSettings.opening_balance_date,
        })) {
          try {
            localStorage.setItem(STORAGE_KEYS.FUEL_STATION_SETTINGS, JSON.stringify(remoteSettings));
          } catch {}
          return remoteSettings;
        }
      }
    } catch {}
  }

  return localResult;
}

export async function resetFuelStationAccount(
  newOpeningBalance: number = 0,
  effectiveDate: string = toLocalDateString()
): Promise<FuelStationSettings> {
  const current = await getFuelStationSettings();
  const updated: FuelStationSettings = {
    ...current,
    opening_balance: newOpeningBalance,
    opening_balance_date: effectiveDate,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.FUEL_STATION_SETTINGS, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn('Error resetting fuel station account:', err);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed'));
  }
  return updated;
}

export async function saveFuelStationSettings(
  settings: Partial<FuelStationSettings>
): Promise<FuelStationSettings> {
  const current = await getFuelStationSettings();
  const updated: FuelStationSettings = {
    ...current,
    ...settings,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(STORAGE_KEYS.FUEL_STATION_SETTINGS, JSON.stringify(updated));
      if (updated.fuel_price_per_liter !== undefined) {
        localStorage.setItem('marsilia_fuel_price', String(updated.fuel_price_per_liter));
      }
      if (updated.smoke_price_per_liter !== undefined) {
        localStorage.setItem('marsilia_smoke_per_liter', String(updated.smoke_price_per_liter));
      }
      if (updated.oil_price_per_jerrican !== undefined) {
        localStorage.setItem('marsilia_oil_can_price', String(updated.oil_price_per_jerrican));
      }
      if (updated.oil_price_small_jerrican !== undefined) {
        localStorage.setItem('marsilia_oil_small_can_price', String(updated.oil_price_small_jerrican));
        localStorage.setItem('marsilia_oil_small_price', String(updated.oil_price_small_jerrican));
      }
    }
  } catch (err) {
    console.warn('Error saving fuel station settings to localStorage:', err);
  }

  // Also try syncing to Supabase app_settings if configured
  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline()) {
    try {
      const { error: settingsError } = await client.from('fuel_station_settings').upsert([
        {
          id: 'default',
          station_name: updated.station_name,
          opening_balance: updated.opening_balance,
          opening_balance_date: updated.opening_balance_date,
          fuel_price_per_liter: updated.fuel_price_per_liter,
          smoke_price_per_liter: updated.smoke_price_per_liter ?? 0.20,
          oil_price_per_jerrican: updated.oil_price_per_jerrican,
          oil_price_small_jerrican: updated.oil_price_small_jerrican ?? 0,
          updated_at: new Date().toISOString(),
        },
      ]);
      if (settingsError) {
        // Supabase reports a refused write in the result, not as a thrown error, so
        // without this the cloud keeps an older price and nobody hears about it.
        console.warn('Fuel station settings did not reach Supabase:', settingsError.message);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('marsilia-settings-sync-failed', {
            detail: { table: 'fuel_station_settings', message: settingsError.message },
          }));
        }
      }
    } catch (e) {
      console.warn('Could not sync fuel station settings to remote DB:', e);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-prices-updated', {
      detail: {
        fuelPricePerLiter: updated.fuel_price_per_liter,
        smokePricePerLiter: updated.smoke_price_per_liter,
        oilPriceLargeCan: updated.oil_price_per_jerrican,
        oilPriceSmallCan: updated.oil_price_small_jerrican,
      }
    }));
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key: STORAGE_KEYS.FUEL_STATION_SETTINGS } }));
  }

  return updated;
}

export async function getFuelStationPayments(): Promise<FuelStationPayment[]> {
  const localList = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS, []);
  const deletedIds = getDeletedPaymentIds();

  // Clean localList of any previously deleted tombstones
  const cleanedLocal = localList.filter((p) => !deletedIds.has(p.id));
  if (cleanedLocal.length !== localList.length) {
    setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, cleanedLocal, false);
  }

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_payments')) {
    try {
      const query = client
        .from('fuel_station_payments')
        .select('*')
        .order('date', { ascending: false });
      const { data, error } = await runPagedQuery(query);

      if (!error && Array.isArray(data)) {
        // Exclude any deleted IDs from Supabase data!
        const validRemote = data.filter((item: any) => !deletedIds.has(item.id));
        // Use local versions for items updated locally
        const localMap = new Map(cleanedLocal.map((item) => [item.id, item]));
        const merged: FuelStationPayment[] = [];
        const seenIds = new Set<string>();

        for (const remote of validRemote) {
          const localVer = localMap.get(remote.id);
          merged.push(localVer || (remote as FuelStationPayment));
          seenIds.add(remote.id);
        }
        for (const local of cleanedLocal) {
          if (!seenIds.has(local.id)) {
            merged.push(local);
          }
        }
        merged.sort((a, b) => b.date.localeCompare(a.date));
        setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, merged, false);
        return merged;
      }
      if (isTableMissingError(error)) {
        markTableMissing('fuel_station_payments');
      }
    } catch (err) {
      console.warn('Supabase fuel_station_payments query failed, using local storage:', err);
    }
  }

  return cleanedLocal;
}

export async function createFuelStationPayment(
  payment: Omit<FuelStationPayment, 'id' | 'created_at'>
): Promise<FuelStationPayment> {
  const newRecord: FuelStationPayment = {
    ...payment,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  removeDeletedPaymentId(newRecord.id);

  const list = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS, []);
  list.unshift(newRecord);
  setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, list, true);

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_payments')) {
    try {
      const { data, error } = await safeSupabaseInsert<FuelStationPayment>('fuel_station_payments', newRecord);
      if (!error && data) {
        const updatedList = list.map((item) => (item.id === newRecord.id ? data : item));
        setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, updatedList, false);
      }
    } catch (err) {
      console.warn('Supabase fuel_station_payments insert failed, saved locally:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key: STORAGE_KEYS.FUEL_STATION_PAYMENTS } }));
  }

  return newRecord;
}

export async function updateFuelStationPayment(
  id: string,
  updates: Partial<FuelStationPayment>
): Promise<FuelStationPayment | null> {
  const list = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS, []);
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const updated: FuelStationPayment = { ...list[index], ...updates };
  list[index] = updated;
  setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, list, true);

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_payments')) {
    try {
      await safeSupabaseUpdate('fuel_station_payments', id, updates);
    } catch (err) {
      console.warn('Supabase fuel_station_payments update failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key: STORAGE_KEYS.FUEL_STATION_PAYMENTS } }));
  }

  return updated;
}

export async function deleteFuelStationPayment(id: string): Promise<boolean> {
  // 1. Add to tombstone immediately so it can NEVER be resurrected by Supabase
  addDeletedPaymentId(id);

  // 2. Remove immediately from local storage
  const list = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS, []);
  const filtered = list.filter((item) => item.id !== id);
  setLocal(STORAGE_KEYS.FUEL_STATION_PAYMENTS, filtered, true);

  // 3. Delete from Supabase
  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_payments')) {
    try {
      await safeSupabaseDelete('fuel_station_payments', id);
    } catch (err) {
      console.warn('Supabase fuel_station_payments delete failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key: STORAGE_KEYS.FUEL_STATION_PAYMENTS } }));
  }

  return true;
}

export async function getFuelStationOilEntries(): Promise<FuelStationOilEntry[]> {
  const localList = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL, []);
  const deletedIds = getDeletedOilIds();

  const cleanedLocal = localList.filter((o) => !deletedIds.has(o.id));
  if (cleanedLocal.length !== localList.length) {
    setLocal(STORAGE_KEYS.FUEL_STATION_OIL, cleanedLocal, false);
  }

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_oil_entries')) {
    try {
      const query = client
        .from('fuel_station_oil_entries')
        .select('*')
        .order('date', { ascending: false });
      const { data, error } = await runPagedQuery(query);

      if (!error && Array.isArray(data)) {
        const validRemote = data.filter((item: any) => !deletedIds.has(item.id));
        const localMap = new Map(cleanedLocal.map((item) => [item.id, item]));
        const merged: FuelStationOilEntry[] = [];
        const seenIds = new Set<string>();

        for (const remote of validRemote) {
          const localVer = localMap.get(remote.id);
          merged.push(localVer || (remote as FuelStationOilEntry));
          seenIds.add(remote.id);
        }
        for (const local of cleanedLocal) {
          if (!seenIds.has(local.id)) {
            merged.push(local);
          }
        }
        merged.sort((a, b) => b.date.localeCompare(a.date));
        setLocal(STORAGE_KEYS.FUEL_STATION_OIL, merged, false);
        return merged;
      }
      if (isTableMissingError(error)) {
        markTableMissing('fuel_station_oil_entries');
      }
    } catch (err) {
      console.warn('Supabase fuel_station_oil_entries query failed, using local storage:', err);
    }
  }

  return cleanedLocal;
}

export async function createFuelStationOilEntry(
  entry: Omit<FuelStationOilEntry, 'id' | 'created_at'>
): Promise<FuelStationOilEntry> {
  const newRecord: FuelStationOilEntry = {
    ...entry,
    id: generateId(),
    created_at: new Date().toISOString(),
  };

  removeDeletedOilId(newRecord.id);

  const list = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL, []);
  list.unshift(newRecord);
  setLocal(STORAGE_KEYS.FUEL_STATION_OIL, list, true);

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_oil_entries')) {
    try {
      const { data, error } = await safeSupabaseInsert<FuelStationOilEntry>('fuel_station_oil_entries', newRecord);
      if (!error && data) {
        const updatedList = list.map((item) => (item.id === newRecord.id ? data : item));
        setLocal(STORAGE_KEYS.FUEL_STATION_OIL, updatedList, true);
      }
    } catch (err) {
      console.warn('Supabase fuel_station_oil_entries insert failed, saved locally:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
  }

  return newRecord;
}

export async function updateFuelStationOilEntry(
  id: string,
  updates: Partial<FuelStationOilEntry>
): Promise<FuelStationOilEntry | null> {
  const list = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL, []);
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const updated = { ...list[index], ...updates };
  list[index] = updated;
  setLocal(STORAGE_KEYS.FUEL_STATION_OIL, list, true);

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_oil_entries')) {
    try {
      await safeSupabaseUpdate('fuel_station_oil_entries', id, updates);
    } catch (err) {
      console.warn('Supabase fuel_station_oil_entries update failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
  }

  return updated;
}

export async function deleteFuelStationOilEntry(id: string): Promise<boolean> {
  addDeletedOilId(id);

  const list = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL, []);
  const filtered = list.filter((item) => item.id !== id);
  setLocal(STORAGE_KEYS.FUEL_STATION_OIL, filtered, true);

  const client = getActiveClient();
  if (client && isSupabaseConfigured() && !isSupabaseConnectionOffline() && !isTableMissing('fuel_station_oil_entries')) {
    try {
      await safeSupabaseDelete('fuel_station_oil_entries', id);
    } catch (err) {
      console.warn('Supabase fuel_station_oil_entries delete failed:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
  }

  return true;
}

/**
 * Uploads/synchronizes all local records to Supabase tables.
 * Ideal for backing up or after connecting a fresh Supabase database.
 */
export async function syncAllLocalDataToSupabase(): Promise<{
  success: boolean;
  totalSynced: number;
  syncedCounts: Record<string, number>;
  errors: string[];
}> {
  const client = getSupabase();
  if (!client || !isSupabaseConfigured()) {
    return {
      success: false,
      totalSynced: 0,
      syncedCounts: {},
      errors: ['قاعدة بيانات Supabase غير متصلة أو لم يتم إدخال بيانات الربط بعد.'],
    };
  }

  const errors: string[] = [];
  const syncedCounts: Record<string, number> = {};
  let totalSynced = 0;

  // 1. Universities
  try {
    const unis = getLocal<University>(STORAGE_KEYS.UNIVERSITIES);
    if (unis.length > 0) {
      const { error } = await client.from('universities').upsert(unis, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`الجامعات: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['universities'] = unis.length;
        totalSynced += unis.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`الجامعات: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 2. Drivers
  try {
    const drivers = getLocal<Driver>(STORAGE_KEYS.DRIVERS);
    if (drivers.length > 0) {
      const { error } = await client.from('drivers').upsert(drivers, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`السائقين: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['drivers'] = drivers.length;
        totalSynced += drivers.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`السائقين: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 3. Vehicles
  try {
    const vehicles = getLocal<Vehicle>(STORAGE_KEYS.VEHICLES);
    if (vehicles.length > 0) {
      const { error } = await client.from('vehicles').upsert(vehicles, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`السيارات: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['vehicles'] = vehicles.length;
        totalSynced += vehicles.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`السيارات: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 4. Operations
  try {
    const ops = getLocal<Operation>(STORAGE_KEYS.OPERATIONS);
    if (ops.length > 0) {
      const BATCH_SIZE = 50;
      let opSuccess = 0;
      for (let i = 0; i < ops.length; i += BATCH_SIZE) {
        const batch = ops.slice(i, i + BATCH_SIZE);
        let { error } = await client.from('operations').upsert(batch, { onConflict: 'id' });

        // If table schema has only oil_jerricans or only oil_liters (PGRST204 or missing column)
        if (error && (error.code === 'PGRST204' || error.message?.includes('column'))) {
          const match = error.message?.match(/Could not find the '([^']+)' column|column "([^"]+)" of relation "operations"/);
          const missingCol = match ? (match[1] || match[2]) : null;
          if (missingCol) {
            const sanitized = batch.map((item: any) => {
              const clone = { ...item };
              delete clone[missingCol];
              return clone;
            });
            const retryRes = await client.from('operations').upsert(sanitized, { onConflict: 'id' });
            error = retryRes.error;
          }
        }

        if (error) {
          logUserError('sync', error); errors.push(`المشاوير والتشغيل: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`);
          break;
        } else {
          opSuccess += batch.length;
        }
      }
      if (opSuccess > 0) {
        syncedCounts['operations'] = opSuccess;
        totalSynced += opSuccess;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`المشاوير والتشغيل: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 5. Driver Expenses
  try {
    const expenses = getLocal<DriverExpense>(STORAGE_KEYS.DRIVER_EXPENSES);
    if (expenses.length > 0) {
      const { error } = await client.from('driver_expenses').upsert(expenses, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`مصاريف السائقين: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['driver_expenses'] = expenses.length;
        totalSynced += expenses.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`مصاريف السائقين: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 6. Maintenance
  try {
    const maint = getLocal<MaintenanceRecord>(STORAGE_KEYS.MAINTENANCE);
    if (maint.length > 0) {
      const { error } = await client.from('maintenance').upsert(maint, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`الصيانة: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['maintenance'] = maint.length;
        totalSynced += maint.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`الصيانة: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 8. Wallet Transactions
  try {
    const wallet = getLocal<WalletTransaction>(STORAGE_KEYS.WALLET_TRANSACTIONS);
    if (wallet.length > 0) {
      const { error } = await client.from('wallet_transactions').upsert(wallet, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`المحفظة: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['wallet_transactions'] = wallet.length;
        totalSynced += wallet.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`المحفظة: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 9. Driver Payments
  try {
    const payments = getLocal<DriverPayment>(STORAGE_KEYS.DRIVER_PAYMENTS);
    if (payments.length > 0) {
      const { error } = await client.from('driver_payments').upsert(payments, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`دفعات السائقين: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['driver_payments'] = payments.length;
        totalSynced += payments.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`دفعات السائقين: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 10. Hotel Work
  try {
    const hotelWork = getLocal<HotelWorkRecord>(STORAGE_KEYS.HOTEL_WORK);
    if (hotelWork.length > 0) {
      const { error } = await client.from('hotel_work').upsert(hotelWork, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`شغل الفنادق: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['hotel_work'] = hotelWork.length;
        totalSynced += hotelWork.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`شغل الفنادق: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 11. Hotel Fuel
  try {
    const hotelFuel = getLocal<HotelFuelRecord>(STORAGE_KEYS.HOTEL_FUEL);
    if (hotelFuel.length > 0) {
      const { error } = await client.from('hotel_fuel').upsert(hotelFuel, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`جاز الفنادق: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['hotel_fuel'] = hotelFuel.length;
        totalSynced += hotelFuel.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`جاز الفنادق: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 12. Hotel Vehicle Expenses
  try {
    const hotelVehExp = getLocal<HotelVehicleExpenseRecord>(STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES);
    if (hotelVehExp.length > 0) {
      const { error } = await client.from('hotel_vehicle_expenses').upsert(hotelVehExp, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`مصاريف سيارات الفنادق: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['hotel_vehicle_expenses'] = hotelVehExp.length;
        totalSynced += hotelVehExp.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`مصاريف سيارات الفنادق: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 13. Fuel Station Payments
  try {
    const fuelPayments = getLocal<FuelStationPayment>(STORAGE_KEYS.FUEL_STATION_PAYMENTS);
    if (fuelPayments.length > 0) {
      const { error } = await client.from('fuel_station_payments').upsert(fuelPayments, { onConflict: 'id' });
      if (error) { logUserError('sync', error); errors.push(`دفعات البنزينة: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`); }
      else {
        syncedCounts['fuel_station_payments'] = fuelPayments.length;
        totalSynced += fuelPayments.length;
      }
    }
  } catch (err: any) {
    logUserError('sync', err); errors.push(`دفعات البنزينة: ${arabicUserError(err, 'تعذر الحفظ في السحابة.')}`);
  }

  // 14. Fuel Station Oil (Optional / May be removed if manual oil entries table dropped)
  try {
    if (!isTableMissing('fuel_station_oil_entries')) {
      const fuelOil = getLocal<FuelStationOilEntry>(STORAGE_KEYS.FUEL_STATION_OIL);
      if (fuelOil.length > 0) {
        const { error } = await client.from('fuel_station_oil_entries').upsert(fuelOil, { onConflict: 'id' });
        if (error) {
          if (isTableMissingError(error)) {
            markTableMissing('fuel_station_oil_entries');
          } else {
            logUserError('sync', error); errors.push(`زيت البنزينة: ${arabicUserError(error, 'تعذر الحفظ في السحابة.')}`);
          }
        } else {
          syncedCounts['fuel_station_oil_entries'] = fuelOil.length;
          totalSynced += fuelOil.length;
        }
      }
    }
  } catch {
    // Ignore if table dropped
  }

  invalidateCache();
  return {
    success: errors.length === 0,
    totalSynced,
    syncedCounts,
    errors,
  };
}





