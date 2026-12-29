import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countWords,
  DEFAULT_DOCUMENT_DRAFT,
  DOCUMENT_BASE_FONT_SIZES,
  DOCUMENT_DRAFT_KEY,
  parseDocumentDraft,
  serializeDocumentDraft,
} from '../src/services/documentDraft';
import { purgeDeviceOperationalData } from '../src/services/deviceData';

test('defaults when nothing or garbage is stored', () => {
  assert.deepEqual(parseDocumentDraft(null), DEFAULT_DOCUMENT_DRAFT);
  assert.deepEqual(parseDocumentDraft(''), DEFAULT_DOCUMENT_DRAFT);
  assert.deepEqual(parseDocumentDraft('not json'), DEFAULT_DOCUMENT_DRAFT);
  assert.deepEqual(parseDocumentDraft('[1,2]'), DEFAULT_DOCUMENT_DRAFT);
});

test('round-trips a full draft and falls back per-field on bad values', () => {
  const draft = {
    html: '<p>خطاب</p>',
    subject: 'طلب',
    recipient: 'إدارة الجامعة',
    docDate: '12 ديسمبر 2026',
    baseFontSize: 16,
    fontFamily: 'Cairo' as const,
    lineHeight: 1.8,
    showDate: false,
    showFooter: true,
  };
  assert.deepEqual(parseDocumentDraft(serializeDocumentDraft(draft)), draft);

  const mixed = parseDocumentDraft(
    JSON.stringify({ ...draft, baseFontSize: 99, fontFamily: 'Comic Sans', showDate: 'yes' })
  );
  assert.equal(mixed.baseFontSize, DEFAULT_DOCUMENT_DRAFT.baseFontSize);
  assert.equal(mixed.fontFamily, DEFAULT_DOCUMENT_DRAFT.fontFamily);
  assert.equal(mixed.showDate, true);
  assert.equal(mixed.subject, 'طلب');
});

test('base font size goes up to 36 and survives a draft round-trip', () => {
  assert.equal(Math.max(...DOCUMENT_BASE_FONT_SIZES), 36);
  const draft = { ...DEFAULT_DOCUMENT_DRAFT, baseFontSize: 36 };
  assert.equal(parseDocumentDraft(serializeDocumentDraft(draft)).baseFontSize, 36);
});

test('draft key is purged on sign-out with the rest of the device data', () => {
  assert.ok(DOCUMENT_DRAFT_KEY.startsWith('marsilia_'));
  const map = new Map([[DOCUMENT_DRAFT_KEY, '{}']]);
  const storage = {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  purgeDeviceOperationalData(storage as never);
  assert.equal(map.has(DOCUMENT_DRAFT_KEY), false);
});

test('counts Arabic words, ignoring punctuation-only tokens', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('مارسيليا ترافيل لخدمات النقل'), 4);
  assert.equal(countWords('عدد 12 سيارة — جاهزة.'), 4);
});
