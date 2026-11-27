/* Academy stock chart. The ring only partitions a reported network aggregate when its two constituents reconcile. */
(() => {
  'use strict';
  const scopes={network:'Академия с филиалами',head:'Головная Академия',branches:'Филиалы'};
  const names={network:'Вся сеть',head:'Головная Академия',branches:'Филиалы'};
  const fmt=new Intl.NumberFormat('ru-RU'),pct=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
  const entries=Object.entries(scopes),ns='http://www.w3.org/2000/svg';
  function collect(rows){
    const periods=new Map();
    for(const r of rows||[]){
      if(r.dataset!=='Контингент по ведомостям'||r.metric!=='as_reported_all_all'||!/^\d{4}-10-01$/.test(r.date)||r.unit!=='чел.')continue;
      const scope=entries.find(([,value])=>r.scope===value)?.[0];
      if(!scope||typeof r.value!=='number'||!Number.isSafeInteger(r.value)||r.value<0)continue;
      const year=Number(r.date.slice(0,4)),edition=/· вариант ВПО-1/i.test(r.category)?'vpo':'main';
      if(!periods.has(year))periods.set(year,new Map());
      const editions=periods.get(year);
      if(!editions.has(edition))editions.set(edition,{});
      const group=editions.get(edition);
      if(!group[scope])group[scope]=[];
      group[scope].push(r);
    }
    return periods;
  }
  function single(group,key){
    const a=group?.[key];return a?.length===1?a[0]:null;
  }
  function measure(periods,year,edition,scope){
    const group=periods.get(year)?.get(edition);
    const prevEditions=periods.get(year-1), prevEdition=prevEditions?.has(edition)?edition:'main';
    const current=single(group,scope),previous=single(prevEditions?.get(prevEdition),scope);
    const h=single(group,'head'),b=single(group,'branches'),n=single(group,'network');
    const parts=[n,h,b].every(Boolean),difference=parts?n.value-h.value-b.value:null;
    const flagged=[n,h,b].filter(Boolean).some(r=>/невязк/i.test(r.category||''));
    const valid=difference===0 && n.value>0 && !flagged;
    return {current,previous,prevEdition,h,b,n,difference,flagged,head:valid?h.value/n.value:null,
      branches:valid?b.value/n.value:null,delta:current&&previous?current.value-previous.value:null,
      percent:current&&previous&&previous.value>0?(current.value/previous.value-1)*100:null,ambiguous:group?.[scope]?.length>1};
  }
  function el(tag,cls,content){const x=document.createElement(tag);if(cls)x.className=cls;if(content!==undefined)x.textContent=content;return x;}
  function svg(tag,attrs){const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x;}
  function replace(parent,...nodes){while(parent.firstChild)parent.removeChild(parent.firstChild);parent.append(...nodes);}
  function ring(container,model,scope){
    const diagram=svg('svg',{viewBox:'0 0 266 188',role:'presentation','aria-hidden':'true'});
    const frame=svg('g',{class:'uso-rig'});diagram.append(frame);
    frame.append(svg('ellipse',{cx:133,cy:94,rx:118,ry:45,transform:'rotate(-23 133 94)',class:'uso-axis'}));
    frame.append(svg('ellipse',{cx:133,cy:94,rx:111,ry:40,transform:'rotate(26 133 94)',class:'uso-grid'}));
    for(let i=0;i<48;i++){
      const a=i/48*2*Math.PI-Math.PI/2,outer=i%4?77:80,inner=74;
      frame.append(svg('line',{x1:133+Math.cos(a)*inner,y1:94+Math.sin(a)*inner,x2:133+Math.cos(a)*outer,y2:94+Math.sin(a)*outer, class:i%4?'uso-tick':'uso-strong'}));
    }
    const circle=(r,cls)=>svg('circle',{cx:133,cy:94,r,class:cls});
    frame.append(circle(57,'uso-grid'),circle(37,'uso-core'),circle(65,'uso-base'));
    if(model.head!==null){
      const frac=model.head;
      for(const [which,len,offset] of [['head',frac,0],['branches',1-frac,frac]]){
        if(len<=0)continue;
        const arc=svg('circle',{cx:133,cy:94,r:65,pathLength:100,fill:'none','stroke-dasharray':(len*100)+' '+((1-len)*100),'stroke-dashoffset':-offset*100,transform:'rotate(-90 133 94)',class:'uso-arc uso-'+which+(scope!=='network'&&scope!==which?' uso-dim':'')});
        frame.append(arc);
      }
    }
    const number=svg('text',{x:133,y:96,'text-anchor':'middle',class:'uso-pct'});
    const value=model.head===null?null:scope==='branches'?model.branches:model.head;
    number.textContent=value===null?'—':pct.format(value*100)+'%';
    const label=svg('text',{x:133,y:110,'text-anchor':'middle',class:'uso-lab'});
    label.textContent=value===null?'нет доли':scope==='branches'?'филиалы':'головная';
    frame.append(number,label);replace(container,diagram);
  }
  function panel(rows){
    const periods=collect(rows),years=[...periods.keys()].sort((a,b)=>b-a);
    if(!years.length||typeof document==='undefined')return null;
    let year=years[0],scope='network',edition=periods.get(year).has('main')?'main':'vpo';
    const box=el('section','uf-stock-orbit');box.setAttribute('aria-label','Контингент Академии');
    const top=el('div','uso-top'),title=el('h2','uso-title','Контингент Академии'), selectors=el('div','uso-selects');
    function select(caption){const l=el('label','uso-pick'),s=el('select');l.append(el('span','',caption),s);selectors.append(l);return s;}
    const yearSelect=select('Срез на 1 октября'),editionSelect=select('Редакция');
    for(const y of years)yearSelect.append(new Option(y,y));top.append(title,selectors);
    const body=el('div','uso-body'),readout=el('div','uso-readout'),seg=el('div','uso-scopes'),buttons=[];
    seg.setAttribute('role','group');seg.setAttribute('aria-label','Охват контингента');
    for(const [key] of entries){const button=el('button','uso-segment',names[key]);button.type='button';button.onclick=()=>{scope=key;paint();};buttons.push(button);seg.append(button);}
    const number=el('strong','uso-number'),line=el('div','uso-kpi'),change=el('div','uso-change'),viz=el('div','uso-viz'),graphic=el('div','uso-graphic'),legend=el('div','uso-legend');
    line.append(number,el('small','uso-unit','чел.'));readout.append(seg,line,change);viz.append(graphic,legend);body.append(readout,viz);
    const source=el('div','uso-source'),feedback=el('span','uso-screenreader');feedback.setAttribute('aria-live','polite');
    box.append(top,body,source,feedback);
    const signed=v=>(v>0?'+':v<0?'−':'')+fmt.format(Math.abs(v));
    function paint(){
      const editions=periods.get(year);if(!editions.has(edition))edition=editions.has('main')?'main':'vpo';
      replace(editionSelect,...[...editions.keys()].sort().map(key=>new Option(key==='vpo'?'Вариант ВПО-1':'Основная ведомость',key,false,key===edition)));
      editionSelect.parentElement.hidden=editions.size<2;
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(entries[i][0]===scope)));
      const m=measure(periods,year,edition,scope);
      number.textContent=m.current?fmt.format(m.current.value):'—';
      change.textContent=m.delta===null?(m.ambiguous?'Несколько значений одной редакции.':m.current?'Сопоставимого значения за прошлый год нет.':'Для выбранного охвата нет значения.'):
        signed(m.delta)+' чел. к 1 октября '+(year-1)+(m.percent===null?' · нулевая база': ' · '+(m.percent>0?'+':m.percent<0?'−':'')+pct.format(Math.abs(m.percent))+'%');
      if(edition!=='main' && m.previous && m.prevEdition!==edition)change.textContent+=' · база: основная ведомость';
      if(m.delta!==null && /невязк/i.test(m.previous?.category||''))change.textContent+=' · в базе сравнения есть невязка';
      ring(graphic,m,scope);replace(legend);
      if(m.head===null)legend.textContent=m.difference!==null&&m.difference!==0?'Невязка сети с суммой частей: '+signed(m.difference)+' чел.':m.flagged?'В составляющих ведомости отмечена невязка. Доли не рассчитаны.':m.n?.value===0?'Численность сети равна нулю.':'Для долей нужны сеть и оба подразделения.';
      else for(const [key,ratio] of [['head',m.head],['branches',m.branches]]){
        const item=el('span','uso-key uso-key-'+key);item.append(el('i',''),document.createTextNode((key==='head'?'Головная':'Филиалы')+' '+pct.format(ratio*100)+'%'));legend.append(item);
      }
      source.textContent=m.current?m.current.source+' · '+m.current.locator+(String(m.current.category).includes('невязка')?' · в ведомости отмечена невязка':''):'Источник выбранного значения отсутствует.';
      feedback.textContent=names[scope]+', 1 октября '+year+': '+number.textContent+' человек. '+change.textContent;
    }
    yearSelect.onchange=()=>{year=Number(yearSelect.value);paint();};
    editionSelect.onchange=()=>{edition=editionSelect.value;paint();};
    paint();return box;
  }
  const api={panel,measure,collect};if(typeof window!=='undefined')window.UFStockOrbit=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();

