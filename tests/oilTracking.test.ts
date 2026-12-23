import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultOilIntervalKm,
  oilStateFor,
  routeKmForDescription,
  routeKmSinceOilChange,
  DEFAULT_OIL_ROUTE_DISTANCES,
} from '../src/utils/oilTracking.ts';
import type { OilChange, Vehicle } from '../src/types.ts';
import { readFileSync } from 'node:fs';

const vehicle = (name: string, extra: Partial<Vehicle> = {}): Vehicle => ({
  id: name, name, plate_number: '', ...extra,
});
const change = (vehicle_id: string, date: string): OilChange => ({
  id: `${vehicle_id}-${date}`, vehicle_id, date,
});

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
  const before = routeKmSinceOilChange('MCV', change('MCV', '2026-12-01'), ops, DEFAULT_OIL_ROUTE_DISTANCES);
  assert.equal(before.km, 645);
  // Change recorded on 2026-12-20: that day and earlier drop out, only
  // the trip after it counts, from zero.
  const after = routeKmSinceOilChange('MCV', change('MCV', '2026-12-20'), ops, DEFAULT_OIL_ROUTE_DISTANCES);
  assert.equal(after.km, 215);
  assert.equal(after.countedOps, 1);
});

test('route distances: university trips count the origin average', () => {
  const d = DEFAULT_OIL_ROUTE_DISTANCES;
  // Every university, named or just «الجامعة», counts the line average.
  assert.equal(routeKmForDescription('ميت غمر - حورس', d), 215);
  assert.equal(routeKmForDescription('ميت غمر - الدلتا', d), 215);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الجديدة', d), 215);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الأهلية', d), 215);
  assert.equal(routeKmForDescription('الجامعة', d), 215);
  assert.equal(routeKmForDescription('ميت العامل - حورس', d), 175);
  assert.equal(routeKmForDescription('ميت العامل - الدلتا', d), 175);
  assert.equal(routeKmForDescription('ميت العامل - الجامعة', d), 175);
  assert.equal(routeKmForDescription('حورس', d), 215);
  assert.equal(routeKmForDescription('المنصورة - اسكندرية', d), 491);
  assert.equal(routeKmForDescription('المنصورة - القاهرة', d), 292);
  assert.equal(routeKmForDescription('اسكندرية', d, 'ميت العامل'), 491);
  assert.equal(routeKmForDescription('القاهرة', d, 'ميت غمر'), 292);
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
  const result = routeKmSinceOilChange('MCV', change('MCV', '2026-12-01'), ops, DEFAULT_OIL_ROUTE_DISTANCES);
  assert.equal(result.km, 390);
  assert.equal(result.countedOps, 2);
  assert.equal(result.uncountedOps, 1);
});

test('vehicle origin governs route km', () => {
  const d = DEFAULT_OIL_ROUTE_DISTANCES;
  assert.equal(routeKmForDescription('حورس', d, 'ميت العامل'), 175);
  assert.equal(routeKmForDescription('ميت غمر - حورس', d, 'ميت العامل'), 175);
  assert.equal(routeKmForDescription('الجامعة', d, 'ميت العامل'), 175);
  assert.equal(routeKmForDescription('حورس', d, 'ميت غمر'), 215);
});

test('oil section has no odometer reading or update, only the change date', () => {
  const section = readFileSync(new URL('../src/components/OilTrackingSection.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(section, /العداد/);
  assert.match(section, /تسجيل تغيير الزيت/);
  assert.match(section, /تاريخ التغيير/);
  assert.match(section, /المسافة منذ آخر تغيير/);
});
