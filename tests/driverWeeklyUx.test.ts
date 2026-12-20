import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const de=fs.readFileSync('src/components/DriverExpensesView.tsx','utf8');
const wk=fs.readFileSync('src/components/WeeklySettlementView.tsx','utf8');
const css=fs.readFileSync('src/index.css','utf8');
test('driver expenses totals and advances tab above tables',()=>{assert.match(de,/driver-expenses-view/);assert.match(de,/السلف/);assert.match(de,/totalUnpaidAmount/);assert.ok(de.indexOf('totalExpenseAmount')<de.indexOf('<thead'))});
test('weekly selector above tables',()=>{assert.match(wk,/weekly-view/);assert.ok(wk.indexOf('shiftWeek')<wk.indexOf('<thead'))});
test('navy headers and phone fit',()=>{assert.match(css,/\.driver-expenses-view table thead th/);assert.match(css,/\.weekly-view \{ max-width:100%; overflow-x:clip/)}); 
test('search placeholder only',()=>{assert.ok([...(de+wk).matchAll(/placeholder="([^"]*)"/g)].every(m=>m[1]==='بحث...'))}); 
