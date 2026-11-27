/* UniFuture OS | Программа развития. Расчеты выполняются на устройстве. */
(() => {
  'use strict';
  const date = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  };
  const id = () => globalThis.crypto.randomUUID();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number.isFinite(n) ? new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(n) : 'нет данных';
  const statusNames = {planned:'Запланировано',active:'В работе',paused:'Приостановлено',done:'Завершено'};
  const validYear = n => Number.isInteger(n) && n >= 1900 && n <= 2200;
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const assert = (ok,msg) => { if (!ok) throw new Error(msg); };
  const list = a => Array.isArray(a) ? a : [];
  const textRequired = (s,max=240) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
  const validateNumber = (n,unit) => Number.isFinite(n) && (unit !== '%' || (n >= 0 && n <= 100));
  const okId = s => typeof s === 'string' && /^[a-zA-Z0-9._:-]{1,100}$/.test(s);
  function validHistory(rows){
    return rows===undefined || (Array.isArray(rows) && rows.every(e=>e && typeof e.time==='string' && Number.isFinite(Date.parse(e.time)) && typeof e.reason==='string' && e.changes && typeof e.changes==='object' && !Array.isArray(e.changes)));
  }
  function validateKpi(k) {
    assert(validHistory(k.history),'Некорректная история изменений KPI.');
    assert(okId(k.id) && textRequired(k.name) && textRequired(k.unit) && textRequired(k.owner), 'Заполни название, единицу измерения и ответственного.');
    assert(validYear(k.startYear) && validYear(k.targetYear) && k.targetYear > k.startYear, 'Год цели должен быть позже базового года.');
    assert(['up','down'].includes(k.direction) && [k.base,k.target].every(v => validateNumber(v,k.unit)), 'Проверь базовое и целевое значения. Для процентов допустим диапазон от 0 до 100.');
    for (const [key,isPlan] of [['plans',true],['facts',false]]) {
      const rows = k[key] ?? [];
      assert(Array.isArray(rows) && rows.length < 310, 'Некорректный список контрольных точек.');
      assert(new Set(rows.map(r=>r.year)).size === rows.length, 'В одном году допустима одна запись каждого вида.');
      for (const r of rows) {
        assert(validYear(r.year) && r.year >= k.startYear && validateNumber(r.value,k.unit), 'Проверь год и значение контрольной точки.');
        if (isPlan) assert(r.year > k.startYear && r.year < k.targetYear, 'Промежуточный план должен находиться между базовым и целевым годами.');
        else assert(textRequired(r.source,500), 'Укажи основание фактического значения.');
      }
    }
    return k;
  }
  function validateProject(p, kpis, projects=[]) {
    assert(validHistory(p.history),'Некорректная история изменений мероприятия.');
    assert(okId(p.id) && okId(p.kpiId) && textRequired(p.name) && textRequired(p.owner) && kpis.some(k=>k.id===p.kpiId), 'Для мероприятия нужны название, ответственный и существующий KPI.');
    assert(validDate(p.start) && validDate(p.due) && p.start <= p.due, 'Проверь даты начала и завершения.');
    assert(!p.nextCheck || (validDate(p.nextCheck) && p.nextCheck >= p.start && p.nextCheck <= p.due), 'Дата контроля должна попадать в период мероприятия.');
    assert(Object.hasOwn(statusNames,p.status) && Number.isFinite(p.progress) && p.progress >= 0 && p.progress <= 100, 'Проверь статус и процент исполнения.');
    assert((p.status==='done') === (p.progress===100), 'Для завершенного мероприятия укажи 100% исполнения. При 100% выбери статус «Завершено».');
    for (const n of [p.budget,p.hours,p.spent]) assert(n == null || (Number.isFinite(n) && n >= 0), 'Затраты и ресурсы должны быть неотрицательными.');
    if (p.parentId) {
      const parent = projects.find(o=>o.id===p.parentId);
      assert(parent && parent.id!==p.id && parent.kind==='project' && p.kind!=='project','Укажи существующий проект для мероприятия.');
    }
    assert(['project','action'].includes(p.kind || 'action'), 'Неизвестный тип записи.');
    return p;
  }
  function planAt(k,y) {
    if (y < k.startYear) return null;
    if (y >= k.targetYear) return {value:k.target,kind:'цель'};
    const anchors=[{year:k.startYear,value:k.base},...list(k.plans),{year:k.targetYear,value:k.target}].sort((a,b)=>a.year-b.year);
    const ix=anchors.findIndex(r=>r.year>=y), hi=anchors[ix];
    if (hi.year===y) return {value:hi.value,kind:y===k.startYear?'база':'утвержденный план'};
    const lo=anchors[ix-1];
    return {value:lo.value+(hi.value-lo.value)*(y-lo.year)/(hi.year-lo.year),kind:'расчетная траектория'};
  }
  function assess(k, year, external=[]) {
    const observed = new Map([[k.startYear,{year:k.startYear,value:k.base,source:k.baseSource||'Базовый факт паспорта'}]]);
    // При совпадении периодов приоритет у факта, явно внесенного ответственным.
    for(const r of external.filter(r=>r.year>=k.startYear && Number.isFinite(r.value))) observed.set(r.year,r);
    for(const r of list(k.facts)) observed.set(r.year,r);
    const series=[...observed.values()].filter(r=>r.year<=year).sort((a,b)=>a.year-b.year);
    const latest=series.at(-1), sign=k.direction==='up'?1:-1;
    if(!latest) return {latest:null,series,year,status:'До базового года',annual:null,delta:null};
    const plan=planAt(k,latest.year),delta=latest.value-plan.value;
    const remaining=k.targetYear-latest.year, met=sign*(latest.value-k.target)>=0;
    const annual=remaining>0 ? (met ? 0 : (k.target-latest.value)/remaining) : null;
    const compound = !met && remaining>0 && latest.value>0 && k.target>0 ? 100*(Math.pow(k.target/latest.value,1/remaining)-1) : null;
    // Результат расчетной инерционной траектории не имеет вероятностной интерпретации.
    let inertial=null;
    if (remaining>0 && series.length>=3) {
      const sample=series.slice(-3), span=sample[2].year-sample[0].year;
      inertial=latest.value+remaining*(sample[2].value-sample[0].value)/span;
      if(k.unit==='%') inertial=Math.min(100,Math.max(0,inertial));
    }
    let status=met?'Цель достигнута':sign*delta < -1e-9?'Отставание от траектории':'В пределах траектории';
    if (!met && remaining<=0) status='Цель не достигнута';
    const stale=year>latest.year;
    return {latest,series,plan,delta,annual,compound,met,remaining,inertial,stale,year,status,
      risk:inertial!==null && sign*(inertial-k.target)<0};
  }
  function projectStatus(p,asOf=date()){
    const done=p.status==='done';
    return {late:!done && p.due<asOf, controlDue:!done && Boolean(p.nextCheck) && p.nextCheck<=asOf, overBudget:p.budget!=null && p.spent!=null && p.spent>p.budget, status:statusNames[p.status]||'Запланировано'};
  }
  function differences(previous,current){
    const changes={};
    for (const key of Object.keys(current)) if(key!=='history' && JSON.stringify(previous?.[key])!==JSON.stringify(current[key]))
      changes[key]={before:previous?.[key]??null,after:current[key]};
    return changes;
  }
  function record(previous,item,reason){
    const changes=differences(previous,item);
    if(!Object.keys(changes).length) return previous;
    return {...item,history:[...list(previous?.history),{time:new Date().toISOString(),reason,changes}]};
  }
  function mergeProgram(program,kpis,projects){
    assert(program && program.format==='unifuture.program.1' && Array.isArray(program.kpis) && Array.isArray(program.projects),'Ожидается файл программы UniFuture в формате JSON версии 1.');
    assert(program.kpis.length+program.projects.length<=3000,'За один импорт допускается до 3 000 записей.');
    const mergedK=[...kpis,...program.kpis], mergedP=[...projects,...program.projects];
    assert(new Set(mergedK.map(x=>x.id)).size===mergedK.length && new Set(mergedP.map(x=>x.id)).size===mergedP.length,'В программе встречается существующий идентификатор. Исходные данные сохранены.');
    program.kpis.forEach(validateKpi); program.projects.forEach(p=>validateProject(p,mergedK,mergedP));
    return {kpis:mergedK,projects:mergedP};
  }
  const programHeaders=['Тип','Код','Название','Ответственный','Единица','Условие','Базовый год','Базовый факт','Источник','Год цели','Цель','Методика','Код KPI','Год','Значение','Начало','Срок','Бюджет','Часы','Ресурсы','Результат','Риск','Код проекта'];
  function programFromTable(rows){
    assert(Array.isArray(rows) && rows.length>=2,'В таблице должны быть заголовки и хотя бы одна строка данных.');
    const header=rows[0].map(v=>String(v||'').trim().toLowerCase());
    const ix=name=>header.indexOf(name.toLowerCase()), kpis=[],projects=[],points=[];
    assert(ix('Тип')>=0 && ix('Код')>=0 && new Set(header.filter(Boolean)).size===header.filter(Boolean).length,'Проверь заголовки. Используй шаблон программы развития.');
    rows.slice(1).forEach((row,index)=>{
      if(!row.some(x=>x!=null&&String(x).trim()!==''))return;
      const val=key=>String(row[ix(key)]??'').trim();
      const num=key=>{const s=val(key).replace(/[\s\u00a0\u202f]/g,'').replace(',','.');return s===''?null:Number(s);};
      const type=val('Тип').toLowerCase(),basic={id:val('Код'),name:val('Название'),owner:val('Ответственный')};
      if(type==='kpi'){
        const direction=val('Условие').toLowerCase();
        assert(['не ниже','не выше'].includes(direction),'Строка '+(index+2)+'. Условие KPI должно быть «не ниже» или «не выше».');
        assert(textRequired(val('Источник'),500),'Строка '+(index+2)+'. Укажи источник базового факта.');
        kpis.push({...basic,unit:val('Единица'),direction:direction==='не ниже'?'up':'down',startYear:num('Базовый год'),base:num('Базовый факт'),baseSource:val('Источник'),targetYear:num('Год цели'),target:num('Цель'),definition:val('Методика'),metricKey:'',plans:[],facts:[],history:[]});
      }else if(type==='план'||type==='факт'){
        points.push({type,id:val('Код KPI'),year:num('Год'),value:num('Значение'),source:val('Источник'),line:index+2});
      }else if(type==='проект'||type==='мероприятие'){
        projects.push({...basic,kind:type==='проект'?'project':'action',parentId:val('Код проекта'),kpiId:val('Код KPI'),start:val('Начало'),due:val('Срок'),budget:num('Бюджет'),spent:null,hours:num('Часы'),resources:val('Ресурсы'),effect:val('Результат'),risk:val('Риск'),status:'planned',progress:0,nextCheck:'',history:[]});
      }else throw new Error('Строка '+(index+2)+'. Допустимые типы: KPI, план, факт, проект, мероприятие.');
    });
    for(const p of points){
      const k=kpis.find(o=>o.id===p.id);assert(k,'Строка '+p.line+'. Для контрольной точки нужен паспорт KPI в той же таблице.');
      k[p.type==='план'?'plans':'facts'].push({year:p.year,value:p.value,source:p.source});
    }
    assert(kpis.length||projects.length,'В таблице отсутствуют паспорта и мероприятия.');
    return {format:'unifuture.program.1',kpis,projects};
  }
  const opts=(items,selected)=>items.map(([v,label])=>`<option value="${esc(v)}"${String(v)===String(selected)?' selected':''}>${esc(label)}</option>`).join('');
  const input=(key,label,value='',attrs='')=>`<label class="field"><span>${esc(label)}</span><input name="${key}" value="${esc(value)}" ${attrs}></label>`;
  const select=(key,label,choices,value='')=>`<label class="field"><span>${esc(label)}</span><select name="${key}">${opts(choices,value)}</select></label>`;
  const notes=(key,label,value='',required='')=>`<label class="field"><span>${esc(label)}</span><textarea rows="2" name="${key}" maxlength="1600" ${required}>${esc(value)}</textarea></label>`;
  const btn=(action,label,primary=false)=>`<button type="button" class="${primary?'btn primary':'btn'}" data-do="${action}">${esc(label)}</button>`;
  const line=(name,value)=>`<div><small>${esc(name)}</small><p><strong>${esc(value)}</strong></p></div>`;
  const details=(title,body)=>`<details class="panel"><summary>${esc(title)}</summary>${body}</details>`;
  const fieldset=items=>`<div class="grid2">${items.join('')}</div>`;
  function download(name,content,type){
    const link=document.createElement('a'), url=URL.createObjectURL(new Blob([content],{type}));
    link.href=url; link.download=name; document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  const csvCell=v=>{
    let s=String(v??'');
    if (/^[\s]*[=+@-]/.test(s) && typeof v!=='number') s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  function roadmap(kpis,projects){
    const cols=['Тип','Название','KPI','Ответственный','Начало','Срок','Статус','Исполнение, %','Бюджет, руб.','Освоено, руб.','Трудозатраты, ч','Прочие ресурсы','Ожидаемый результат','Риск','Следующий контроль','Проект'];
    const map=new Map(kpis.map(k=>[k.id,k.name]));
    return '\uFEFF'+[cols,...projects.map(p=>[p.kind==='project'?'Проект':'Мероприятие',p.name,map.get(p.kpiId),p.owner,p.start,p.due,statusNames[p.status],p.progress,p.budget,p.spent,p.hours,p.resources,p.effect,p.risk,p.nextCheck,projects.find(row=>row.id===p.parentId)?.name])].map(r=>r.map(csvCell).join(';')).join('\r\n');
  }
  const labels={name:'Название',unit:'Единица',direction:'Направление',base:'Базовое значение',target:'Цель',startYear:'Базовый год',targetYear:'Год цели',owner:'Ответственный',plans:'План по годам',facts:'Фактические значения',start:'Начало',due:'Срок',nextCheck:'Контроль',budget:'Бюджет',spent:'Факт затрат',hours:'Часы',progress:'Исполнение',status:'Статус',effect:'Результат',risk:'Риск',kind:'Тип',resources:'Ресурсы',parentId:'Проект',kpiId:'KPI',definition:'Методика',metricKey:'Ряд данных',baseSource:'Источник базы'};
  function historyView(listing){
    const show=v=>typeof v==='object'&&v!==null?JSON.stringify(v):String(v??'—');
    return details('История изменений',list(listing).slice().reverse().map(e=>
      `<details><summary>${esc(String(e.time||'').slice(0,16).replace('T',' '))} UTC · ${esc(e.reason||'Изменение')}</summary><ul>${Object.entries(e.changes||{}).filter(([k])=>k!=='id').map(([key,v])=>`<li>${esc(labels[key]||key)}: ${esc(show(v?.before))} → ${esc(show(v?.after))}</li>`).join('')}</ul></details>`).join('') || '<p>История пока пуста.</p>');
  }
  function render(page,root,ctx){
    const isKpi=page==='kpis', state=ctx.state, params=ctx.params||{};
    const metrics=ctx.metrics(), metricFor=key=>metrics.find(m=>m.key===key);
    const preMetric=metricFor(params.metric);
    const preSource=String(params.source||'');
    let legacy=[];
    try {
      const old=JSON.parse(localStorage.getItem('unifuture.academy.goals.v1')||'[]');
      legacy=list(old).filter(g=>g && metricFor(g.key) && validYear(g.deadline) && Number.isFinite(g.target) && ['up','down'].includes(g.direction));
    } catch { /* Пустой либо недоступный архив целей не блокирует программу. */ }
    let oldGoal=null;
    let selectedK=(params.kpiId||state.kpis[0]?.id||''), selectedP=params.projectId||state.projects[0]?.id||'';
    let mode=isKpi
      ? (!state.kpis.length || params.metric || params.name ? 'new':'detail')
      : (!state.projects.length || params.kpiId || params.name ? 'new':'detail');
    let binding=preMetric?.key||'', controlYear=ctx.year, notice='';
    const wrapper=document.createElement('div');
    wrapper.className='stack'; root.replaceChildren(wrapper);
    const activeK=()=>state.kpis.find(k=>k.id===selectedK), activeP=()=>state.projects.find(p=>p.id===selectedP);
    const srcRows=k=> metricFor(k.metricKey)?.values||[];
    const controlOpts=k=>{
      const years=new Set([ctx.year,controlYear,k.startYear,k.targetYear,...list(k.facts).map(x=>x.year),...srcRows(k).map(x=>x.year)]);
      for(let y=k.startYear;y<=k.targetYear;y++) years.add(y);
      return [...years].sort((a,b)=>a-b).map(y=>[y,y]);
    };
    function saveChanges(label,nextK,nextP){
      const oldK=state.kpis,oldP=state.projects;
      state.kpis=nextK; state.projects=nextP;
      try {ctx.save(label);}
      catch(error){state.kpis=oldK;state.projects=oldP; throw error;}
    }
    function kpiEditor(k){
      const m = metricFor(k?.metricKey||binding);
      const old=m?.values.filter(r=>r.year<=ctx.year && (!oldGoal || r.year<oldGoal.deadline)).sort((a,b)=>b.year-a.year)[0];
      const choices=[['','Собственная методика'],...metrics.map(o=>[o.key,o.title])];
      const baseYear=k?.startYear??old?.year??ctx.year;
      return `<form data-form="kpi" class="panel stack"><div class="panel-head"><h3>${k?'Редактирование паспорта':'Новый стратегический показатель'}</h3></div>
        ${select('metricKey','Связанный ряд данных',choices,k?.metricKey||binding)}
        ${fieldset([
          input('name','Название KPI',k?.name??m?.title??params.name??'','required maxlength="240"'),
          input('unit','Единица измерения',k?.unit??m?.unit??'','required maxlength="60"'+(m?' readonly':'')),
          input('owner','Ответственный',k?.owner||'','required maxlength="240"'),
          select('direction','Условие достижения',[['up','Не ниже целевого значения'],['down','Не выше целевого значения']],k?.direction||oldGoal?.direction||'up'),
          input('startYear','Базовый год',baseYear,'required type="number" min="1900" max="2199"'),
          input('base','Факт базового года',k?.base??old?.value??'','required type="number" step="any"'),
          input('baseSource','Источник базового факта',k?.baseSource??old?.source??preSource,'required maxlength="500"'),
          input('targetYear','Год цели',k?.targetYear??oldGoal?.deadline??Number(baseYear)+1,'required type="number" min="1901" max="2200"'),
          input('target','Целевое значение',k?.target??oldGoal?.target??'','required type="number" step="any"')
        ])}
        ${notes('definition','Методика и границы показателя',k?.definition??m?.definition??'')}
        ${k?input('reason','Основание корректировки','','required maxlength="500"'):''}
        <div class="toolbar"><button class="btn primary" type="submit">Сохранить KPI</button>${state.kpis.length?btn('detail','Отмена'):''}</div></form>`;
    }
    function kpiView(k){
      const a=assess(k,controlYear,srcRows(k)),u=k.unit;
      const actual=a.latest?`${fmt(a.latest.value)} ${u}`:'нет данных';
      const compare=a.plan?`${fmt(a.plan.value)} ${u} · ${a.plan.kind}`:'нет данных';
      const needed=a.annual==null?(a.latest?'Горизонт завершен':'нет данных'):`${fmt(a.annual)} ${u}/год`;
      const knownYears=[...new Set([k.startYear,k.targetYear,...list(k.plans).map(x=>x.year),...a.series.map(x=>x.year)])].sort((x,y)=>x-y);
      return `<section class="panel stack"><div class="panel-head"><div><p class="eyebrow">Паспорт показателя</p><h3>${esc(k.name)}</h3></div>${btn('edit','Редактировать')}</div>
        <div class="grid3">${line('Факт'+(a.latest?' · '+a.latest.year:''),actual)}${line('Цель · '+k.targetYear,(k.direction==='down'?'≤ ':'≥ ')+fmt(k.target)+' '+u)}${line('Ответственный',k.owner)}</div>
        <div class="toolbar">${select('controlYear','Рассчитать на конец года',controlOpts(k),controlYear)}<span class="tag">${esc(a.status)}</span></div>
        ${a.latest?`<div class="grid3">${line('План на '+a.latest.year,compare)}${line('Отклонение, факт минус план',fmt(a.delta)+' '+u)}${line('Необходимое изменение',needed)}</div>
          <p class="muted">Источник факта: ${esc(a.latest.source||'Нет данных')}.${a.compound!=null?' Требуемое среднегодовое изменение: '+esc(fmt(a.compound))+'%.':''}${a.stale?' Последнее наблюдение доступно за '+a.latest.year+' год. Отклонение и темп рассчитаны от этой даты.':''}</p>
          ${a.inertial===null?'':`<p class="note">${a.risk?'Риск недостижения цели. ':''}Если сохранится среднегодовое абсолютное изменение между началом и концом трех последних наблюдений, к ${k.targetYear} году значение составит ${esc(fmt(a.inertial))} ${esc(u)}. Условная инерционная оценка.</p>`}`:'<p class="note">В выбранный период еще нет базового факта.</p>'}
        ${k.definition?`<p>${esc(k.definition)}</p>`:''}
        <div class="toolbar">${btn('addproject','Связать мероприятие')}${btn('roadmap','Скачать дорожную карту')}</div></section>
        <form data-form="checkpoint" class="panel stack"><h3>Контрольная точка</h3>${fieldset([
          select('type','Вид записи',[['fact','Факт'],['plan','Промежуточный план']],'fact'),
          input('year','Отчетный год',Math.max(controlYear,k.startYear),'required type="number" min="1900" max="2200"'),
          input('value','Значение, '+u,'','required type="number" step="any"'),
          input('source','Источник или основание','','required maxlength="500"')
        ])}<p class="muted">Повторная запись за тот же год сохраняет прежнее значение в истории корректировок.</p><div><button type="submit" class="btn primary">Записать значение</button></div></form>
        ${details('План и факт по годам',`<div class="table-wrap"><table><thead><tr><th>Год</th><th>План</th><th>Основание плана</th><th>Факт на дату контроля</th></tr></thead><tbody>${knownYears.map(y=>{const p=planAt(k,y),v=a.series.find(x=>x.year===y);return `<tr><td>${y}</td><td>${esc(fmt(p.value))}</td><td>${esc(p.kind)}</td><td>${v?esc(fmt(v.value)):'нет данных'}</td></tr>`;}).join('')}</tbody></table></div><p class="muted">Между утвержденными точками применяется линейная интерполяция. После срока действует целевой порог.</p>`)}
        ${historyView(k.history)}`;
    }
    function projectEditor(p){
      const kind=p?.kind||'action',available=state.projects.filter(o=>o.kind==='project'&&o.id!==p?.id);
      return `<form data-form="project" class="panel stack"><h3>${p?'Корректировка дорожной карты':'Новая запись дорожной карты'}</h3>
        ${fieldset([
          input('name','Название',p?.name??params.name??'','required maxlength="240"'),
          select('kind','Тип',[['action','Мероприятие'],['project','Стратегический проект']],kind),
          select('kpiId','Целевой показатель',state.kpis.map(k=>[k.id,k.name]),p?.kpiId||selectedK),
          select('parentId','В составе проекта',[['','Самостоятельная запись'],...available.map(o=>[o.id,o.name])],p?.parentId||''),
          input('owner','Ответственный',p?.owner||'','required maxlength="240"'),
          input('start','Начало',p?.start||date(),'required type="date"'),
          input('due','Срок завершения',p?.due||params.due||'','required type="date"'),
          input('nextCheck','Следующая контрольная дата',p?.nextCheck||'','type="date"'),
          input('budget','План расходов, руб.',p?.budget??params.budget??'','type="number" min="0" step="any"'),
          input('spent','Факт расходов, руб.',p?.spent??'','type="number" min="0" step="any"'),
          input('hours','Трудозатраты, человеко-часов',p?.hours??params.hours??'','type="number" min="0" step="any"'),
          input('resources','Другие ресурсы',p?.resources??'','maxlength="500"'),
          select('status','Статус',Object.entries(statusNames),p?.status||'planned'),
          input('progress','Исполнение, %',p?.progress??0,'type="number" min="0" max="100" step="any" required')
        ])}
        ${notes('effect','Ожидаемый результат и основание оценки',p?.effect??[params.effect,preSource].filter(Boolean).join(' · '),'required')}${notes('risk','Риски реализации',p?.risk??'')}
        ${p?input('reason','Основание корректировки','','required maxlength="500"'):''}
        <div class="toolbar"><button class="btn primary" type="submit">Сохранить запись</button>${state.projects.length?btn('detail','Отмена'):''}</div></form>`;
    }
    function projectView(p){
      const k=state.kpis.find(k=>k.id===p.kpiId), s=projectStatus(p);
      const alerts=[s.late?'Срок завершения истек.':'',s.controlDue?'Наступила контрольная дата.':'',s.overBudget?'Фактические расходы превысили план.':''].filter(Boolean);
      return `<section class="panel stack"><div class="panel-head"><div><p class="eyebrow">${p.kind==='project'?'Стратегический проект':'Мероприятие'}</p><h3>${esc(p.name)}</h3></div>${btn('edit','Редактировать')}</div>
        <div class="toolbar"><span class="tag">${esc(s.status)}</span><strong>${esc(fmt(p.progress))}%</strong><progress max="100" value="${esc(p.progress)}" aria-label="Исполнение мероприятия"></progress></div>
        ${alerts.length?`<div class="note">${esc(alerts.join(' '))} Проверка на ${esc(date())}.</div>`:''}
        <div class="grid3">${line('Целевой показатель',k?.name)}${line('Ответственный',p.owner)}${line('Период',p.start+' — '+p.due)}
        ${line('Бюджет / освоено, руб.',fmt(p.budget)+' / '+fmt(p.spent))}${line('Трудозатраты, ч',fmt(p.hours))}${line('Следующий контроль',p.nextCheck||'не назначен')}</div>
        <p><strong>Ожидаемый результат</strong><br>${esc(p.effect||'нет данных')}</p>
        ${p.resources?`<p><strong>Ресурсы</strong><br>${esc(p.resources)}</p>`:''}
        ${p.risk?`<p><strong>Риски</strong><br>${esc(p.risk)}</p>`:''}
        <div class="toolbar">${btn('viewkpi','Открыть KPI')}${btn('roadmap','Скачать дорожную карту')}</div></section>
        <form data-form="progress" class="panel stack"><h3>Результат контроля</h3>${fieldset([
          select('status','Статус',Object.entries(statusNames),p.status),
          input('progress','Исполнение, %',p.progress,'type="number" min="0" max="100" step="any" required'),
          input('spent','Фактические расходы, руб.',p.spent??'','type="number" min="0" step="any"'),
          input('nextCheck','Следующая контрольная дата',p.nextCheck||'','type="date"'),
          input('reason','Результат проверки и дальнейшие действия','','required maxlength="500"')
        ])}<div><button class="btn primary" type="submit">Зафиксировать контроль</button></div></form>
        ${historyView(p.history)}`;
    }
    function repaint(){
      const rows=isKpi?state.kpis:state.projects, key=isKpi?selectedK:selectedP;
      const item=rows.find(x=>x.id===key)||rows[0];
      if(item){if(isKpi) selectedK=item.id; else selectedP=item.id;}
      let body='';
      if(!isKpi && !state.kpis.length) body=`<section class="panel empty"><h3>Сначала задай целевой показатель</h3><p>К нему будут привязаны мероприятие, сроки и результат контроля.</p>${btn('firstkpi','Создать KPI',true)}</section>`;
      else if(mode==='new'||mode==='edit'||!item) body=isKpi?kpiEditor(mode==='edit'?item:null):projectEditor(mode==='edit'?item:null);
      else body=isKpi?kpiView(item):projectView(item);
      const selection=rows.length?select('selection',isKpi?'Показатель программы':'Запись дорожной карты',rows.map(o=>[o.id,o.name]),item?.id):'';
      wrapper.innerHTML=`<div class="toolbar">${selection}${mode!=='new' && (isKpi || state.kpis.length)?btn('new',isKpi?'Создать KPI':'Добавить мероприятие',true):''}</div>
        <div role="status" aria-live="polite"${notice?' class="note"':''}>${esc(notice)}</div>${body}
        ${isKpi&&legacy.length?details('Цели из предыдущей версии Атласа',`<p>Выбери ранее сохраненную цель. В открытом паспорте проверь базу и укажи ответственного перед переносом в программу.</p>${select('legacy','Цель Атласа',[['','Выбрать цель'],...legacy.map((g,i)=>[i,metricFor(g.key).title+' · '+g.target+' к '+g.deadline])])}`):''}
        ${details('Перенос программы развития',`<p>Перенеси программу из таблицы CSV или XLSX по шаблону. В колонке «Тип» укажи KPI, план, факт, проект или мероприятие. Для связей используй уникальные коды латиницей. Даты вводятся в формате ГГГГ-ММ-ДД, условие цели — «не ниже» или «не выше». План и факт относятся к KPI из той же таблицы. Для полного переноса с историей используй JSON.</p>
          <div class="toolbar">${btn('template','Шаблон программы CSV')}${btn('export','Скачать программу JSON')}${btn('roadmap','Дорожная карта CSV')}<label class="field"><span>Импорт программы CSV, XLSX или JSON</span><input type="file" name="program" accept=".csv,.xlsx,.json"></label></div>`)}`;
    }
    function feedback(error){
      notice=error.message||'Не удалось выполнить операцию.';
      const target=wrapper.querySelector('[role=status]'); if(target) {target.className='alert';target.textContent=notice;target.scrollIntoView?.({block:'nearest'});}
    }
    wrapper.addEventListener('click',e=>{
      const action=e.target.closest('button[data-do]')?.dataset.do;
      if(!action) return;
      if(action==='new'){mode='new';oldGoal=null;binding='';notice='';repaint();}
      if(action==='detail'||action==='edit'){oldGoal=null;mode=action;notice='';repaint();}
      if(action==='firstkpi')ctx.go('kpis',{afterProject:{name:params.name,source:preSource,budget:params.budget,hours:params.hours,effect:params.effect,due:params.due}});
      if(action==='viewkpi')ctx.go('kpis',{kpiId:activeP().kpiId});
      if(action==='addproject')ctx.go('projects',{kpiId:selectedK});
      if(action==='roadmap')download('UniFuture-roadmap.csv',roadmap(state.kpis,state.projects),'text/csv;charset=utf-8');
      if(action==='template')download('UniFuture-program-template.csv','\uFEFF'+programHeaders.map(csvCell).join(';')+'\r\n','text/csv;charset=utf-8');
      if(action==='export')download('UniFuture-program.json',JSON.stringify({format:'unifuture.program.1',kpis:state.kpis,projects:state.projects},null,2),'application/json');
    });
    wrapper.addEventListener('change',async e=>{
      const el=e.target;
      if(el.name==='selection'){
        if(isKpi)selectedK=el.value; else selectedP=el.value;
        notice='';mode='detail';repaint();
      } else if(el.name==='legacy'&&el.value!=='') {oldGoal=legacy[Number(el.value)];if(oldGoal){binding=oldGoal.key;mode='new';notice='Проверь паспорт цели из Атласа.';repaint();}} else if(el.name==='metricKey'){
        oldGoal=null;
        binding=el.value;
        const m=metricFor(binding),f=el.form.elements, row=m?.values.filter(r=>r.year<=ctx.year).sort((a,b)=>b.year-a.year)[0];
        f.unit.readOnly=Boolean(m);
        if(m){f.name.value=m.title;f.unit.value=m.unit;f.definition.value=m.definition||'';
          if(row){f.base.value=row.value; f.startYear.value=row.year; f.baseSource.value=row.source;
            if(+f.targetYear.value<=row.year) f.targetYear.value=row.year+1;}
        }
      } else if(el.name==='controlYear') {controlYear=Number(el.value);repaint();}
      else if(el.name==='program' && el.files?.length) {
        try {
          const file=el.files[0];assert(file.size<=5*1024*1024,'Размер файла должен быть до 5 МБ.');
          const table=/\.(xlsx|csv)$/i.test(file.name);
          const imported=table ? programFromTable((await window.UFImports.readTable(file)).rows) : JSON.parse((await file.text()).replace(/^\uFEFF/,''));
          const merged=mergeProgram(imported,state.kpis,state.projects);
          saveChanges('Импорт программы развития',merged.kpis,merged.projects);
          notice=`Импортировано показателей: ${imported.kpis.length}, записей дорожной карты: ${imported.projects.length}.`;
          mode='detail';repaint();
        } catch(error){el.value='';feedback(error);}
      } else if(el.name==='status' && el.value==='done') {el.form.elements.progress.value='100';}
    });
    wrapper.addEventListener('submit',e=>{
      e.preventDefault();
      const f=e.target,t=new FormData(f),get=n=>String(t.get(n)??'').trim();
      const n=k=>get(k)===''?null:Number(get(k)), type=f.dataset.form;
      try {
        if(type==='kpi'){
          const prev=mode==='edit'?activeK():null;
          const item={id:prev?.id||id(),name:get('name'),unit:get('unit'),owner:get('owner'),direction:get('direction'),
            metricKey:get('metricKey'),baseSource:get('baseSource'),definition:get('definition'),
            startYear:n('startYear'),targetYear:n('targetYear'),base:n('base'),target:n('target'),facts:list(prev?.facts),plans:list(prev?.plans)};
          const m=metricFor(item.metricKey); if(m) assert(m.unit===item.unit,'Единица измерения отличается от единицы ряда.');
          validateKpi(item);
          const updated=record(prev,item,get('reason')||'Создание паспорта');
          saveChanges('Сохранен паспорт KPI',prev?state.kpis.map(k=>k.id===updated.id?updated:k):[...state.kpis,updated],state.projects);
          selectedK=item.id;controlYear=Math.max(controlYear,item.startYear);
          if(params.afterProject){ctx.go('projects',{...params.afterProject,kpiId:selectedK});return;}
        } else if(type==='checkpoint'){
          const prev=activeK();const key=get('type')==='plan'?'plans':'facts', year=n('year');
          if(key==='facts') assert(year<=Number(date().slice(0,4)),'Для будущего года внеси план. Факт можно записать до текущего года включительно.');
          const point={year,value:n('value'),source:get('source')};
          const rows=[...list(prev[key]).filter(p=>p.year!==year),point].sort((a,b)=>a.year-b.year);
          const updated=record(prev,validateKpi({...prev,[key]:rows}),(key==='facts'?'Контроль факта. ':'Изменение плана. ')+point.source);
          saveChanges('Записана контрольная точка KPI',state.kpis.map(k=>k.id===updated.id?updated:k),state.projects);
          if(key==='facts')controlYear=year;
        } else if(type==='project'||type==='progress'){
          const prev=type==='progress'||mode==='edit'?activeP():null;
          const item=type==='progress'?{...prev}:{id:prev?.id||id(),name:get('name'),owner:get('owner'),kpiId:get('kpiId'),kind:get('kind'),
            parentId:get('parentId'),start:get('start'),due:get('due'),budget:n('budget'),hours:n('hours'),resources:get('resources'),effect:get('effect'),risk:get('risk')};
          Object.assign(item,{nextCheck:get('nextCheck'),status:get('status'),progress:n('progress'),spent:n('spent')});
          validateProject(item,state.kpis,state.projects);
          if(item.kind!=='project')assert(!state.projects.some(p=>p.parentId===item.id),'Сначала перенеси дочерние мероприятия в другой проект.');
          let updated=record(prev,item,get('reason')||'Включение в дорожную карту');
          // Даже проверка без изменения статуса является событием управления.
          if(type==='progress' && updated===prev) updated={...prev,history:[...list(prev.history),{time:new Date().toISOString(),reason:get('reason'),changes:{}}]};
          saveChanges('Сохранена запись дорожной карты',state.kpis,prev?state.projects.map(p=>p.id===item.id?updated:p):[...state.projects,updated]);
          selectedP=item.id;
        }
        notice='Изменения сохранены на этом устройстве.'; oldGoal=null;mode='detail';repaint();
      } catch(error){feedback(error);}
    });
    repaint();
  }
  function isValid(check,value){try{check(value);return true;}catch{return false;}}
  const api={render,assess,planAt,projectStatus,record,mergeProgram,roadmap,programFromTable,
    validateKpi:k=>isValid(validateKpi,k),
    validateProject:p=>isValid(o=>validateProject(o,[{id:o.kpiId}],o.parentId?[{id:o.parentId,kind:'project'}]:[]),p)};
  if(typeof window!=='undefined') window.UFPlanning=api;
  if(typeof module!=='undefined' && module.exports)module.exports=api;
})();
