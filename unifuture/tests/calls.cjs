'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {official,assess,validateRegistry}=require('../os-calls.js');
const [paid,free]=official;
test('Organizer dates and fee types at the reference date and both inclusive boundaries',()=>{
 const c={date:'2026-11-27',topic:'private',budget:1500,work:5,capacity:5,confirmed:true};
 assert.ok(assess(paid,c).ready&&assess(free,c).ready);
 assert.equal(assess(paid,{...c,date:paid.closes}).window,'open');
 assert.equal(assess(paid,{...c,date:'2026-11-30'}).ready,false);
 assert.equal(assess(free,{...c,date:free.opens}).window,'open');
 assert.equal(assess(free,{...c,date:'2026-09-30'}).window,'future');
});
test('Eligibility remains conditional on all resource gates, independent of fee-free participation',()=>{
 const c={date:'2026-11-27',topic:'private',budget:0,work:7,capacity:7,confirmed:true};
 assert.equal(assess(paid,c).finance,'short');assert.ok(assess(free,c).ready);
 for(const d of [{capacity:6},{budget:null},{confirmed:false},{topic:'education'},{work:null}])assert.equal(assess(free,{...c,...d}).ready,false);
 assert.equal(assess({...free,fee:null},c).finance,'unknown');assert.ok(assess({...free,fee:null},{...c,fee:0}).ready);
});
test('Manual records round-trip, calendar validation, reserved IDs and source scheme checks',()=>{
 const r={...paid,id:'private-listing'};
 assert.ok(validateRegistry(JSON.parse(JSON.stringify([r]))));assert.ok(!validateRegistry([r,r]));assert.ok(!validateRegistry([paid]));
 for(const part of [{url:'javascript:abc'},{url:'https://user:pass@example.com'},{opens:'2026-02-31'},{opens:'2027-12-01'},{fee:-1}])assert.equal(validateRegistry([{...r,...part}]),false);
 assert.throws(()=>assess(r,{date:'2026-02-31'}));assert.throws(()=>assess(r,{date:'2026-01-01',budget:-1}));
});
test('Local call survives an ordinary workspace save and backup recovery',()=>{
 global.window=global;require('../data.js');require('../os-core.js');global.UFCalls=require('../os-calls.js');
 let raw=null;const storage={getItem:()=>raw,setItem:(key,v)=>{raw=v;}};
 const app=UFCore.create(UF_DATA,storage);app.state.settings.externalCalls=[{...free,id:'user-call'}];app.save('Локальное объявление');
 const next=UFCore.create(UF_DATA,storage);assert.equal(next.state.settings.externalCalls[0].id,'user-call');
 const backup=JSON.parse(raw);assert.doesNotThrow(()=>next.replaceState(backup,'Восстановлена резервная копия'));
 const invalid=JSON.parse(raw);invalid.settings.externalCalls[0].url='file:///account';
 assert.throws(()=>next.validateState(invalid));assert.equal(JSON.parse(raw).settings.externalCalls[0].url,free.url);
});
