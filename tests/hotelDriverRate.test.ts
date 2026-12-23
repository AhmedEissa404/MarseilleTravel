import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyRateFromMonthly, monthlyForRecord, dailyForRecord } from '../src/utils/hotelDriverRate.ts';

test('each driver month gives his own day rate', () => {
  assert.equal(dailyRateFromMonthly(12000), 400);
  assert.equal(dailyRateFromMonthly(15000), 500);
  assert.equal(dailyRateFromMonthly(0), 0);
});

test('record rate comes from the driver himself, not the hotel', () => {
  assert.equal(dailyForRecord({ monthly_salary: 9000, daily_rate: 400 }), 300);
  assert.equal(dailyForRecord({ daily_rate: 450 }), 450);
  assert.equal(dailyForRecord({}), 0);
  assert.equal(monthlyForRecord({ daily_rate: 400 }), 12000);
  assert.equal(monthlyForRecord({ monthly_salary: 9000, daily_rate: 400 }), 9000);
});
