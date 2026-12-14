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
  deleteWeeksFromArchive,
  findSavedWeekCopyIds,
  groupSavedWeeksByRange,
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


test('one delete removes every duplicate copy of the same week', () => {
  storage.clear();
  const makeItem = (id: string, savedAt: string, startDate = '2026-12-05', endDate = '2026-12-10') =>
    ({
      id,
      title: 'كشف',
      period: 'أسبوع',
      startDate,
      endDate,
      savedAt,
      totalOwners: 1,
      totalCars: 1,
      totalDays: 2,
      grandTotal: 1000,
      data: { id, title: 'كشف', period: 'أسبوع', startDate, days: [], owners: [] },
    }) as any;
  // The same week saved three times under different ids, plus another week.
  const copies = [
    makeItem('week_a', '2026-12-10T18:00:00.000Z'),
    makeItem('week_b', '2026-12-11T18:00:00.000Z'),
    makeItem('week_c', '2026-12-12T18:00:00.000Z'),
    makeItem('week_other', '2026-12-12T19:00:00.000Z', '2026-11-28', '2026-12-03'),
  ];
  storage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify(copies));

  // The list shows one chip for the duplicated week...
  assert.equal(groupSavedWeeksByRange(getSavedWeeksArchive()).length, 2);
  // ...and deleting that chip must take all three copies at once.
  const copyIds = findSavedWeekCopyIds(getSavedWeeksArchive(), 'week_c');
  assert.deepEqual(copyIds.sort(), ['week_a', 'week_b', 'week_c']);
  assert.deepEqual(deleteWeeksFromArchive(copyIds).sort(), ['week_a', 'week_b', 'week_c']);

  assert.deepEqual(getSavedWeeksArchive().map((w) => w.id), ['week_other']);
  assert.equal(groupSavedWeeksByRange(getSavedWeeksArchive()).length, 1);
  // Every copy is in the deleted list, so no copy can sync back from the cloud.
  assert.deepEqual(
    getDeletedWeeksArchive().map((w) => w.id).sort(),
    ['week_a', 'week_b', 'week_c']
  );
  for (const id of ['week_a', 'week_b', 'week_c']) {
    assert.ok(getDeletedWeekIds().has(id));
  }
});

test('the active current_week row never shows as a deletable saved week', () => {
  storage.clear();
  const makeItem = (id: string) =>
    ({
      id,
      title: 'كشف',
      period: 'أسبوع',
      startDate: '2026-12-05',
      endDate: '2026-12-10',
      savedAt: '2026-12-12T18:00:00.000Z',
      totalOwners: 1,
      totalCars: 1,
      totalDays: 2,
      grandTotal: 1000,
      data: { id, title: 'كشف', period: 'أسبوع', startDate: '2026-12-05', days: [], owners: [] },
    }) as any;
  // Older syncs merged the cloud current_week row into the archive; its chip
  // looked like a saved week but delete silently did nothing.
  storage.setItem(
    STORAGE_EXTERNAL_ARCHIVE_KEY,
    JSON.stringify([makeItem('current_week'), makeItem('week_a')])
  );
  assert.deepEqual(getSavedWeeksArchive().map((w) => w.id), ['week_a']);
  assert.deepEqual(groupSavedWeeksByRange(getSavedWeeksArchive()).map((w) => w.id), ['week_a']);
  // Deleting the chip removes the archived copy; the active week is untouched.
  const copyIds = findSavedWeekCopyIds(getSavedWeeksArchive(), 'week_a');
  assert.deepEqual(deleteWeeksFromArchive(copyIds, getSavedWeeksArchive()), ['week_a']);
  assert.equal(getSavedWeeksArchive().length, 0);
});

test('auto-saving a deleted week does not resurrect it in the archive', async () => {
  storage.clear();
  const { saveStoredDynamicExternalWeeklyData } = await import(
    '../src/services/dynamicExternalWeeklyService'
  );
  const item = {
    id: 'week_gone',
    title: 'كشف',
    period: 'أسبوع',
    startDate: '2026-12-05',
    endDate: '2026-12-10',
    savedAt: '2026-12-12T18:00:00.000Z',
    totalOwners: 1,
    totalCars: 1,
    totalDays: 2,
    grandTotal: 1000,
    data: { id: 'week_gone', title: 'كشف', period: 'أسبوع', startDate: '2026-12-05', days: [], owners: [] },
  } as any;
  storage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify([item]));
  assert.deepEqual(deleteWeeksFromArchive(['week_gone'], [item]), ['week_gone']);
  // The deleted week is still open on screen; any edit auto-saves it.
  saveStoredDynamicExternalWeeklyData(item.data);
  assert.equal(getSavedWeeksArchive().length, 0, 'deleted week must stay deleted after auto-save');
  assert.ok(getDeletedWeekIds().has('week_gone'));
  // Restore still works after the guard.
  assert.equal(restoreWeekFromArchive('week_gone'), true);
  assert.equal(getSavedWeeksArchive().length, 1);
});

test('a cloud-only copy deleted from the screen still gets a trash guard', () => {
  storage.clear();
  const cloudOnly = {
    id: 'week_cloud_only',
    title: 'كشف',
    period: 'أسبوع',
    startDate: '2026-12-05',
    endDate: '2026-12-10',
    savedAt: '2026-12-12T18:00:00.000Z',
    totalOwners: 1,
    totalCars: 1,
    totalDays: 2,
    grandTotal: 1000,
    data: { id: 'week_cloud_only', title: 'كشف', period: 'أسبوع', startDate: '2026-12-05', days: [], owners: [] },
  } as any;
  // Not in local storage at all; the screen knows it from the cloud merge.
  assert.deepEqual(deleteWeeksFromArchive(['week_cloud_only'], [cloudOnly]), ['week_cloud_only']);
  assert.ok(getDeletedWeekIds().has('week_cloud_only'));
  assert.equal(getDeletedWeeksArchive().length, 1);
});
