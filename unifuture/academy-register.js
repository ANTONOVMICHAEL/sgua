/* UniFuture — Academy register. Optional files are parsed only as JSON, in this tab. */
(() => {
  'use strict';
  const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
  const last=array=>array[array.length-1];
  const replace=(node,...items)=>{node.textContent='';node.append(...items);};
  const ns='http://www.w3.org/2000/svg';
  const nf=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:4});
  const collator=new Intl.Collator('ru',{numeric:true});
  const fields=['dataset','metric','label','date','period','unit','value','source','locator','scope','category','kind'];
  const selectorFields=['dataset','metric','date','scope','unit','category','kind','source','locator'];
  const tableLimit=40, byteLimit=24*1024*1024, rowLimit=40000;
  let pack=null, mode='public', generation=0, publicCache=null, publicData=null;
  const emptyFilters=()=>({dataset:'',metric:'',series:'',source:'',from:'',to:'',date:'',basis:'year',page:0});
  let filters=emptyFilters();
  function object(x){return x!==null&&typeof x==='object'&&!Array.isArray(x);}
  function plainText(v,limit=1200,allowEmpty=false){
    return typeof v==='string'&&(allowEmpty||v.trim().length>0)&&v.length<=limit&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
  }
  function validDate(value){
    if(typeof value!=='string'||!/^\d{4}(?:-\d\d(?:-\d\d)?)?$/.test(value))return false;
    const iso=value.length===4?value+'-01-01':value.length===7?value+'-01':value;
    const instant=Date.parse(iso+'T00:00:00Z');
    return Number.isFinite(instant)&&new Date(instant).toISOString().slice(0,10)===iso;
  }
  function readSelector(value){
    if(!object(value)||Object.keys(value).some(k=>!selectorFields.includes(k))||
       !['dataset','metric','date'].every(k=>own(value,k))||
       !Object.values(value).every(s=>plainText(s))||!validDate(value.date))throw Error('Некорректная ссылка карточки на наблюдение.');
    return Object.fromEntries(Object.entries(value));
  }
  function parsePack(text){
    if(typeof text!=='string'||text.length>byteLimit)throw Error('Файл превышает лимит 24 МиБ.');
    let data;
    try{data=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('Нужен файл JSON с массивом rows.');}
    if(!object(data)||!Array.isArray(data.rows)||!data.rows.length||data.rows.length>rowLimit)throw Error('Допустимо от 1 до 40 000 наблюдений в массиве rows.');
    if(data.schema!==undefined&&data.schema!=='unifuture-private-v1')throw Error('Версия схемы личного пакета не поддерживается.');
    const rows=data.rows.map((r,i)=>{
      if(!object(r)||!fields.every(k=>own(r,k)))throw Error('В строке '+(i+1)+' отсутствуют поля регистра.');
      for(const field of fields){
        const v=r[field];
        if(field==='value'?(v!==null&&(typeof v!=='number'||!Number.isFinite(v))):
           !plainText(v,field==='locator'||field==='source'?1800:512,field==='date'||field==='period'||field==='category'))
          throw Error('Строка '+(i+1)+', поле «'+field+'» содержит недопустимое значение.');
      }
      if(r.date!==''&&!validDate(r.date))throw Error('В строке '+(i+1)+' проверь календарную дату.');
      return Object.fromEntries(fields.map(k=>[k,r[k]]));
    });
    const bridge=data.bridge??[], cases=data.cases??[];
    if(!Array.isArray(bridge)||bridge.length>2500||!Array.isArray(cases)||cases.length>120)throw Error('Проверь объем массивов bridge и cases.');
    const codes=new Set(),ids=new Set();
    const mapped=bridge.map((r,i)=>{
      if(!object(r)||!plainText(r.key,160)||!Number.isInteger(r.year)||r.year<1900||r.year>2200||!Number.isFinite(r.value)||
         !plainText(r.unit,100)||!plainText(r.source,1800)||r.url||codes.has(r.key+'|'+r.year))throw Error('Недопустимое годовое сопоставление '+(i+1)+'.');
      codes.add(r.key+'|'+r.year);return {key:r.key,year:r.year,value:r.value,unit:r.unit,source:r.source,url:''};
    });
    const specs=cases.map((c,i)=>{
      if(!object(c)||!plainText(c.id,120)||ids.has(c.id)||!plainText(c.title,300)||!plainText(c.note??'',1400,true))throw Error('Проверь описание карточки '+(i+1)+'.');
      ids.add(c.id);return {id:c.id,title:c.title,note:c.note||'',left:readSelector(c.left),right:readSelector(c.right)};
    });
    return {rows,bridge:mapped,cases:specs};
  }
  function catalogRows(data){
    const rows=[];
    if(!data?.domains)return rows;
    const catalog=window.UFCore?.catalog?window.UFCore.catalog(data,[]):Object.values(data.domains).flatMap(d=>d.metrics.map(m=>({...m,domain:d.id})));
    for(const m of catalog){
      const section=data.domains[m.domain]?.title || Object.values(data.domains).find(d=>d.id===m.domain)?.title || 'Открытые показатели';
      for(const v of m.values)rows.push({dataset:section,category:section,metric:m.key,label:m.title,date:String(v.year),period:'Отчетный год',unit:m.unit,value:v.value,source:v.source,locator:v.url||'',scope:data.shortName||'Академия',kind:v.status==='observed'?'Открытый факт':'Расчет по открытому массиву'});
    }
    const update=window.UFAcademyOpenUpdate;
    if(Array.isArray(update?.records))for(const r of update.records){
      if(!Number.isFinite(r.value)||!Number.isInteger(r.year)||!r.key||!r.label||!r.unit)continue;
      rows.push({dataset:update.title||'Открытое обновление',category:update.publisher||'Открытый источник',metric:r.key,label:r.label,date:String(r.year),period:'Год публикации',unit:r.unit,value:r.value,
        source:[update.publisher||'Открытый источник',r.published].filter(Boolean).join(' · '),locator:[r.locator,r.url].filter(Boolean).join(' · '),scope:r.scope||data.shortName,kind:'Открытый факт'});
    }
    return rows;
  }
  function comparisonPeriod(r){
    if(/запас|момент|срез|на дату/i.test(r.kind))return 'Срез на дату';
    return r.period.replace(/(?:19|20)\d\d\s*\/\s*(?:\d{4}|\d{2})(?!\d)/g,'учебный год').replace(/(?:19|20)\d\d/g,'год');
  }
  function seriesKey(r){return JSON.stringify([r.category,r.scope,r.kind,r.unit,comparisonPeriod(r)]);}
  function sorted(values){return [...new Set(values)].sort(collator.compare);}
  function branches(rows){const out=new Map();for(const r of rows)if(!out.has(seriesKey(r)))out.set(seriesKey(r),r);return out;}
  function slices(rows){
    const grouped=new Map();
    for(const r of rows)if(validDate(r.date)){if(!grouped.has(r.date))grouped.set(r.date,[]);grouped.get(r.date).push(r);}
    return [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([date,records])=>({date,records,value:records.length===1&&Number.isFinite(records[0].value)?records[0].value:null}));
  }
  function compare(timeline,date,basis){
    const i=timeline.findIndex(x=>x.date===date);
    if(i<0||timeline[i].value===null)return {message:'На дату нет единственного числового значения. Уточните источник или ряд.'};
    const end=timeline[i], target=String(Number(date.slice(0,4))-1)+date.slice(4);
    const previous=basis==='year'?timeline.find(x=>x.date===target):timeline[i-1];
    if(!previous)return {message:basis==='year'?'За ту же дату предыдущего года нет среза.':'Ранее выбранной даты срезов нет.'};
    if(previous.value===null||date.length!==previous.date.length)return {message:'Исходные срезы неоднозначны или имеют разную точность датировки.'};
    return {previous,end,difference:end.value-previous.value};
  }
  const evidenceCache=new WeakMap();
  function evidence(data){
    if(data&&evidenceCache.has(data))return evidenceCache.get(data);
    const result=calculateEvidence(data);if(data)evidenceCache.set(data,result);return result;
  }
  function calculateEvidence(data){
    if(!data)return [];
    if(data.cases.length){
      const locate=s=>{const props=Object.entries(s);const hits=data.rows.filter(r=>props.every(([k,v])=>r[k]===v));return hits.length===1?hits[0]:null;};
      return data.cases.map(c=>{
        const a=locate(c.left),b=locate(c.right),compatible=a&&b&&a!==b&&a.scope===b.scope&&a.unit===b.unit&&[a,b].every(r=>Number.isFinite(r.value));
        return {id:c.id,key:c.id,title:c.title,note:c.note,a,b,unit:compatible?a.unit:'',difference:compatible?Number((b.value-a.value).toPrecision(14)):null};
      });
    }
    return data.rows.filter(r=>r.kind==='Разность источников'&&Number.isFinite(r.value)&&r.value!==0)
      .map(r=>({id:'',key:'',title:r.label,note:r.period,a:r,b:null,unit:r.unit,difference:r.value,reported:true}));
  }
  function csv(rows){
    const cell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
    return '\uFEFF'+[fields,...rows.map(r=>fields.map(k=>r[k]))].map(r=>r.map(cell).join(';')).join('\r\n');
  }
  const element=(tag,text,cls)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(cls)a.className=cls;return a;};
  const action=(title,fn)=>{const b=element('button',title,'btn');b.type='button';b.onclick=fn;return b;};
  const block=(title)=>{const section=element('section',undefined,'ar-panel');if(title)section.append(element('h3',title));return section;};
  function combo(caption,name,values,value,fn){
    const field=element('label',undefined,'ar-field');field.append(element('span',caption));
    const s=element('select');s.name=name;
    function options(query=''){
      let show=values;
      if(values.length>300){
        const needle=query.trim().toLocaleLowerCase('ru');
        show=values.filter(pair=>pair.join(' ').toLocaleLowerCase('ru').includes(needle)).slice(0,200);
        const selected=values.find(pair=>pair[0]===value);
        if(selected&&!show.includes(selected))show.unshift(selected);
      }
      replace(s);
      for(const [code,label] of show){const o=element('option',label);o.value=code;s.append(o);}
      s.value=value;
    }
    if(values.length>300){
      const search=element('input');search.type='search';search.placeholder='Поиск в списке';
      search.setAttribute('aria-label','Поиск · '+caption);search.oninput=()=>options(search.value);field.append(search);
    }
    options();s.onchange=()=>fn(s.value);field.append(s);return field;
  }
  const printable=v=>Number.isFinite(v)?nf.format(v):'Нет данных';
  const signed=v=>(v>0?'+':'')+printable(v);
  function axes(node,tag,attributes,text){
    const child=document.createElementNS(ns,tag);for(const [key,val] of Object.entries(attributes))child.setAttribute(key,String(val));
    if(text!==undefined)child.textContent=text;node.append(child);return child;
  }
  function graph(points,active,unit,select){
    const wrap=element('div',undefined,'ar-chart'), svg=document.createElementNS(ns,'svg');
    const chartTitle='История показателя, '+unit;
    svg.setAttribute('viewBox','0 0 760 194');svg.setAttribute('role','group');svg.setAttribute('aria-label',chartTitle);
    axes(svg,'title',{},chartTitle);wrap.append(svg);
    const usable=points.filter(p=>p.value!==null);if(!usable.length){replace(wrap,element('p','Для графика нет однозначных значений.'));return wrap;}
    // Work on at most 180 display intervals, keeping both extrema and the selected date, and break lines at missing observations.
    const ms=p=>Date.parse((p.date.length===4?p.date+'-01-01':p.date.length===7?p.date+'-01':p.date)+'T00:00:00Z');
    const xmin=ms(points[0]),xmax=ms(last(points)),lo=Math.min(...usable.map(p=>p.value)),hi=Math.max(...usable.map(p=>p.value));
    const scale=Math.max(1,Math.abs(hi),Math.abs(lo)),low=lo/scale,spread=hi/scale-low;
    const x=p=>88+(xmax===xmin?0.5:(ms(p)-xmin)/(xmax-xmin))*646;
    const y=v=>spread>0?148-(v/scale-low)/spread*127:85;
    const rows=lo===hi?[lo]:[lo,lo/2+hi/2,hi];
    for(const v of rows){const py=y(v);axes(svg,'line',{x1:88,x2:734,y1:py,y2:py,class:'ar-gridline'});axes(svg,'text',{x:78,y:py+4,'text-anchor':'end',class:'ar-axis'},nf.format(v));}
    axes(svg,'text',{x:88,y:181,class:'ar-axis'},points[0].date);
    if(points.length>1)axes(svg,'text',{x:734,y:181,'text-anchor':'end',class:'ar-axis'},last(points).date);
    const markers=[],paths=[];let segment=[];
    function flush(){
      if(!segment.length)return;
      const sampled=[],stride=Math.max(1,Math.ceil(segment.length/180));
      for(let j=0;j<segment.length;j+=stride){
        const group=segment.slice(j,j+stride);
        const low=group.reduce((a,b)=>a.value<b.value?a:b),high=group.reduce((a,b)=>a.value>b.value?a:b);
        sampled.push(...new Set([group[0],low,high,last(group),group.find(r=>r.date===active)].filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date))));
      }
      paths.push(sampled.map(p=>x(p)+','+y(p.value)).join(' '));
      markers.push(...sampled.filter(p=>points.length<=28||p.date===active||segment.length===1));segment=[];
    }
    for(const p of points){
      if(p.value===null){flush();continue;}
      // For annual data do not draw a line through a missing reporting year.
      if(segment.length&&p.date.length===4&&+p.date-Number(last(segment).date)>1)flush();
      segment.push(p);
    }
    flush();
    const allPaths=paths.map(line=>'M'+line.split(' ').join(' L')).join(' ');
    if(allPaths)axes(svg,'path',{d:allPaths,fill:'none',class:'ar-line'});
    const markerStep=Math.max(1,Math.ceil(markers.length/180));
    for(const p of markers.filter((p,i)=>i%markerStep===0||p.date===active)){
      const dot=axes(svg,'circle',{cx:x(p),cy:y(p.value),r:p.date===active?5.8:3.5,class:p.date===active?'ar-point selected':'ar-point',role:'button',tabindex:'0','aria-label':p.date+' · '+printable(p.value)+' '+unit});
      axes(dot,'title',{},p.date+' · '+printable(p.value)+' '+unit);dot.onclick=()=>select(p.date);dot.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(p.date);}};
    }
    return wrap;
  }
  function style(){
    if(document.getElementById('uf-academy-register-css'))return;
    const css=element('style');css.id='uf-academy-register-css';
    css.textContent=`
    .ar-wrap{--ar-line:color-mix(in srgb,currentColor 16%,transparent);--ar-accent:#76cfff;display:grid;gap:14px;min-width:0}
    .ar-panel{padding:clamp(14px,2.2vw,26px);border:1px solid var(--ar-line);border-radius:16px;background:color-mix(in srgb,#5083b5 6%,transparent);min-width:0}
    .ar-panel h2,.ar-panel h3{margin:0 0 .65rem}.ar-top,.ar-buttons,.ar-stats,.ar-flt{display:flex;gap:10px 16px;flex-wrap:wrap;align-items:end}
    .ar-top{align-items:center;justify-content:space-between}.ar-field{display:grid;gap:5px;max-width:100%;min-width:min(100%,125px);flex:1}
    .ar-field>span,.ar-muted,.ar-axis{color:inherit;opacity:.72;font-size:.81rem}.ar-field select,.ar-field input{width:100%;min-width:0}
    .ar-flt{margin:14px 0}.ar-stats{gap:18px 45px;margin:12px 0}.ar-stat{display:grid;gap:2px}.ar-stat strong{font-variant-numeric:tabular-nums;font-size:clamp(1.2rem,2.3vw,2rem);line-height:1.15}
    .ar-chart{max-width:1100px;margin:8px 0;overflow:hidden}.ar-chart svg{width:100%;height:auto;max-height:270px;display:block}
    .ar-axis{fill:currentColor;font:12px system-ui}.ar-gridline{stroke:currentColor;opacity:.16;stroke-dasharray:3 5}
    .ar-line{stroke:var(--ar-accent);stroke-width:2.6;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
    .ar-point{fill:#385c86;stroke:var(--ar-accent);stroke-width:1.7;cursor:pointer;transition:stroke-width .15s,fill .15s}
    .ar-point.selected,.ar-point:hover,.ar-point:focus{fill:var(--ar-accent);stroke-width:3}
    .ar-scroller{overflow:auto;max-height:520px}.ar-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
    .ar-table td,.ar-table th{text-align:left;padding:8px 10px;border-bottom:1px solid var(--ar-line);vertical-align:top;overflow-wrap:anywhere}
    .ar-table th{font-weight:600}.ar-wrap details>summary{cursor:pointer;font-weight:650}.ar-case{border-top:1px solid var(--ar-line);padding:12px 0 4px;margin-top:8px}
    .ar-case p{margin:6px 0}.ar-msg{margin:8px 0}.ar-file{display:inline-flex;align-items:center;gap:8px;max-width:100%;cursor:pointer}.ar-file input{max-width:100%}
    .ar-buttons .btn[aria-pressed=true]{border-color:var(--ar-accent)}.ar-scope{overflow-wrap:anywhere}.ar-rowbutton{color:inherit;font:inherit;text-align:start;padding:0;border:0;background:none;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
    @media(max-width:600px){.ar-panel{border-radius:12px;padding:12px}.ar-flt{gap:8px}.ar-field{min-width:min(100%,145px)}.ar-chart{overflow-x:auto}.ar-chart svg{min-width:420px}.ar-table td,.ar-table th{padding:7px}.ar-stats{gap:12px}}
    @media(prefers-reduced-motion:reduce){.ar-point{transition:none}}
    `;
    document.head.append(css);
  }
  function table(head,body){
    const wrapper=element('div',undefined,'ar-scroller'),t=element('table',undefined,'ar-table');
    const h=t.createTHead().insertRow();for(const title of head){const th=element('th',title);th.scope='col';h.append(th);}
    const b=t.createTBody();for(const cells of body){const row=b.insertRow();for(const cell of cells){const td=row.insertCell();if(typeof cell==='string')td.textContent=cell;else td.append(cell);}}
    wrapper.append(t);return wrapper;
  }
  function download(rows){
    const url=URL.createObjectURL(new Blob([csv(rows)],{type:'text/csv;charset=utf-8'})),a=element('a');
    a.href=url;a.download='UniFuture-register.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function stat(title,value){const s=element('div',undefined,'ar-stat');s.append(element('span',title,'ar-muted'),element('strong',value));return s;}
  function reference(r){return [r.source,r.locator].filter(Boolean).join(' · ');}
  function casePanel(data,ctx){
    const cards=evidence(data);
    if(!cards.length)return null;
    const panel=element('details',undefined,'ar-panel');panel.append(element('summary','Сверка источников · '+nf.format(cards.length)));
    const paint=()=>{
      if(!panel.open||panel.children.length>1)return;
      for(const c of cards){
        const detail=element('details',undefined,'ar-case'),total=c.difference===null?'требуется проверка':signed(c.difference)+' '+c.unit;
        detail.append(element('summary',c.title+' · '+total));
        if(c.note)detail.append(element('p',c.note));
        if(c.reported){
          detail.append(element('p','Разность приведена в личном пакете.'),element('p',reference(c.a),'ar-muted'));
        }else{
          for(const [label,r] of [['Первая запись',c.a],['Вторая запись',c.b]])detail.append(element('p',r?label+' · '+r.date+' · '+printable(r.value)+' '+r.unit+' · '+r.scope+' · '+reference(r):label+' · нет однозначной ссылки.'));
          detail.append(element('p',c.difference===null?'Проверьте периметр, единицы и координаты обеих записей.':'Разность равна второй записи за вычетом первой.','ar-muted'));
        }
        if(!c.reported&&c.a&&c.b&&c.difference!==null){
          let mounted=false;
          detail.ontoggle=()=>{
            if(detail.open&&!mounted&&window.UFAcademyDecisions?.appendCase){
              mounted=true;window.UFAcademyDecisions.appendCase(detail,c,ctx);
            }
          };
        }
        panel.append(detail);
      }
    };
    panel.ontoggle=paint;return panel;
  }
  function bridgePanel(data,publicRows,ctx){
    if(!data.bridge.length)return null;
    const labels=new Map(publicRows.map(r=>[r.metric,r.label]));
    const panel=element('details',undefined,'ar-panel');panel.append(element('summary','Годовые сопоставления личного пакета · '+nf.format(data.bridge.length)));
    panel.ontoggle=()=>{
      if(!panel.open||panel.children.length>1)return;
      panel.append(element('p','Значения и координаты из выбранного файла.','ar-muted'),
        table(['Показатель','Год','Значение','Основание'],data.bridge.map(r=>[labels.get(r.key)||r.key,String(r.year),printable(r.value)+' '+r.unit,r.source])));
      window.UFAcademyDecisions?.appendBridge?.(panel,data.bridge,ctx);
    };return panel;
  }
  function directory(rows,selectEntry){
    const panel=element('details',undefined,'ar-panel'),ids=new Map();
    for(const r of rows){
      const id=JSON.stringify([r.dataset,r.metric]);
      if(!ids.has(id))ids.set(id,{r,dates:new Set(),scopes:new Set()});const item=ids.get(id);if(r.date)item.dates.add(r.date);item.scopes.add(r.scope);
    }
    const items=[...ids.values()].sort((a,b)=>collator.compare(a.r.label,b.r.label));
    panel.append(element('summary','Справочник показателей · '+nf.format(items.length)));
    const onOpen=()=>{
      if(!panel.open||panel.children.length>1)return;
      const field=element('label',undefined,'ar-field');
      field.append(element('span','Найти показатель'));const search=element('input');search.type='search';field.append(search);
      const content=element('div'),tools=element('div',undefined,'ar-buttons');panel.append(field,content,tools);
      let offset=0;
      function list(){
        const needle=search.value.trim().toLocaleLowerCase('ru'),hits=items.filter(({r})=>[r.label,r.dataset,r.metric].join(' ').toLocaleLowerCase('ru').includes(needle));
        const rows=hits.slice(offset,offset+tableLimit).map(({r,dates,scopes})=>{
          const link=action(r.label,()=>selectEntry(r));link.className='ar-rowbutton';
          const range=sorted(dates);return [link,r.dataset,r.unit,range.length?range[0]+' — '+last(range):'Нет даты',String(scopes.size)];
        });
        replace(content,table(['Показатель','Набор','Единица','Даты','Периметры'],rows));
        const previous=action('Назад',()=>{offset-=tableLimit;list();}),next=action('Далее',()=>{offset+=tableLimit;list();});previous.disabled=offset===0;next.disabled=offset+tableLimit>=hits.length;
        replace(tools,previous,next,element('span',hits.length?String(offset+1)+'–'+Math.min(offset+tableLimit,hits.length)+' из '+hits.length:'Совпадений нет','ar-muted'));
      }
      search.oninput=()=>{offset=0;list();};list();
    };
    panel.ontoggle=onOpen;return panel;
  }
  function render(root,ctx){
    generation++;
    const data=ctx?.data||window.UF_DATA;
    if(publicData!==data||!publicCache){publicCache=catalogRows(data);publicData=data;}
    style();
    let message='',personalViews=null;
    function update(key,value){
      filters[key]=value;filters.page=0;
      if(key==='dataset'){filters.metric='';filters.series='';filters.source='';filters.from='';filters.to='';filters.date='';}
      if(key==='metric'){filters.series='';filters.source='';filters.date='';}
      if(key==='series'){filters.source='';filters.date='';}
      paint(key);
    }
    const changeMode=target=>{if(mode===target)return;mode=target;filters=emptyFilters();paint();};
    function paint(focus){
      const panel=element('div',undefined,'ar-wrap');
      const top=block(),head=element('div',undefined,'ar-top'),tabs=element('div',undefined,'ar-buttons');
      const openTab=action('Открытые данные',()=>changeMode('public'));openTab.setAttribute('aria-pressed',String(mode==='public'));tabs.append(openTab);
      if(pack){const userTab=action('Личный пакет',()=>changeMode('personal'));userTab.setAttribute('aria-pressed',String(mode==='personal'));tabs.append(userTab);}
      head.append(tabs);
      const fileEntry=element('label',undefined,'ar-file');fileEntry.append(element('span',pack?'Заменить личный пакет':'Подключить личный пакет'));
      const upload=element('input');upload.type='file';upload.name='personalFile';upload.accept='.json,application/json';fileEntry.append(upload);head.append(fileEntry);top.append(head);
      if(pack){
        const detach=action('Отключить пакет',()=>{generation++;pack=null;personalViews=null;mode='public';filters=emptyFilters();message='Личный пакет отключен.';paint();});
        head.append(detach);
      }
      top.append(element('p','Личный JSON обрабатывается в памяти этой вкладки. Файл не отправляется на сервер. После перезагрузки его нужно выбрать заново. Годовые показатели и мероприятия можно отдельно сохранить в рабочем месте после подтверждения.','ar-muted'));
      if(message){const status=element('p',message,'ar-msg');status.setAttribute('role','status');top.append(status);}
      upload.onchange=async()=>{
        const file=upload.files?.[0];if(!file)return;
        const token=++generation;
        try{
          if(file.size>byteLimit)throw Error('Размер файла превышает 24 МиБ.');
          if(!/\.json$/i.test(file.name))throw Error('Выберите файл с расширением .json.');
          const candidate=parsePack(await file.text());
          if(token!==generation||!root.isConnected)return;
          pack=candidate;personalViews=null;mode='personal';filters=emptyFilters();message='Личный пакет открыт.';
        }catch(error){if(token!==generation||!root.isConnected)return;message='Файл не подключен. '+error.message;}
        paint();
      };
      panel.append(top);
      if(mode==='personal'&&pack){
        if(!personalViews||personalViews.owner!==pack){
          personalViews={owner:pack,orbit:window.UFStockOrbit?.panel?.(pack.rows),
            seasonal:window.UFAcademySeasonal?.panel?.(pack.rows),cards:casePanel(pack,ctx),bridge:bridgePanel(pack,publicCache,ctx)};
        }
        if(personalViews.orbit)panel.append(personalViews.orbit);
        if(personalViews.seasonal)panel.append(personalViews.seasonal);
      }
      const rows=mode==='personal'&&pack?pack.rows:publicCache;
      if(!rows.length){panel.append(element('p','Для выбранного источника нет наблюдений.'));replace(root,panel);return;}
      const datasets=sorted(rows.map(r=>r.dataset));
      if(!datasets.includes(filters.dataset))filters.dataset=mode==='public'&&rows.some(r=>r.metric==='student_stock')?rows.find(r=>r.metric==='student_stock').dataset:datasets[0];
      const family=rows.filter(r=>r.dataset===filters.dataset),metrics=new Map();
      for(const r of family)if(!metrics.has(r.metric))metrics.set(r.metric,r.label);
      const metricOptions=[...metrics].sort((a,b)=>collator.compare(a[1],b[1]));
      if(!metrics.has(filters.metric))filters.metric=mode==='public'&&metrics.has('student_stock')?'student_stock':metricOptions[0][0];
      const observations=family.filter(r=>r.metric===filters.metric),series=branches(observations);
      if(!series.has(filters.series)){
        const counts=new Map();
        for(const row of observations){const key=seriesKey(row);counts.set(key,(counts.get(key)||0)+1);}
        filters.series=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
      }
      const selected=series.get(filters.series),current=observations.filter(r=>seriesKey(r)===filters.series);
      const sources=sorted(current.map(r=>r.source));
      if(!sources.includes(filters.source))filters.source='';
      const scoped=filters.source?current.filter(r=>r.source===filters.source):current;
      const years=sorted(scoped.map(r=>r.date.slice(0,4)).filter(Boolean));
      if(!years.includes(filters.from))filters.from='';
      if(!years.includes(filters.to))filters.to='';
      const subset=scoped.filter(r=>(!filters.from||r.date&&r.date.slice(0,4)>=filters.from)&&(!filters.to||r.date&&r.date.slice(0,4)<=filters.to));
      const timeline=slices(subset);
      if(!timeline.some(p=>p.date===filters.date))filters.date=last(timeline)?.date||'';
      const chart=block(),line=element('div',undefined,'ar-top');line.append(element('h2',selected.label),element('span',mode==='personal'?'Личный пакет':'Открытый массив','ar-muted'));chart.append(line);
      const mainFilters=element('div',undefined,'ar-flt');
      mainFilters.append(combo('Набор','dataset',datasets.map(v=>[v,v]),filters.dataset,v=>update('dataset',v)),
        combo('Показатель','metric',metricOptions,filters.metric,v=>update('metric',v)));
      chart.append(mainFilters);
      const seriesOptions=[...series].map(([key,r])=>[key,[r.scope,r.category,r.kind,r.unit,comparisonPeriod(r)].filter(Boolean).join(' · ')]);
      if(seriesOptions.length>1)chart.append(combo('Сопоставимый ряд','series',seriesOptions,filters.series,v=>update('series',v)));
      chart.append(element('p',[selected.scope,selected.kind,selected.unit,comparisonPeriod(selected)].filter(Boolean).join(' · '),'ar-muted ar-scope'));
      if(/as_reported/.test(selected.metric))chart.append(element('p','Состав уровней и филиалов мог измениться между ведомостями.','ar-muted'));
      const timeControls=element('div',undefined,'ar-flt');timeControls.append(
        combo('С года','from',[['','С начала ряда'],...years.map(y=>[y,y])],filters.from,v=>update('from',v)),
        combo('По год','to',[['','До конца ряда'],...years.map(y=>[y,y])],filters.to,v=>update('to',v)),
        combo('Дата среза','date',timeline.length?timeline.map(p=>[p.date,p.date]):[['','Нет даты']],filters.date,v=>update('date',v)),
        combo('Сравнение','basis',[['year','Та же дата год назад'],['previous','Предыдущий срез']],filters.basis,v=>update('basis',v)));
      chart.append(timeControls);
      const stats=element('div',undefined,'ar-stats'),now=timeline.find(p=>p.date===filters.date),change=compare(timeline,filters.date,filters.basis);
      stats.append(stat(filters.date||'Выбранный срез',printable(now?.value)+(now?.value!=null?' '+selected.unit:'')));
      if(change.end){
        const diff=selected.unit==='%'?'п. п.':selected.unit;
        stats.append(stat('Изменение с '+change.previous.date,signed(change.difference)+' '+diff));
      }
      chart.append(stats);
      if(timeline.length)chart.append(graph(timeline,filters.date,selected.unit,v=>update('date',v)));
      if(!timeline.length)chart.append(element('p','Для заданных границ периода срезов нет.','ar-muted'));
      else if(change.message)chart.append(element('p',change.message,'ar-muted'));
      if(now?.records.length===1)chart.append(element('p',reference(now.records[0]),'ar-muted ar-scope'));
      panel.append(chart);
      const list=block('Наблюдения ряда'),controls=element('div',undefined,'ar-flt');
      controls.append(combo('Источник','source',[['','Все источники'],...sources.map(v=>[v,v])],filters.source,v=>update('source',v)));
      const exportButton=action('Скачать срез CSV',()=>download(subset));exportButton.disabled=!subset.length;controls.append(exportButton);list.append(controls);
      const ordered=[...subset].sort((a,b)=>b.date.localeCompare(a.date)||collator.compare(a.source,b.source)||collator.compare(a.locator,b.locator));
      const offset=filters.page*tableLimit;
      list.append(table(['Дата','Значение','Период','Источник и координаты'],ordered.slice(offset,offset+tableLimit).map(r=>[r.date||'Без даты',printable(r.value)+' '+r.unit,r.period,reference(r)])));
      if(ordered.length>tableLimit){
        const pager=element('div',undefined,'ar-buttons');const prev=action('Предыдущие',()=>{filters.page--;paint();}),next=action('Следующие',()=>{filters.page++;paint();});
        prev.disabled=!filters.page;next.disabled=offset+tableLimit>=ordered.length;pager.append(prev,next,element('span',(offset+1)+'–'+Math.min(ordered.length,offset+tableLimit)+' из '+ordered.length,'ar-muted'));list.append(pager);
      }
      panel.append(list,directory(rows,r=>{filters={...emptyFilters(),dataset:r.dataset,metric:r.metric};paint('metric');}));
      if(mode==='personal'&&personalViews){const {cards,bridge}=personalViews;if(cards)panel.append(cards);if(bridge)panel.append(bridge);}
      replace(root,panel);
      if(focus)root.querySelector('[name="'+focus+'"]')?.focus({preventScroll:true});
    }
    paint();
  }
  const api=Object.freeze({render});
  if(typeof window!=='undefined')window.UFAcademyOnline=api;
  if(typeof module!=='undefined'&&module.exports)module.exports={render,parsePack,catalogRows,compare,slices,seriesKey,evidence,csv};
})();