(() => {
  'use strict';
  const number = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
  function el(tag,text,className){
    const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;
  }
  function field(text,control){const label=el('label',undefined,'field');label.append(el('span',text),control);return label;}
  function stockLedger(rows) {
    const ledger=new Map();
    for(const row of rows){
      if(row.dataset!=='Контингент по ведомостям'||row.metric!=='higher_all_all'||row.scope!=='Головная Академия'||row.unit!=='чел.'||row.kind!=='Моментное наблюдение')continue;
      if(row.date<'2020'||!/^\d{4}-(01|04|10)-01$/.test(row.date)||!Number.isSafeInteger(row.value)||row.value<0)continue;
      // Only editions explicitly classified by the source extraction are eligible.
      let edition;
      if(row.category==='Контингент'||row.category==='Контингент · основная ведомость; есть вариант ВПО-1')edition='ordinary';
      else if(row.category==='Контингент · вариант ВПО-1')edition='vpo';else continue;
      if(!ledger.has(row.date))ledger.set(row.date,{ordinary:[],vpo:[]});
      ledger.get(row.date)[edition].push(row);
    }
    return ledger;
  }
  function advance(date){
    const y=Number(date.slice(0,4)),m=date.slice(5,7);
    return m==='01'?y+'-04-01':m==='04'?y+'-10-01':(y+1)+'-01-01';
  }
  function recurringDate(date,offset){return (Number(date.slice(0,4))-offset)+date.slice(4);}
  function oneRecord(ledger,day,edition='ordinary'){
    const rows=ledger.get(day)?.[edition]||[];return rows.length===1?rows[0]:null;
  }
  function forecastStock(ledger,origin,edition='ordinary') {
    const start=oneRecord(ledger,origin,edition);
    if(!start)return {reason:'Начальный срез отсутствует или представлен несколькими версиями. Уточни первичный источник.'};
    const target=advance(origin),pairs=[];
    for(let offset=1;Number(origin.slice(0,4))-offset>=2020&&pairs.length<3;offset++){
      const left=recurringDate(origin,offset),right=recurringDate(target,offset);
      if(right>origin)continue;
      const before=oneRecord(ledger,left),after=oneRecord(ledger,right);
      if(before&&after)pairs.push({before,after,change:after.value-before.value});
    }
    if(pairs.length!==3)return {reason:'Требуются три завершенных одноименных перехода с однозначными обычными ведомостями. Доступно пар: '+pairs.length+'.'};
    const changes=pairs.map(p=>p.change).sort((a,b)=>a-b),median=changes[1],prediction=start.value+median;
    if(prediction<0)return {reason:'При этих данных расчет дал отрицательную численность. Требуется отдельная модель.'};
    return {start,target,pairs,median,prediction,last:start.value,yearAgo:oneRecord(ledger,recurringDate(target,1))?.value};
  }
  function validationStock(ledger){
    const models={prediction:[],yearAgo:[],last:[]};
    for(const year of [2025,2026]){
      for(const origin of [(year-1)+'-10-01',year+'-01-01',year+'-04-01']){
        const r=forecastStock(ledger,origin),actual=oneRecord(ledger,advance(origin));
        if(r.reason||!actual||!Number.isFinite(r.yearAgo))continue;
        for(const [key,errors] of Object.entries(models))errors.push(Math.abs(r[key]-actual.value));
      }
    }
    const n=models.prediction.length,mae=errors=>n?errors.reduce((a,b)=>a+b,0)/n:null;
    return {n,median:mae(models.prediction),yearAgo:mae(models.yearAgo),last:mae(models.last)};
  }
  function stockCalculator(root,ledger) {
    if(!ledger.size)return;
    const pane=el('details',undefined,'panel'),title=el('summary','Ближайший срез контингента · эксперимент');pane.append(title);
    const date=el('select'),edition=el('select');date.name='stockOrigin';edition.name='stockEdition';
    const list=[...ledger.keys()].sort().reverse();list.forEach(day=>date.add(new Option(day,day)));
    const inputs=el('div',undefined,'toolbar');inputs.append(field('Дата исходной ведомости',date),field('Редакция на исходную дату',edition));
    const out=el('div'), scores=validationStock(ledger);
    pane.append(el('p','Бакалавриат, специалитет и магистратура головной Академии, все формы. Одна оценка на следующий январский, апрельский или октябрьский срез.'),inputs,out);
    function paint(){
      out.replaceChildren();
      const result=forecastStock(ledger,date.value,edition.value);
      if(result.reason){out.append(el('p',result.reason,'note'));return;}
      const {start,target,median,prediction,pairs}=result;
      out.append(el('h3',target+' · '+number.format(prediction)+' чел.'),el('p','На исходную дату '+number.format(start.value)+' чел. Медианное изменение по трем переходам '+(median>0?'+':'')+number.format(median)+' чел.'),el('p',start.source+' · '+start.locator,'muted'));
      if(edition.value==='vpo')out.append(el('p','Вариант ВПО-1 выбран только для исходной численности. Переходы рассчитаны по обычным ведомостям.','note'));
      const table=el('table');const th=table.createTHead().insertRow();for(const t of ['Начало','Конец','Изменение, чел.','Первичные координаты'])th.append(el('th',t));
      const body=table.createTBody();for(const {before,after,change} of pairs){
        const tr=body.insertRow();for(const s of [before.date+' · '+number.format(before.value),after.date+' · '+number.format(after.value),(change>0?'+':'')+number.format(change),before.source+' · '+before.locator+' / '+after.source+' · '+after.locator])tr.insertCell().textContent=s;
      }
      const wrap=el('div',undefined,'table-wrap');wrap.append(table);out.append(wrap);
      if(scores.n===6)out.append(el('p','Ретроспективная проверка от января 2025 до октября 2026. Средняя абсолютная ошибка на шести срезах: медиана трех переходов '+scores.median.toLocaleString('ru-RU',{maximumFractionDigits:1})+', та же дата год назад '+scores.yearAgo.toLocaleString('ru-RU',{maximumFractionDigits:1})+', последнее наблюдение '+scores.last.toLocaleString('ru-RU',{maximumFractionDigits:1})+' чел. Исторический результат рассчитан по обычным ведомостям и показан для исследования всего проверочного периода.','muted'));
      else out.append(el('p','Для сопоставления трех моделей в полном протоколе нужны шесть контрольных срезов. В этом комплекте доступно '+scores.n+'.','note'));
      out.append(el('p','Границы ошибки будущего среза неизвестны. Изменения правил учета, выпуска или приема способны нарушить сезонную повторяемость.','muted'));
    }
    function choose(){edition.replaceChildren();if(ledger.get(date.value).ordinary.length)edition.add(new Option('Обычная ведомость','ordinary'));if(ledger.get(date.value).vpo.length)edition.add(new Option('Вариант ВПО-1','vpo'));paint();}
    date.onchange=choose;edition.onchange=paint;choose();root.append(pane);
  }


  function panel(rows) {
    const ledger = stockLedger(rows);
    if (!ledger.size) return null;
    const host = document.createElement('div');
    stockCalculator(host, ledger);
    return host.firstElementChild;
  }
  window.UFAcademySeasonal = {panel, stockLedger, forecastStock, validationStock};
})();
