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
