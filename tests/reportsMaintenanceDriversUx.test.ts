import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const css=fs.readFileSync('src/index.css','utf8');
test('navy headers phone fit',()=>{for(const c of ['reports-view','maintenance-view','drivers-view']){assert.match(css,new RegExp('\\.'+c+' table thead th'));assert.match(fs.readFileSync(c==='reports-view'?'src/components/ReportsView.tsx':c==='maintenance-view'?'src/components/MaintenanceView.tsx':'src/components/DriversView.tsx','utf8'),new RegExp(c))}}); 
