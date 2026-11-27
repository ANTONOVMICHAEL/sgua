/* Local, descriptive decision support. Comparisons are deliberately kept separate from effects. */
(() => {
  'use strict';
  const labels = {
    education: 'Высшее образование', finance: 'Финансы', research: 'Наука', staff: 'Кадры',
    international: 'Международная деятельность', infrastructure: 'Инфраструктура',
    dpo: 'ДПО', management: 'Программа развития', social: 'Социальная миссия', ratings: 'Рейтинги'
  };
  const names = {diagnosis: 'Диагностика', reserves: 'Ориентиры и резервы', risks: 'Реестр рисков', opportunities: 'Возможности развития', advisor: 'Управленческий советник'};
  const primaryGroup = 'named_legal_heads';
  const feasibility = {unassessed:'Не оценена',confirmed:'Ресурсы подтверждены',conditional:'Есть условия',blocked:'Есть блокирующее ограничение'};
  const decimal = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});
  const f = n => Number.isFinite(n) ? decimal.format(n) : 'нет данных';
  const sign = n => (n > 0 ? '+' : '') + f(n);
  const stop = s => /[.!?]$/.test(s) ? s : s+'.';
  const domainOf = m => m.key.startsWith('foreign_student') ? 'international' : m.key === 'dpo_learners' ? 'dpo' : m.domain;
  const median = values => {
    const s = [...values].sort((a,b) => a-b), n = s.length;
    return n === 0 ? null : (s[Math.floor((n - 1) / 2)] + s[Math.floor(n / 2)]) / 2;
  };
  const sourceFor = (...rows) => [...new Map(rows.filter(Boolean).filter(x=>x.source).map(x=>[x.source + '|' + (x.url || ''),{source:x.source,url:x.url || ''}])).values()];
  const describeSources = refs => refs.map(x=>x.source).join(' · ');
  function changed(metric, a, b) {
    if (!a || !b || b.year !== a.year + 1) return null;
    const raw = b.value - a.value;
    if (metric.unit === '%') return {raw,size:raw,unit:'п.п.'};
    return {raw,size:a.value !== 0 ? 100*raw/Math.abs(a.value) : null,unit:'%'};
  }
  // MAD is based solely on annual increments before the increment under inspection.
  function unusual(metric, series, last) {
    if (!last || !Number.isFinite(last.size)) return null;
    const prior = series.slice(1,-1).map((b,i)=>changed(metric,series[i],b)?.size).filter(Number.isFinite);
    if (prior.length < 5) return null;
    const center = median(prior), mad = median(prior.map(x=>Math.abs(x-center)));
    if (!mad) return null;
    const score = Math.abs(last.size-center)/(1.4826*mad);
    return score >= 3 ? {score, center, mad, n:prior.length} : null;
  }
  const themes = {
    finance: {hyp:'На номинальную выручку влияют цена, объем услуг и структура финансирования.', verify:'Сверить тариф, число договоров, субсидии и индексы цен по отчетным периодам.', consequence:'При сохранении динамики проверить покрытие постоянных расходов.'},
    research:{hyp:'Возможны перенос закрытия контрактов и изменения состава публикационного учета.', verify:'Сопоставить реестр договоров и даты актов либо выгрузки публикаций и правила учета.', consequence:'Уточнить обеспеченность научных проектов подтвержденными ресурсами.'},
    education:{hyp:'На итоговую численность одновременно влияют прием, выпуск, переводы и выбытие.',verify:'Разложить движение контингента по когортам и формам обучения, сверить баланс на начало и конец года.',consequence:'Пересчитать учебную нагрузку и объем договоров на следующий учебный год.'},
    staff:{hyp:'На ряд могут влиять вакансии, изменение долей ставок и состава учитываемых работников.',verify:'Сверить штатные ставки, занятость, вакансии и расчетную базу по подразделениям.',consequence:'Проверить обеспечение дисциплин и план замещения нагрузки.'},
    infrastructure:{hyp:'Измениться могли число поданных заявлений, доступность мест или правила учета нуждаемости.',verify:'Сопоставить списки нуждающихся, открытые места, ремонт и очередность по корпусам.',consequence:'Оценить доступность проживания в период заселения.'},
    international:{hyp:'Показатель зависит от стран набора, выпуска и перевода между программами.',verify:'Получить агрегаты обращений, приема и выпуска по стране и программе.',consequence:'Сверить доступность программ и сопровождение поступающих.'},
    dpo:{hyp:'Численность зависит от структуры коротких курсов и крупных договоров.',verify:'Проверить число потоков, повторных заказчиков и маржинальный доход каждой программы.',consequence:'Уточнить загрузку преподавателей и экономику следующего набора.'},
    management:{hyp:'Причины отклонения требуют объяснения владельца показателя.',verify:'Сверить отчет с контрольной точкой и владельцем мероприятия.',consequence:'Проверить срок контрольной точки и достаточность ресурсов.'}
  };
  // Directions here identify practical screening signals. User KPI directions are explicit.
  const up = new Set(['student_stock','full_time_stock','dpo_learners','foreign_student_stock','revenue_k_rub','off_budget_revenue_k_rub','research_k_rub','research_per_staff_k_rub','rinc_per_100_nprn','degreed_staff_share_pct']);
  function structuralChanges(metrics,year) {
    const rows=[];
    const get=(key,y)=>metrics.find(m=>m.key===key)?.values.find(x=>x.year===y&&Number.isFinite(x.value));
    const forms=[['full_time_stock','очная'],['evening_stock','очно-заочная'],['part_time_stock','заочная']];
    const totals=[get('student_stock',year-1),get('student_stock',year)];
    const components=forms.map(([key,title])=>({title,rows:[get(key,year-1),get(key,year)]}));
    if (totals.every(Boolean) && components.every(c=>c.rows.every(Boolean))) {
      const closed=totals.every((t,i)=>Math.abs(t.value-components.reduce((sum,c)=>sum+c.rows[i].value,0))<0.00001);
      const refs=sourceFor(...totals,...components.flatMap(c=>c.rows));
      rows.push({title:closed?'Движение контингента по формам обучения':'Расхождение в балансе форм обучения',domain:'education',refs,
        detail:closed?'Общее изменение '+sign(totals[1].value-totals[0].value)+' чел. Вклад по формам: '+components.map(c=>c.title+' '+sign(c.rows[1].value-c.rows[0].value)).join(', ')+'.':
        'Сумма численности по формам расходится с итогом хотя бы в одном году. Требуется сверить источники перед разложением изменения.',
        action:'Разложение описывает состав изменения между '+(year-1)+' и '+year+' годами. Причины выбытия или перехода устанавливаются по когортам.',source:describeSources(refs)});
    }
    const rev=[get('revenue_k_rub',year-1),get('revenue_k_rub',year)], ext=[get('off_budget_revenue_k_rub',year-1),get('off_budget_revenue_k_rub',year)];
    if (rev.every(x=>x&&x.value>0)&&ext.every((x,i)=>x&&x.value>=0&&x.value<=rev[i].value)) {
      const shares=ext.map((x,i)=>100*x.value/rev[i].value),refs=sourceFor(...rev,...ext);
      rows.push({title:'Доля внебюджетных источников',domain:'finance',refs,source:describeSources(refs),
        detail:f(shares[0])+'% → '+f(shares[1])+'% за '+(year-1)+'–'+year+' годы. Изменение '+sign(shares[1]-shares[0])+' п.п.',
        action:'Рассчитано как внебюджетные доходы / все доходы × 100. Для оценки устойчивости требуются сроки платежей и структура расходов.'});
    }
    return rows;
  }
  function summary(metric, year, cfg) {
    const s=metric.values.filter(x=>x.year<=year && Number.isFinite(x.value)).sort((a,b)=>a.year-b.year);
    const now=s.at(-1), prev=s.at(-2), previous=s.at(-3);
    if (!now) return null;
    const delta=changed(metric,prev,now), before=changed(metric,previous,prev), anomaly=unusual(metric,s,delta);
    const dir=metric.key==='dorm_unmet_need_pct' ? -1 : up.has(metric.key) ? 1 : 0;
    const adverse=dir !== 0 && delta && delta.raw*dir < 0;
    const persistent=adverse && before && before.raw*dir < 0;
    const magnitude=metric.unit==='%' ? cfg.pp : cfg.relative;
    const notable=delta && Number.isFinite(delta.size) && Math.abs(delta.size)>=magnitude;
    const reasons=[];
    if (persistent) reasons.push('два последовательных неблагоприятных годовых изменения');
    if (notable && adverse) reasons.push('превышен порог проверки ' + f(magnitude)+' '+delta.unit);
    const refs=sourceFor(now,delta ? prev:null,persistent ? previous:null,...(anomaly?s.slice(0,-2):[]));
    const trend=delta ? prev.year+' → '+now.year+' · '+f(prev.value)+' → '+f(now.value)+' '+metric.unit+(delta.size===null?' · нулевая база':' · '+sign(delta.size)+' '+delta.unit) : now.year+' · '+f(now.value)+' '+metric.unit;
    return {key:metric.key,title:metric.title,unit:metric.unit,definition:metric.definition,domain:metric.domain,year:now.year,
      last:now,prev,delta,refs,source:describeSources(refs),detail:trend,anomaly,reasons,persistent:Boolean(persistent),notable:Boolean(notable),
      risk:year===now.year && reasons.length>0,observed:now.year===year,calculated:now.status==='calculated'};
  }
  function peerRows(ctx, metrics, group) {
    if(ctx.org!=='ssla') return [];
    return ctx.data.comparisons.filter(b=>b.year===ctx.year && b.groupId===group).map(b=>{
      const obs=metrics.find(m=>m.key===b.key)?.values.find(x=>x.year===b.year);
      const own=obs?.value ?? b.value;
      const diff=b.median-own, dir=b.key==='dorm_unmet_need_pct' ? -1 : 1;
      const variants=ctx.data.comparisons.filter(x=>x.year===b.year && x.key===b.key);
      const adverse=dir*diff>0;
      const nAgree=variants.filter(x=>Math.sign((x.median-own)*dir)===Math.sign(diff*dir)).length;
      const refs=sourceFor(obs,b);
      const gapUnit=b.unit==='%'?'п.п.':b.unit;
      return {...b,domain:domainOf(b),own,adverse,diff,variants,nAgree,gapUnit,refs,source:describeSources(refs),
        detail:'Академия '+f(own)+' · медиана '+f(b.median)+' '+b.unit+' · '+b.group,
        gap:Math.abs(diff),unitName:gapUnit,stable:nAgree===variants.length && variants.length>1};
    });
  }
  const instructions = {
    revenue_per_weighted_student_k_rub:{
      title:'Разобрать доход на приведенного студента по источникам',
      audience:'Финансовое управление и руководители программ', need:'Тарифы, субсидии, структура форм обучения, договоры и платежи за один период.',
      action:'Собрать сверку по трем статьям: субсидия, платные программы, прочие договоры. Для двух сопоставимых программ разложить доход на цену и объем.',
      criterion:'Сверка воспроизводит итоговую выручку и выявляет конкретный изменяемый параметр.',
      gate:'Различие в субсидиях или весах контингента может объяснить разрыв целиком.',control:'Проверить договорные условия и утвержденные тарифы до изменения цены.'},
    dorm_unmet_need_pct:{
      title:'Проверить возможность повторного распределения свободных мест',
      audience:'Студгородок и управление по работе с обучающимися',need:'Обезличенные заявки и отказы, акты готовности комнат, доступные койко-места по датам.',
      action:'Свести очередь и фактически доступные места на одну дату, отделить ремонт от незаселения и проверить повторное предложение мест.',
      criterion:'Число подходящих свободных мест при наличии подтвержденной очереди.',
      gate:'Если свободных подходящих мест нет, организационный резерв равен нулю.',control:'Проверить порядок заселения и основания приоритета.'},
    research_per_staff_k_rub:{
      title:'Проверить портфель прикладных юридических исследований',
      audience:'Научное управление и заведующие кафедрами',need:'Темы завершенных работ, доступные исследовательские часы, заявки и подтвержденные запросы организаций.',
      action:'Сопоставить темы кафедр с документированными запросами внешних организаций. Для совпадения подготовить паспорт задания с трудоемкостью и условиями приемки.',
      criterion:'Хотя бы один подтвержденный запрос, исполнитель и положительный остаток после прямых расходов.',
      gate:'Число степеней не измеряет свободное время и платежеспособный спрос.',control:'Уточнить права на результаты и порядок заключения договора.'},
    rinc_per_100_nprn:{
      title:'Сверить публикационный учет кафедр с профилями РИНЦ',
      audience:'Научное управление и библиотека',need:'Списки DOI и РИНЦ, профили авторов, отчетные периоды, правила принадлежности публикаций.',
      action:'Сопоставить уникальные записи по авторам и аффилиации, отделить ошибки учета от различий в типах изданий.',
      criterion:'Перечень подтвержденных расхождений с идентификатором каждой записи.',
      gate:'При корректной атрибуции резерв исправления записей отсутствует.',control:'Проверить условия исправления записей у оператора базы.'},
    foreign_student_share_pct:{
      title:'Найти этап потери иностранных поступающих',
      audience:'Международная служба и приемная комиссия',need:'Обезличенные числа обращений, комплектных заявлений, допусков и зачислений по одной когорте.',
      action:'Для одного направления построить воронку по стране и языку, затем проверить причины отказов на этапе с наибольшей потерей поступающих.',
      criterion:'Есть повторяемый устранимый барьер, подтвержденный обращениями поступающих.',
      gate:'Разные профили программ и страны приема ограничивают сравнение.',control:'Сверить правила приема, признания образования и обработки заявлений.'},
    degreed_staff_share_pct:{
      title:'Проверить потребность в программах подготовки кадров',
      audience:'Кадровая служба и руководители кафедр',need:'Ставки, планы аттестаций, прогноз замещения, доступные наставники.',
      action:'Выделить дисциплины с риском дефицита квалификации на горизонте учебного плана.',
      criterion:'Подтверждено пересечение кадрового дефицита с обязательной нагрузкой.',
      gate:'Доля степеней не раскрывает распределение специалистов по дисциплинам.',control:'Сверить квалификационные требования конкретных дисциплин.'}
  };
  function makeOpportunity(b) {
    const p=instructions[b.key]; if (!p || !b.adverse) return null;
    return { ...p,key:b.key,domain:b.domain,year:b.year,refs:b.refs,source:b.source,detail:b.detail,
      basis:'Направление разрыва совпало у '+b.nAgree+' из '+b.variants.length+' групп. Абсолютный разрыв с выбранной медианой '+f(b.gap)+' '+b.gapUnit+'.',
      demand:'Внешний спрос требуется подтвердить отдельно.',cost:null,effect:null,stage:b.stable?'Устойчивое различие':'Чувствительно к группе',type:'Сравнение с аналогами'};
  }
  function kpiSignals(ctx) {
    const items=[];
    for (const k of ctx.state?.kpis || []) {
      const explicit=k.plans?.find(p=>p.year===ctx.year);
      const plan=explicit || (k.targetYear===ctx.year?{year:k.targetYear,value:k.target}:null);
      const fact=k.facts?.find(p=>p.year===ctx.year);
      if (!plan || !fact || !Number.isFinite(plan.value) || !Number.isFinite(fact.value)) continue;
      if ((fact.value-plan.value)*(k.direction==='down'?-1:1)>=0) continue;
      const refs=sourceFor(fact,{source:'Локальный план KPI'});
      items.push({key:'kpi-'+k.id,kpiId:k.id,title:k.name,year:ctx.year,unit:k.unit,domain:'management',source:describeSources(refs),refs,
        detail:'План '+f(plan.value)+' · факт '+f(fact.value)+' '+k.unit+' · отклонение '+sign(fact.value-plan.value)+' '+k.unit+'.',
        rule:'Нарушена утвержденная пользователем граница KPI.',priority:0,kind:'Отклонение от плана',impact:'Под угрозой контрольная точка программы развития.',action:'Сверить объяснение ответственного и меры на следующий период.'});
    }
    return items;
  }
  function analyze(ctx, options={}) {
    const cfg={relative:10,pp:1,...options};
    const metrics=ctx.metrics().map(m=>({...m,domain:domainOf(m)}));
    const summaries=metrics.map(m=>summary(m,ctx.year,cfg)).filter(Boolean);
    const peers=peerRows(ctx,metrics,options.group || primaryGroup);
    const signals=kpiSignals(ctx);
    for(const s of summaries.filter(s=>s.risk || (s.observed && s.anomaly))) {
      const t=themes[s.domain] || themes.management;
      const extra=s.anomaly?'Необычная величина изменения. |Δ − медиана| / (1,4826 × MAD) = '+f(s.anomaly.score)+' при пороге 3; предыдущих годовых изменений '+s.anomaly.n+'.':'';
      signals.push({...s,kind:s.risk?'Неблагоприятная динамика':'Проверка сопоставимости',rule:[...s.reasons,extra].filter(Boolean).join('. '),
        priority:s.persistent?1:s.risk?2:3,impact:s.risk?t.consequence:'Разрыв в методике может изменить вывод о динамике.',action:t.verify});
    }
    signals.sort((a,b)=>a.priority-b.priority || a.title.localeCompare(b.title,'ru'));
    const opportunities=peers.map(makeOpportunity).filter(Boolean);
    const dpo=summaries.find(s=>s.key==='dpo_learners' && s.observed && s.delta?.raw>0);
    if(dpo) opportunities.push({key:dpo.key,domain:dpo.domain,year:dpo.year,title:'Проверить спрос на повторный поток ДПО',audience:'Институт ДПО и руководители программ',
      need:'Численность и стоимость по потоку, обращения без зачисления, свободные часы и подтвержденные заявки.',action:'Выбрать курс с повторными заявками, сверить свободные часы преподавателя и рассчитать порог безубыточности дополнительной группы.',
      criterion:'Число подтвержденных слушателей покрывает порог безубыточности при доступной аудитории.',gate:'Изменение общей численности может быть связано с единичным договором.',
      control:'Сверить утвержденную программу и условия договора.',refs:dpo.refs,source:dpo.source,detail:dpo.detail,basis:'Прирост к предыдущему году '+f(dpo.delta.raw)+' чел.',
      demand:'Наблюдается прошлый объем обучения. На следующий поток нужны подтвержденные заявки.',cost:null,effect:null,stage:'Проверить спрос',type:'Динамика контингента'});
    return {signals,summaries,peers,opportunities,structure:structuralChanges(metrics,ctx.year)};
  }
  function render(page, root, ctx) {
    const e=ctx.esc, p={...ctx.params};
    let domain=Object.hasOwn(labels,p.domain)?p.domain:'all', group=primaryGroup, relative=10, pp=1;
    let question='', filterStage='all', filterFeasibility='all', maxCost='',maxMonths='',minPriority='',minEffect='';
    const select=(key,label,options,choice)=>'<label class="field"><span>'+e(label)+'</span><select data-dg="'+key+'">'+options.map(([k,v])=>'<option value="'+e(k)+'"'+(k===choice?' selected':'')+'>'+e(v)+'</option>').join('')+'</select></label>';
    const block=(label,content)=>'<div><strong>'+e(label)+'</strong><p>'+e(content)+'</p></div>';
    const tag=t=>'<span class="tag">'+e(t)+'</span>';
    const none=t=>'<p class="empty">'+e(t)+'</p>';
    const button=(target,label,object={})=>'<button type="button" class="btn" data-dg-nav="'+e(target)+'" data-payload="'+e(JSON.stringify(object))+'">'+e(label)+'</button>';
    function references(refs) {
      return (refs || []).map(x=>{
        let href='';
        try { const u=new URL(String(x.url)); if (['https:','http:'].includes(u.protocol)) href=u.href; } catch {}
        return href?'<a target="_blank" rel="noopener noreferrer" href="'+e(href)+'">'+e(x.source)+'</a>':e(x.source);
      }).join(' · ');
    }
    const notes=refs=>'<p class="muted"><small>Основание · '+references(refs)+'</small></p>';
    const reviewKey=x=>[ctx.org,ctx.year,x.key].join('|');
    const review=x=>ctx.state.settings?.opportunityReviews?.[reviewKey(x)] || {};
    const field=(k,title,val,extras='')=>'<label class="field"><span>'+e(title)+'</span><input name="'+e(k)+'" '+extras+' value="'+e(val ?? '')+'"></label>';
    function inDomain(x) {return domain==='all' || x.domain===domain;}
    function diagnosticCards(a) {
      const current=a.summaries.filter(inDomain);
      if(!current.length) return none('Нет ряда наблюдений по выбранному направлению и году. Нужны данные о результате, его определении и периоде учета.');
      const structure=a.structure.filter(inDomain).map(x=>'<aside class="note"><strong>'+e(x.title)+'</strong><p>'+e(x.detail)+'</p><details><summary>Расчет и источники</summary><p>'+e(x.action)+'</p>'+notes(x.refs)+'</details></aside>').join('');
      return structure+current.map(x=>{
        const t=themes[x.domain] || themes.management;
        const b=a.peers.find(b=>b.key===x.key);
        const change=!x.observed?'Последний доступный период':x.delta?x.delta.raw===0?'Без изменения':x.delta.raw>0?'Рост':'Снижение':'Одно наблюдение';
        const conclusion=x.risk?x.reasons.join('. '):x.anomaly?'Необычная величина годового изменения':change;
        return '<details class="panel"><summary><strong>'+e(x.title)+'</strong> '+tag(change)+'<p class="number">'+e(f(x.last.value)+' '+x.unit)+'</p><small>'+e(x.detail)+'</small></summary><div class="stack">'+
          block('Определение',x.definition || x.title)+block('Диагностический вывод',conclusion)+block('Сравнительная база',b?b.detail:'За выбранный год сопоставимой группы для показателя нет.')+
          block('Гипотеза для проверки',t.hyp)+block('Следующее действие',t.verify)+block('Надежность',x.last.status==='user'?'Локальное наблюдение пользователя. Требуется сверка с первичным документом.':x.calculated?'Расчет по сопоставительному массиву. Вывод ограничен составом группы.':'Описательный вывод по указанным годам. Для причинного вывода требуются дополнительные данные.')+
          notes(x.refs)+'<div class="toolbar">'+button('forecast','Рассчитать прогноз',{metric:x.key})+button('kpis','Задать KPI',{metric:x.key,name:x.title,source:x.source})+'</div></div></details>';
      }).join('');
    }
    function peerCards(a) {
      const rows=a.peers.filter(inDomain);
      if(!rows.length) return none('Сопоставимого наблюдения за выбранный год и направление нет. Доступны срезы СГЮА за 2022–2024 годы.');
      const description='Четыре профильных головных вуза: МГЮА, УрГЮУ, ВГУЮ и РГУП. Ближайшие аналоги отобраны по масштабу контингента, доле очников, доле юридического профиля и магистратуры за 2020–2022 годы. Расстояния стандартизированы. Столичность, учредитель и структура расходов могут различаться.';
      return '<details class="note"><summary>Как сформирована группа сравнения</summary><p>'+e(description)+'</p></details>'+rows.map(b=>{
        const title=b.adverse?'Проверить предпосылки':'Преимущество или паритет';
        const check=instructions[b.key];
        return '<details class="panel"><summary><strong>'+e(b.title)+'</strong> '+tag(title)+'<p>'+e(b.detail)+'</p></summary><div class="stack">'+
          block('Показатель',b.definition)+block('Расхождение',f(b.gap)+' '+b.gapUnit+' по модулю. Группа: '+b.group+', n = '+b.n+'. Диапазон от '+f(b.min)+' до '+f(b.max)+' '+b.unit+'.')+
          '<div class="table-wrap"><table><thead><tr><th>Группа</th><th>Медиана</th><th>Медиана минус Академия</th></tr></thead><tbody>'+b.variants.map(x=>'<tr><td>'+e(x.group)+'</td><td>'+e(f(x.median)+' '+x.unit)+'</td><td>'+e(sign(x.median-b.own)+' '+b.gapUnit)+'</td></tr>').join('')+'</tbody></table></div>'+
          block('Ограничения интерпретации',check?.gate || 'Нужна проверка состава ресурсов и сопоставимости учета.')+
          (b.adverse&&check?block('Необходимые сведения',check.need)+block('Условие признания резерва',check.criterion):'')+
          block('Достижимый эффект','Нет данных для оценки изменения результата от действий Академии.')+notes(b.refs)+
          (b.adverse?button('opportunities','Исследовать возможность',{domain:b.domain,metric:b.key}):'')+'</div></details>';
      }).join('');
    }
    function riskCards(a) {
      const records=a.signals.filter(inDomain);
      if(!records.length) return none('На выбранном срезе правила предупреждения не сработали. Для сравнения нужны смежные наблюдения или план и факт KPI за один год.');
      return records.map(s=>'<details class="panel"><summary>'+tag(s.kind)+' <strong>'+e(s.title)+'</strong><p>'+e(s.detail)+'</p></summary><div class="stack">'+
        block('Основание',s.rule)+block('Период контроля',s.year+' · наблюдение. Контроль при следующем поступлении данных.')+block('Возможное последствие',s.impact)+
        block('Проверка и реагирование',s.action)+block('Стоимость мер','Нет данных до оценки трудоемкости и бюджета.')+notes(s.refs)+
        '<div class="toolbar">'+button('projects','Назначить мероприятие',{name:s.action,source:s.source,kpiId:s.kpiId||''})+(s.kpiId?button('kpis','Открыть KPI',{kpiId:s.kpiId}):button('forecast','Открыть модель',{metric:s.key}))+'</div></div></details>').join('');
    }
    function opportunityCards(a) {
      const records=a.opportunities.filter(inDomain).filter(x=>!p.metric||p.metric===x.key||!a.opportunities.some(y=>y.key===p.metric)).filter(x=>{
        const r=review(x);
        return (filterStage==='all'||filterStage===x.stage) && (filterFeasibility==='all'||filterFeasibility===(r.feasibility||'unassessed')) && (maxCost===''|| (r.cost!=null && r.cost<=Number(maxCost))) &&
          (maxMonths===''|| (r.months!=null && r.months<=Number(maxMonths))) &&
          (minPriority===''|| (r.priority!=null && r.priority>=Number(minPriority))) &&
          (minEffect===''|| (r.effect!=null && r.effect>=Number(minEffect)));
      });
      if(!records.length) return none('Возможностей, удовлетворяющих выбранным условиям, нет. При числовом фильтре учитываются только заполненные экспертные оценки.');
      return records.map(x=>{
        const r=review(x);
        return '<details class="panel"'+(p.metric===x.key?' open':'')+'><summary>'+tag(x.stage)+' <strong>'+e(x.title)+'</strong><p>'+e(x.detail)+'</p></summary><div class="stack">'+
          block('Почему предложение появилось',x.basis)+block('Исполнители и аудитория',x.audience)+block('Спрос',x.demand)+block('Потребность в данных и ресурсах',x.need)+
          block('Первое действие',x.action)+block('Критерий подтверждения',x.criterion)+block('Ограничения и риск',x.gate)+block('Предмет правовой проверки',x.control)+
          block('Осуществимость',feasibility[r.feasibility]||feasibility.unassessed)+block('Стоимость, срок и результат',r.reason ? 'Оценка пользователя: '+(r.cost!=null?f(r.cost)+' руб.':'затраты не оценены')+' · '+(r.months!=null?f(r.months)+' мес.':'срок не указан')+' · '+(r.effect!=null?f(r.effect)+' руб. эффекта':'денежный эффект не оценен')+'. '+r.reason:'Нет данных. Оценку можно внести после проверки предпосылок.')+
          notes(x.refs)+'<details class="note"><summary>Внести экспертную оценку</summary><form data-review="'+e(x.key)+'" class="stack"><div class="grid2">'+
          field('cost','Прямые затраты, руб.',r.cost,'type="number" step="any" min="0"')+field('months','Срок, месяцев',r.months,'type="number" min="1" step="1"')+
          field('effect','Ожидаемый денежный эффект, руб.',r.effect,'type="number" step="any"')+field('priority','Стратегическая значимость, 1–3',r.priority,'type="number" min="1" max="3" step="1"')+'</div>'+
          '<label class="field"><span>Осуществимость по данным подразделения</span><select name="feasibility">'+Object.entries(feasibility).map(([v,n])=>'<option value="'+e(v)+'"'+((r.feasibility||'unassessed')===v?' selected':'')+'>'+e(n)+'</option>').join('')+'</select></label>'+
          '<label class="field"><span>Основание, осуществимость и источник оценки</span><textarea name="reason" maxlength="800" required>'+e(r.reason||'')+'</textarea></label><button class="btn" type="submit">Сохранить оценку</button><output role="status"></output></form></details>'+
          button('projects','Включить проверку в план',{name:x.title,source:x.source})+'</div></details>';
      }).join('');
    }
    function decisionControls(a) {
      return '<form class="panel stack" data-question><label class="field"><span>Управленческий вопрос</span><input name="question" type="search" maxlength="240" required value="'+e(question)+'" placeholder="Например, где проверить резервы научной работы?"></label><button type="submit" class="btn primary">Разобрать вопрос</button></form>'+
        (question?answerHtml(a):'<p class="note">Задай предмет и задачу. Советник ищет подходящие расчеты среди наблюдений выбранного года, рисков, возможностей и локальных KPI.</p>');
    }
    function answerHtml(a) {
      const ans=answer(question,a,ctx,domain);
      return '<section class="panel stack" aria-live="polite"><h3>'+e(ans.title)+'</h3><p>'+e(ans.note)+'</p>'+
        ans.items.map(x=>'<div class="note"><strong>'+e(x.title)+'</strong><p>'+e(x.detail)+'</p>'+(x.action?'<p>'+e(x.action)+'</p>':'')+notes(x.refs)+'</div>').join('')+
        (ans.page?button(ans.page,'Открыть рабочий расчет',{domain:ans.domain||domain,metric:ans.metric||''}):'')+'</section>';
    }
    function paint(focus) {
      const a=analyze(ctx,{group,relative,pp});
      let controls=select('domain','Направление',[['all','Все направления'],...Object.entries(labels)],domain);
      if(['opportunities','reserves'].includes(page)) {
        const groups=[...new Map(ctx.data.comparisons.map(x=>[x.groupId,x.group])).entries()];
        controls+=select('group','Сравнительная группа',groups,group);
      }
      if(page==='risks') controls+=select('relative','Порог изменения, %',[5,10,20,30].map(v=>[String(v),String(v)]),String(relative))+select('pp','Порог доли, п.п.',[0.5,1,2,5].map(v=>[String(v),f(v)]),String(pp));
      let extra='';
      if(page==='opportunities'){
        extra='<details class="note"><summary>Критерии отбора</summary><form class="toolbar" data-filters>'+
          select('stage','Основание',[['all','Любое'],...Array.from(new Set(a.opportunities.map(x=>x.stage))).map(s=>[s,s])],filterStage)+
          select('feasibility','Осуществимость',[['all','Любая'],...Object.entries(feasibility)],filterFeasibility)+
          field('cost','Затраты до, руб.',maxCost,'type="number" min="0" step="any"')+field('months','Срок до, месяцев',maxMonths,'type="number" min="1"')+
          field('priority','Значимость от, 1–3',minPriority,'type="number" min="1" max="3"')+field('effect','Эффект от, руб.',minEffect,'type="number" step="any"')+
          '<button type="submit" class="btn">Применить</button></form></details>';
      }
      const main=page==='risks'?riskCards(a):page==='reserves'?peerCards(a):page==='opportunities'?opportunityCards(a):page==='advisor'?decisionControls(a):diagnosticCards(a);
      root.innerHTML='<div class="stack" aria-label="'+e(names[page])+'"><div class="toolbar">'+controls+'</div>'+extra+main+'</div>';
      root.querySelectorAll('[data-dg]').forEach(node=>node.addEventListener('change',()=>{
        const k=node.dataset.dg,v=node.value;
        if(k==='domain') {domain=v;delete p.metric;} if(k==='group')group=v; if(k==='relative')relative=Number(v); if(k==='pp')pp=Number(v);
        if(k==='stage'){filterStage=v;return;} if(k==='feasibility'){filterFeasibility=v;return;} paint(k);
      }));
      root.querySelectorAll('[data-dg-nav]').forEach(b=>b.addEventListener('click',()=>ctx.go(b.dataset.dgNav,JSON.parse(b.dataset.payload))));
      root.querySelector('[data-filters]')?.addEventListener('submit',ev=>{
        ev.preventDefault(); const fd=new FormData(ev.currentTarget);
        maxCost=fd.get('cost');maxMonths=fd.get('months');minPriority=fd.get('priority');minEffect=fd.get('effect');paint();
      });
      root.querySelector('[data-question]')?.addEventListener('submit',ev=>{ev.preventDefault();question=String(new FormData(ev.currentTarget).get('question')).trim(); paint();root.querySelector('[aria-live]')?.scrollIntoView({block:'nearest'});});
      root.querySelectorAll('form[data-review]').forEach(form=>form.addEventListener('submit',ev=>{
        ev.preventDefault(); const x=a.opportunities.find(r=>r.key===form.dataset.review); if(!x)return;
        const fd=new FormData(form), r={reason:String(fd.get('reason')||'').trim(),feasibility:String(fd.get('feasibility')||'unassessed')};
        const status=form.querySelector('output');
        if(!r.reason) {status.textContent='Укажи основание оценки.';return;}
        for(const k of ['cost','effect','months','priority']) {const v=fd.get(k);r[k]=v===''?null:Number(v);}
        if([r.cost,r.effect,r.months,r.priority].some(v=>v!==null&&!Number.isFinite(v))) {status.textContent='Проверь числовые поля.';return;}
        ctx.state.settings ||= {}; const previous=ctx.state.settings.opportunityReviews;
        try {
          ctx.state.settings.opportunityReviews={...previous,[reviewKey(x)]:r};
          ctx.save('Экспертная оценка возможности: '+x.title);
          paint(); const target=Array.from(root.querySelectorAll('form[data-review]')).find(el=>el.dataset.review===x.key);
          const card=target?.closest('details.panel'); if(card)card.open=true; ctx.toast('Экспертная оценка сохранена.');
        } catch {ctx.state.settings.opportunityReviews=previous;status.textContent='Запись не сохранена. Проверь доступность локального хранилища.';}
      }));
      if(focus)root.querySelector('[data-dg="'+focus+'"]')?.focus();
    }
    paint();
  }
  function answer(question, a, ctx, selectedDomain='all') {
    const q=String(question).toLocaleLowerCase('ru').replace(/ё/g,'е');
    const words = q.match(/[а-яa-z0-9]+/g) || [];
    const domains=Object.entries({
      research:/наук|науч|публикац|ринц|ниокр|грант|исследован/, finance:/доход|финанс|выручк|бюджет|денежн|экономик|стоимост/,
      infrastructure:/общежит|инфрастр|мест.*прожив/, staff:/кадр|преподава|сотрудник|квалифик|ппс/,
      education:/контингент|образовани|студент|обучени/, international:/иностран|международ/,dpo:/дпо|переподготов|повышения квалификации/,
      management:/мероприят|дорожн|исполнен|kpi|кпи|проект/
    }).filter(([,re])=>re.test(q)).map(([d])=>d);
    const filter=x=>(selectedDomain==='all'||selectedDomain===x.domain) && (domains.length===0||domains.includes(x.domain));
    const unknown={title:'Недостаточно данных для ответа',note:'Укажи измеримый показатель, направление или задачу. Для отсутствующего показателя понадобится источник и методика измерения.',items:[],page:'data'};
    if(/распредел|оптим|портфел/.test(q) && /руб|млн|миллион|бюджет|ресурс/.test(q))
      return {title:'Проверить достижимость при ресурсном ограничении',note:'Для выбора альтернатив нужны стоимость и ожидаемый результат каждого воздействия. Перенеси ограничение в стратегический расчет и задай подтвержденные границы эффекта.',items:[],page:'strategy'};
    if(/срок|корректиров|исполн|мероприяти|проект/.test(q) && /мероприяти|проект|программ[а-я]* развити|исполнени/.test(q)){
      const projects=(ctx.state.projects||[]).filter(p=>(!p.org||p.org===ctx.org)&&p.status!=='done');
      const now=new Date(),today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
      const flagged=projects.filter(p=>p.status==='paused'||p.due<today||(p.nextCheck && p.nextCheck<=today));
      return {title:'Контроль исполнения на '+today,note:'Проверены незавершенные мероприятия локального реестра, сроки и даты ближайшего контроля. Требуют внимания: '+flagged.length+'.',
        items:flagged.slice(0,8).map(p=>({title:p.name,detail:(p.status==='paused'?'Приостановлено. ':'')+'Срок '+p.due+'. Выполнено '+f(p.progress)+'%.',action:'Владелец: '+(p.owner||'нет данных'),refs:[{source:'Локальный реестр мероприятий'}]})),page:'projects'};
    }
    const peer=window.UFSectorSeries?.orgs.find(o=>o.id!==ctx.org && q.includes(o.short.toLocaleLowerCase('ru')));
    if(peer) {
      const row=peer.rows.find(r=>r[0]===ctx.year), peerKeys=window.UFSectorSeries.keys;
      const items=(!row?[]:a.summaries.filter(s=>filter(s)&&s.observed&&peerKeys.includes(s.key)).map(s=>{
        const i=peerKeys.indexOf(s.key),unit=window.UFSectorSeries.meta[s.key]?.[1];
        const raw=row[i+1]; if(!Number.isFinite(raw))return null;
        const val=unit===s.unit?raw:unit==='тыс. руб.'&&s.unit==='млн руб.'?raw/1000:null; if(val===null)return null;
        return {title:s.title,detail:'Академия '+f(s.last.value)+' · '+peer.short+' '+f(val)+' '+s.unit+'.',action:themes[s.domain]?.verify,refs:sourceFor(...s.refs,{source:'Мониторинг ГИВЦ · '+peer.short,url:row.at(-1)})};
      }).filter(Boolean)).slice(0,8);
      return {title:'Сопоставление с '+peer.short,note:'Сравнение за '+ctx.year+' год. Достижимый эффект требует проверки ресурсов и условий. Сопоставимых показателей в ответе: '+items.length+'.',items,page:'sectors'};
    }
    let candidates, title, page, note;
    if(/риск|угроз|отклонен|ухудш|снижа|сокраще/.test(q)) {
      candidates=a.signals;title='Основания для проверки риска';page='risks';
      note='Год наблюдения '+ctx.year+'. Правило обнаруживает отклонение или смену динамики. Для оценки будущих лет открой прогноз по конкретному показателю.';
    } else if(/резерв|потенциал|возможност|точк[аи] роста|увелич|улучш|разви[тл]|выраст/.test(q)){
      candidates=a.opportunities;title='Проверяемые возможности';page='opportunities';
      note='По каждой позиции приведены наблюдение и первый шаг проверки. Бюджет и эффект можно зафиксировать после подтверждения.';
    } else if(/прогноз|будет|ожида|перспектив|через|20[3-9][0-9]/.test(q)) {
      candidates=a.summaries.filter(s=>s.observed);title='Исходные ряды для прогноза';page='forecast';note='Выбери показатель и горизонт в вычислительном модуле. В сводке приведены исходные наблюдения.';
    } else {
      candidates=a.summaries;title='Наблюдения по вопросу';page='diagnosis';note='Используется фактический ряд до '+ctx.year+' года и сведения об источнике.';
    }
    let matches=candidates.filter(filter);
    function relevance(x) {
      const descriptor=[x.title,x.key].join(' ').toLocaleLowerCase('ru').replace(/ё/g,'е');
      return words.filter(w=>w.length>=4 && descriptor.includes(w.slice(0,Math.min(w.length,5)))).length;
    }
    matches=matches.map(x=>[x,relevance(x)]).sort((a,b)=>b[1]-a[1]);
    if(page==='diagnosis'&&!domains.length) matches=matches.filter(([,score])=>score>0);
    if(!matches.length) return {...unknown,note:'В выбранном срезе нет подходящих оснований. '+unknown.note};
    if(page==='forecast' && window.UFForecast){
      const target=q.match(/(?:^|\D)(20\d{2})(?:\D|$)/)?.[1];
      const interval=q.match(/(?:через|на|ближайшие)\s+(\d+|один|два|три|четыре|пять|десять)\s+(?:год|лет)/)?.[1];
      const verbal={один:1,два:2,три:3,четыре:4,пять:5,десять:10};
      const h=target?Number(target)-ctx.year:interval?verbal[interval]||Number(interval):1;
      const specific=matches.filter(([,score])=>score>0);
      const pool=specific.length?specific:matches;
      const results=[];
      for(const [x] of pool){
        const m=ctx.metrics().find(m=>m.key===x.key); if(!m)continue;
        const r=window.UFForecast.calculate(m,{end:ctx.year,horizon:h,org:ctx.org});
        if(r.status!=='forecast')continue;
        const final=r.points.at(-1);
        results.push({...x,detail:'Прогноз на '+final.year+' год: '+f(final.value)+' '+stop(x.unit)+' База '+ctx.year+' года: '+f(x.last.value)+' '+stop(x.unit),
          action:r.label+'. Локальная ретроспектива: '+r.backtest.n+' проверок, средняя абсолютная ошибка '+f(r.backtest.mae)+' '+stop(x.unit)});
      }
      return {title:results.length?'Расчет прогноза':'Прогностический расчет недоступен',
        note:results.length?'Исходный год '+ctx.year+', горизонт '+h+' г. Результат условен относительно устойчивости ряда.':'Для выбранного показателя и горизонта нет проверенного прогноза. Условную траекторию можно построить с явным годовым темпом.',
        items:results.slice(0,6),page,metric:results[0]?.key||pool[0]?.[0].key,domain:domains[0]};
    }
    return {title,note,items:matches.slice(0,6).map(([x])=>x),page,domain:domains[0]};
  }
  window.UFDiagnosis={render,analyze,answer};
})();
