// Device cache: what the browser keeps on this machine, and what is safe to clear.
//
// The app keeps a copy of every record in the browser so screens open fast and keep
// working without a connection. Those copies are not the only record: Supabase holds
// the same rows. But some things on the device are NOT in Supabase - the student
// dispatch sheets, trip bookings, the hotel day overrides, the saved prices, the
// watermark - and clearing those would destroy the only copy.
//
// This module answers two questions and nothing else:
//   1. What is on this device, and which of it is only a copy of the cloud?
//   2. Clear the copies, never the originals, never a write that has not landed yet.

import { STORAGE_KEYS, getActiveClient } from './database';
import {
  getWriteQueueSnapshot,
  isSupabaseConfigured,
  isSupabaseConnectionOffline,
  WRITE_QUEUE_STORAGE_KEY,
} from './supabase';

/** A device copy that mirrors a Supabase table. */
interface MirroredEntry {
  key: string;
  table: string;
  label: string;
}

/**
 * Keys that are a copy of a cloud table. Everything here can be fetched again from
 * Supabase after it is removed.
 */
const MIRRORED: MirroredEntry[] = [
  { key: STORAGE_KEYS.UNIVERSITIES, table: 'universities', label: 'الجامعات' },
  { key: STORAGE_KEYS.DRIVERS, table: 'drivers', label: 'السائقين' },
  { key: STORAGE_KEYS.VEHICLES, table: 'vehicles', label: 'السيارات' },
  { key: STORAGE_KEYS.OPERATIONS, table: 'operations', label: 'التشغيلات' },
  { key: STORAGE_KEYS.DRIVER_EXPENSES, table: 'driver_expenses', label: 'مصاريف السائقين' },
  { key: STORAGE_KEYS.MAINTENANCE, table: 'maintenance', label: 'الصيانة' },
  { key: STORAGE_KEYS.WALLET_TRANSACTIONS, table: 'wallet_transactions', label: 'المحفظة' },
  { key: STORAGE_KEYS.DRIVER_PAYMENTS, table: 'driver_payments', label: 'مدفوعات السائقين' },
  { key: STORAGE_KEYS.WEEKLY_SETTLEMENTS, table: 'weekly_settlements', label: 'التسويات الأسبوعية' },
  { key: STORAGE_KEYS.HOTEL_WORK, table: 'hotel_work', label: 'شغل الفنادق' },
  { key: STORAGE_KEYS.HOTEL_FUEL, table: 'hotel_fuel', label: 'تفويل الفنادق' },
  { key: STORAGE_KEYS.HOTEL_VEHICLE_EXPENSES, table: 'hotel_vehicle_expenses', label: 'مصاريف سيارات الفنادق' },
  { key: STORAGE_KEYS.HOTEL_ADVANCES, table: 'hotel_driver_advances', label: 'سلف سائقي الفنادق' },
  { key: STORAGE_KEYS.FUEL_STATION_PAYMENTS, table: 'fuel_station_payments', label: 'دفعات البنزينة' },
  { key: STORAGE_KEYS.FUEL_STATION_OIL, table: 'fuel_station_oil_entries', label: 'سحب الزيوت' },
  { key: STORAGE_KEYS.FUEL_STATION_SETTINGS, table: 'fuel_station_settings', label: 'إعدادات البنزينة' },
  { key: 'marsilia_trip_bookings', table: 'trip_bookings', label: 'حجز الرحلات' },
  { key: 'marsilia_trip_external_fleet', table: 'trip_external_fleet', label: 'سيارات الرحلات الخارجية' },
  {
    key: 'marsilia_dynamic_external_weekly_v2',
    table: 'external_weekly_settlements',
    label: 'سيارات الخارج الأسبوعية',
  },
];

/**
 * Keys that exist only on this device. Nothing here is in Supabase, so nothing here
 * is ever removed by the cache clear. Listed with the reason, so the screen can say
 * plainly what it is keeping.
 */
