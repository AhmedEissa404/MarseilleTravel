import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  displayableStudentPhotoUrl,
  studentPhotoInitials,
  studentPhotoUrlCandidates,
} from '../src/utils/studentPhoto.ts';

const fileId = '1AbC_dEf-1234567890';
const thumbnail = `https://drive.google.com/thumbnail?id=${fileId}&sz=w256`;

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
