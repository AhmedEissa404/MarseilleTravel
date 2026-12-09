import test from 'node:test';
import assert from 'node:assert/strict';
import { findVehicleWithPlate, findSameOperation, plateKey } from '../src/services/duplicates';

const vehicles: any[] = [
  { id: 'v1', name: 'عربية 1', plate_number: 'د ل ب 1234' },
  { id: 'v2', name: 'عربية 2', plate_number: '' },
];

test('same plate written with other spacing is found', () => {
  assert.equal(findVehicleWithPlate(vehicles, 'د-ل-ب1234')?.id, 'v1');
  assert.equal(plateKey('د ل ب 1234'), plateKey('دلب1234'));
});

test('a vehicle does not clash with itself, and empty plates never clash', () => {
  assert.equal(findVehicleWithPlate(vehicles, 'د ل ب 1234', 'v1'), undefined);
  assert.equal(findVehicleWithPlate(vehicles, ''), undefined);
});

test('same run is matched only when day, driver, vehicle, line and amounts all match', () => {
  const ops: any[] = [
    { id: 'o1', date: '2026-12-01', driver_id: 'd1', vehicle_id: 'v1', description: 'الجامعة', operation_amount: 900, driver_amount: 300 },
  ];
  const same = { date: '2026-12-01', driver_id: 'd1', vehicle_id: 'v1', description: 'الجامعة', operation_amount: 900, driver_amount: 300 };
  assert.equal(findSameOperation(ops, same)?.id, 'o1');
  assert.equal(findSameOperation(ops, { ...same, operation_amount: 950 }), undefined);
  assert.equal(findSameOperation(ops, { ...same, driver_id: 'd2' }), undefined);
  assert.equal(findSameOperation(ops, same, 'o1'), undefined);
});
