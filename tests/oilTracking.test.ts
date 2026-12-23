import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultOilIntervalKm,
  oilStateFor,
  routeKmForDescription,
  routeKmSinceOilChange,
  OIL_ROUTE_DISTANCE_FIELDS,
  mergeOilRouteDistances,
} from '../src/utils/oilTracking.ts';
import type { OilChange, Vehicle } from '../src/types.ts';
import { readFileSync } from 'node:fs';

const vehicle = (name: string, extra: Partial<Vehicle> = {}): Vehicle => ({
  id: name, name, plate_number: '', ...extra,
});
const change = (vehicle_id: string, date: string): OilChange => ({
  id: `${vehicle_id}-${date}`, vehicle_id, date,
});
// Distances Ahmed entered himself in the fields (test values only).
const entered = mergeOilRouteDistances([
  { id: 'ميت غمر|الجامعات', origin: 'ميت غمر', destination: 'الجامعات', round_trip_km: 200 },
  { id: 'ميت العامل|الجامعات', origin: 'ميت العامل', destination: 'الجامعات', round_trip_km: 150 },
  { id: 'المنصورة|اسكندرية', origin: 'المنصورة', destination: 'اسكندرية', round_trip_km: 400 },
  { id: 'المنصورة|القاهرة', origin: 'المنصورة', destination: 'القاهرة', round_trip_km: 250 },
]);

test('الجيوشي and MCV change every 2000 km, the rest every 5000', () => {
  assert.equal(defaultOilIntervalKm('الجيوشي 1'), 2000);
  assert.equal(defaultOilIntervalKm('الجيوشي 2'), 2000);
  assert.equal(defaultOilIntervalKm('الجيوشي فاو'), 2000);
  assert.equal(defaultOilIntervalKm('MCV'), 2000);
  assert.equal(defaultOilIntervalKm('مارسيليا'), 5000);
  assert.equal(defaultOilIntervalKm('بارادايس'), 5000);
});

test('status follows trip km since the change date, from zero to the limit', () => {
  const v = vehicle('الجيوشي 1');
  const changes = [change('الجيوشي 1', '2026-12-01')];
  // Just recorded: zero driven, the whole 2,000 km limit remains.
  assert.equal(oilStateFor(v, changes, 0).drivenKm, 0);
  assert.equal(oilStateFor(v, changes, 0).remainingKm, 2000);
  assert.equal(oilStateFor(v, changes, 0).status, 'ok');
  assert.equal(oilStateFor(v, changes, 1000).status, 'ok');
  assert.equal(oilStateFor(v, changes, 1600).status, 'soon');
  assert.equal(oilStateFor(v, changes, 2000).status, 'overdue');
  assert.equal(oilStateFor(v, changes, 2300).remainingKm, -300);
  // No recorded change yet: unset, whatever the trips.
  assert.equal(oilStateFor(v, [], 1600).status, 'unset');
});

test('a newly recorded change resets the count to zero', () => {
  const v = vehicle('MCV');
  const ops = [
    { vehicle_id: 'MCV', date: '2026-12-10', description: 'ميت غمر - حورس' },
    { vehicle_id: 'MCV', date: '2026-12-20', description: 'ميت غمر - حورس' },
    { vehicle_id: 'MCV', date: '2026-12-21', description: 'ميت غمر - حورس' },
  ];
  const before = routeKmSinceOilChange('MCV', change('MCV', '2026-12-01'), ops, entered);
  assert.equal(before.km, 600);
  // Change recorded on 2026-12-20: that day and earlier drop out, only
  // the trip after it counts, from zero.
  const after = routeKmSinceOilChange('MCV', change('MCV', '2026-12-20'), ops, entered);
  assert.equal(after.km, 200);
  assert.equal(after.countedOps, 1);
});

