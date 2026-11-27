'use strict';
// Run with node tests/diagnosis.cjs; UF_BROWSER=/path/to/chromium adds UI acceptance tests.
const assert=require('node:assert/strict');
const path=require('node:path');
const base=path.join(__dirname,'..');
global.window=global;
for (const script of ['data','sector-series','os-core','os-forecast','os-diagnosis']) require(path.join(base,script+'.js'));
const context=(year=2024,observations=[],kpis=[])=>({data:UF_DATA,org:'ssla',state:{kpis,projects:[],settings:{}},year,metrics:()=>UFCore.catalog(UF_DATA,observations)});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' ≠ '+y);
function verify(){
  const ctx=context(),a=UFDiagnosis.analyze(ctx);
  assert.equal(a.summaries.length,22);
  assert.equal(a.peers.length,6);
  assert.equal(a.peers.find(x=>x.key==='dorm_unmet_need_pct').own,39.04);
  const dorm=a.peers.find(x=>x.key==='dorm_unmet_need_pct');
  assert.equal(dorm.adverse,true);near(dorm.gap,35.79);
  assert.equal(dorm.nAgree,4);assert(!a.peers.find(x=>x.key==='degreed_staff_share_pct').adverse);
  assert(a.signals.some(x=>x.key==='full_time_stock' && x.persistent));
  assert(a.structure.some(x=>x.detail.includes('очная -170') && x.detail.includes('заочная -156')));
  assert(a.structure.some(x=>x.domain==='finance' && x.detail.includes('п.п.')));
  assert(a.opportunities.length>=4 && a.opportunities.every(x=>x.refs.length&&x.action&&x.effect===null&&x.cost===null&&x.criterion));
  const alternative=UFDiagnosis.analyze(ctx,{group:'nearest_public_law_heads_k10'}).peers.find(x=>x.key==='dorm_unmet_need_pct');
  assert.equal(alternative.median,0); assert.equal(alternative.n,10);
  const changed=UFDiagnosis.analyze(context(2024,[{key:'dorm_unmet_need_pct',year:2024,value:0,source:'Тестовая локальная корректировка'}]));
  assert(!changed.opportunities.some(x=>x.key==='dorm_unmet_need_pct'));assert(changed.peers.find(x=>x.key==='dorm_unmet_need_pct').source.includes('корректировка'));
  const early=UFDiagnosis.analyze(context(2014));assert.equal(early.signals.length,0);assert.equal(early.peers.length,0);assert.equal(early.structure.length,0);
  const stale=UFDiagnosis.analyze(context(2025));assert.equal(stale.signals.length,0);assert.equal(stale.opportunities.length,0);assert(stale.summaries.every(x=>!x.observed));
  const kpi={id:'a',name:'Целевой уровень',unit:'%',targetYear:2024,target:5,direction:'down',plans:[],facts:[{year:2024,value:6,source:'Тестовый протокол'}]};
  const breaches=UFDiagnosis.analyze(context(2024,[],[kpi]));assert.equal(breaches.signals[0].kpiId,'a');
  assert(!UFDiagnosis.analyze(context(2023,[],[kpi])).signals.some(x=>x.kpiId));
  const answer=(q)=>UFDiagnosis.answer(q,a,ctx);
  assert(answer('Где резервы научной работы?').items.every(x=>x.domain==='research'));assert(answer('Где резервы научной работы?').items.length>0);
  assert(answer('Что показывает МГЮА по науке?').items.some(x=>x.detail.includes('МГЮА')));
  assert.equal(answer('Как распределить бюджет?').page,'strategy');
  assert(answer('Какой прогноз доходов на 2025 год?').items.some(x=>x.detail.includes('2025')));
  assert.equal(answer('Какой прогноз доходов на 2035 год?').items.length,0);
  assert.equal(answer('Сколько межпланетных спутников?').items.length,0);
  const custom=context(2024);
  custom.metrics=()=>[{key:'custom',domain:'finance',unit:'%',title:'Контроль',values:[{year:2019,value:0},{year:2022,value:0},{year:2024,value:2}]}];
  const sparse=UFDiagnosis.analyze(custom).summaries[0];assert.equal(sparse.delta,null);assert.equal(sparse.anomaly,null);
  custom.metrics=()=>[{key:'student_stock',domain:'education',unit:'чел.',title:'Численность',values:[{year:2023,value:0},{year:2024,value:7}]}];
  assert.equal(UFDiagnosis.analyze(custom).summaries[0].delta.size,null);
  const badBalance=UFDiagnosis.analyze(context(2024,[{key:'full_time_stock',year:2024,value:9000,source:'Тестовый импорт'}]));
  assert(badBalance.structure.some(x=>x.title.includes('Расхождение')));
  const stricter=UFDiagnosis.analyze(ctx,{relative:30,pp:3});assert(stricter.signals.length<=a.signals.length);
  console.log('Диагностика, сравнение групп, баланс, KPI, отсутствие утечки, нулевая база, импорты и советник: успешно.');
}
async function browserChecks(){
  if(!process.env.UF_BROWSER)return;
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.UF_BROWSER,headless:true,args:['--no-sandbox']});
  try{
    const p=await browser.newPage();await p.setContent('<main id="root"></main>');
    for (const script of ['data','sector-series','os-core','os-forecast','os-diagnosis'])await p.addScriptTag({path:path.join(base,script+'.js')});
    await p.evaluate(()=>{window.c={data:UF_DATA,org:'ssla',year:2024,esc:UFCore.esc,state:UFCore.blank(),params:{},go:(page,params)=>{window.result={page,params};},metrics:()=>UFCore.catalog(UF_DATA,[]),save:()=>{},toast:()=>{}};window.show=page=>UFDiagnosis.render(page,document.querySelector('main'),c);});
    await p.evaluate(()=>show('diagnosis'));await p.getByLabel('Направление').selectOption('research');
    assert(await p.locator('details.panel').count()>0);await p.locator('details.panel summary').first().click();await p.getByText('Рассчитать прогноз').first().click();
    assert.equal(await p.evaluate(()=>result.page),'forecast');
    await p.evaluate(()=>show('reserves'));await p.getByLabel('Сравнительная группа').selectOption('nearest_public_law_heads_k3');
    assert((await p.locator('main').innerText()).includes('3 ближайших аналога'));
    await p.evaluate(()=>show('risks'));await p.getByLabel('Порог изменения').selectOption('20');
    assert(await p.locator('details.panel').count()>0);
    await p.evaluate(()=>{c.params={domain:'infrastructure',metric:'dorm_unmet_need_pct'};show('opportunities');});
    await p.getByText('Внести экспертную оценку').click();
    await p.getByLabel('Прямые затраты, руб.').fill('50000');await p.getByLabel('Основание, осуществимость').fill('Учебная проверка сметы');
    await p.getByRole('button',{name:'Сохранить оценку'}).click();assert.equal(await p.evaluate(()=>c.state.settings.opportunityReviews['ssla|2024|dorm_unmet_need_pct'].cost),50000);
    await p.getByText('Критерии отбора').click();await p.getByLabel('Затраты до, руб.').fill('15000');await p.getByRole('button',{name:'Применить'}).click();
    assert(await p.getByText(/Возможностей, удовлетворяющих/).isVisible());
    await p.evaluate(()=>{c.params={};show('advisor');});await p.getByLabel('Управленческий вопрос').fill('Какие риски для научной деятельности?');
    await p.getByRole('button',{name:'Разобрать вопрос'}).click();assert(await p.getByRole('heading',{name:'Основания для проверки риска'}).isVisible());
    console.log('Chromium: 5 экранов, фильтры, переход, пользовательская оценка и запрос советнику успешно проверены.');
  }finally{await browser.close();}
}
verify();browserChecks().catch(e=>{console.error(e);process.exitCode=1;});
