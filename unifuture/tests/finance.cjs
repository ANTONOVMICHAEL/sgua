'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {program,cash,solve,summary,validateScenario}=require('../os-finance.js');
const p={volume:30,price:20000,variable:5000,fixed:60000,payroll:180000,collection:95,investment:100000,term:3,rate:12};
const c={opening:100000,tuition:300000,dpo:40000,research:60000,grant:50000,budget:150000,other:0,restricted:120000,payroll:320000,operating:160000,capex:50000,debt:10000,restrictedPaid:95000,openingRestricted:20000};
const a={id:'a',name:'A',cost:2,hours:3,seats:1,gain:6,low:3,risk:1,source:'Тестовая оценка'}, b={...a,id:'b',name:'B',gain:7,low:4};
const x={name:'Контрольный показатель',unit:'ед.',base:5,target:13,direction:'up',budget:4,hours:6,seats:2,start:2027,end:2029,risk:2,options:[a,b],additive:true};
test('Revenue, cash and operating result differ when collection is partial',()=>{
 const r=program(p);
 assert.equal(r.billed,600000);assert.equal(r.receipts,570000);assert.equal(r.unpaid,30000);assert.equal(r.operating,210000);assert.equal(r.annualCash,180000);
 assert.equal(r.breakEven,16);assert.equal(r.payback,100000/180000);
 assert.ok(Math.abs(r.npv-(-100000+180000*(1-(1.12)**-3)/.12))<1e-7);
});
test('Nonpositive contribution or insufficient project horizon',()=>{
 assert.equal(program({...p,price:5000}).breakEven,null);
 assert.equal(program({...p,price:4500}).payback,null);
 assert.equal(program({...p,investment:1e6,term:1}).payback,null);
 assert.equal(program({...p,investment:0,rate:0}).npv,540000);
});
test('Cash conservation with restricted grants and negative closing free cash',()=>{
 const r=cash(c);assert.equal(r.receipts,600000);assert.equal(r.paid,540000);assert.equal(r.free,135000);assert.equal(r.restricted,45000);assert.equal(r.closing,180000);
 assert.equal(r.free+r.restricted,c.opening+c.openingRestricted+r.receipts-r.paid);
 assert.equal(cash({...c,debt:200000}).deficit,55000);
 assert.throws(()=>cash({...c,restrictedPaid:140001}));assert.throws(()=>cash({...c,restricted:600001}));
});
test('Missing numbers, invalid ranges, overflows and malformed backup records',()=>{
 for(const bad of [{volume:1.5},{collection:101},{price:''},{price:null},{term:-2},{rate:Infinity},{volume:true},{volume:1e7,price:1e9}])assert.throws(()=>program({...p,...bad}));
 assert.ok(!validateScenario(null));assert.ok(!validateScenario({id:'s',name:'S',kind:'program',input:p}));
 const good={id:'s',name:'S',kind:'program',type:'dpo',role:'base',source:'fixture',input:p};
 assert.ok(validateScenario(good));assert.ok(summary(good).includes('210'));assert.ok(!validateScenario({...good,role:'__proto__'}));
});
test('Entire discrete portfolio space, limits, Pareto and stress',()=>{
 const res=solve(x);assert.equal(res.tested,4);assert.equal(res.feasible.length,4);assert.equal(res.reachCount,1);assert.deepEqual(res.front[0].ids,['a','b']);
 assert.equal(res.front[0].value,18); assert.equal(res.front[0].stress,12);assert.equal(res.front[0].robust,false);
 for(const limit of [{budget:3},{hours:5},{seats:1},{additive:false},{options:[{...a,group:'X'},{...b,group:'X'}]}])assert.equal(solve({...x,...limit}).reachCount,0);
 const d=solve({...x,options:[{...a,cost:0,risk:3},b]});assert.ok(d.rejected.risk>0);
});
test('Downward goals, no intervention, incompatible rankings and malformed inputs',()=>{
 const r=solve({...x,direction:'down',base:25,target:15}); assert.equal(r.front[0].value,12);assert.equal(r.front[0].stress,18);
 const no=solve({...x,options:[]});assert.equal(no.feasible.length,1);assert.equal(no.front[0].value,5);
 assert.equal(solve({...x,target:5,options:[]}).reachCount,1);
 for(const z of [{end:2000},{target:0},{options:[a,a]},{options:[{...a,low:7}]},{options:[{...a,source:''}]}])assert.throws(()=>solve({...x,...z}));
 const good={id:'s',name:'S',kind:'strategy',role:'decision',source:'fixture',input:x,selected:['a','b']};
 assert.ok(validateScenario(good));assert.ok(!validateScenario({...good,selected:['missing']}));
});
test('Exhaustive search respects every constraint and retains nondominated solutions at largest supported size',()=>{
 const options=Array.from({length:8},(_,i)=>({...a,id:'p'+i,gain:i+2,low:i+1,cost:i+1,hours:3,seats:1}));
 const started=Date.now(),r=solve({...x,budget:20,hours:18,seats:6,options});
 assert.equal(r.tested,256);assert.ok(r.front.length>0);
 for(const v of r.feasible){assert.ok(v.cost<=20 && v.hours<=18 && v.seats<=6);assert.ok(v.stress<=v.value);}
 for(const v of r.front){assert.ok(v.reaches);assert.ok(!r.feasible.some(o=>o.gain>=v.gain&&o.low>=v.low&&o.hours<=v.hours&&o.seats<=v.seats&&o.risk<=v.risk&&o.cost<v.cost));}
 assert.ok(Date.now()-started<2000);
});
test('Exactly binding decimal budget and target are not rejected by binary rounding',()=>{
 const r=solve({...x,base:0,target:0.3,budget:0.3,options:[{...a,cost:0.1,gain:0.1,low:0.1},{...b,cost:0.2,gain:0.2,low:0.2}]});
 assert.equal(r.reachCount,1);assert.equal(r.front[0].robust,true);
});
