'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const P=require('../os-planning.js');
const k={id:'a',name:'Доля',unit:'%',direction:'up',owner:'Отдел',startYear:2020,base:20,targetYear:2025,target:50,metricKey:'share',baseSource:'Протокол',plans:[{year:2022,value:40}],facts:[{year:2022,value:30,source:'Сверка'}],history:[]};
const p={id:'p',kpiId:'a',kind:'project',name:'Задача',owner:'Отдел',start:'2025-01-01',due:'2026-03-05',nextCheck:'2026-01-01',budget:0,spent:3,hours:2,effect:'Проверить спрос',status:'active',progress:20,history:[]};
test('паспорт и промежуточный план, линейная интерполяция',()=>{
 assert(P.validateKpi(k));assert.equal(P.planAt(k,2019),null);assert.equal(P.planAt(k,2021).value,30);
 assert.equal(P.planAt(k,2023).value,40+10/3);assert.equal(P.planAt(k,2028).value,50);
});
test('срез без будущего; приоритет согласованного факта; темп, отставание, срок',()=>{
 const rows=[{year:2021,value:35,source:'Импорт'},{year:2022,value:39,source:'Публикация'},{year:2025,value:100,source:'Позднее'}];
 const a=P.assess(k,2023,rows);
 assert.equal(a.latest.value,30);assert(a.stale);assert.equal(a.delta,-10);assert.equal(a.status,'Отставание от траектории');
 assert.equal(a.latest.source,'Сверка'); assert.equal(a.annual,20/3);assert(Math.abs(a.compound-18.5631101)<0.00001);
 assert.equal(a.inertial,45);assert(a.risk);assert.equal(a.series.length,3);assert(!P.assess(k,2018,rows).latest);
 const done=P.assess(k,2025,rows);assert(done.met);assert.equal(done.annual,null);
});
test('снижение, ноль в базе, недостигнутая цель на дату, отсутствие вероятности по 2 наблюдениям',()=>{
 const d={...k,direction:'down',target:8,plans:[],facts:[{year:2022,value:18,source:'Сверка'}]};
 const a=P.assess(d,2022);assert.equal(a.status,'Отставание от траектории');assert.equal(a.annual,-10/3);assert.equal(a.inertial,null);
 assert.equal(P.assess({...k,base:0},2020).compound,null);
 assert.equal(P.assess(k,2025,[{year:2025,value:49}]).status,'Цель не достигнута');
 assert.equal(P.assess({...d,target:20},2022).annual,0);
});
test('история, сохранение исходной версии, изменение посреди горизонта',()=>{
 const updated=P.record(k,{...k,target:55},'Новое решение');
 assert.equal(updated.history.length,1);assert.deepEqual(updated.history[0].changes.target,{before:50,after:55});assert.equal(k.history.length,0);
 assert.equal(P.record(k,{...k},'Проверка'),k);
});
test('контроль срока, даты проверки и превышения нулевого бюджета',()=>{
 assert(P.validateProject(p));assert.deepEqual(P.projectStatus(p,'2026-03-06'),{late:true,controlDue:true,overBudget:true,status:'В работе'});
 assert.equal(P.projectStatus({...p,status:'done',progress:100},'2027-01-01').late,false);
 assert.equal(P.projectStatus({...p,spent:null},'2026-01-01').overBudget,false);
 assert.equal(P.validateProject({...p,due:'2026-02-31'}),false);assert.equal(P.validateProject({...p,kpiId:''}),false);
});
test('импорт связан, атомарен, без дублирования и перезаписи',()=>{
 const imported={format:'unifuture.program.1',kpis:[k],projects:[p,{...p,id:'a2',kind:'action',parentId:'p'}]};
 const empty=[];assert.equal(P.mergeProgram(imported,empty,empty).projects.length,2);assert.equal(empty.length,0);
 for(const bad of [{...imported,projects:[{...p,kpiId:'missing'}]},{...imported,projects:[{...p,parentId:p.id}]},
 {...imported,kpis:[k,k]},{...imported,kpis:[{...k,plans:[{year:2025,value:91}]}]}])assert.throws(()=>P.mergeProgram(bad,[],[]));
 assert.throws(()=>P.mergeProgram(imported,[k],[]));
});
test('некорректные значения, история, дубль факта и диапазон процентов',()=>{
 for(const bad of [null,{}, {...k,base:null},{...k,target:Infinity},{...k,target:110},{...k,startYear:2025},{...k,history:[null]},{...k,facts:[k.facts[0],k.facts[0]]}])assert(!P.validateKpi(bad));
 for(const bad of [{...p,progress:101},{...p,budget:-0.1},{...p,status:'done',progress:20},{...p,nextCheck:'2034-01-01'}])assert(!P.validateProject(bad));
});
test('экспорт дорожной карты включает связи, защищает формулы, сохраняет нули',()=>{
 const csv=P.roadmap([k],[{...p,name:'=HYPERLINK("...")'}]);assert(csv.includes('"Доля"'));assert(csv.includes('"0"'));assert(csv.includes('"\'=HYPERLINK(""..."")"'));
});
test('сквозной цикл формы: запись, контроль, связанное мероприятие, корректировка и повторное открытие',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 let wrapper, navigation, counter=0;
 const persisted={kpis:[],projects:[]};
 const container={replaceChildren(w){wrapper=w;}};
 const make=()=>({handlers:{},innerHTML:'',addEventListener(key,fn){this.handlers[key]=fn;},querySelector(){return null;}});
 const env={window:{},document:{createElement:make},crypto:{randomUUID:()=>String(++counter)},FormData:class{constructor(f){this.fields=f.fields;}get(k){return this.fields[k]??null;}},Intl,Date};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../os-planning.js'),'utf8'),env);
 const api=env.window.UFPlanning,ctx={params:{},year:2024,metrics:()=>[],state:persisted,save:()=>{},go:(page,params)=>navigation={page,params}};
 const submit=(type,fields)=>wrapper.handlers.submit({preventDefault(){},target:{dataset:{form:type},fields}});
 const button=act=>wrapper.handlers.click({target:{closest:()=>({dataset:{do:act}})}});
 api.render('kpis',container,ctx);assert(wrapper.innerHTML.includes('Новый стратегический показатель'));
 submit('kpi',{name:'Учебный показатель',owner:'Кафедра',unit:'ед.',startYear:'2022',base:'10',direction:'up',baseSource:'Контрольный пример',targetYear:'2026',target:'30'});
 assert.equal(persisted.kpis.length,1);assert(wrapper.innerHTML.includes('Необходимое изменение'));assert(!wrapper.innerHTML.includes('Отставание от траектории'));
 submit('checkpoint',{type:'fact',year:'2024',value:'14',source:'Проверка'});
 assert(wrapper.innerHTML.includes('Отставание от траектории'));assert.equal(api.assess(persisted.kpis[0],2024).annual,8);
 button('addproject');assert.equal(navigation.page,'projects');ctx.params=navigation.params;api.render('projects',container,ctx);
 submit('project',{name:'Пересмотр нагрузки',owner:'Кафедра',kpiId:persisted.kpis[0].id,kind:'action',start:'2025-01-01',due:'2026-03-01',nextCheck:'2026-01-01',budget:'100',hours:'4',spent:'10',status:'active',progress:'15',effect:'Согласовать нагрузку'});
 assert.equal(persisted.projects.length,1);assert.equal(persisted.projects[0].budget,100);
 submit('progress',{status:'done',progress:'100',spent:'95',nextCheck:'',reason:'Акт исполнения'});
 assert.equal(persisted.projects[0].status,'done');assert.equal(persisted.projects[0].history.length,2);
 api.render('projects',container,{...ctx,params:{},state:JSON.parse(JSON.stringify(persisted))});assert(wrapper.innerHTML.includes('Акт исполнения'));
});
test('табличная программа: паспорта, контрольные точки и дорожная карта из одной таблицы',()=>{
 const table=[['Тип','Код','Название','Ответственный','Единица','Условие','Базовый год','Базовый факт','Источник','Год цели','Цель','Код KPI','Год','Значение','Начало','Срок','Бюджет'],
 ['KPI','m','Тестовый показатель','Отдел','ед.','не ниже',2022,0,'Условный пример',2026,10],
 ['факт','','','','','','','','Проверка','','','m',2024,'2,5'],
 ['мероприятие','a','Испытание','Отдел','','','','','','','','m','','','2025-01-01','2026-02-01',0]];
 const bundle=P.programFromTable(table);const merged=P.mergeProgram(bundle,[],[]);
 assert.equal(merged.kpis[0].facts[0].value,2.5);assert.equal(merged.projects[0].budget,0);assert.equal(merged.projects[0].status,'planned');
 assert.throws(()=>P.programFromTable([table[0],table[2]]));
});
