import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combineExpenseSources,
  groupExpensesByDay,
  summarizeFuelStationAccount,
} from '../src/services/statementData';

test('a period becomes one line per day, in date order, with the Arabic day name', () => {
  const result = groupExpensesByDay(
    [
      { date: '2026-12-06', amount: 10000 },
      { date: '2026-12-05', amount: 1800 },
      { date: '2026-12-07', amount: 8700 },
    ],
    '2026-12-05',
    '2026-12-10'
  );

  assert.deepEqual(
    result.days.map((day) => [day.date, day.amount]),
    [
      ['2026-12-05', 1800],
      ['2026-12-06', 10000],
      ['2026-12-07', 8700],
    ]
  );
  assert.equal(result.total, 20500);
  assert.equal(result.rowsCount, 3);
});

test('the day names are the ones his statement prints', () => {
  const result = groupExpensesByDay(
    [
      { date: '2026-12-05', amount: 1800 },
      { date: '2026-12-06', amount: 10600 },
      { date: '2026-12-07', amount: 8700 },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.deepEqual(
    result.days.map((day) => day.dayName),
    ['السبت', 'الأحد', 'الاثنين']
  );
});

test('several rows on one day are one line, and the count behind it is kept', () => {
  const result = groupExpensesByDay(
    [
      { date: '2026-12-06', amount: 10000 },
      { date: '2026-12-06', amount: 600 },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.equal(result.days.length, 1);
  assert.equal(result.days[0].amount, 10600);
  assert.equal(result.days[0].rowsCount, 2);
});

test('days outside the period, and empty amounts, stay out of the statement', () => {
  const result = groupExpensesByDay(
    [
      { date: '2026-12-04', amount: 500 },
      { date: '2026-12-11', amount: 500 },
      { date: '2026-12-06', amount: 0 },
      { date: '2026-12-06', amount: 'نص' },
      { date: '2026-12-06', amount: 100 },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.equal(result.days.length, 1);
  assert.equal(result.total, 100);
});

test('a period with no spending is an empty statement, not a crash', () => {
  const result = groupExpensesByDay([], '2026-12-05', '2026-12-10');
  assert.deepEqual(result.days, []);
  assert.equal(result.total, 0);
  assert.equal(result.rowsCount, 0);
});

test('every kind of spending is counted and kept on its own line', () => {
  const result = combineExpenseSources(
    [
      { key: 'driver_expenses', label: 'مصاريف السائقين', rows: [{ date: '2026-12-06', amount: 600 }] },
      {
        key: 'fuel',
        label: 'بنزين',
        rows: [
          { date: '2026-12-06', amount: 8000 },
          { date: '2026-12-07', amount: 2000 },
        ],
      },
      { key: 'maintenance', label: 'صيانة ورشة', rows: [{ date: '2026-12-05', amount: 1800 }] },
      { key: 'wallet', label: 'المحفظة (خارج)', rows: [] },
    ],
    '2026-12-05',
    '2026-12-10'
  );

  assert.deepEqual(
    result.breakdown.map((item) => [item.key, item.total, item.rowsCount]),
    [
      ['driver_expenses', 600, 1],
      ['fuel', 10000, 2],
      ['maintenance', 1800, 1],
      ['wallet', 0, 0],
    ]
  );
  // the total is exactly the sum of the lines, and the days add up to it
  assert.equal(result.total, 12400);
  assert.equal(
    result.total,
    result.breakdown.reduce((sum, item) => sum + item.total, 0)
  );
  assert.deepEqual(
    result.days.map((day) => [day.date, day.amount]),
    [
      ['2026-12-05', 1800],
      ['2026-12-06', 8600],
      ['2026-12-07', 2000],
    ]
  );
});

test('spending outside the period, or with no amount, is in no line and in no total', () => {
  const result = combineExpenseSources(
    [
      {
        key: 'fuel',
        label: 'بنزين',
        rows: [
          { date: '2026-12-04', amount: 5000 },
          { date: '2026-12-06', amount: 1000 },
          { date: '2026-12-06', amount: 0 },
          { date: '2026-12-06', amount: 'نص' },
        ],
      },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.equal(result.breakdown[0].total, 1000);
  assert.equal(result.breakdown[0].rowsCount, 1);
  assert.equal(result.total, 1000);
  assert.equal(result.rowsCount, 1);
});

test('the same amount, day and car in two kinds is named as a duplicate', () => {
  const result = combineExpenseSources(
    [
      {
        key: 'hotel_vehicle_expenses',
        label: 'صيانة وقطع غيار (الفنادق)',
        rows: [{ date: '2026-12-07', amount: 2000, vehicle: 'عربية 1' }],
      },
      { key: 'maintenance', label: 'صيانة ورشة', rows: [{ date: '2026-12-07', amount: 2000, vehicle: ' عربية   1 ' }] },
      { key: 'driver_expenses', label: 'مصاريف السائقين', rows: [{ date: '2026-12-07', amount: 2000, vehicle: 'عربية 2' }] },
    ],
    '2026-12-05',
    '2026-12-10'
  );

  assert.equal(result.duplicates.length, 1);
  assert.deepEqual(result.duplicates[0].kinds, ['صيانة وقطع غيار (الفنادق)', 'صيانة ورشة']);
  assert.equal(result.duplicates[0].amount, 2000);
  assert.equal(result.duplicates[0].date, '2026-12-07');
});

test('the same amount without a car is not called a duplicate', () => {
  const result = combineExpenseSources(
    [
      { key: 'wallet', label: 'المحفظة (خارج)', rows: [{ date: '2026-12-07', amount: 2000 }] },
      { key: 'maintenance', label: 'صيانة ورشة', rows: [{ date: '2026-12-07', amount: 2000 }] },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.deepEqual(result.duplicates, []);
});

test('the fuel station account is summed for the period and kept out of the total', () => {
  const account = summarizeFuelStationAccount(
    [
      { date: '2026-12-04', amount: 5000 },
      { date: '2026-12-06', amount: 3000 },
    ],
    [
      { date: '2026-12-06', amount: 700 },
      { date: '2026-12-11', amount: 400 },
    ],
    '2026-12-05',
    '2026-12-10'
  );
  assert.equal(account.paymentsTotal, 3000);
  assert.equal(account.paymentsCount, 1);
  assert.equal(account.oilTotal, 700);
  assert.equal(account.oilCount, 1);
  assert.equal(account.total, 3700);

  const statement = combineExpenseSources(
    [{ key: 'fuel', label: 'بنزين', rows: [{ date: '2026-12-06', amount: 1000 }] }],
    '2026-12-05',
    '2026-12-10',
    account
  );
  assert.equal(statement.total, 1000, 'the station account does not enter the total');
  assert.equal(statement.fuelStation.total, 3700, 'but it travels with the statement');
});
