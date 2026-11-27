const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
for (const name of ['data','os-core','os-planning','os-data','os-forecast','os-finance','os-diagnosis','os-calls','os-report']) require('../'+name+'.js');
function memory(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)};}
test('Запись и откат при конфликте двух рабочих вкладок',()=>{
  const io=memory(),a=UFCore.create(UF_DATA,io),b=UFCore.create(UF_DATA,io);
  a.state.settings.year=2022;a.save('Отчетный год');b.state.settings.year=2019;
  assert.throws(()=>b.save('Другая вкладка'),/вкладке/);assert.equal(b.state.settings.year,2024);
  const c=UFCore.create(UF_DATA,io);assert.equal(c.state.settings.year,2022);assert.equal(c.state.journal.length,1);
});
test('Поврежденное состояние не затирается обычным импортом',()=>{
  const io=memory();io.setItem(UFCore.KEY,'corrupt');const a=UFCore.create(UF_DATA,io);
  assert.match(a.health,/недоступна/);assert.throws(()=>a.replaceState(UFCore.blank(),'Импорт наблюдений: test'));
  assert.equal(io.getItem(UFCore.KEY),'corrupt');a.replaceState(UFCore.blank(),'Восстановлена резервная копия');assert.equal(a.health,'');
});
test('Исчерпание места не меняет подтвержденное состояние',()=>{
  const io=memory(),a=UFCore.create(UF_DATA,io);a.save('Первая запись');io.setItem=()=>{throw Error('quota');};
  a.state.settings.year=2018;assert.throws(()=>a.save('Вторая'),/quota/);assert.equal(a.state.settings.year,2024);assert.equal(a.state.journal.length,1);
});
test('Публичная записка исключает локальные данные, внутренняя экранирует пользовательский текст',()=>{
  const a=UFCore.create(UF_DATA,memory());
  a.state.observations.push({key:'student_stock',year:2024,value:12345,source:'Local <b>mark</b>',status:'user'});
  const c={state:a.state,org:'ssla',year:2024,data:UF_DATA,metrics:a.metrics,metric:a.metric,esc:UFCore.esc,fmt:UFCore.fmt};
  const pub=UFReport.build(c,false),priv=UFReport.build(c,true);
  assert.doesNotMatch(pub,/Local/);assert.match(priv,/Local &lt;b&gt;mark&lt;\/b&gt;/);assert.doesNotMatch(priv,/<b>mark<\/b>/);
  assert.match(pub,/Прогноз/);assert.match(pub,/monitoring.miccedu.ru/);
});
test('Для каждого элемента офлайн-оболочки существует файл; обращения вне приложения не перехватываются',async()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');const callbacks={},cached=new Map();
  const base='https://example.test/unifuture/';let newUrls=[];
  const cache={addAll:async req=>{newUrls=req.map(x=>new URL(x.url));for(const u of newUrls){const filename=u.pathname.slice('/unifuture/'.length);assert.ok(fs.statSync(path.join(__dirname,'..',filename)).isFile());cached.set(u.href,filename);}},match:async u=>cached.get(u.href)};
  const env={self:{registration:{scope:base},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(k,fn)=>callbacks[k]=fn},caches:{open:async()=>cache,keys:async()=>[]},URL,Request,decodeURI,fetch(){throw Error('offline');}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),env);
  let p;callbacks.install({waitUntil:value=>p=value});await p;
  for(const name of ['','os-app.js','os-calls.js','guide/index.html']){p=null;callbacks.fetch({request:new Request(base+name),respondWith:value=>p=value});assert.equal(await p,name||'index.html');}
  p=null;callbacks.fetch({request:new Request('https://example.test/other/'),respondWith:value=>p=value});assert.equal(p,null);
  assert.ok(newUrls.length>24);
});