const DEVICE_ONLY: { key: string; label: string; note: string; prefix?: boolean }[] = [
  { key: 'marsilia_auth', label: 'تسجيل الدخول', note: 'حالة الدخول على الجهاز' },
  { key: 'marsilia_user', label: 'اسم المستخدم', note: 'حالة الدخول على الجهاز' },
  { key: 'marsilia_role', label: 'نوع الحساب', note: 'حالة الدخول على الجهاز' },
  { key: 'marsilia_current_section', label: 'آخر شاشة مفتوحة', note: 'تذكّر مكانك' },
  { key: 'marsilia_settings_auth_unlocked', label: 'فتح الإعدادات', note: 'جلسة مؤقتة' },
  { key: 'marsilia_custom_supabase_url', label: 'رابط قاعدة البيانات', note: 'إعداد الربط بالسحابة' },
  { key: 'marsilia_custom_supabase_anon_key', label: 'مفتاح قاعدة البيانات', note: 'إعداد الربط بالسحابة' },
  { key: 'marsilia_google_client_id', label: 'معرّف جوجل', note: 'إعداد النسخ الاحتياطي على جوجل درايف' },
  { key: 'marsilia_gdrive_token', label: 'تصريح جوجل درايف', note: 'جلسة جوجل درايف' },
  { key: 'marsilia_gdrive_user', label: 'حساب جوجل درايف', note: 'جلسة جوجل درايف' },
  { key: 'marsilia_gdrive_auto_archive', label: 'أرشفة تلقائية', note: 'إعداد جوجل درايف' },
  { key: 'marsilia_gdrive_archived_months', label: 'الشهور المؤرشفة', note: 'سجل جوجل درايف' },
  { key: 'marsilia_gdrive_last_daily_sync_date', label: 'تاريخ آخر مزامنة', note: 'سجل جوجل درايف' },
  { key: 'marsilia_gdrive_last_daily_sync_time', label: 'وقت آخر مزامنة', note: 'سجل جوجل درايف' },
  { key: 'marsilia_gdrive_last_daily_sync_ts', label: 'توقيت آخر مزامنة', note: 'سجل جوجل درايف' },
  { key: 'marsilia_fuel_price', label: 'سعر السولار', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_smoke_per_liter', label: 'سعر الدخان', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_oil_can_price', label: 'سعر جركن الزيت', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_oil_price', label: 'سعر الزيت', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_oil_can_price_small', label: 'سعر الجركن الصغير', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_oil_small_price', label: 'سعر الزيت الصغير', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_oil_small_can_price', label: 'سعر الجركن الصغير', note: 'سعر مضبوط يدوياً على الجهاز' },
  { key: 'marsilia_custom_watermark', label: 'العلامة المائية', note: 'صورة مرفوعة على الجهاز فقط' },
  { key: 'marsilia_student_dispatch_settings', label: 'إعدادات تشغيل الطلاب', note: 'محفوظة على الجهاز فقط' },
  { key: 'marsilia_student_dispatch_', label: 'سجلات تشغيل الطلاب', note: 'محفوظة على الجهاز فقط', prefix: true },
  { key: 'marsilia_student_buses_', label: 'أتوبيسات الطلاب', note: 'محفوظة على الجهاز فقط', prefix: true },
  { key: 'marsilia_hotel_drivers', label: 'سائقو الفنادق', note: 'محفوظ على الجهاز فقط' },
  { key: 'marsilia_hotel_month_', label: 'تعديلات شهر الفنادق', note: 'محفوظة على الجهاز فقط', prefix: true },
  { key: 'marsilia_hotel_day_', label: 'تعديلات يوم الفنادق', note: 'محفوظة على الجهاز فقط', prefix: true },
  { key: 'marsilia_external_saved_weeks', label: 'أسابيع سيارات الخارج المحفوظة', note: 'محفوظة على الجهاز فقط' },
  { key: 'marsilia_external_rates_catalog', label: 'أسعار سيارات الخارج', note: 'محفوظة على الجهاز فقط' },
  { key: 'marsilia_fleet', label: 'أسماء أسطول الخارج', note: 'محفوظ على الجهاز فقط' },
  { key: 'marsilia_fleet_default', label: 'أسطول الخارج الافتراضي', note: 'محفوظ على الجهاز فقط' },
  { key: 'marsilia_fleet_primary', label: 'أسطول الخارج الأساسي', note: 'محفوظ على الجهاز فقط' },
  { key: 'marsilia_deleted_fuel_payment_ids', label: 'علامات حذف دفعات البنزينة', note: 'تمنع رجوع المحذوف' },
  { key: 'marsilia_deleted_fuel_oil_ids', label: 'علامات حذف سحب الزيوت', note: 'تمنع رجوع المحذوف' },
  { key: 'marsilia_deleted_operation_ids', label: 'علامات حذف التشغيلات', note: 'تمنع رجوع المحذوف' },
  { key: 'marsilia_last_backup_date', label: 'تاريخ آخر نسخة احتياطية', note: 'معلومة على الجهاز' },
];

export interface MirrorStatus {
  key: string;
  label: string;
  bytes: number;
  localRows: number;
  remoteRows: number | null;
  clearable: boolean;
  reason?: string;
}

export interface KeptItem {
  key: string;
  label: string;
  note: string;
  bytes: number;
}

export interface LocalCacheReport {
  mirrored: MirrorStatus[];
  kept: KeptItem[];
  pendingWrites: number;
  queueBytes: number;
  canClear: boolean;
  blockedReason?: string;
  clearableBytes: number;
  deviceOnlyBytes: number;
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function bytesOf(key: string, raw: string | null): number {
  return (key.length + (raw ? raw.length : 0)) * 2;
}

function rowsOf(raw: string | null): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed && typeof parsed === 'object') return 1;
    return 0;
  } catch {
    return 0;
  }
}

function deviceOnlyMeta(key: string): { label: string; note: string } | null {
  for (const entry of DEVICE_ONLY) {
    if (entry.prefix ? key.startsWith(entry.key) : key === entry.key) {
      return { label: entry.label, note: entry.note };
    }
  }
  return null;
}

