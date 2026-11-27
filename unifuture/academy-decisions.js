/* Browser-local decisions for user-selected aggregates. */
(() => {
  'use strict';
  function el(tag,text,className){
    const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;
  }
  function field(text,control){const label=el('label',undefined,'field');label.append(el('span',text),control);return label;}
  function action(text,fn){const b=el('button',text,'btn');b.type='button';b.onclick=fn;return b;}
  const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6});
  const bridgeHeaders=['metric','year','value','unit','source','url'];
  function previewBridge(rows,ctx,imports) {
    if(!Array.isArray(rows)||!rows.length)return {entries:[],classified:[],errors:[]};
    if(rows.some(r=>r.url)) throw Error('Для личного пакета ожидается локальное основание без сетевого адреса.');
    const matrix=[bridgeHeaders,...rows.map(r=>[r.key,r.year,r.value,r.unit,r.source,''])];
    const parsed=imports.parseTable(matrix,ctx);
    return {...parsed,classified:parsed.errors.length?[]:imports.classify(parsed.entries,ctx)};
  }
  function applyBridge(entries,checked,ctx,imports) {
    if(!checked)throw Error('Для передачи значений требуется подтверждение.');
    const next=imports.nextImport(entries,'Годовые показатели из выбранного файла',true,ctx);
    if(next)ctx.replaceState(next,'Импорт наблюдений: годовые показатели из выбранного файла');
    return Boolean(next);
  }
  function appendBridge(root,candidates,ctx) {
    if(!Array.isArray(candidates)||!candidates.length) return;
    const section=el('section',undefined,'stack');root.append(section);
    section.append(el('h3','Данные для диагностики и KPI'),el('p',candidates.length
      ? 'Проверьте значения и источники. Выбранные наблюдения попадут в расчеты на этом устройстве.'
      : 'Проверенных сопоставлений со справочником UniFuture пока нет.','muted'));
    if(!candidates.length)return;
    const review=el('div'), open=action('Выбрать показатели для передачи',()=>{
      review.replaceChildren();let batch;
      try{batch=previewBridge(candidates,ctx,window.UFImports);}catch(error){review.append(el('p',error.message,'alert'));return;}
      if(batch.errors.length){review.append(el('p',batch.errors.join(' '),'alert'));return;}
      const kinds={revision:'Уточнение',addition:'Добавление',identical:'Совпадение'};
      const sel=new Set(), body=el('tbody'), table=el('table');const title=table.createTHead().insertRow();
      for(const h of ['Передать','Показатель и год','Текущее значение','Внутреннее значение','Источник','Вид изменения'])title.append(el('th',h));
      table.append(body);
      const consent=document.createElement('input');consent.type='checkbox';consent.name='authorize';
      const checks=[];
      let changed=0;
      const save=action('Применить выбранные значения',()=>{
        if(!sel.size)return;
        try{
          const written=applyBridge(batch.entries.filter(v=>sel.has(v.key+'|'+v.year)),consent.checked,ctx,window.UFImports);
          review.replaceChildren(el('p',written?'Записи сохранены. Выбери отчетный год в нужном разделе UniFuture.':'Данные уже совпадают.','positive'));
          ctx.toast(written?'Годовые показатели сохранены':'Изменения отсутствуют');
        }catch(error){status.textContent=error.message;}
      });
      const refresh=()=>{save.disabled=!sel.size||!consent.checked;};
      for(const {entry,visible,kind} of batch.classified){
        const tr=body.insertRow(),cb=document.createElement('input'),id=entry.key+'|'+entry.year;
        cb.type='checkbox';cb.disabled=kind==='identical';cb.setAttribute('aria-label',(ctx.metric(entry.key)?.title||entry.key)+' за '+entry.year);
        if(!cb.disabled){changed++;checks.push(cb);}
        cb.onchange=()=>{if(cb.checked)sel.add(id);else sel.delete(id);refresh();};tr.insertCell().append(cb);
        const unit=ctx.metric(entry.key)?.unit||'';
        for(const v of [(ctx.metric(entry.key)?.title||entry.key)+' · '+entry.year,visible?number.format(visible.value)+' '+unit:'нет данных',number.format(entry.value)+' '+unit,entry.source,kinds[kind]])tr.insertCell().textContent=v;
      }
      const scroll=el('div',undefined,'table-wrap ar-scroll');scroll.append(table);review.append(scroll);
      if(!changed){review.append(el('p','Все проверенные значения уже учтены в рабочей области.','note'));return;}
      const all=action('Выбрать все изменения',()=>{for(const cb of checks){cb.checked=true;cb.onchange();}});
      const note=el('label');note.append(consent,document.createTextNode(' Подтверждаю выбор и замену пересекающихся значений в локальных расчетах. Публичная редакция записки использует исходный открытый массив.'));
      const status=el('p',undefined,'muted');status.setAttribute('role','status');
      consent.onchange=refresh;save.classList.add('primary');refresh();review.append(all,note,save,status);
    });
    section.append(open,review);
  }
  function localDate() {
    const day=new Date();
    return [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
  }
  function validDate(s) {
    if(typeof s!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || +s.slice(0,4)<1900 || +s.slice(0,4)>2200) return false;
    const date=new Date(s+'T00:00:00Z');
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10)===s;
  }
  function supported(c) {
    return typeof c?.id==='string' && c.id.trim() && typeof c.title==='string' && c.title.trim() && !c.reported &&
      [c.a,c.b].every(r=>r && r.unit && r.scope && r.source && r.locator && Number.isFinite(r.value)) && c.a.scope===c.b.scope && c.a.unit===c.b.unit && c.a.value!==c.b.value;
  }
  async function identity(c) {
    if(!supported(c)) throw Error('Для поручения нужны две сопоставимые записи с первичными координатами.');
    const reference=r=>[r.dataset,r.metric,r.date,r.scope,r.category,r.source,r.locator];
    const bytes=new TextEncoder().encode(JSON.stringify([c.id,reference(c.a),reference(c.b)]));
    const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function citation(row) {
    return [row.label,row.date,number.format(row.value)+' '+row.unit,row.source,row.locator].filter(Boolean).join(' · ');
  }
  async function assign(ctx,c,inputs,planning,asOf=localDate()) {
    const fingerprint=await identity(c), id='case.'+fingerprint;
    const saved=ctx.state.projects.find(p=>p.id===id);
    if(saved) return {project:saved,created:false};
    const owner=typeof inputs.owner==='string'?inputs.owner.trim():'';
    if(!owner || owner.length>240 || /[\u0000-\u001f]/.test(owner)) throw Error('Укажите ответственного длиной до 240 знаков.');
    if(!validDate(asOf) || !validDate(inputs.due) || inputs.due<asOf) throw Error('Выберите действительную дату контроля, начиная с сегодняшнего дня.');
    const draft=structuredClone(ctx.state);
    let kpiId=inputs.kpiId;
    if(kpiId==='create') {
      kpiId='verification.'+fingerprint;
      if(!draft.kpis.some(k=>k.id===kpiId)) {
        const year=Number(asOf.slice(0,4));
        const kpi={id:kpiId,name:('Заключение по сверке · '+c.title).slice(0,240),owner,unit:'заключений',direction:'up',metricKey:'',
          base:0,startYear:year,baseSource:'При назначении '+asOf+' заключение по этой сверке в реестре рабочего места отсутствовало.',
          target:1,targetYear:Math.max(year+1,Number(inputs.due.slice(0,4))),definition:'Факт заносится после оформления заключения с реквизитами источника. Срок поручения указан в мероприятии.',facts:[],plans:[]};
        if(!planning.validateKpi(kpi))throw Error('Для создания паспорта нужен допустимый годовой горизонт.');
        draft.kpis.push(planning.record(null,kpi,'Паспорт контрольного показателя'));
      }
    }
    if(!draft.kpis.some(k=>k.id===kpiId))throw Error('Выберите действующий KPI.');
    const references=[citation(c.a),citation(c.b)];
    const note=(c.note || 'Оформить заключение по сверке и указать основания принятого решения.');
    const full=[note,...references].join('\n');
    const project={id,name:('Сверка · '+c.title).slice(0,240),kind:'action',kpiId,parentId:'',owner,start:asOf,due:inputs.due,nextCheck:inputs.due,
      status:'planned',progress:0,budget:null,spent:null,hours:null,resources:'',risk:'',
      effect:full.length<=1600?full:note.slice(0,1450)+'\nПолные координаты источников зафиксированы в истории создания мероприятия.',
      evidence:references};
    if(!planning.validateProject(project))throw Error('Проверьте поля мероприятия.');
    const item=planning.record(null,project,'Проверка двух записей из выбранного файла');
    draft.projects.push(item);
    ctx.replaceState(draft,'Назначена сверка · '+c.title.slice(0,240));
    return {project:item,created:true};
  }
  function appendCase(container,c,ctx) {
    if(!supported(c))return;
    const section=el('div',undefined,'stack');container.append(section);
    const open=action('Назначить мероприятие',async()=>{
      open.disabled=true;
      try {
        const id='case.'+await identity(c), item=ctx.state.projects.find(p=>p.id===id);
        if(item){showSaved(item);return;}
        const owner=el('input');owner.required=true;owner.maxLength=240;owner.name='caseOwner';owner.autocomplete='off';
        const due=el('input');due.required=true;due.type='date';due.name='caseDue';due.min=localDate();due.max='2200-12-31';
        const kpi=el('select');kpi.name='caseKpi';
        for(const k of ctx.state.kpis)kpi.add(new Option(k.name,k.id));
        kpi.add(new Option('Создать KPI «Заключение по сверке»','create'));
        const note=el('p',undefined,'muted');
        function describe() { note.hidden=kpi.value!=='create';const year=+localDate().slice(0,4);note.textContent='При сохранении будет создан KPI с целью оформить одно заключение к концу '+Math.max(year+1,+due.value.slice(0,4)||year)+' г. Дата контроля поручения указана в поле срока.'; }
        due.oninput=describe;kpi.onchange=describe;describe();
        const form=el('form',undefined,'stack'), fields=el('div',undefined,'ar-filters');
        fields.append(field('Ответственный',owner),field('Срок и дата контроля',due),field('Связанный KPI',kpi));
        const save=el('button','Поставить на контроль','btn primary');save.type='submit';
        const status=el('p',undefined,'muted');status.setAttribute('role','status');
        form.append(fields,note,save,status);section.replaceChildren(form);owner.focus();
        form.onsubmit=async ev=>{
          ev.preventDefault();save.disabled=true;
          try {const result=await assign(ctx,c,{owner:owner.value,due:due.value,kpiId:kpi.value},window.UFPlanning);showSaved(result.project);}
          catch(error){status.textContent=error.message;save.disabled=false;}
        };
      } catch(error) {section.append(el('p',error.message,'alert'));open.disabled=false;}
    });
    function showSaved(item) {
      const jump=action('Открыть мероприятие',()=>ctx.go('projects',{projectId:item.id}));
      section.replaceChildren(el('p',`${item.owner} · срок ${item.due} · ${window.UFPlanning.projectStatus(item).status}`),jump);jump.focus();
    }
    section.append(open);
  }
  const api={appendCase,appendBridge};
  if(typeof window!=='undefined')window.UFAcademyDecisions=api;
  if(typeof module!=='undefined'&&module.exports)module.exports={...api,assign,identity,previewBridge,applyBridge};
})();
