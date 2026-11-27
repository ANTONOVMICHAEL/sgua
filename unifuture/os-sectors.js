/* Business rules for programs, research capacity, staffing, peers and ranking inputs. */
(() => {
  'use strict';
  const data = window.UFSectorSeries;
  const tabs = {programs:'Программы ВО', dpo:'ДПО', research:'Наука', resources:'Кадры и инфраструктура', peers:'Конкуренты', rankings:'Рейтинги'};
  const titles = {'40.03.01':'Юриспруденция','38.05.01':'Таможенное дело','40.05.01':'Правовое обеспечение национальной безопасности','40.05.02':'Правоохранительная деятельность','40.05.03':'Судебная экспертиза','40.05.04':'Судебная и прокурорская деятельность'};
  const method = 'https://raex-rr.com/methods/705/';
  const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'string' && !v.trim());

  function number(value, name, {positive=false, integer=false, max=1e12}={}) {
    const n = typeof value === 'string' ? Number(value.trim().replace(',','.')) : value;
    if (isMissing(value) || typeof n !== 'number' || !Number.isFinite(n) || n < 0 || (positive && n === 0) || n > max || (integer && !Number.isSafeInteger(n))) {
      throw new Error('Проверь поле «'+name+'». '+(integer?'Требуется целое число':'Требуется число')+' '+(positive?'больше нуля':'от нуля')+' до '+max.toLocaleString('ru-RU')+'.');
    }
    return n;
  }
  function program(p) {
    const count = number(p.count,'Плановый платный набор',{integer:true,max:1e6});
    const price = number(p.price,'Цена за период',{max:1e8});
    const variable = number(p.variable,'Переменные затраты на человека',{max:1e8});
    const fixed = number(p.fixed,'Постоянные затраты',{max:1e12});
    const limit = number(p.limit,'Доступная вместимость',{integer:true,max:1e6});
    const seats = Math.min(count,limit), margin = price-variable;
    const minCount = fixed === 0 && margin <= 0 ? 0 : margin>0 ? Math.ceil(fixed/margin) : null;
    return {seats,unserved:count-seats,revenue:seats*price,expenses:fixed+seats*variable,balance:seats*margin-fixed,
      threshold:minCount, reachesThreshold:minCount!==null && minCount<=limit && margin>=0, margin};
  }
  function research(p) {
    const base=number(p.base,'Объем сохраняемых работ'), target=number(p.target,'Целевой объем НИОКР');
    const size=number(p.size,'Объем одного проекта',{positive:true});
    const hours=number(p.hours,'Трудоемкость проекта',{positive:true});
    const available=number(p.available,'Ресурс научной команды');
    const gap=Math.max(0,target-base);
    const need=gap/size, supply=available/hours;
    const rounding=8*Number.EPSILON;
    const required=gap===0?0:Math.max(1,Math.ceil(need-Math.min(1e-9,rounding*Math.max(1,target/size,base/size))));
    const count=Math.floor(supply+Math.min(1e-9,rounding*Math.max(1,supply)));
    if (!Number.isSafeInteger(required)||!Number.isSafeInteger(count)) throw new Error('Проверь масштаб исходных величин.');
    const realizable=Math.min(required,count);
    return {gap, required,count,realizable,hoursNeeded:required*hours,uncovered:Math.max(0,gap-realizable*size),scenario:base+realizable*size};
  }
  function capacity(p) {
    const people=number(p.people,'Дополнительный контингент',{integer:true,max:1e6});
    const group=number(p.group,'Мест в учебной группе',{integer:true,positive:true,max:1e5});
    const teaching=number(p.teaching,'Часов занятий на группу',{positive:true});
    const free=number(p.free,'Свободные часы преподавателей');
    const rooms=number(p.rooms,'Свободные аудиторные часы');
    const allowance=number(p.allowance,'Часы на одну дополнительную ставку',{positive:true});
    const groups=Math.ceil(people/group), required=groups*teaching;
    const fte=Math.max(0,required-free)/allowance;
    const maxStudents=Math.floor(Math.min(free,rooms)/teaching)*group;
    if (!Number.isFinite(fte)||!Number.isSafeInteger(maxStudents)) throw new Error('Проверь масштаб часов и вместимости группы.');
    return {groups,required,fte,roomGap:Math.max(0,required-rooms),maxStudents};
  }
  function housing(p) {
    const demand=number(p.demand,'Нуждаются в месте',{integer:true,max:1e7});
    const beds=number(p.beds,'Доступные места',{integer:true,max:1e7});
    const gap=Math.max(0,demand-beds);
    return {gap,rate:demand ? 100*gap/demand : null};
  }
  function rating(p) {
    const total=number(p.total,'Всего ППС',{positive:true}), degree=number(p.degree,'ППС со степенью');
    const after=number(p.after,'Всего ППС по сценарию',{positive:true}), afterDegree=number(p.afterDegree,'ППС со степенью по сценарию');
    if(degree>total || afterDegree>after) throw new Error('Численность ППС со степенью превышает общую численность.');
    return {before:100*degree/total, after:100*afterDegree/after,delta:100*(afterDegree/after-degree/total)};
  }
  function median(xs) {
    if (!xs.length) return null;
    const sorted=xs.slice().sort((a,b)=>a-b), mid=Math.floor(sorted.length/2);
    return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
  }
  function profile(key,year,lag,regional) {
    const index=data.keys.indexOf(key);
    if(index<0) throw new Error('Неизвестный показатель');
    const pct=data.meta[key][1]==='%';
    const rows=data.orgs.filter(o=>regional || o.id!=='ssu').map(org=>{
      const a=org.rows.find(r=>r[0]===year-lag), b=org.rows.find(r=>r[0]===year);
      const start=a?.[index+1], end=b?.[index+1];
      const change=Number.isFinite(start)&&Number.isFinite(end)&&(pct||start!==0) ? (pct?end-start:100*(end/start-1)) : null;
      return {...org,start,end,change,sourceStart:a?.at(-1),sourceEnd:b?.at(-1)};
    });
    const peers=rows.filter(r=>r.id!=='ssla' && Number.isFinite(r.change));
    const leaveOne=peers.map(p=>median(peers.filter(q=>q.id!==p.id).map(q=>q.change))).filter(Number.isFinite);
    return {rows,median:median(peers.map(r=>r.change)),n:peers.length,
      min:leaveOne.length?Math.min(...leaveOne):null, max:leaveOne.length?Math.max(...leaveOne):null,unit:pct?'п. п.':'%'};
  }

  function link(url,label,ctx) {
    try {const u=new URL(url); if(u.protocol==='https:' || u.protocol==='http:') return '<a href="'+ctx.esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+ctx.esc(label)+'</a>';} catch {}
    return ctx.esc(label || 'Источник не указан');
  }
  const b = (label,value) => [label,value];
  const fmt=(ctx,v)=>Number.isFinite(v)?ctx.fmt(v):'нет данных';
  function evidence(key,ctx) {
    const m=ctx.metric(key);
    const v=m?.values.find(o=>o.year===ctx.year);
    if(v) return {value:v.value,unit:m.unit,title:m.title,source:v.source,url:v.url,status:v.status};
    const index=data.keys.indexOf(key);
    const row=data.orgs.find(o=>o.id===ctx.org)?.rows.find(r=>r[0]===ctx.year);
    if(index<0 || !row || !Number.isFinite(row[index+1])) return null;
    return {value:row[index+1],unit:data.meta[key][1],title:data.meta[key][0],source:'Мониторинг ГИВЦ',url:row.at(-1),status:'observed'};
  }
  function evidenceTable(keys,ctx) {
    const rows=keys.map(key=>{
      const v=evidence(key,ctx);
      return v?'<tr><td>'+ctx.esc(v.title)+'</td><td><strong>'+fmt(ctx,v.value)+'</strong> '+ctx.esc(v.unit)+'</td><td>'+link(v.url,v.source,ctx)+(v.status==='user'?' · локальный ввод':'')+'</td></tr>':
        '<tr><td>'+ctx.esc(ctx.metric(key)?.title || data.meta[key]?.[0] || key)+'</td><td colspan="2">нет данных</td></tr>';
    });
    return '<div class="table-wrap"><table><caption>Академия · '+ctx.year+' г.</caption><thead><tr><th>Показатель</th><th>Значение</th><th>Источник</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  }
  function form(root,ctx,title,info,inputs,calculate,output) {
    const pane=document.createElement('section');
    pane.className='panel stack';
    pane.innerHTML='<header><span class="eyebrow">Условный сценарий</span><h3>'+ctx.esc(title)+'</h3></header><p class="muted">'+ctx.esc(info)+'</p><form class="stack"><div class="grid3">'+inputs.map(([name,label,value,integer])=>'<label class="field">'+ctx.esc(label)+'<input type="number" step="'+(integer?'1':'any')+'" min="0" required name="'+name+'" value="'+ctx.esc(value??'')+'"></label>').join('')+'</div><div><button class="btn primary" type="submit">Рассчитать</button></div></form><div role="status" aria-live="polite"></div>';
    const f=pane.querySelector('form'), result=pane.querySelector('[role=status]');
    f.addEventListener('input',()=>{result.textContent='Параметры изменены. Рассчитай вариант заново.';});
    f.addEventListener('submit',event=>{
      event.preventDefault();
      try {
        const values=Object.fromEntries(new FormData(f).entries()), pairs=output(calculate(values),values);
        result.innerHTML='<div class="table-wrap"><table><caption>Результат при заданных условиях</caption><tbody>'+pairs.map(([label,value])=>'<tr><th scope="row">'+ctx.esc(label)+'</th><td>'+ctx.esc(value)+'</td></tr>').join('')+'</tbody></table></div>';
      } catch(err){result.textContent=err.message;}
    });
    root.append(pane);
  }
  function panel(root,html){const s=document.createElement('section');s.className='panel stack';s.innerHTML=html;root.append(s); return s;}
  function economic(root,ctx,dpo,selected) {
    const int=true, d=ctx.data.shortName || 'СГЮА';
    if(dpo){
      panel(root,'<h3>Набор на программу ДПО</h3>'+evidenceTable(['dpo_learners'],ctx)+'<p class="muted">Общее число слушателей Академии характеризует масштаб ДПО. Спрос на конкретный курс уточняется по заявкам работодателей и предварительной регистрации.</p>');
    } else {
      const row=data.plan.find(r=>r[0]===selected)||data.plan[0];
      const p=panel(root,'<h3>Портфель очных программ</h3><div class="toolbar"><label class="field">Программа<select name="education-program">'+data.plan.map(([code])=>'<option value="'+code+'" '+(code===row[0]?'selected':'')+'>'+code+' · '+ctx.esc(titles[code])+'</option>').join('')+'</select></label></div><div class="table-wrap"><table><caption>План мест '+ctx.esc(d)+' · головная площадка · 2026/27 учебный год</caption><thead><tr><th>Программа</th><th>Бюджетные</th><th>Платные</th></tr></thead><tbody><tr><td>'+ctx.esc(titles[row[0]])+'</td><td>'+row[1]+'</td><td>'+row[2]+'</td></tr></tbody></table></div><p class="muted">Самостоятельный срез приемной кампании на 2026/27. Платные места суммируют конкурсные группы, включая отдельно выделенные для иностранных граждан. Фактический набор и исполнение плана по этой программе требуют сведений о зачислениях. '+link(data.budgetUrl,'Бюджетные места',ctx)+' · '+link(data.paidUrl,'Платные места',ctx)+'</p>');
      p.querySelector('select').onchange=e=>{root.replaceChildren();economic(root,ctx,false,e.target.value);};
      selected=row[0];
    }
    const limit=dpo?'':data.plan.find(r=>r[0]===selected)[2];
    form(root,ctx,dpo?'Открытие группы ДПО':'Экономика платного набора',
      (dpo?'Один поток и весь курс.':'Одна когорта и один учебный год. Опубликованный предел платного набора подставлен как стартовое ограничение.')+' Измени набор, вместимость или затраты для проверки расширения и сокращения. Учти только относимые к потоку затраты. Оплата предполагается полной.',
      [['count','Плановый платный набор, чел.','',int],['limit','Доступная вместимость, чел.',limit,int],['price','Цена за период, руб. на человека'],['variable','Переменные затраты, руб. на человека'],['fixed','Постоянные затраты за период, руб.']],program,r=>[
        b('Набор в пределах вместимости',fmt(ctx,r.seats)+' чел.'), b('Превышение вместимости',fmt(ctx,r.unserved)+' чел.'),
        b('Выручка',fmt(ctx,r.revenue)+' руб.'), b('Затраты',fmt(ctx,r.expenses)+' руб.'), b('Результат потока',fmt(ctx,r.balance)+' руб.'),
        b('Порог окупаемости',r.margin<0?'Убыточен каждый дополнительный слушатель':r.threshold===null?'Недостижим при заданной цене':fmt(ctx,r.threshold)+' чел.'+(r.reachesThreshold?'':' · превышает вместимость'))]);
  }
  function science(root,ctx) {
    const current=evidence('research_k_rub',ctx);
    panel(root,'<h3>Исследования и публикации</h3>'+evidenceTable(['research_k_rub','research_share_pct','rinc_per_100_nprn','white_list_per_100_nprn'],ctx));
    const nominal=current? current.value*(current.unit==='тыс. руб.'?0.001:1):'';
    form(root,ctx,'Каким портфелем закрыть разрыв по НИОКР',
      'В базу подставлен объем работ выбранного года, если он доступен. Для сценария замени его объемом, который продолжится в плановом году. Размер и трудоемкость одинаковых дополнительных контрактов задает аналитик. Подписание договоров и фактическое признание объема работ требуют отдельного подтверждения.',
      [['base','Объем сохраняемых работ, млн руб.',nominal],['target','Целевой годовой объем, млн руб.'],['size','Работы на один контракт, млн руб.'],['hours','Трудоемкость контракта, чел.-ч'],['available','Свободный ресурс команды, чел.-ч']],research,r=>[
        b('Дополнительный объем для достижения цели',fmt(ctx,r.gap)+' млн руб.'),b('Необходимо контрактов',fmt(ctx,r.required)),b('Требуется часов команды',fmt(ctx,r.hoursNeeded)),
        b('Контрактов, обеспеченных часами, в пределах потребности',fmt(ctx,r.realizable)),b('Расчетный объем при наличии заказов',fmt(ctx,r.scenario)+' млн руб.'),b('Остается без ресурса',fmt(ctx,r.uncovered)+' млн руб.')]);
  }
  function resources(root,ctx) {
    panel(root,'<h3>Персонал и потребность в общежитиях</h3>'+evidenceTable(['staff_headcount','degreed_staff_share_pct','dorm_unmet_need_pct'],ctx));
    form(root,ctx,'Вместимость дополнительного потока',
      'Задай однотипные группы и один период расписания. Каждая группа занимает одну аудиторию и одного преподавателя одновременно. Часы учитываются после резервирования действующего расписания. Дробная ставка отражает расчетную потребность; совместимость дисциплин, помещений и временных слотов проверяет диспетчер.',
      [['people','Дополнительный контингент, чел.','',true],['group','Мест в учебной группе','',true],['teaching','Часов занятий на группу'],['free','Свободные часы преподавателей'],['rooms','Свободные часы подходящих аудиторий'],['allowance','Часов на дополнительную ставку за период']],capacity,r=>[
        b('Учебных групп',fmt(ctx,r.groups)),b('Часы на все группы',fmt(ctx,r.required)),b('Дополнительная кадровая потребность',fmt(ctx,r.fte)+' ставки'),b('Дефицит аудиторных часов',fmt(ctx,r.roomGap)),b('Вместимость при текущем запасе часов',fmt(ctx,r.maxStudents)+' чел.')]);
    form(root,ctx,'Потребность в местах общежития','Расчет для одного согласованного периметра заявителей и доступного фонда. Введи количество уникальных нуждающихся и места, которые могут быть выделены именно им.',
      [['demand','Нуждаются в месте, чел.','',true],['beds','Доступные койко-места','',true]],housing,r=>[b('Непокрытая потребность',fmt(ctx,r.gap)+' мест'),b('Доля неудовлетворенной потребности',r.rate===null?'нет знаменателя':fmt(ctx,r.rate)+' %')]);
  }
  function competitors(root,ctx) {
    const p=panel(root,'<h3>Динамика сопоставимых организаций</h3><div class="grid3"><label class="field">Показатель<select name="peer-metric">'+data.keys.map(k=>'<option value="'+k+'" '+(k==='research_share_pct'?'selected':'')+'>'+ctx.esc(data.meta[k][0])+'</option>').join('')+'</select></label><label class="field">Интервал<select name="lag"><option value="1">Один год</option><option value="3">Три года</option><option value="5">Пять лет</option></select></label><label class="field">Группа<select name="peerset"><option value="law">Юридические вузы</option><option value="area">Юридические вузы и СГУ</option></select></label></div><div class="stack" data-profile aria-live="polite"></div>');
    const update=()=>{
      const key=p.querySelector('[name=peer-metric]').value,year=ctx.year,lag=Number(p.querySelector('[name=lag]').value);
      const results=profile(key,year,lag,p.querySelector('[name=peerset]').value==='area');
      const sign=x=>x>0?'+'+fmt(ctx,x):fmt(ctx,x);
      const ordered=results.rows.slice().sort((x,y)=>{
        if(x.id==='ssla') return -1;
        if(y.id==='ssla') return 1;
        return (y.change??-Infinity)-(x.change??-Infinity);
      });
      const improvements=ordered.filter(o=>o.id!=='ssla' && o.change!==null && (key==='dorm_unmet_need_pct'?o.change<0:o.change>0));
      improvements.sort((x,y)=>key==='dorm_unmet_need_pct'?x.change-y.change:y.change-x.change);
      const lead=improvements[0];
      const next=!results.n?'Нет пар наблюдений за оба выбранных года.':lead?
        'Кандидат для изучения: '+lead.short+' ('+sign(lead.change)+' '+results.unit+'). Проверь изменения структуры контингента и методики учета в обеих карточках. Для переноса практики потребуются сведения о мероприятиях, их стоимости и получателях.':
        'В группе не выявлено '+(key==='dorm_unmet_need_pct'?'снижения':'роста')+' показателя за выбранный период.';
      p.querySelector('[data-profile]').innerHTML='<div class="table-wrap"><table><caption>'+ctx.esc(data.meta[key].join(' · '))+'</caption><thead><tr><th>Организация</th><th>'+String(year-lag)+'</th><th>'+String(year)+'</th><th>Изменение</th></tr></thead><tbody>'+ordered.map(r=>'<tr><th scope="row" title="'+ctx.esc(r.name)+'">'+ctx.esc(r.short)+'<small> · '+ctx.esc(r.region)+'</small></th><td>'+link(r.sourceStart,fmt(ctx,r.start),ctx)+'</td><td>'+link(r.sourceEnd,fmt(ctx,r.end),ctx)+'</td><td>'+(r.change===null?'нет данных':sign(r.change)+' '+results.unit)+'</td></tr>').join('')+'</tbody></table></div><p><strong>'+ctx.esc(next)+'</strong></p><p class="muted">Медиана изменения среди аналогов: '+(results.n?sign(results.median)+' '+results.unit:'нет данных')+' ('+results.n+' организаций). При исключении по одному аналогу: '+(results.min===null?'нет данных':sign(results.min)+' … '+sign(results.max)+' '+results.unit)+'. СГЮА исключена из обеих оценок.</p><p class="muted">Четыре специализированных головных вуза сопоставимы по юридическому профилю. Многопрофильный СГУ дает отдельный региональный ориентир. Размер, финансирование и региональные условия различаются. Сравнение использует единый опубликованный срез без пользовательских поправок. Динамика НИОКР в рублях номинальная. '+link('https://tochno.st/datasets/performance','Обработка мониторинга и лицензия CC BY 4.0',ctx)+'</p>';
    };
    p.querySelectorAll('select').forEach(el=>el.addEventListener('change',update));update();
  }
  function rankings(root,ctx) {
    panel(root,'<h3>RAEX-100 · выпуск 2026 года</h3><p>Образовательные условия составляют 50% итоговой оценки, востребованность выпускников работодателями — 30%, научная деятельность — 20%. Для критерия № 3 оператор использует долю преподавателей с ученой степенью по анкете вуза. Вес критерия в итоговой методике — 1%.</p>'+evidenceTable(['degreed_staff_share_pct'],ctx)+'<p class="muted">Показатель мониторинга служит ориентиром. Для рейтинговой анкеты проверь состав ППС и отчетный период. Нормирование зависит от данных всех участников, опросов и обработки крайних значений. '+link(method,'Методика RAEX-100, таблица 1',ctx)+'</p>');
    form(root,ctx,'Чувствительность критерия № 3','Используй исходную и целевую численность в одинаковых единицах учета. Результат показывает изменение исходного показателя в процентных пунктах. Данных для определения итогового места Академии по этим двум значениям недостаточно.',
      [['total','Всего ППС по анкете'],['degree','ППС со степенью по анкете'],['after','Всего ППС по сценарию'],['afterDegree','ППС со степенью по сценарию']],rating,r=>[
        b('Исходная доля',fmt(ctx,r.before)+' %'),b('Доля при заданном изменении',fmt(ctx,r.after)+' %'),b('Изменение критерия до нормирования',fmt(ctx,r.delta)+' п. п.')]);
  }
  function render(page,root,ctx) {
    let tab=Object.hasOwn(tabs,ctx.params?.sector)?ctx.params.sector:'programs';
    root.innerHTML='<div class="stack"><nav class="toolbar" aria-label="Предметные инструменты">'+Object.entries(tabs).map(([id,title])=>'<button type="button" class="btn" data-sector="'+id+'">'+title+'</button>').join('')+'</nav><div class="stack" data-sector-pane></div></div>';
    const area=root.querySelector('[data-sector-pane]');
    function show(){
      root.querySelectorAll('[data-sector]').forEach(button=>{
        const active=button.dataset.sector===tab;
        button.classList.toggle('primary',active);
        button.setAttribute('aria-pressed',String(active));});
      area.replaceChildren();
      if(tab==='programs'||tab==='dpo') economic(area,ctx,tab==='dpo');
      if(tab==='research') science(area,ctx);
      if(tab==='resources') resources(area,ctx);
      if(tab==='peers') competitors(area,ctx);
      if(tab==='rankings') rankings(area,ctx);
    }
    root.querySelectorAll('[data-sector]').forEach(b=>b.onclick=()=>{tab=b.dataset.sector;show();});show();
  }
  window.UFSectors={render, program,research,capacity,housing,rating,profile};
})();
