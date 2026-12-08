import test from 'node:test';
import assert from 'node:assert/strict';

// The archive lives in localStorage and announces changes on window; give the
// service a small stand-in so the delete/restore path can be exercised here.
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}
const storage = new MemoryStorage();
(globalThis as any).localStorage = storage;
(globalThis as any).window = {
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
};

const {
  createNewWeekWithPreviousContractors,
  createNewEmptyWeek,
  getMarsiliaCarsFromData,
  getSavedWeeksArchive,
  getDeletedWeeksArchive,
  getDeletedWeekIds,
  deleteWeekFromArchive,
  restoreWeekFromArchive,
  STORAGE_EXTERNAL_ARCHIVE_KEY,
} = await import('../src/services/dynamicExternalWeeklyService');

function previousWeek() {
  return {
    id: 'week_1',
    title: 'كشف حساب سيارات الخارج الأسبوعي',
    period: 'أسبوع 5 - 10 ديسمبر',
    startDate: '2026-12-05',
    days: [],
    owners: [
      {
        id: 'o1',
        ownerName: 'مقاول',
        ratePerDay: 1000,
        cars: [{ id: 'c1', name: 'عربية', ratePerDay: 1000, activeDays: ['sat', 'sun'] }],
      },
      {
        id: 'o2',
        ownerName: 'مارسيليا',
        isMarsilia: true,
        ratePerDay: 0,
        cars: [
          {
            id: 'm1',
            name: 'مارسيليا 1',
            driverName: 'هشام',
            ratePerDay: 5500,
            activeDays: ['sat', 'mon'],
            dayNotes: { sat: 'هشام' },
          },
        ],
      },
    ],
    marsiliaOwners: undefined,
    expenses: [],
    expensesList: [],
    meetingsList: [],
  } as any;
}

test('a new week copies the names and leaves every day empty', () => {
  const next = createNewWeekWithPreviousContractors(previousWeek(), '2026-12-12');
  const contractorCars = next.owners.flatMap((o) => o.cars);
  assert.equal(contractorCars.length, 1);
  assert.deepEqual(contractorCars[0].activeDays, []);

  const marsiliaCars = (next.marsiliaOwners || []).flatMap((o) => o.cars);
  assert.equal(marsiliaCars.length, 1);
  assert.equal(marsiliaCars[0].name, 'مارسيليا 1');
  assert.equal(marsiliaCars[0].driverName, 'هشام');
  assert.deepEqual(marsiliaCars[0].activeDays, []);
  assert.deepEqual(marsiliaCars[0].dayNotes, {});
});

test('the Marseille cars never stay duplicated under the contractors', () => {
  const next = createNewWeekWithPreviousContractors(previousWeek(), '2026-12-12');
  const names = next.owners.map((o) => o.ownerName);
  assert.ok(!names.includes('مارسيليا'));
});

test('a brand new empty week shows the fleet names with no day ticked', () => {
  const empty = createNewEmptyWeek('2026-12-12');
  const cars = getMarsiliaCarsFromData(empty);
  assert.ok(cars.length > 0);
  cars.forEach((c) => assert.deepEqual(c.activeDays, []));
});

test('deleting an archived week keeps a copy that can be restored', () => {
  const item = {
    id: 'week_2026_12_05',
    title: 'كشف',
    period: 'أسبوع',
    startDate: '2026-12-05',
    endDate: '2026-12-10',
    savedAt: '2026-12-10T18:00:00.000Z',
    totalOwners: 1,
    totalCars: 1,
    totalDays: 2,
    grandTotal: 1000,
    data: { id: 'week_2026_12_05', title: 'كشف', period: 'أسبوع', startDate: '2026-12-05', days: [], owners: [] },
  } as any;
  storage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify([item]));

  assert.equal(deleteWeekFromArchive(item.id), true);
  assert.equal(getSavedWeeksArchive().length, 0);
  assert.equal(getDeletedWeeksArchive().length, 1);
  assert.equal(getDeletedWeeksArchive()[0].data.period, 'أسبوع');
  assert.ok(getDeletedWeekIds().has(item.id), 'the deleted id must not come back from the cloud');

  assert.equal(restoreWeekFromArchive(item.id), true);
  assert.equal(getSavedWeeksArchive().length, 1);
  assert.equal(getSavedWeeksArchive()[0].id, item.id);
  assert.equal(getDeletedWeeksArchive().length, 0);
  assert.ok(!getDeletedWeekIds().has(item.id));
});

test('the active week can never be deleted from the archive', () => {
  storage.clear();
  assert.equal(deleteWeekFromArchive('current'), false);
  assert.equal(deleteWeekFromArchive('current_week'), false);
  assert.equal(deleteWeekFromArchive(''), false);
});
