import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { studentPhotoLargeUrlCandidates, studentPhotoUrlCandidates } from '../src/utils/studentPhoto.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('large photo candidates ask Drive for a bigger image than the avatar', () => {
  const url = 'https://drive.google.com/open?id=abc123_-XYZ';
  assert.match(studentPhotoUrlCandidates(url)[0], /sz=w256/);
  assert.match(studentPhotoLargeUrlCandidates(url)[0], /sz=w1024/);
  assert.match(studentPhotoLargeUrlCandidates(url)[1], /=w1024/);
  assert.match(studentPhotoLargeUrlCandidates(url)[0], /drive-photo.*sz=w1024/);
});

test('scan result and public verify open the student photo larger on tap', () => {
  for (const file of ['src/components/SupervisorView.tsx', 'src/components/VerifyCardView.tsx']) {
    const body = read(file);
    assert.match(body, /aria-label="تكبير صورة الطالب"/, file);
    assert.match(body, /onClick=\{\(\) => setPhotoZoomOpen\(true\)\}/, file);
    assert.match(body, /<StudentPhotoZoom/, file);
    assert.match(body, /studentPhotoLargeUrlCandidates/, file);
  }
  const zoom = read('src/components/StudentPhotoZoom.tsx');
  assert.match(zoom, /max-h-\[88vh\]/);
  assert.match(zoom, /aria-label="إغلاق"/);
  assert.match(zoom, /Escape/);
});