async function countRemoteRows(table: string): Promise<number | null> {
  try {
    const client = getActiveClient();
    if (!client) return null;
    const { count, error } = await client.from(table).select('id', { count: 'exact', head: true });
    if (error) return null;
    return typeof count === 'number' ? count : null;
  } catch {
    return null;
  }
}

/**
 * Reads the device: every mirrored key with its local and cloud row counts, everything
 * that exists only on the device, and how many writes are still waiting to be sent.
 */
export async function buildLocalCacheReport(): Promise<LocalCacheReport> {
  const queue = getWriteQueueSnapshot();
  const queueRaw = readRaw(WRITE_QUEUE_STORAGE_KEY);

  const configured = isSupabaseConfigured();
  const offline = isSupabaseConnectionOffline();
  const canReachCloud = configured && !offline;

  const mirrored: MirrorStatus[] = [];
  for (const entry of MIRRORED) {
    const raw = readRaw(entry.key);
    const localRows = rowsOf(raw);
    const bytes = bytesOf(entry.key, raw);

    if (localRows === 0) {
      mirrored.push({
        key: entry.key,
        label: entry.label,
        bytes,
        localRows: 0,
        remoteRows: null,
        clearable: true,
      });
      continue;
    }

    const remoteRows = canReachCloud ? await countRemoteRows(entry.table) : null;
    let clearable = false;
    let reason: string | undefined;
    if (!canReachCloud) {
      reason = 'السحابة مش متصلة — النسخة المحلية هي الوحيدة المتاحة';
    } else if (remoteRows === null) {
      reason = 'مش قادر أتأكد إن السحابة فيها نفس البيانات';
    } else if (remoteRows < localRows) {
      reason = `السحابة فيها ${remoteRows} سجل والجهاز فيه ${localRows} — هيتساب لحد ما يتزامن`;
    } else {
      clearable = true;
    }
    mirrored.push({ key: entry.key, label: entry.label, bytes, localRows, remoteRows, clearable, reason });
  }

  const kept: KeptItem[] = [];
  const seen = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('marsilia_')) continue;
      if (key === WRITE_QUEUE_STORAGE_KEY) continue;
      if (MIRRORED.some((m) => m.key === key)) continue;
      const meta = deviceOnlyMeta(key);
      if (!meta || seen.has(key)) continue;
      seen.add(key);
      kept.push({ key, label: meta.label, note: meta.note, bytes: bytesOf(key, readRaw(key)) });
    }
  } catch {
    // ignore
  }

  const clearableBytes = mirrored.filter((m) => m.clearable).reduce((s, m) => s + m.bytes, 0);
  const deviceOnlyBytes = kept.reduce((s, k) => s + k.bytes, 0);

  let blockedReason: string | undefined;
  if (!configured) {
    blockedReason =
      'المنظومة مش مربوطة بـ Supabase، فكل البيانات على الجهاز هي النسخة الوحيدة ومينفعش تتمسح';
  } else if (offline) {
    blockedReason = 'مفيش اتصال بالسحابة دلوقتي — جرّب لما النت يرجع';
  }

  return {
    mirrored,
    kept,
    pendingWrites: queue.pending,
    queueBytes: bytesOf(WRITE_QUEUE_STORAGE_KEY, queueRaw),
    canClear: !blockedReason && mirrored.some((m) => m.clearable && m.localRows > 0),
    blockedReason,
    clearableBytes,
    deviceOnlyBytes,
  };
}

export interface ClearCacheResult {
  removed: { key: string; label: string; bytes: number }[];
  kept: { key: string; label: string; reason: string }[];
  freedBytes: number;
  pendingWrites: number;
}

/**
 * Removes the device copies whose rows are confirmed to be in Supabase, and nothing
 * else. The pending write queue is never touched, keys that only exist on the device
 * are never touched, and a table whose cloud copy has fewer rows than the device copy
 * is left alone.
 */
export async function clearMirroredCache(): Promise<ClearCacheResult> {
  const report = await buildLocalCacheReport();
  const removed: ClearCacheResult['removed'] = [];
  const kept: ClearCacheResult['kept'] = [];

  for (const item of report.mirrored) {
    if (item.localRows === 0) {
      try {
        localStorage.removeItem(item.key);
      } catch {}
      continue;
    }
    if (!item.clearable) {
      kept.push({ key: item.key, label: item.label, reason: item.reason || 'غير آمن للمسح' });
      continue;
    }
    try {
      localStorage.removeItem(item.key);
      removed.push({ key: item.key, label: item.label, bytes: item.bytes });
    } catch {
      kept.push({ key: item.key, label: item.label, reason: 'المتصفح رفض مسح المفتاح' });
    }
  }

  try {
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { action: 'clear_device_cache' } }));
    window.dispatchEvent(new Event('storage'));
  } catch {
    // ignore
  }

  return {
    removed,
    kept,
    freedBytes: removed.reduce((s, r) => s + r.bytes, 0),
    pendingWrites: report.pendingWrites,
  };
}
