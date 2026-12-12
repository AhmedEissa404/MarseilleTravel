import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDriverSearchItems,
  buildSectionSearchItems,
  buildUniversitySearchItems,
  buildVehicleSearchItems,
  filterSearchItemsByAccess,
  normalizeSearchText,
  scoreSearchItem,
  searchItems,
  type SearchItem,
} from '../src/utils/globalSearch';

test('normalisation folds hamza, taa marbuta, diacritics and tatweel', () => {
  assert.equal(normalizeSearchText('أحمد'), normalizeSearchText('احمد'));
  assert.equal(normalizeSearchText('إبراهيم'), 'ابراهيم');
  assert.equal(normalizeSearchText('الجامعة'), normalizeSearchText('الجامعه'));
  assert.equal(normalizeSearchText('مُحَمَّد'), 'محمد');
  assert.equal(normalizeSearchText('محمـــد'), 'محمد');
  assert.equal(normalizeSearchText('سائق'), normalizeSearchText('سايق'));
  assert.equal(normalizeSearchText('على'), normalizeSearchText('علي'));
});

test('normalisation folds Arabic-Indic digits and drops plate punctuation', () => {
  assert.equal(normalizeSearchText('أ ب ج - ١٢٣'), 'ا ب ج 123');
  assert.equal(normalizeSearchText('۱۲۳'), '123');
  assert.equal(normalizeSearchText('  سائق   جديد '), 'سايق جديد');
  assert.equal(normalizeSearchText(null), '');
  assert.equal(normalizeSearchText(undefined), '');
});

test('a plate matches however its spacing and digits are typed', () => {
  const [vehicle] = buildVehicleSearchItems([
    { id: 'v1', name: 'ميكروباص أبيض', plate_number: 'أ ب ج ١٢٣' },
  ]);
  assert.ok(scoreSearchItem(vehicle, 'ابج123') >= 0);
  assert.ok(scoreSearchItem(vehicle, 'أ ب ج 123') >= 0);
  assert.ok(scoreSearchItem(vehicle, '١٢٣') >= 0);
  assert.equal(scoreSearchItem(vehicle, 'ابج124'), -1);
});

test('every token must match, across title and keywords', () => {
  const [driver] = buildDriverSearchItems([
    { id: 'd1', name: 'أحمد محمود', phone: '01001234567' },
  ]);
  assert.ok(scoreSearchItem(driver, 'احمد محمود') >= 0);
  assert.ok(scoreSearchItem(driver, 'احمد 0100') >= 0);
  assert.equal(scoreSearchItem(driver, 'احمد سامي'), -1);
});

test('ranking prefers prefix over word-prefix over substring', () => {
  const items: SearchItem[] = [
    { id: 'a', kind: 'driver', title: 'محمود أحمد', section: 'drivers' },
    { id: 'b', kind: 'driver', title: 'أحمد محمود', section: 'drivers' },
    { id: 'c', kind: 'driver', title: 'عبد الأحمدي', section: 'drivers' },
    { id: 'd', kind: 'driver', title: 'سامي', subtitle: 'صديق أحمد', section: 'drivers' },
  ];
  const [group] = searchItems(items, 'احمد');
  assert.deepEqual(
    group.items.map((i) => i.id),
    ['b', 'a', 'c', 'd']
  );
});

test('results are grouped in screen/driver/vehicle/university order', () => {
  const items = [
    ...buildUniversitySearchItems([{ id: 'u1', name: 'جامعة أحمد' }]),
    ...buildVehicleSearchItems([{ id: 'v1', name: 'أحمد', plate_number: 'س 1' }]),
    ...buildDriverSearchItems([{ id: 'd1', name: 'أحمد' }]),
    ...buildSectionSearchItems([{ id: 'drivers', label: 'أحمد' }], () => true),
  ];
  const groups = searchItems(items, 'احمد');
  assert.deepEqual(
    groups.map((g) => g.kind),
    ['section', 'driver', 'vehicle', 'university']
  );
});

test('an empty query lists only screens, as a quick navigator', () => {
  const items = [
    ...buildDriverSearchItems([{ id: 'd1', name: 'أحمد' }]),
    ...buildSectionSearchItems(
      [
        { id: 'home', label: 'الرئيسية' },
        { id: 'drivers', label: 'السائقين والسيارات' },
      ],
      () => true
    ),
  ];
  const groups = searchItems(items, '   ');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, 'section');
  assert.equal(groups[0].items.length, 2);
});

test('permission filtering is strict about which grant reveals what', () => {
  const items = [
    ...buildDriverSearchItems([{ id: 'd1', name: 'أحمد' }]),
    ...buildVehicleSearchItems([{ id: 'v1', name: 'عربية', plate_number: 'س 1' }]),
    ...buildUniversitySearchItems([{ id: 'u1', name: 'جامعة القاهرة' }]),
    ...buildSectionSearchItems(
      [
        { id: 'home', label: 'الرئيسية' },
        { id: 'drivers', label: 'السائقين والسيارات' },
        { id: 'student_dispatch', label: 'حجز وتشغيل الطلاب' },
      ],
      () => true
    ),
  ];

  // Maintenance-only staff: no drivers, no vehicles, no universities,
  // and only the screens they may open.
  const maintenanceOnly = filterSearchItemsByAccess(items, (s) =>
    ['home', 'maintenance'].includes(s)
  );
  assert.deepEqual(
    maintenanceOnly.map((i) => i.id),
    ['section:home']
  );

  const driversGrant = filterSearchItemsByAccess(items, (s) =>
    ['home', 'drivers'].includes(s)
  );
  assert.deepEqual(
    driversGrant.map((i) => i.id).sort(),
    ['driver:d1', 'section:drivers', 'section:home', 'vehicle:v1']
  );

  // The owner-only student screen never leaks to a non-owner grant set.
  const adminNotOwner = filterSearchItemsByAccess(items, (s) => s !== 'student_dispatch');
  assert.ok(!adminNotOwner.some((i) => i.section === 'student_dispatch'));
});

test('section builder de-duplicates and drops ungranted screens', () => {
  const items = buildSectionSearchItems(
    [
      { id: 'drivers', label: 'السائقين والسيارات', group: 'الأسطول والتقارير' },
      { id: 'drivers', label: 'مكررة' },
      { id: 'wallet', label: 'المحفظة' },
    ],
    (s) => s === 'drivers'
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].subtitle, 'الأسطول والتقارير');
  assert.equal(items[0].section, 'drivers');
});
