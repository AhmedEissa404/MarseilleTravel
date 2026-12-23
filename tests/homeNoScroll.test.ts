import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('src/App.tsx', 'utf8');
const links = fs.readFileSync('src/components/HomeQuickLinks.tsx', 'utf8');
const css = fs.readFileSync('src/index.css', 'utf8');
const adminHome = fs.readFileSync('src/components/ManagerDashboardView.tsx', 'utf8');
const employeeHome = fs.readFileSync('src/components/HomeQuickView.tsx', 'utf8');

test('home fits the viewport with no page scroll', () => {
  assert.match(app, /isHomeFit = activeSection === 'home' && !access\.isManager/);
  assert.match(app, /isHomeFit \? 'h-dvh overflow-hidden' : 'min-h-screen'/);
  assert.match(links, /flex min-h-0 flex-1 items-center/);
  assert.doesNotMatch(links, /100dvh-15rem/);
  assert.match(css, /\.home-quick-grid \{[^}]*height: min\(100%,/);
  assert.match(adminHome, /flex min-h-0 flex-1 flex-col/);
  assert.match(employeeHome, /flex min-h-0 flex-1 flex-col/);
});
