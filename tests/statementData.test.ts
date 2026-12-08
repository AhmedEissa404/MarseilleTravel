import test from 'node:test';
import assert from 'node:assert/strict';
import { groupExpensesByDay } from '../src/services/statementData';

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
