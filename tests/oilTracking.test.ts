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

const vehicle = (name: string, extra: Partial<Vehicle> = {}): Vehicle => ({
  id: name, name, plate_number: '', ...extra,
});
const change = (vehicle_id: string, date: string, odometer_km: number): OilChange => ({
  id: `${vehicle_id}-${date}`, vehicle_id, date, odometer_km,
});

test('الجيوشي and MCV change every 2000 km, the rest every 5000', () => {
  assert.equal(defaultOilIntervalKm('الجيوشي 1'), 2000);
  assert.equal(defaultOilIntervalKm('الجيوشي 2'), 2000);
  assert.equal(defaultOilIntervalKm('الجيوشي فاو'), 2000);
  assert.equal(defaultOilIntervalKm('MCV'), 2000);
  assert.equal(defaultOilIntervalKm('مارسيليا'), 5000);
  assert.equal(defaultOilIntervalKm('بارادايس'), 5000);
});

test('status follows remaining km: تمام / قريب / متأخر', () => {
  const v = vehicle('الجيوشي 1', { current_odometer_km: 101000 });
  const changes = [change('الجيوشي 1', '2026-12-01', 100000)];
  assert.equal(oilStateFor(v, changes).status, 'ok');
  assert.equal(oilStateFor({ ...v, current_odometer_km: 101600 }, changes).status, 'soon');
  assert.equal(oilStateFor({ ...v, current_odometer_km: 102000 }, changes).status, 'overdue');
  assert.equal(oilStateFor({ ...v, current_odometer_km: 102300 }, changes).remainingKm, -300);
});

test('route km from operations drives the status without a manual odometer', () => {
  const v = vehicle('MCV');
  const changes = [change('MCV', '2026-12-01', 50000)];
  const state = oilStateFor(v, changes, 1600);
  assert.equal(state.drivenKm, 1600);
  assert.equal(state.status, 'soon');
});

test('route distances: origins and universities, round trip', () => {
  const d = DEFAULT_OIL_ROUTE_DISTANCES;
  assert.equal(routeKmForDescription('ميت غمر - حورس', d), 230);
  assert.equal(routeKmForDescription('ميت غمر - الدلتا', d), 207);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الجديدة', d), 211);
  assert.equal(routeKmForDescription('ميت غمر - المنصورة الأهلية', d), 211);
  assert.equal(routeKmForDescription('ميت العامل - حورس', d), 180);
  assert.equal(routeKmForDescription('ميت العامل - الدلتا', d), 157);
  assert.equal(routeKmForDescription('ميت العامل - المنصورة الجديدة', d), 161);
  assert.equal(routeKmForDescription('ميت العامل - المنصورة الأهلية', d), 161);
  assert.equal(routeKmForDescription('حورس', d), 230);
  assert.equal(routeKmForDescription('المنصورة - اسكندرية', d), 491);
  assert.equal(routeKmForDescription('المنصورة - القاهرة', d), 292);
  assert.equal(routeKmForDescription('اسكندرية', d, 'ميت العامل'), 491);
  assert.equal(routeKmForDescription('القاهرة', d, 'ميت غمر'), 292);
  assert.equal(routeKmForDescription('الجامعة', d), null);
});

test('km since last change sums only later operations of that vehicle', () => {
  const ops = [
    { vehicle_id: 'MCV', date: '2026-12-02', description: 'ميت غمر - حورس' },
    { vehicle_id: 'MCV', date: '2026-12-03', description: 'ميت العامل - الدلتا' },
    { vehicle_id: 'MCV', date: '2026-12-04', description: 'الجامعة' },
    { vehicle_id: 'MCV', date: '2026-11-30', description: 'ميت غمر - حورس' },
    { vehicle_id: 'other', date: '2026-12-02', description: 'ميت غمر - حورس' },
  ];
  const result = routeKmSinceOilChange('MCV', change('MCV', '2026-12-01', 50000), ops, DEFAULT_OIL_ROUTE_DISTANCES);
  assert.equal(result.km, 387);
  assert.equal(result.countedOps, 2);
  assert.equal(result.uncountedOps, 1);
});

test('vehicle origin governs route km', () => {
  const d = DEFAULT_OIL_ROUTE_DISTANCES;
  assert.equal(routeKmForDescription('حورس', d, 'ميت العامل'), 180);
  assert.equal(routeKmForDescription('ميت غمر - حورس', d, 'ميت العامل'), 180);
  assert.equal(routeKmForDescription('حورس', d, 'ميت غمر'), 230);
});
