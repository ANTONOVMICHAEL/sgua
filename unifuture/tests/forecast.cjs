/* Run with: node tests/forecast.cjs */
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
global.window = global;
require('../data.js');
require('../os-forecast.js');
const {calculate} = UFForecast;
const metrics=Object.fromEntries(Object.values(UF_DATA.domains).flatMap(d=>d.metrics.map(m=>[m.key,m])));
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const run=(key,opts={})=>calculate(metrics[key],{end:2024,horizon:2,...opts});
const fake=(values,key='student_stock')=>({key,values:values.map((value,i)=>({year:2014+i,value,status:'observed'}))});

test('Five operational baselines reproduce the Python 0.5 implementation at origin 2024',()=>{
  const expected={student_stock:[11601,11601],full_time_stock:[6770.555647155812,6754.111294311624],
    revenue_k_rub:[1675.999094804275,1751.97958960855],research_k_rub:[30.4642,30.4642],staff_headcount:[427,427]};
  for(const [key,values] of Object.entries(expected)) {
    const r=run(key);assert.equal(r.status,'forecast');assert.equal(r.control.n,181);
    r.points.forEach((v,i)=>{assert.equal(v.year,2025+i);near(v.value,values[i]);});
    assert.equal(r.backtest.n,5);assert.ok(r.backtest.mae>=0);
  }
});
test('No observation beyond the supplied cutoff enters training or validation',()=>{
  const m=metrics.revenue_k_rub,o={end:2022,horizon:2};
  assert.deepEqual(calculate(m,o),calculate({...m,values:m.values.map(r=>r.year>2022?{...r,value:999999999}:r)},o));
});
test('Rolling evaluation pairs the actual with the forecast made h years earlier',()=>{
  const r=calculate(fake([1,1,1,1,1,3,7,10]),{end:2021,horizon:2});
  assert.equal(r.backtest.n,2);assert.equal(r.backtest.rows[0].origin,2018);assert.equal(r.backtest.rows[0].year,2020);
  near(r.backtest.mae,6.5);near(r.backtest.wape,100*13/17);
});
test('Zero denominators are missing WAPE, and valid zero levels stay zero',()=>{
  const r=calculate(fake(Array(7).fill(0)),{end:2020,horizon:1});
  assert.equal(r.backtest.wape,null);assert.equal(r.backtest.mae,0);assert.equal(r.points[0].value,0);
});
test('A forecast needs a consecutive five-year history ending in the exact origin',()=>{
  assert.equal(run('student_stock',{start:2021}).status,'unavailable');
  const short=metrics.student_stock.values.filter(r=>r.year!==2021);
  assert.equal(calculate({...metrics.student_stock,values:short},{end:2024}).status,'unavailable');
  assert.equal(run('student_stock',{end:2025}).status,'unavailable');
});
test('Refuses unverified series, private overrides, missing peer priors, unsupported release horizons and orgs',()=>{
  assert.equal(run('masters_share_pct').status,'unavailable');assert.equal(run('student_stock',{horizon:3}).status,'unavailable');
  assert.equal(run('student_stock',{org:'other'}).status,'unavailable');
  const values=metrics.student_stock.values.map((r,i)=>i===8?{...r,status:'user'}:r);
  assert.equal(calculate({...metrics.student_stock,values},{}).status,'unavailable');
  const shifted=metrics.full_time_stock.values.map(r=>({...r,year:r.year+4}));
  assert.equal(calculate({...metrics.full_time_stock,values:shifted},{}).status,'unavailable');
});
test('Conditional scenarios require explicit finite rates, retain provenance and compound annually',()=>{
  const m={key:'research_share_pct',values:[{year:2024,value:20,status:'user',source:'локальная таблица'}]};
  for(const rate of [null,'','2',undefined,NaN,Infinity,-101])assert.equal(calculate(m,{mode:'scenario',rate}).status,'unavailable');
  const r=calculate(m,{mode:'scenario',rate:10,horizon:2});assert.equal(r.status,'scenario');near(r.points[1].value,24.2);assert.equal(r.history[0].source,'локальная таблица');
  assert.equal(calculate(m,{mode:'scenario',rate:-100,horizon:16}).points.at(-1).value,0);
  assert.equal(calculate(m,{mode:'scenario',rate:50,horizon:16}).status,'unavailable');
});
test('Duplicate years, nonfinite observations, unknown mode, impossible years produce no projection',()=>{
  const m=metrics.student_stock, opts={mode:'scenario',rate:0};
  assert.equal(calculate({...m,values:[...m.values,m.values[0]]},opts).status,'unavailable');
  assert.equal(calculate({...m,values:[{year:2024,value:NaN}]},opts).status,'unavailable');
  assert.equal(calculate(m,{start:2024,end:2023}).status,'unavailable');
  assert.equal(calculate(m,{mode:'fiction'}).status,'unavailable');
});
