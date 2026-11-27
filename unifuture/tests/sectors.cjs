'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../sector-series.js');
require('../os-sectors.js');
const {program,research,capacity,housing,rating,profile}=UFSectors;

test('Годовая экономика учитывает ограничение мест и округление точки окупаемости',()=>{
  const r=program({count:35,limit:30,price:20000,variable:7000,fixed:200000});
  assert.equal(r.seats,30); assert.equal(r.unserved,5); assert.equal(r.revenue,600000);
  assert.equal(r.balance,190000); assert.equal(r.expenses,410000); assert.equal(r.threshold,16);
});
test('Маржа, нулевой набор и недостижимый порог окупаемости имеют различные исходы',()=>{
  assert.equal(program({count:0,limit:25,price:10,variable:10,fixed:1}).threshold,null);
  assert.equal(program({count:1,limit:25,price:10,variable:10,fixed:0}).threshold,0);
  assert.equal(program({count:1,limit:2,price:10,variable:8,fixed:20}).reachesThreshold,false);
  assert.throws(()=>program({count:'',limit:1,price:0,variable:0,fixed:0}));
  assert.throws(()=>program({count:'1.2',limit:1,price:0,variable:0,fixed:0}));
});
test('Портфель исследований ограничен ресурсом и целыми контрактами',()=>{
  const expected={gap:5,required:3,count:2,realizable:2,hoursNeeded:300,uncovered:1,scenario:24};
  assert.deepEqual(research({base:20,target:25,size:2,hours:100,available:260}),expected);
  assert.equal(research({base:30,target:25,size:2,hours:100,available:260}).required,0);
  assert.throws(()=>research({base:20,target:25,size:0,hours:100,available:260}));
});
test('Учитываются целые группы, ставка и дефицит аудиторных часов',()=>{
  assert.deepEqual(capacity({people:41,group:20,teaching:40,free:60,rooms:80,allowance:120}),{groups:3,required:120,fte:0.5,roomGap:40,maxStudents:20});
  assert.throws(()=>capacity({people:41,group:0,teaching:40,free:60,rooms:80,allowance:120}));
});
test('Неудовлетворенная потребность рассчитывается только при положительном знаменателе',()=>{
  assert.deepEqual(housing({demand:50,beds:15}),{gap:35,rate:70});
  assert.deepEqual(housing({demand:0,beds:30}),{gap:0,rate:null});
});
test('RAEX моделирует исходный критерий без расчета места',()=>{
  const result=rating({total:100,degree:80,after:120,afterDegree:90});
  assert.equal(result.before,80);assert.equal(result.after,75);assert.ok(Math.abs(result.delta+5)<1e-8);
  assert.throws(()=>rating({total:100,degree:101,after:10,afterDegree:8}));
  assert.throws(()=>rating({total:0,degree:0,after:10,afterDegree:8}));
});
test('В именованной группе четыре юридических аналога; включение СГУ меняет группу',()=>{
  const result=profile('dorm_unmet_need_pct',2024,1,false);
  assert.equal(result.n,4);assert.equal(result.rows.length,5);assert.equal(result.unit,'п. п.');
  assert.equal(result.rows.find(o=>o.id==='ssla').end,39.04);
  assert.equal(result.rows.find(o=>o.id==='ssla').sourceEnd,'https://monitoring.miccedu.ru/iam/2025/_vpo/inst.php?id=255');
  const wider=profile('dorm_unmet_need_pct',2024,1,true);assert.equal(wider.n,5);
  assert.ok(wider.min<=wider.median&&wider.max>=wider.median);
  assert.equal(profile('dpo_learners',2014,5,true).median,null);
  assert.throws(()=>profile('unknown',2024,1,true));
});
test('Срез плана 2026/27 и полные периоды именованного мониторинга',()=>{
  assert.equal(UFSectorSeries.plan.length,6);assert.deepEqual(UFSectorSeries.plan.find(p=>p[0]==='40.05.04'),['40.05.04',164,497]);
  assert.equal(UFSectorSeries.orgs.length,6);
  for(const o of UFSectorSeries.orgs) {
    assert.equal(o.rows.length,11);
    for(const row of o.rows){assert.equal(row.length,UFSectorSeries.keys.length+2);assert.match(row.at(-1),/^https:\/\/monitoring\.miccedu\.ru\//);}
  }
});
test('Двоичное округление десятичных сумм не добавляет лишний контракт',()=>{
  assert.equal(research({base:4,target:4.2,size:0.1,hours:0.1,available:0.3}).required,2);
  assert.equal(research({base:4,target:4.2,size:0.1,hours:0.1,available:0.3}).count,3);
});
