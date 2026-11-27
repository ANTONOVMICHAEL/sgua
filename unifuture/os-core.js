/* Local transaction boundary for one Academy workspace. Pure catalog assembly is shared by all modules. */
(() => {
  'use strict';
  const KEY = 'unifuture.os.workspace.v1';
  const collections = ['kpis','projects','scenarios','observations','imports','journal'];
  const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function fmt(value, decimals=2) {
    return Number.isFinite(value) ? value.toLocaleString('ru-RU',{maximumFractionDigits:decimals}) : 'нет данных';
  }
  function blank(){return {schema:1,settings:{year:2024},kpis:[],projects:[],scenarios:[],observations:[],imports:[],journal:[]};}
  function catalog(data,observations){
    const map=new Map();
    for(const d of Object.values(data.domains)) for(const m of d.metrics) map.set(m.key,{...m,domain:d.id,values:[...m.values]});
    for(const b of data.comparisons){
      if(!map.has(b.key)) map.set(b.key,{key:b.key,title:b.title,unit:b.unit,definition:b.definition,domain:b.domain,values:[]});
      const m=map.get(b.key);
      if(!m.values.some(v=>v.year===b.year)) m.values.push({year:b.year,value:b.value,source:b.source,url:b.url,status:'calculated'});
    }
    for(const o of observations){
      const m=map.get(o.key); if(!m)continue;
      m.values=m.values.filter(v=>v.year!==o.year);
      m.values.push({year:o.year,value:o.value,source:o.source,url:o.url||'',status:'user'});
    }
    for(const m of map.values())m.values.sort((a,b)=>a.year-b.year);
    return [...map.values()];
  }
  function create(data,storage){
    let state,raw,health='';
    const base=catalog(data,[]);
    const checkCtx={data,metric:k=>base.find(m=>m.key===k),metrics:()=>base};
    function validateState(s){
      if(!plain(s)||s.schema!==1||!plain(s.settings)||!Number.isInteger(s.settings.year)||s.settings.year<1900||s.settings.year>2200)throw Error('Неизвестная версия или неверный отчетный год.');
      if(Object.keys(s.settings).some(k=>!['year','opportunityReviews','externalCalls'].includes(k)))throw Error('Неизвестный параметр рабочего места.');
      if(s.settings.externalCalls!==undefined&&!window.UFCalls?.validateRegistry(s.settings.externalCalls))throw Error('Поврежден реестр внешних возможностей.');
      if(s.settings.opportunityReviews!==undefined){
        const reviews=s.settings.opportunityReviews;
        if(!plain(reviews)||Object.keys(reviews).length>10000)throw Error('Поврежден реестр экспертиз.');
        for(const [key,r] of Object.entries(reviews)){
          if(!/^ssla[|][0-9]{4}[|][a-zA-Z0-9_:-]{1,120}$/.test(key)||!plain(r)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>4000||['cost','effect','months','priority'].some(f=>r[f]!==null&&!Number.isFinite(r[f])))throw Error('Некорректная экспертиза возможности.');
        }
      }
      for(const field of Object.keys(s))if(!['schema','settings',...collections].includes(field))throw Error('Неизвестное поле рабочей области: '+field);
      for(const field of collections)if(!Array.isArray(s[field])||s[field].length>50000)throw Error('Неверный список: '+field);
      const validators={kpis:window.UFPlanning?.validateKpi,projects:window.UFPlanning?.validateProject,scenarios:window.UFFinance?.validateScenario,observations:o=>window.UFImports?.validateObservation(o,checkCtx),imports:window.UFImports?.validateImport,
        journal:j=>plain(j)&&typeof j.at==='string'&&Number.isFinite(Date.parse(j.at))&&typeof j.label==='string'&&j.label.length<=500};
      for(const field of collections){
        const ids=new Set();
        for(const row of s[field]){
          if(!validators[field]?.(row))throw Error('Некорректная запись: '+field);
          if(field==='journal')continue;
          const id=field==='observations'?row.key+'/'+row.year:row.id;
          if(id!==undefined&&ids.has(id))throw Error('Повтор записи: '+field);
          ids.add(id);
        }
      }
      const kpis=new Set(s.kpis.map(k=>k.id));
      for(const p of s.projects){
        if(!kpis.has(p.kpiId))throw Error('Мероприятие ссылается на отсутствующий KPI.');
        if(p.parentId&&(p.parentId===p.id||p.kind==='project'||!s.projects.some(parent=>parent.kind==='project'&&parent.id===p.parentId)))throw Error('Отсутствует родительский проект мероприятия.');
      }
      return s;
    }
    try{raw=storage.getItem(KEY);state=raw?validateState(JSON.parse(raw)):blank();}
    catch(e){health='Сохраненная рабочая область недоступна. '+e.message;state=blank();}
    let committed=structuredClone(state);
    function rollback(){for(const k of Object.keys(state)) delete state[k];Object.assign(state,structuredClone(committed));}
    function transact(next,label,recovery=false){
      try{
        if(health&&!recovery)throw Error(health);
        if(storage.getItem(KEY)!==raw)throw Error('Рабочая область изменена в другой вкладке. Обнови страницу перед сохранением.');
        const proposal=structuredClone(next);
        proposal.journal.push({at:new Date().toISOString(),label:String(label).slice(0,500)});
        validateState(proposal);
        const serialized=JSON.stringify(proposal);storage.setItem(KEY,serialized);raw=serialized;committed=proposal;health='';rollback();
      }catch(error){rollback();throw error;}
    }
    return {get state(){return state;},get health(){return health;},save:label=>transact(state,label),replaceState:(next,label)=>transact(validateState(next),label,label==='Восстановлена резервная копия'),validateState,
      metrics:()=>catalog(data,state.observations),metric:key=>catalog(data,state.observations).find(m=>m.key===key)};
  }
  function download(name,content,type='text/plain;charset=utf-8'){
    const url=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type})),a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  window.UFCore={create,catalog,blank,esc,fmt,download,KEY};
})();
