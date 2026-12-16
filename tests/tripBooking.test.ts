import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTripBookingEssentials, computeClientStatement } from '../src/services/tripBookingService';
import type { TripBooking } from '../src/types/tripBooking';

test('trip booking requires only date and route', () => {
  assert.equal(validateTripBookingEssentials({ route: 'القاهرة', tripStartDate: '2026-12-20' }), null);
  assert.match(validateTripBookingEssentials({ route: '', tripStartDate: '2026-12-20' }) || '', /وجهة/);
  assert.match(validateTripBookingEssentials({ route: 'القاهرة', tripStartDate: '' }) || '', /تاريخ/);
});

test('client statement uses total and deposit only', () => {
  const booking: TripBooking = {
    id: 't1',
    tripStartDate: '2026-12-20',
    tripEndDate: '2026-12-20',
    dayName: 'الأحد',
    route: 'القاهرة',
    clientName: 'عميل',
    vehiclesCount: 2,
    assignedVehicles: [
      { vehicleId: 'v1', vehicleName: 'عربية 1', driverId: 'd1', driverName: 'سائق 1' },
      { vehicleId: 'v2', vehicleName: 'عربية 2', driverId: 'd2', driverName: 'سائق 2' },
    ],
    totalAmount: 10000,
    depositAmount: 3000,
    remainingAmount: 7000,
    status: 'confirmed',
  };
  const stmt = computeClientStatement('عميل', [booking]);
  assert.equal(stmt.totalOperationAmount, 10000);
  assert.equal(stmt.totalDepositAmount, 3000);
  assert.equal(stmt.netRemainingBalance, 7000);
  assert.equal(stmt.items.length, 2);
  assert.equal(stmt.items[0].operationAmount, 5000);
});

import { resolvePrimaryTripDriver, tripRemainingAmount } from '../src/services/tripBookingService';

const baseBooking = (over: Partial<TripBooking>): TripBooking => ({
  id: 't1',
  tripStartDate: '2026-12-20',
  tripEndDate: '2026-12-20',
  dayName: 'الأحد',
  route: 'القاهرة',
  clientName: 'عميل',
  vehiclesCount: 1,
  assignedVehicles: [],
  totalAmount: 10000,
  depositAmount: 3000,
  remainingAmount: 99999,
  status: 'confirmed',
  ...over,
});

test('vehicle without a primary driver gets no driver, never the first driver', () => {
  const drivers = [
    { id: 'd1', name: 'سائق 1', phone: '' },
    { id: 'd2', name: 'سائق 2', phone: '' },
  ];
  assert.equal(resolvePrimaryTripDriver({ driver_id: undefined }, drivers), undefined);
  assert.equal(resolvePrimaryTripDriver({ driver_id: '' }, drivers), undefined);
  assert.equal(resolvePrimaryTripDriver({ driver_id: 'missing' }, drivers), undefined);
  assert.equal(resolvePrimaryTripDriver({ driver_id: 'd2' }, drivers)?.id, 'd2');
});

test('remaining is total minus deposit, ignoring a stale stored value', () => {
  assert.equal(tripRemainingAmount({ totalAmount: 10000, depositAmount: 3000 }), 7000);
  assert.equal(tripRemainingAmount({ totalAmount: 3000, depositAmount: 10000 }), 0);
});

test('client statement excludes cancelled bookings', () => {
  const stmt = computeClientStatement('عميل', [
    baseBooking({ id: 'ok' }),
    baseBooking({ id: 'gone', status: 'cancelled', totalAmount: 50000, depositAmount: 5000 }),
  ]);
  assert.equal(stmt.totalTripsCount, 1);
  assert.equal(stmt.totalOperationAmount, 10000);
  assert.equal(stmt.totalDepositAmount, 3000);
  assert.equal(stmt.netRemainingBalance, 7000);
  assert.ok(stmt.items.every((i) => i.bookingId === 'ok'));
});

test('client statement splits by vehiclesCount, not assigned count', () => {
  const stmt = computeClientStatement('عميل', [
    baseBooking({
      vehiclesCount: 4,
      totalAmount: 12000,
      depositAmount: 0,
      assignedVehicles: [
        { vehicleId: 'v1', vehicleName: 'عربية أ', driverId: 'd1', driverName: 'سائق 1' },
      ],
    }),
  ]);
  assert.equal(stmt.items.length, 4);
  assert.ok(stmt.items.every((i) => i.operationAmount === 3000));
  assert.equal(stmt.items[0].vehicleName, 'عربية أ');
  assert.equal(stmt.items[1].driverName, '');
  assert.equal(
    stmt.items.reduce((sum, i) => sum + i.operationAmount, 0),
    stmt.totalOperationAmount
  );
});
