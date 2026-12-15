import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OWNER_EMAIL,
  sectionsForAccess,
  type AppUserRow,
} from '../src/services/accessControl';
import {
  canOpenHomeQuickLink,
  homeQuickLinksForAccess,
} from '../src/utils/homeQuickLinks';

function row(partial: Partial<AppUserRow>): AppUserRow {
  return {
    email: 'staff@example.com',
    role: 'staff',
    sections: [],
    active: true,
    user_id: null,
    display_name: null,
    note: null,
    ...partial,
  };
}

function canFor(r: AppUserRow) {
  const sections = sectionsForAccess(r);
  return (section: string) => sections.has(section);
}

const EXPECTED_NAMES = [
  'تشغيل مارسيليا',
  'حجز الرحلات',
  'اشتراكات الجامعة',
  'سيارات الخارج',
  'مصاريف السائقين',
  'الحسابات الأسبوعية',
  'المحفظة',
  'حساب البنزينة',
  'الفنادق',
  'التقارير',
  'الصيانة',
  'السائقين والسيارات',
];

test('owner marseilletravel.a@gmail.com sees all twelve quick links with their names', () => {
  assert.equal(OWNER_EMAIL, 'marseilletravel.a@gmail.com');
  const links = homeQuickLinksForAccess(
    canFor(row({ email: 'marseilletravel.a@gmail.com', role: 'admin' }))
  );
  assert.equal(links.length, 12);
  assert.deepEqual(
    links.map((link) => link.title),
    EXPECTED_NAMES
  );
});

test('non-owner admin sees every quick link except اشتراكات الجامعة', () => {
  const links = homeQuickLinksForAccess(
    canFor(row({ email: 'admin@example.com', role: 'admin' }))
  );
  assert.equal(links.length, 11);
  assert.ok(!links.some((link) => link.id === 'student_dispatch'));
  assert.deepEqual(
    links.map((link) => link.title),
    EXPECTED_NAMES.filter((name) => name !== 'اشتراكات الجامعة')
  );
});

test('staff sees only the sections granted to their email, in home order', () => {
  const can = canFor(row({ sections: ['reports', 'universities', 'wallet'] }));
  const links = homeQuickLinksForAccess(can);
  assert.deepEqual(
    links.map((link) => link.title),
    ['تشغيل مارسيليا', 'المحفظة', 'التقارير']
  );
  // The click guard agrees with what is drawn.
  assert.equal(canOpenHomeQuickLink(can, 'wallet'), true);
  assert.equal(canOpenHomeQuickLink(can, 'hotels'), false);
  assert.equal(canOpenHomeQuickLink(can, 'student_dispatch'), false);
  assert.equal(canOpenHomeQuickLink(can, 'settings'), false);
});

test('اشتراكات الجامعة cannot be granted to a staff email by hand', () => {
  const can = canFor(row({ sections: ['student_dispatch', 'drivers'] }));
  const links = homeQuickLinksForAccess(can);
  assert.deepEqual(
    links.map((link) => link.id),
    ['drivers']
  );
  assert.equal(canOpenHomeQuickLink(can, 'student_dispatch'), false);
});

test('staff with no grants gets no quick links', () => {
  assert.deepEqual(homeQuickLinksForAccess(canFor(row({}))), []);
});
