import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const reports = fs.readFileSync('src/components/ReportsView.tsx', 'utf8');

test('driver names and plate numbers are white on navy in reports', () => {
  assert.doesNotMatch(reports, /bg-black\/15 text-ink/);
  assert.match(reports, /isSelected \? 'bg-white\/15 text-white'/);
  assert.match(reports, /<span className="text-white font-bold">\s*\{item\.driversWhoDrove/);
  assert.match(reports, /<span className="text-white font-bold">\s*\{assignedDriver/);
});
