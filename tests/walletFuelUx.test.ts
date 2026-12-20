import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const w=fs.readFileSync('src/components/WalletView.tsx','utf8'); const f=fs.readFileSync('src/components/FuelStationView.tsx','utf8'); const css=fs.readFileSync('src/index.css','utf8');
test('wallet and fuel wrappers navy phone',()=>{assert.match(w,/wallet-view/);assert.match(f,/fuel-view/);assert.match(css,/\.wallet-view table thead th/);assert.match(css,/\.fuel-view \{ max-width:100%/)}); 
test('search placeholder only',()=>{assert.ok([...(w+f).matchAll(/placeholder="([^"]*)"/g)].every(m=>m[1]==='بحث...'));assert.match(w,/placeholder="بحث\.\.\."/)}); 