test('route distances: university trips count the origin average', () => {
  const d = entered;
  // Every university, named or just «الجامعة», counts the line average.
  assert.equal(routeKmForDescription('ميت غمر - حورس', d), 200);
  assert.equal(routeKmForDescription('ميت غمر - الدلتا', d), 200);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الجديدة', d), 200);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الأهلية', d), 200);
  assert.equal(routeKmForDescription('الجامعة', d), 200);
  assert.equal(routeKmForDescription('ميت العامل - حورس', d), 150);
  assert.equal(routeKmForDescription('ميت العامل - الدلتا', d), 150);
  assert.equal(routeKmForDescription('ميت العامل - الجامعة', d), 150);
  assert.equal(routeKmForDescription('حورس', d), 200);
  assert.equal(routeKmForDescription('المنصورة - اسكندرية', d), 400);
  assert.equal(routeKmForDescription('المنصورة - القاهرة', d), 250);
  assert.equal(routeKmForDescription('اسكندرية', d, 'ميت العامل'), 400);
  assert.equal(routeKmForDescription('القاهرة', d, 'ميت غمر'), 250);
  assert.equal(routeKmForDescription('مشوار خاص', d), null);
});

test('km since last change sums only later operations of that vehicle', () => {
  const ops = [
    { vehicle_id: 'MCV', date: '2026-12-02', description: 'ميت غمر - حورس' },
    { vehicle_id: 'MCV', date: '2026-12-03', description: 'ميت العامل - الدلتا' },
    { vehicle_id: 'MCV', date: '2026-12-04', description: 'مشوار خاص' },
    { vehicle_id: 'MCV', date: '2026-11-30', description: 'ميت غمر - حورس' },
    { vehicle_id: 'other', date: '2026-12-02', description: 'ميت غمر - حورس' },
  ];
  const result = routeKmSinceOilChange('MCV', change('MCV', '2026-12-01'), ops, entered);
  assert.equal(result.km, 350);
  assert.equal(result.countedOps, 2);
  assert.equal(result.uncountedOps, 1);
});

test('vehicle origin governs route km', () => {
  const d = entered;
  assert.equal(routeKmForDescription('حورس', d, 'ميت العامل'), 150);
  assert.equal(routeKmForDescription('ميت غمر - حورس', d, 'ميت العامل'), 150);
  assert.equal(routeKmForDescription('الجامعة', d, 'ميت العامل'), 150);
  assert.equal(routeKmForDescription('حورس', d, 'ميت غمر'), 200);
});

test('oil section has no odometer reading or update, only the change date', () => {
  const section = readFileSync(new URL('../src/components/OilTrackingSection.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(section, /العداد/);
  assert.match(section, /تسجيل تغيير الزيت/);
  assert.match(section, /تاريخ التغيير/);
  assert.match(section, /المسافة منذ آخر تغيير/);
});

test('distance fields start empty until Ahmed enters the numbers', () => {
  assert.equal(OIL_ROUTE_DISTANCE_FIELDS.length, 4);
  assert.ok(OIL_ROUTE_DISTANCE_FIELDS.every((r) => r.round_trip_km === 0));
  const empty = mergeOilRouteDistances([]);
  assert.ok(empty.every((r) => r.round_trip_km === 0));
  // No entered distance: trips stay uncounted, never counted as zero km.
  assert.equal(routeKmForDescription('ميت غمر - حورس', empty), null);
  assert.equal(routeKmForDescription('ميت العامل - حورس', empty), null);
  assert.equal(routeKmForDescription('المنصورة - اسكندرية', empty), null);
  assert.equal(routeKmForDescription('المنصورة - القاهرة', empty), null);
  const section = readFileSync(new URL('../src/components/OilTrackingSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /value=\{row\.round_trip_km > 0 \? row\.round_trip_km : ''\}/);
});

test('Ahmed can add a field for a different trip', () => {
  const withCustom = mergeOilRouteDistances([
    { id: 'المنصورة|طنطا', origin: 'المنصورة', destination: 'طنطا', round_trip_km: 180 },
  ]);
  assert.equal(withCustom.length, 5);
  assert.equal(routeKmForDescription('المنصورة - طنطا', withCustom), 180);
  assert.equal(routeKmForDescription('طنطا', withCustom), 180);
  assert.equal(routeKmForDescription('مشوار خاص', withCustom), null);
  const section = readFileSync(new URL('../src/components/OilTrackingSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /إضافة مسار/);
  assert.match(section, /حذف المسار/);
});
