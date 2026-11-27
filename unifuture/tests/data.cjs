'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),{deflateRawSync,crc32}=require('node:zlib');
global.window=global;
require('../data.js');
require('../os-data.js');
const api=global.UFImports;
const metrics=Object.values(UF_DATA.domains).flatMap(d=>d.metrics);
const base={schema:1,kpis:[],projects:[],scenarios:[],observations:[],imports:[],journal:[],settings:{year:2024}};
const ctx={metric:k=>metrics.find(m=>m.key===k),state:base};
const key='student_stock', cols=['metric','year','value','unit','source','url'];
const row=(year,val,src='Отчет подразделения')=>[key,year,val,'чел.',src,''];
const nextYear=2025;
const entry=api.parseTable([cols,row(nextYear,11000)],ctx).entries[0];
test('UTF-8 BOM, semicolon, quoted line breaks and escaped quotes',()=>{
  const text='\uFEFFmetric;year;value;unit;source;url\r\nstudent_stock;2025;11 000;чел.;"Отчет; ""А""\nБ";';
  const p=api.parseTable(api.csvRows(text),ctx);
  assert.deepEqual(p.errors,[]);assert.equal(p.entries[0].value,11000);assert.equal(p.entries[0].source,'Отчет; "А"\nБ');
  assert.match(api.decodeCSV(Uint8Array.from([0xd1,0xc3,0xde,0xc0])),/СГЮА/);
});
test('Delimiters, aliases, optional link, spreadsheet-safe export',()=>{
  const p=api.parseTable(api.csvRows('код,год,значение,единица,источник\nstudent_stock,2025,0,чел.,Реестр'),ctx);
  assert.equal(p.entries[0].value,0);assert.equal(p.entries[0].url,'');
  assert.equal(api.csvRows('a\tb\nc\td')[1].length,2);
  assert.equal(api.csvRows(api.csvText([['=000+1']]))[0][0],"'=000+1");
});
test('Missing columns, malformed quotes and unknown codes are rejected',()=>{
  assert.throws(()=>api.csvRows('a;b\n"x;y'),/кавычкой/);
  assert.throws(()=>api.parseTable([['year','source'],['2020','x']],ctx),/столбец/);
  assert.throws(()=>api.parseTable([[...cols,'year']],ctx),/повторяется/);
  assert.equal(api.parseTable([cols,['__proto__',2020,5,'чел.','n','']],ctx).errors.length,1);
});
test('No incomplete batches: rejects duplicate, unsafe link, empty source, count/percentage units and invalid periods',()=>{
  const rows=[cols,row(2025,12),row(2025,15),row(2024,1.3),row(1899,1),row(new Date().getFullYear()+1,1),row(2020,1,' '),
    [key,2020,3,'руб.','реестр',''],[key,2020,3,'чел.','реестр','javascript:alert(1)'],
    ['masters_share_pct',2020,101,'%','реестр',''],[key,2019,'1 23','чел.','реестр','']];
  const parsed=api.parseTable(rows,ctx);assert.equal(parsed.entries.length,1);assert.equal(parsed.errors.length,9);
});
test('Forecast, observed and scenario values cannot be misclassified as imported facts',()=>{
  assert.equal(api.validateObservation({...entry,status:'observed'},ctx),false);
  assert.equal(api.validateObservation({...entry,status:'scenario'},ctx),false);
  assert.equal(api.validateObservation({...entry,source:''},ctx),false);
  assert.equal(api.validateObservation({...entry,url:'https://u:p@somewhere.invalid'},ctx),false);
});
test('New observation tracked, earlier local revision archived, identical import idempotent',()=>{
  const n=api.nextImport([entry],'Ручной ввод',false,ctx);
  assert.equal(base.observations.length,0);assert.equal(n.observations.length,1);assert.equal(api.validateImport(n.imports[0]),true);
  const local={...ctx,state:n};
  assert.equal(api.nextImport([entry],'Повтор',false,local),null);
  const modified={...entry,value:10040};assert.throws(()=>api.nextImport([modified],'Уточнение',false,local));
  const n2=api.nextImport([modified],'Уточнение',true,local);
  assert.equal(n2.observations.length,1);assert.equal(n2.observations[0].value,10040);assert.deepEqual(n2.imports[1].changes[0].previous,entry);
  assert.equal(n.observations[0].value,11000);assert.equal(api.validateImport({...n2.imports[1],added:100}),false);
});
test('Conflicting public observation requires confirmation and leaves source intact',()=>{
  const fact=ctx.metric(key).values.find(v=>v.year===2024);
  const revision={...entry,year:2024,value:fact.value+1};
  assert.throws(()=>api.nextImport([revision],'Пересмотр',false,ctx));
  assert.equal(api.nextImport([revision],'Пересмотр',true,ctx).imports[0].revised,1);
  assert.equal(ctx.metric(key).values.find(v=>v.year===2024).value,11601);
});
test('Backup round trip validates every snapshot and rejects wrong envelope or failed validation',()=>{
  const state=api.nextImport([entry],'Проверка',false,ctx);
  const validating={...ctx,validateState(s){if(!Array.isArray(s.kpis)||!s.observations.every(o=>api.validateObservation(o,ctx))) throw new Error('schema');}};
  assert.deepEqual(api.backupState(api.backupText(state),validating),state);
  const broken=structuredClone(state);broken.observations[0].value=-1;
  assert.throws(()=>api.backupState(api.backupText(broken),validating),/schema/);
  assert.throws(()=>api.backupState('{"state":{}}',validating),/резервной копией/);
});
test('Full core rejects corrupt opportunity review and broken project links at restore',()=>{
  require('../os-core.js');require('../os-planning.js');
  const app=UFCore.create(UF_DATA,{getItem:()=>null,setItem:()=>{}});
  const snapshot=UFCore.blank();
  snapshot.settings.opportunityReviews={'ssla|2024|finance':{reason:'Основание',cost:null,effect:null,months:12,priority:1}};
  snapshot.kpis=[{id:'a',name:'Показатель',unit:'ед.',direction:'up',owner:'Отдел',startYear:2020,base:20,targetYear:2025,target:50,metricKey:'',baseSource:'Протокол',plans:[],facts:[],history:[]}];
  snapshot.projects=[{id:'p',kpiId:'a',kind:'project',name:'Проект',owner:'Отдел',start:'2025-01-01',due:'2026-03-05',nextCheck:'2026-01-01',budget:0,spent:3,hours:2,effect:'Проверить спрос',status:'active',progress:20,history:[]}];
  assert.deepEqual(api.backupState(api.backupText(snapshot),app),snapshot);
  const review=structuredClone(snapshot);review.settings.opportunityReviews['ssla|2024|finance'].cost='не число';
  assert.throws(()=>api.backupState(api.backupText(review),app),/экспертиза/);
  const broken=structuredClone(snapshot);broken.projects[0].kpiId='missing';
  assert.throws(()=>api.backupState(api.backupText(broken),app),/отсутствующий KPI/);
  const orphan=structuredClone(snapshot);Object.assign(orphan.projects[0],{kind:'action',parentId:'missing'});
  assert.throws(()=>api.backupState(api.backupText(orphan),app),/проект/i);
  assert.deepEqual(app.state,UFCore.blank());
});
function zip(files) {
  const local=[], central=[];
  let offset=0;
  for(const [name,text] of Object.entries(files)) {
    const file=Buffer.from(text), packed=deflateRawSync(file), filename=Buffer.from(name);
    const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(8,8);l.writeUInt32LE(crc32(file),14);
    l.writeUInt32LE(packed.length,18);l.writeUInt32LE(file.length,22);l.writeUInt16LE(filename.length,26);
    local.push(l,filename,packed);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);
    c.writeUInt32LE(crc32(file),16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(file.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);
    central.push(c,filename);offset+=l.length+filename.length+packed.length;
  }
  const end=Buffer.alloc(22),ct=Buffer.concat(central);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(ct.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,ct,end]);
}
const xmlNs='http://schemas.openxmlformats.org/spreadsheetml/2006/main',relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheets=(formula=false)=>({
 'xl/workbook.xml':'<workbook xmlns="'+xmlNs+'" xmlns:r="'+relNs+'"><sheets><sheet name="Агрегаты" sheetId="1" r:id="rId3"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Type="'+relNs+'/worksheet" Target="/xl/worksheets/report.xml"/><Relationship Id="rIdS" Type="'+relNs+'/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
 'xl/sharedStrings.xml':'<sst xmlns="'+xmlNs+'"><si><r><t>Источник</t></r><r><t> данных</t></r></si></sst>',
 'xl/worksheets/report.xml':'<worksheet xmlns="'+xmlNs+'"><sheetData><row r="1">'+cols.map((c,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="inlineStr"><is><t>'+c+'</t></is></c>').join('')+'</row><row r="9"><c r="A9" t="inlineStr"><is><t>student_stock</t></is></c><c r="B9"><v>2025</v></c><c r="C9">'+(formula?'<f>1+1</f>':'')+'<v>1234</v></c><c r="D9" t="inlineStr"><is><t>чел.</t></is></c><c r="E9" t="s"><v>0</v></c></row></sheetData></worksheet>'
});
test('XLSX real ZIP decompression and CRC validation',async()=>{
  const bytes=zip(sheets());const z=await api.zipReader(bytes);assert.equal(await z.read('xl/workbook.xml'),sheets()['xl/workbook.xml']);
  const broken=Buffer.from(bytes);const dir=broken.indexOf(Buffer.from([0x50,0x4b,1,2]));broken[dir+16]^=255;
  const badZip=await api.zipReader(broken);await assert.rejects(badZip.read('xl/workbook.xml'),/контрольная сумма/);
  await assert.rejects(api.zipReader(Uint8Array.from([1,2])),/книгой XLSX/);
});
function browserTestPage(script) {
  return `<meta charset="utf-8"><script src="data.js"></script><script src="os-core.js"></script><script src="${script}"></script><body><pre id="result">PENDING</pre><div id="view"></div><script>
    (async()=>{try{
      const decode = v => Uint8Array.from(atob(v),c=>c.charCodeAt(0));
      const bytes=decode('${zip(sheets()).toString('base64')}'), book=await UFImports.xlsxRows(bytes);
      if(book.sheet!=='Агрегаты'||book.indexes[1]!==9||book.rows[1][4]!=='Источник данных'||book.rows[1][2]!=='1234') throw new Error(JSON.stringify(book));
      try{await UFImports.xlsxRows(decode('${zip(sheets(true)).toString('base64')}'));throw new Error('accepted');}catch(e){if(!e.message.includes('формул')) throw e;}
      let store=null, download=null;
      const core=UFCore.create(UF_DATA,{getItem:()=>store,setItem:(_,v)=>{store=v;}});
      const ctx={...core,year:2024,fmt:UFCore.fmt,download:(name,text)=>{download=text;},toast:()=>{},refresh:()=>UFImports.render('data',view,ctx)};
      UFImports.render('data',view,ctx);
      async function fileChange(selector,file) {
        const input=view.querySelector(selector), transfer=new DataTransfer();
        transfer.items.add(file); input.files=transfer.files; await input.onchange();
      }
      await fileChange('#uf-data-file',new File([bytes],'fixture.xlsx'));
      const save=view.querySelector('[data-save]'); if(!save) throw Error(view.querySelector('#uf-data-review').textContent); save.click();
      if(core.metric('student_stock').values.find(v=>v.year===2025)?.value!==1234 || core.state.imports.length!==1) throw Error('Импортированные факты не поступили в ядро');
      view.querySelector('[data-act=backup]').click();
      core.replaceState(UFCore.blank(),'Тест чистого профиля');
      await fileChange('#uf-data-restore',new File([download],'backup.json'));
      view.querySelector('[data-confirm]').click();
      if(core.state.observations[0]?.value!==1234 || !view.querySelector('[data-observations]').textContent.includes('Источник данных')) throw Error('Восстановление не сохранило наблюдение');
      result.textContent='UF_XLSX_PASSED';
    }catch(e){result.textContent=e.stack;}})();</script>`;
}
if (process.env.UF_XLSX_TEST_HTML) fs.writeFileSync(process.env.UF_XLSX_TEST_HTML,browserTestPage('./os-data.js'));
const chromium=process.env.CHROMIUM || ['/usr/lib/chromium/chromium','/opt/google/chrome/chrome'].find(v=>fs.existsSync(v));
test('Browser XLSX parser uses workbook relations, rich/shared/inline strings; blocks formulas', {skip:!chromium},()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'uf-data-'));
  try {
    for (const file of ['data.js','os-core.js','os-data.js']) fs.copyFileSync(path.join(__dirname,'..',file),path.join(temp,file));
    fs.writeFileSync(path.join(temp,'test.html'),browserTestPage('os-data.js'));
    const args=['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--user-data-dir='+path.join(temp,'profile'),'--virtual-time-budget=7000','--dump-dom','file://'+path.join(temp,'test.html')];
    const out=spawnSync(chromium,args,{encoding:'utf8',timeout:45000,maxBuffer:2e6});
    assert.match(out.stdout||'',/<pre id="result">UF_XLSX_PASSED<\/pre>/,out.stderr?.slice(-400));
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});
