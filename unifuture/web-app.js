(() => {
  'use strict';
  const C=window.UFCore, e=C.esc, fmt=C.fmt, data=window.UF_DATA, $=s=>document.querySelector(s);
  const groups=[
    ['Рабочее пространство',[['home','Пульт ректора','pulse'],['academy','Данные Академии','stack'],['diagnosis','Диагностика','cross'],['reserves','Сравнение и резервы','bars'],['forecast','Прогноз показателей','curve'],['sectors','Направления','squares']]],
    ['Решения',[['opportunities','Возможности','orbit'],['risks','Риски','triangle'],['finance','Финансовая модель','unit'],['strategy','Конструктор стратегии','branch'],['scenarios','Сравнение решений','split']]],
    ['Исполнение',[['kpis','Стратегические KPI','target'],['projects','Проекты и мероприятия','list'],['advisor','Советник','query'],['report','Записка к совещанию','doc'],['data','Данные и импорт','stack'],['research','Реестр факторов','mesh']]]];
  const icons={pulse:'M2 12h5l3-7 4 14 3-7h5',cross:'M3 9V4h5m8 0h5v5m0 7v5h-5m-8 0H3v-5m5-4h8m-4-4v8',bars:'M4 20V9h3v11m3 0V4h3v16m3 0v-8h3v8',curve:'M2 18c5 0 5-9 10-7s6-6 10-8m-5 0h5v5',squares:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',orbit:'M3 17c-4-5 13-16 17-11s-13 16-17 11z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',triangle:'M12 3 22 20H2z M12 9v5m0 2v1',unit:'M3 8h18v12H3z M3 8l13-5v5m0 5h5v4h-5z',branch:'M4 3v17m0-4c0-6 13-4 13-11m-3 2 3-3 3 3m-8 13h8',split:'M12 21v-8L5 6m-2 4V4h6m3 9 7-7m-5-2h6v6',target:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0m5 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0',list:'M3 5h3v3H3z M10 7h11M3 13h3v3H3z M10 15h11',query:'M3 4h18v13H9l-5 4v-4H3z M7 9h10m-10 4h6',doc:'M5 2h9l5 5v15H5z M14 2v6h5 M8 12h8m-8 5h7',stack:'M3 6l9-4 9 4-9 4z M3 11l9 4 9-4M3 16l9 4 9-4',mesh:'M3 5h5v5H3z M16 14h5v5h-5z M8 7h8l2 7M5 10v6h11'};
  const titles=Object.fromEntries(groups.flatMap(g=>g[1].map(([id,title])=>[id,title])));
  const aliases={internal:'academy',atlas:'home',overview:'home',compare:'reserves',metrics:'diagnosis',goals:'kpis',sources:'data',import:'data',kpi:'kpis'};
  const hints={academy:'Показатели, источники и материалы для управленческих решений.',diagnosis:'Динамика, отклонения и качество оснований по направлениям деятельности.',reserves:'Сопоставимость организаций, выбор группы и проверка достижимости ориентира.',forecast:'Горизонт, модель и ошибка ретроспективной проверки.',sectors:'Программы, НИОКР, кадровые и инфраструктурные ограничения, аналоги и рейтинги.',opportunities:'Паспорта возможностей, условия реализации и необходимые сведения.',risks:'Сигналы раннего предупреждения и факты для контрольной проверки.',finance:'Стоимость обучения, контингент, затраты и денежный остаток при заданных условиях.',strategy:'Цель, ограничения и выбор между допустимыми портфелями.',scenarios:'Сохраненные альтернативы и последствия выбранного решения.',kpis:'План, факт, требуемое изменение и история пересмотра.',projects:'Дорожные карты, ответственные, ресурсы и контрольные точки.',advisor:'Задай управленческий вопрос по данным выбранного периода.',data:'Импорт агрегированных показателей, уточнения и резервная копия.',report:'Аналитическая записка с источниками, расчетами и решениями.',research:'Паспорта переменных из исследовательского комплекта UniFuture.'};
  const trial=new URLSearchParams(location.search).get('trial');
  if(trial&&/^[a-zA-Z0-9-]{1,60}$/.test(trial))document.documentElement.dataset.trial=trial;
  function chooseStorage(){
    try{
      if(trial&&/^[a-zA-Z0-9-]{1,60}$/.test(trial))return {getItem:k=>sessionStorage.getItem('trial.'+trial+'.'+k),setItem:(k,v)=>sessionStorage.setItem('trial.'+trial+'.'+k,v)};
      return window.localStorage;
    }catch{ return {getItem(){throw Error('Браузер запретил локальное хранение.');},setItem(){throw Error('Браузер запретил локальное хранение.');}};}
  }
  const store=C.create(data,chooseStorage());let page='',params={},timer,selectedChart='student_stock';
  function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('shown');clearTimeout(timer);timer=setTimeout(()=>el.classList.remove('shown'),4300);}
  function yearMenu(){
    const years=new Set(store.metrics().flatMap(m=>m.values.map(v=>v.year)));
    const current=new Date().getFullYear();for(let i=data.lastYear;i<=current;i++)years.add(i);years.add(store.state.settings.year);
    $('#year').replaceChildren(...[...years].sort((a,b)=>b-a).map(y=>new Option(y,y,false,y===store.state.settings.year)));
  }
  function context(){
    return {get year(){return store.state.settings.year;},org:'ssla',state:store.state,data,params,metrics:store.metrics,metric:store.metric,
      save:label=>{store.save(label);yearMenu();},replaceState:(s,label)=>{store.replaceState(s,label);yearMenu();},validateState:store.validateState,
      go,download:C.download,fmt,esc:e,toast,refresh:()=>render(false)};
  }
  function route(){const hash=location.hash.slice(1).split('?')[0];return Object.hasOwn(titles,hash)?hash:Object.hasOwn(aliases,hash)?aliases[hash]:'home';}
  function go(id,extras={}){if(!Object.hasOwn(titles,id))return; history.pushState({uf:extras},'','#'+id);params=extras;render(true);}
  function render(focus){
    page=route();const ctx=context();document.title=titles[page]+' · UniFuture OS';
    document.documentElement.dataset.ufPage=page;
    $('#breadcrumb').textContent=titles[page];document.querySelectorAll('.navitem').forEach(a=>a.getAttribute('href')==='#'+page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
    $('#rail').classList.remove('open');$('#menutoggle').setAttribute('aria-expanded','false');
    $('#surface').innerHTML=`<div class="pagehead"><div><div class="eyebrow">СГЮА &nbsp;/&nbsp; ${page==='home'?'Программа развития':e(groups.find(g=>g[1].some(v=>v[0]===page))[0])}</div><h1>${e(titles[page])}</h1>${hints[page]?'<p>'+e(hints[page])+'</p>':''}</div><div class="head-side">Отчетный срез<br><b>${ctx.year} год</b></div></div>${store.health?'<p role="alert" class="alert">'+e(store.health)+'</p>':''}<div class="module-page" id="module"></div>`;
    const root=$('#module');
    try{
      if(page==='home')home(root,ctx);
      else if(page==='academy')window.UFAcademyOnline.render(root,ctx);
      else if(page==='research')research(root);
      else if(page==='report')window.UFReport.render(root,ctx);
      else {
        const model=({diagnosis:window.UFDiagnosis,reserves:window.UFDiagnosis,risks:window.UFDiagnosis,opportunities:window.UFDiagnosis,advisor:window.UFDiagnosis,forecast:window.UFForecast,finance:window.UFFinance,strategy:window.UFFinance,scenarios:window.UFFinance,kpis:window.UFPlanning,projects:window.UFPlanning,data:window.UFImports,sectors:window.UFSectors})[page];
        const moduleBody=document.createElement('div');root.append(moduleBody);
        model.render(page,moduleBody,ctx);
        if(page==='opportunities'&&window.UFCalls){const external=document.createElement('section');external.className='panel';root.append(external);UFCalls.render(external,ctx);}
        if(page==='data'){const openRegister=document.createElement('a');openRegister.className='btn';openRegister.href='#academy';openRegister.textContent='Подключить личный пакет Академии';root.prepend(openRegister);const journal=document.createElement('details');journal.className='panel';root.append(journal);journal.innerHTML='<summary>Журнал рабочего места · '+ctx.state.journal.length+'</summary>';journal.ontoggle=()=>{if(journal.open){const old=journal.querySelector('ol');if(old)old.remove();const ol=document.createElement('ol');ol.className='compactlist';for(const j of ctx.state.journal.slice(-100).reverse()){const li=document.createElement('li');li.textContent=new Date(j.at).toLocaleString('ru-RU')+' · '+j.label;ol.append(li);}if(!ol.children.length)ol.textContent='Изменений пока нет.';journal.append(ol);}};}
      }
    }catch(err){console.error(err);root.innerHTML='<div class="alert" role="alert">Расчет не завершен. '+e(err.message)+'</div>';}
    if(focus){window.scrollTo(0,0);$('#surface').focus({preventScroll:true});}
  }
  function home(root,ctx){
    const analysis=window.UFDiagnosis.analyze(ctx), metrics=ctx.metrics(), stats=[['student_stock','Контингент ВО'],['revenue_k_rub','Доходы Академии'],['staff_headcount','Преподаватели'],['research_k_rub','Объем НИОКР']];
    const attention=ctx.state.projects.filter(p=>{const s=UFPlanning.projectStatus(p);return s.late||s.controlDue||s.overBudget;});
    const lagKpi=ctx.state.kpis.map(k=>[k,UFPlanning.assess(k,ctx.year,ctx.metric(k.metricKey)?.values||[])]).filter(([k,a])=>a.risk||a.delta!=null&&a.delta*(k.direction==='down'?-1:1)<0);
    const signal=analysis.signals[0], opp=analysis.opportunities[0];
    const inbox=[[signal?.title||'Сигналы периода',signal?.detail||'Сигналы по доступным данным отсутствуют.','risks'],[lagKpi.length?'Отклонения от плана · '+lagKpi.length:opp?.title||'Возможности развития',lagKpi.length?lagKpi[0][0].name:(opp?.detail||'Проверить основания и ограничения. '),lagKpi.length?'kpis':'opportunities'],[attention.length?'Контроль мероприятий · '+attention.length:'Контроль программы',attention.length?attention[0].name:(ctx.state.projects.length?'В реестре мероприятий: '+ctx.state.projects.length:'Создать мероприятие и назначить контрольную точку.'),'projects']];
    root.innerHTML=`<div class="hero-grid"><section class="trajectory"><div class="trace-top"><div><div class="overline">Траектория показателя</div><h2 id="charttitle"></h2></div><select id="chartchoice" aria-label="Показатель графика">${stats.map(([k,t])=>'<option value="'+k+'" '+(k===selectedChart?'selected':'')+'>'+e(t)+'</option>').join('')}</select></div><div class="chartnum" id="chartnum"></div><div id="chart"></div><div class="chartlegend"><span>Наблюдения</span><span id="forecastlegend">Прогноз</span></div><div class="chartfoot"><span id="chartpoint" aria-live="polite"></span><a href="#forecast" id="fromchart">Модель и прогноз ↗</a></div></section><section class="inbox"><div class="overline">Повестка руководителя</div><h2>Требуют внимания</h2>${inbox.map(([t,d,p])=>'<button type="button" class="inbox-button" data-route="'+p+'"><strong><i class="dot"></i>'+e(t)+'</strong><small>'+e(d.length>116?d.slice(0,113)+'…':d)+'</small></button>').join('')}</section></div><div class="statband">${stats.map(([key,title])=>{const m=metrics.find(x=>x.key===key),v=m.values.find(x=>x.year===ctx.year);return '<button data-key="'+key+'"><small>'+title+'</small><b>'+fmt(v?.value)+'</b><small>'+e(v?m.unit:'за выбранный год')+'</small><em>'+e(v?(v.status==='user'?'Локальный ввод':'Данные мониторинга'):'Открыть доступный ряд')+'</em></button>';}).join('')}</div>
    <div class="sectiontop"><h2>Работа со стратегией</h2><a href="#report">Записка к совещанию ↗</a></div><div class="workflow">${[['finance','Смета и денежный поток','Рассчитать последствия изменения цены и затрат.'],['strategy','Подбор портфеля','Сопоставить цель с бюджетом и доступными ресурсами.'],['kpis','Контроль исполнения',ctx.state.kpis.length+' KPI · '+ctx.state.projects.length+' мероприятий в рабочей области.']].map(([id,t,s])=>'<a href="#'+id+'"><i>↗</i><span>'+e(titles[id])+'</span><strong>'+e(t)+'</strong><span>'+e(s)+'</span></a>').join('')}</div>`;
    root.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{const dest=b.dataset.route,extra=dest==='risks'&&signal?.key?{metric:signal.key}:dest==='opportunities'&&opp?.key?{metric:opp.key}:dest==='kpis'&&lagKpi.length?{kpiId:lagKpi[0][0].id}:dest==='projects'&&attention.length?{projectId:attention[0].id}:{};go(dest,extra);});
    root.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{selectedChart=b.dataset.key;root.querySelector('#chartchoice').value=selectedChart;draw();});
    root.querySelector('#chartchoice').onchange=ev=>{selectedChart=ev.target.value;draw();};
    root.querySelector('#fromchart').onclick=ev=>{ev.preventDefault();go('forecast',{metric:selectedChart});};
    function draw(){
      const m=ctx.metric(selectedChart), s=m.values.filter(v=>v.year<=ctx.year), last=s.at(-1), F=window.UFForecast.calculate(m,{end:ctx.year,horizon:1}),pro=F.status==='forecast'?F.points[0]:null;
      $('#charttitle').textContent=m.title;$('#forecastlegend').hidden=!pro;
      $('#chartnum').innerHTML=e(fmt(last?.value))+'<small>'+e(m.unit)+(last?' · '+last.year:'')+'</small>';
      const points=s.concat(pro?[{...pro,status:'forecast'}]:[]);const read=i=>{const v=points[i];$('#chartpoint').textContent=v? v.year+' · '+fmt(v.value)+' '+m.unit+' · '+({forecast:'прогноз',user:'локальный ввод',calculated:'расчет'}[v.status]||'факт'):'Нет данных до выбранного среза';}; read(Math.max(0,s.length-1));
      if(!points.length){$('#chart').innerHTML='';return;}
      const width=550,H=125,x0=14,x1=535,max=Math.max(...points.map(v=>v.value)),min=Math.min(...points.map(v=>v.value)), span=max-min||Math.max(1,Math.abs(max)*.02),x=(v)=>x0+(v.year-points[0].year)/Math.max(1,points.at(-1).year-points[0].year)*(x1-x0),y=v=>12+((max-v.value)/span)*78;
      const path=s.map((v,i)=>(i&&s[i-1].year+1===v.year?'L':'M')+x(v).toFixed(2)+' '+y(v).toFixed(2)).join(' ');
      const labels=new Set([points[0].year,points[Math.floor((s.length-1)/2)]?.year,last?.year,pro?.year]);
      $('#chart').innerHTML=`<svg role="img" aria-label="${e(m.title)}. Годовые значения; клавиши влево и вправо для просмотра." tabindex="0" class="chartsvg" viewBox="0 0 ${width} ${H}"><g stroke="#3b5166" stroke-width=".7" stroke-dasharray="2 6">${[12,40,67,93].map(v=>'<path d="M12 '+v+'H538"/>').join('')}</g><path d="${path}" fill="none" stroke="#9ce5ff" stroke-width="2.8" stroke-linejoin="round"/>${pro?'<path d="M'+x(last)+' '+y(last)+' L'+x(pro)+' '+y(pro)+'" fill="none" stroke="#ddbeff" stroke-width="2.5" stroke-dasharray="4 4"/>':''}${points.map(v=>'<circle cx="'+x(v)+'" cy="'+y(v)+'" r="3" fill="'+(v.status==='forecast'?'#d7b4ff':'#a6e8ff')+'"/>').join('')}<circle id="probe" fill="none" stroke="#fff" stroke-width="1.5" r="6.5" cx="${x(last)}" cy="${y(last)}"/><g fill="#aac0d4" font-family="monospace" font-size="10">${points.filter(v=>labels.has(v.year)).map(v=>'<text x="'+x(v)+'" y="115" text-anchor="middle">'+v.year+'</text>').join('')}</g></svg>`;
      const svg=$('.chartsvg');let ix=s.length-1;const update=i=>{ix=Math.min(points.length-1,Math.max(0,i));const v=points[ix];$('#probe').setAttribute('cx',x(v));$('#probe').setAttribute('cy',y(v));read(ix);};
      svg.onpointermove=ev=>{let p=svg.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;const px=p.matrixTransform(svg.getScreenCTM().inverse()).x;update(points.reduce((best,v,i)=>Math.abs(x(v)-px)<Math.abs(x(points[best])-px)?i:best,0));};
      svg.onpointerleave=()=>update(s.length-1);svg.onkeydown=ev=>{if(['ArrowLeft','ArrowRight'].includes(ev.key)){ev.preventDefault();update(ix+(ev.key==='ArrowRight'?1:-1));}};
    }draw();
    window.UFAcademyMotion?.mountHome(root,ctx);
  }
  function research(root){
    root.innerHTML='<div class="panel"><div class="toolbar"><label class="field">Поиск по паспорту<input id="factorquery" type="search" placeholder="Например, нагрузка"></label><label class="field">Направление<select id="factorgroup"></select></label><span id="factorcount" class="tag"></span></div><div id="factors"></div></div>';
    const rows=window.UFFactors||[],select=$('#factorgroup');select.add(new Option('Все направления',''));[...new Set(rows.map(r=>r.group))].sort().forEach(g=>select.add(new Option(g,g)));
    function show(){const q=$('#factorquery').value.toLocaleLowerCase('ru').trim(),filtered=rows.filter(r=>(!select.value||r.group===select.value)&&Object.values(r).join(' ').toLowerCase().includes(q));$('#factorcount').textContent=filtered.length+' из '+rows.length;$('#factors').innerHTML=filtered.map(r=>'<details><summary>'+e(r.id)+' · '+e(r.definition)+'</summary><div class="note">'+e(r.group)+' · '+e(r.unit)+' · '+e(r.scope)+'<br>Источник: '+e(r.source)+'<br>Лаг: '+e(r.lag)+' · '+e(r.data_quality)+'<br>'+e(r.evidence_and_limits)+'</div></details>').join('')||'<p class="empty">Нет подходящих паспортов.</p>';}select.onchange=show;$('#factorquery').oninput=show;show();
  }
  function start(){
    $('#menu').innerHTML=groups.map(([group,items])=>'<div class="navgroup">'+group+'</div>'+items.map(([id,title,icon])=>`<a href="#${id}" class="navitem"><svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${icons[icon]}"/></svg>${e(title)}</a>`).join('')).join('');
    $('#menutoggle').onclick=()=>$('#menutoggle').setAttribute('aria-expanded',String($('#rail').classList.toggle('open')));
    $('#year').onchange=ev=>{try{store.state.settings.year=Number(ev.target.value);store.save('Изменен отчетный срез');render(false);}catch(err){yearMenu();toast(err.message);}};
    const dlg=$('#searchdialog');const lookup=()=>{const q=$('#command').value.trim().toLowerCase();$('#matches').innerHTML=Object.entries(titles).filter(([id,title])=>(title+' '+(hints[id]||'')).toLowerCase().includes(q)).map(([id,title])=>'<a href="#'+id+'">'+e(title)+'</a>').join('')||'<p>Совпадений нет.</p>';};
    const open=()=>{if(!dlg.open)dlg.showModal();$('#command').value='';lookup();$('#command').focus();};
    $('#searchtoggle').onclick=open;$('#command').oninput=lookup;$('#command').onkeydown=ev=>{if(ev.key==='Enter')$('#matches a')?.click();};$('#matches').onclick=ev=>{if(ev.target.closest('a'))dlg.close();};
    document.addEventListener('keydown',ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();open();}if(ev.key==='Escape'){$('#rail').classList.remove('open');$('#menutoggle').setAttribute('aria-expanded','false');}});
    document.addEventListener('click',ev=>{const a=ev.target.closest('a[href^="#"]');if(!a||ev.defaultPrevented||ev.ctrlKey||ev.metaKey||ev.shiftKey)return;const id=a.hash.substring(1);if(Object.hasOwn(titles,id)){ev.preventDefault();go(id);}});
    window.addEventListener('popstate',()=>{params=history.state?.uf||{};render(true);});
    window.addEventListener('storage',ev=>{if(ev.key===C.KEY)toast('Рабочая область обновлена в другой вкладке. Для продолжения сохрани черновик и обнови страницу.');});
    yearMenu();render(false);
    if(!trial&&'serviceWorker' in navigator&&location.protocol!=='file:'){
      navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{document.querySelector('#storage-status').textContent='Рабочее место в браузере';}).catch(()=>{});
    }
  }
  start();
})();
