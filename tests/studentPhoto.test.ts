import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  displayableStudentPhotoUrl,
  studentPhotoInitials,
  studentPhotoUrlCandidates,
} from '../src/utils/studentPhoto.ts';

const fileId = '1AbC_dEf-1234567890';
const thumbnail = `/api/drive-photo?id=${fileId}&sz=w256`;

test('Google Drive sharing links become displayable photo thumbnails', () => {
  assert.equal(
    displayableStudentPhotoUrl(`https://drive.google.com/file/d/${fileId}/view?usp=sharing`),
    thumbnail,
  );
  assert.equal(
    displayableStudentPhotoUrl(`https://drive.google.com/open?id=${fileId}`),
    thumbnail,
  );
  assert.equal(
    displayableStudentPhotoUrl(`https://drive.google.com/uc?export=download&id=${fileId}`),
    thumbnail,
  );
  assert.equal(
    displayableStudentPhotoUrl(`https://drive.usercontent.google.com/download?id=${fileId}&export=download`),
    thumbnail,
  );
});

test('already displayable photo URLs pass through unchanged', () => {
  const direct = 'https://example.com/photos/student.jpg';
  const dataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.equal(displayableStudentPhotoUrl(direct), direct);
  assert.equal(displayableStudentPhotoUrl(dataUrl), dataUrl);
  assert.equal(displayableStudentPhotoUrl('  https://example.com/a.png  '), 'https://example.com/a.png');
  assert.equal(displayableStudentPhotoUrl(''), '');
  assert.equal(displayableStudentPhotoUrl(null), '');
  assert.equal(displayableStudentPhotoUrl(undefined), '');
});

test('Drive photos get a multi-endpoint fallback chain', () => {
  assert.deepEqual(
    studentPhotoUrlCandidates(`https://drive.google.com/file/d/${fileId}/view?usp=sharing`),
    [
      thumbnail,
      `https://lh3.googleusercontent.com/d/${fileId}=w256`,
      `https://drive.google.com/thumbnail?id=${fileId}&sz=w256`,
      `https://drive.google.com/uc?export=view&id=${fileId}`,
    ],
  );
  assert.deepEqual(studentPhotoUrlCandidates('https://example.com/a.png'), [
    'https://example.com/a.png',
  ]);
  assert.deepEqual(studentPhotoUrlCandidates(''), []);
  assert.deepEqual(studentPhotoUrlCandidates(null), []);
});

test('photo fallback initials are never an empty circle', () => {
  assert.equal(studentPhotoInitials('أحمد محمد علي'), 'أم');
  assert.equal(studentPhotoInitials('سارة'), 'س');
  assert.equal(studentPhotoInitials('  '), '؟');
  assert.equal(studentPhotoInitials(null), '؟');
});

import {
  buildFormPhotoIndex,
  normalizePhoneForPhotoMatch,
  resolveSubscriptionPhotoUrl,
} from '../src/utils/studentPhoto.ts';

test('phone normalization covers Arabic digits and country prefixes', () => {
  assert.equal(normalizePhoneForPhotoMatch('01094910238'), '01094910238');
  assert.equal(normalizePhoneForPhotoMatch('+20 109 491 0238'), '01094910238');
  assert.equal(normalizePhoneForPhotoMatch('00201094910238'), '01094910238');
  assert.equal(normalizePhoneForPhotoMatch('٠١٠٩٤٩١٠٢٣٨'), '01094910238');
  assert.equal(normalizePhoneForPhotoMatch('1094910238'), '01094910238');
  assert.equal(normalizePhoneForPhotoMatch(''), '');
});

test('subscription without photo borrows it from the matching form response', () => {
  const index = buildFormPhotoIndex([
    { student_name: 'أحمد محمد علي', phone: '+201094910238', photo_url: 'https://drive/photo-a' },
    { student_name: 'سارة خالد', phone: '01112223334', photo_url: 'https://drive/photo-b' },
    { student_name: 'منى سامي', phone: '', photo_url: 'https://drive/photo-c', matched_subscription_id: 'sub-9' },
  ]);
  // Workbook row: no photo, phone in local form.
  assert.equal(
    resolveSubscriptionPhotoUrl({ id: 'sub-1', phone: '01094910238', studentName: 'احمد محمد على', photoUrl: '' }, index),
    'https://drive/photo-a',
  );
  // Exact normalized name when phone differs/missing.
  assert.equal(
    resolveSubscriptionPhotoUrl({ id: 'sub-2', phone: '', studentName: 'ساره خالد', photoUrl: null }, index),
    'https://drive/photo-b',
  );
  // Linked form response wins.
  assert.equal(
    resolveSubscriptionPhotoUrl({ id: 'sub-9', phone: '01000000000', studentName: 'حد تاني', photoUrl: '' }, index),
    'https://drive/photo-c',
  );
  // Own photo is never overridden.
  assert.equal(
    resolveSubscriptionPhotoUrl({ id: 'sub-1', phone: '01094910238', studentName: 'أحمد محمد علي', photoUrl: 'https://drive/own' }, index),
    'https://drive/own',
  );
  // No match -> empty (initials fallback).
  assert.equal(
    resolveSubscriptionPhotoUrl({ id: 'sub-3', phone: '01555555555', studentName: 'طالب جديد', photoUrl: '' }, index),
    '',
  );
});

test('ambiguous name or phone never shows another student photo', () => {
  const index = buildFormPhotoIndex([
    { student_name: 'محمد أحمد', phone: '01011111111', photo_url: 'https://drive/one' },
    { student_name: 'محمد احمد', phone: '01022222222', photo_url: 'https://drive/two' },
  ]);
  assert.equal(
    resolveSubscriptionPhotoUrl({ phone: '', studentName: 'محمد أحمد', photoUrl: '' }, index),
    '',
  );
  assert.equal(
    resolveSubscriptionPhotoUrl({ phone: '01022222222', studentName: 'محمد أحمد', photoUrl: '' }, index),
    'https://drive/two',
  );
});

test('scan/verify photo: proxy first, first URL wins, lh3 links convert', () => {
  assert.equal(
    studentPhotoUrlCandidates(`https://drive.google.com/open?id=${fileId}, https://drive.google.com/open?id=other`)[0],
    thumbnail,
  );
  assert.equal(
    studentPhotoUrlCandidates(`https://lh3.googleusercontent.com/d/${fileId}=w256`)[0],
    thumbnail,
  );
});
