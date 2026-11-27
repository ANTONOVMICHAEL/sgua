/* UniFuture OS. Conditional economics and exhaustive, resource-constrained portfolio search. */
(() => {
  'use strict';
  const ROLES = {base:'Без вмешательства', decision:'Предлагаемое решение', alternative:'Альтернатива', stress:'Неблагоприятная среда'};
  const TYPES = {program:'Образовательная программа', dpo:'Программа ДПО', service:'Новый платный проект'};
  const MAX = 1e15;
  // Tolerance covers last-bit binary rounding only; the inputs are scenario estimates.
  const gt=(a,b)=>a-b>8*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
  const ge=(a,b)=>!gt(b,a);
  function text(value, label) {
    if (typeof value !== 'string' || !value.trim() || value.length > 2000) throw Error('Заполни поле «' + label + '» (до 2000 знаков).');
    return value.trim();
  }
  function num(value, label, min = 0, max = MAX, integer = false) {
    if (typeof value === 'string') value = value.trim().replace(/\s/g,'').replace(',','.');
    if (value === '' || value == null || !['number','string'].includes(typeof value) || !Number.isFinite(Number(value))) throw Error('Укажи число в поле «' + label + '».');
    const n = Number(value);
    if (n < min || n > max || (integer && !Number.isInteger(n))) throw Error('Проверь диапазон поля «' + label + '» (' + min.toLocaleString('ru') + '–' + max.toLocaleString('ru') + (integer ? ', целое число' : '') + ').');
    return n;
  }
  function limitResults(values) {
    if (values.some(v=>!Number.isFinite(v) || Math.abs(v)>MAX)) throw Error('Суммы превышают точность модели. Проверь размерность исходных значений.');
  }
  const FIELDS = {
    volume:['Платные участники в год, чел.',0,10000000,true],
    price:['Цена за участника за год, руб.',0,1e9],
    variable:['Переменные расходы на участника, руб.',0,1e9],
    fixed:['Постоянные годовые расходы без ФОТ, руб.',0,1e14],
    payroll:['Постоянный годовой ФОТ с начислениями, руб.',0,1e14],
    collection:['Доля оплаты в том же году, %',0,100],
    investment:['Первоначальные инвестиции, руб.',0,1e14],
    term:['Срок проекта, лет',1,50,true],
    rate:['Годовая ставка дисконтирования, %',0,100]
  };
  const CFIELDS = {
    opening:['Свободный остаток на начало, руб.',-1e14,1e14],
    tuition:['Поступившие платежи за обучение, руб.'],dpo:['Поступления от ДПО, руб.'],
    research:['Поступления по НИОКР, руб.'],grant:['Полученные гранты, руб.'],budget:['Бюджетное финансирование, руб.'],
    other:['Прочие поступления, руб.'],restricted:['Целевые поступления в составе указанных сумм, руб.'],
    payroll:['Выплаты персоналу с начислениями, руб.'],operating:['Прочие операционные выплаты, руб.'],
    capex:['Инвестиционные выплаты, руб.'],debt:['Погашение финансовых обязательств, руб.'],
    restrictedPaid:['Выплаты из целевых средств в составе указанных сумм, руб.'],openingRestricted:['Целевой остаток на начало, руб.']
  };
  function parseFields(values, defs) {
    const out = {};
    for (const [k,args] of Object.entries(defs)) out[k]=num(values?.[k], ...args);
    return out;
  }
  function program(raw) {
    const x = parseFields(raw,FIELDS);
    const count=x.volume, contribution=x.price-x.variable, overhead=x.fixed+x.payroll;
    const billed=count*x.price, receipts=billed*x.collection/100, expenses=overhead+count*x.variable;
    const operating=billed-expenses, annualCash=receipts-expenses;
    let npv=-x.investment;
    for(let i=1;i<=x.term;i++) npv+=annualCash/(1+x.rate/100)**i;
    const breakEven = contribution>0 ? Math.ceil(overhead/contribution-4*Number.EPSILON*Math.max(1,overhead/contribution)) : overhead===0 ? 0 : null;
    const payback=x.investment===0 ? 0 : annualCash>0 && annualCash*x.term>=x.investment ? x.investment/annualCash : null;
    limitResults([billed,receipts,expenses,operating,annualCash,npv,billed-receipts,contribution*count]);
    return {billed,receipts,unpaid:billed-receipts,expenses,contribution:contribution*count,unitContribution:contribution,
      operating,annualCash,breakEven,payback,npv,horizon:x.term};
  }
  function cash(raw) {
    const x=parseFields(raw,CFIELDS);
    const receipts=x.tuition+x.dpo+x.research+x.grant+x.budget+x.other;
    const paid=x.payroll+x.operating+x.capex+x.debt;
    if(gt(x.restricted,receipts) || gt(x.restrictedPaid,paid)) throw Error('Целевая часть превышает общую сумму поступлений или выплат.');
    const restricted=x.openingRestricted+x.restricted-x.restrictedPaid;
    if(gt(0,restricted)) throw Error('Целевые выплаты превышают доступные целевые средства.');
    const free=x.opening+receipts-x.restricted-paid+x.restrictedPaid;
    limitResults([receipts,paid,free,restricted,free+restricted]);
    return {receipts,paid,free,restricted,closing:free+restricted,deficit:Math.max(0,-free)};
  }
  const LIMITS = {
    base:['Исходное значение KPI',-1e12,1e12], target:['Целевое значение KPI',-1e12,1e12],
    start:['Первый год',1900,2199,true], end:['Целевой год',1900,2200,true],
    budget:['Бюджет на весь горизонт, руб.',0,1e14],
    hours:['Доступная нагрузка в год, ч',0,1e9],seats:['Доступные места, ед.',0,1e7,true],
    risk:['Предельный класс риска (1–3)',1,3,true]
  };
  const ACTION = {
    cost:['Расходы за весь горизонт, руб.',0,1e14], hours:['Нагрузка в год, ч',0,1e9],seats:['Занимаемые места, ед.',0,1e7,true],
    gain:['Прирост к цели за весь срок, ед. KPI',-1e12,1e12],low:['Прирост в стресс-условиях, ед. KPI',-1e12,1e12],
    risk:['Класс риска (1–3)',1,3,true]
  };
  function strategyInputs(raw) {
    const x=parseFields(raw,LIMITS);
    x.name=text(raw.name,'Название цели'); x.unit=text(raw.unit,'Единица KPI');
    if(!['up','down'].includes(raw.direction)) throw Error('Укажи направление цели.');
    x.direction=raw.direction; x.additive=raw.additive===true;
    if(x.end<x.start) throw Error('Целевой год должен быть не раньше начала.');
    if((x.target-x.base)*(x.direction==='up'?1:-1)<0) throw Error('Целевое значение противоречит направлению улучшения KPI.');
    if(!Array.isArray(raw.options)||raw.options.length>8) throw Error('Можно сравнить до восьми мероприятий за расчет.');
    const ids=new Set();
    x.options=raw.options.map(r=>{
      const a=parseFields(r,ACTION);
      a.id=text(r.id,'Идентификатор'); a.name=text(r.name,'Мероприятие'); a.source=text(r.source,'Основание эффекта');
      if(ids.has(a.id)) throw Error('Повтор идентификатора мероприятия.'); ids.add(a.id);
      if(a.low>a.gain) throw Error('Стресс-эффект улучшения не может превышать ожидаемое улучшение.');
      if(r.group!=null && (typeof r.group!=='string' || r.group.length>2000)) throw Error('Проверь группу взаимоисключения.');
      a.group=(r.group||'').trim();
      return a;
    });
    return x;
  }
  function dominates(a,b) {
    const weak=ge(b.cost,a.cost) && ge(b.hours,a.hours) && a.seats<=b.seats && a.risk<=b.risk && ge(a.gain,b.gain) && ge(a.low,b.low);
    return weak && (gt(b.cost,a.cost) || gt(b.hours,a.hours) || a.seats<b.seats || a.risk<b.risk || gt(a.gain,b.gain) || gt(a.low,b.low));
  }
  function solve(raw) {
    const x=strategyInputs(raw), sign=x.direction==='up'?1:-1;
    const need=(x.target-x.base)*sign, feasible=[], rejected={budget:0,hours:0,seats:0,risk:0,group:0,independence:0};
    for(let mask=0;mask<2**x.options.length;mask++) {
      const row={ids:[],cost:0,hours:0,seats:0,risk:0,gain:0,low:0}, groups=new Set();
      let clash=false;
      for(let j=0;j<x.options.length;j++) if(mask & (1<<j)) {
        const a=x.options[j]; row.ids.push(a.id);
        for(const f of ['cost','hours','seats','gain','low']) row[f]+=a[f];
        row.risk=Math.max(row.risk,a.risk);
        if(a.group && groups.has(a.group)) clash=true;
        if(a.group) groups.add(a.group);
      }
      const violations={budget:gt(row.cost,x.budget),hours:gt(row.hours,x.hours),seats:row.seats>x.seats,risk:row.risk>x.risk,group:clash,independence:!x.additive && row.ids.length>1};
      const reasons=Object.keys(violations).filter(k=>violations[k]); reasons.forEach(k=>rejected[k]++);
      if(reasons.length) continue;
      row.value=x.base+sign*row.gain; row.stress=x.base+sign*row.low;
      row.reaches=ge(row.gain,need); row.robust=ge(row.low,need);
      feasible.push(row);
    }
    const reaching=feasible.filter(r=>r.reaches), pool=reaching.length?reaching:feasible;
    const front=pool.filter(r=>!pool.some(s=>s!==r && dominates(s,r)))
      .sort((a,b)=>a.cost-b.cost || b.low-a.low || a.hours-b.hours);
    return {x,feasible,front,rejected,need,reachCount:reaching.length,maxGain:Math.max(...feasible.map(r=>r.gain)),tested:2**x.options.length};
  }
  function validated(s) {
    if(!s || typeof s!=='object') throw Error('Некорректный сценарий.');
    text(s.id,'Идентификатор');text(s.name,'Имя сценария');text(s.source,'Основание');
    if(!Object.hasOwn(ROLES,s.role)) throw Error('Проверь роль сценария.');
    if(s.kind==='program') {
      if(!Object.hasOwn(TYPES,s.type)) throw Error('Проверь вид проекта.');
      program(s.input);
    } else if(s.kind==='cash') cash(s.input);
    else if(s.kind==='strategy') {
      const res=solve(s.input);
      if(!Array.isArray(s.selected)||!res.feasible.some(row=>row.ids.length===s.selected.length && row.ids.every((id,i)=>id===s.selected[i]))) throw Error('Сохраненный портфель нарушает ограничения.');
    } else throw Error('Неизвестный вид сценария.');
    return s;
  }
  function validateScenario(s) { try {validated(s);return true;} catch {return false;} }
  const fmt=(n,d=2)=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:d});
  function summary(s) {
    try {
      validated(s);
      if(s.kind==='cash') {const a=cash(s.input);return 'Свободный остаток '+fmt(a.free)+' руб., целевой остаток '+fmt(a.restricted)+' руб.';}
      if(s.kind==='program') {const a=program(s.input);return 'Годовой операционный результат '+fmt(a.operating)+' руб.; денежный поток '+fmt(a.annualCash)+' руб.; NPV за '+a.horizon+' г. '+fmt(a.npv)+' руб.';}
      const res=solve(s.input), p=res.feasible.find(r=>JSON.stringify(r.ids)===JSON.stringify(s.selected));
      return 'К '+res.x.end+' году '+fmt(p.value)+' '+res.x.unit+' (стресс '+fmt(p.stress)+'); бюджет '+fmt(p.cost)+' руб.';
    } catch {return 'Расчет невозможен. Проверь реквизиты сценария.';}
  }
  // Markup below interpolates only escaped labels and validated numbers. Imported text is always escaped.
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button=(act,caption,primary=false)=>'<button type="button" class="btn'+(primary?' primary':'')+'" data-act="'+act+'">'+caption+'</button>';
  function field(key,label,value='',type='text',extra='') {
    return '<label class="field"><span>'+esc(label)+'</span><input name="'+esc(key)+'" type="'+type+'" '+extra+' value="'+esc(value)+'"></label>';
  }
  function select(key,label,values,current) {
    return '<label class="field"><span>'+esc(label)+'</span><select name="'+key+'">'+Object.entries(values).map(([v,t])=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
  }
  const numbers=(defs,data,keys=Object.keys(defs))=>keys.map(k=>{
    const [label,min=0,max=MAX,int=false]=defs[k];
    return field(k,label,data[k]??'','number','min="'+min+'" max="'+max+'" step="'+(int?'1':'any')+'"');
  }).join('');
  const panel=(name,body,sub='')=>'<section class="panel stack"><div class="panel-head"><h3>'+esc(name)+'</h3>'+sub+'</div>'+body+'</section>';
  const grid=s=>'<div class="grid2">'+s+'</div>';
  const note=s=>'<p class="note">'+s+'</p>';
  const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function take(root,keys) {
    return Object.fromEntries(keys.map(k=>[k,root.querySelector('[name="'+k+'"]')?.value??'']));
  }
  function stored(ctx,s) {
    validated(s);
    const before=ctx.state.scenarios.slice(),i=before.findIndex(v=>v.id===s.id);
    if(i<0) ctx.state.scenarios.push(s); else ctx.state.scenarios[i]=s;
    try {ctx.save('Сохранен сценарий «'+s.name+'»');} catch(e) {ctx.state.scenarios.splice(0,ctx.state.scenarios.length,...before); throw e;}
  }
  function sample(kind) {
    if(kind==='program') return {volume:30,price:20000,variable:5000,fixed:60000,payroll:180000,collection:95,investment:100000,term:3,rate:12};
    return {opening:100000,tuition:300000,dpo:40000,research:60000,grant:50000,budget:150000,other:0,restricted:120000,payroll:320000,operating:160000,capex:50000,debt:10000,restrictedPaid:95000,openingRestricted:20000};
  }
  function money(n) {return n==null?'нет данных':fmt(n)+' руб.';}
  function resultProgram(x) {
    return '<div class="panel-head"><div><p class="eyebrow">Условный расчет · один год</p><div class="number">'+money(x.operating)+'</div><p>Операционный результат до налогов, процентов и амортизации</p></div></div>'+
      table(['Показатель','Значение'],[
        ['Начисленная выручка',money(x.billed)],['Получено по текущим начислениям',money(x.receipts)],['Не оплачено к концу года',money(x.unpaid)],
        ['Операционные расходы',money(x.expenses)],['Маржинальный доход',money(x.contribution)],['Операционный денежный поток',money(x.annualCash)],
        ['Безубыточный объем по начислениям',x.breakEven===null?'Недостижим при заданной цене':fmt(x.breakEven)+' чел.'],
        ['NPV за '+x.horizon+' г.',money(x.npv)],['Простая окупаемость',x.payback===null?'Не окупается за горизонт':fmt(x.payback)+' г.']
      ]);
  }
  function resultCash(x) {
    return '<p class="eyebrow">Условный расчет · конец периода</p><div class="number">'+money(x.free)+'</div><p>Свободные средства после выплат</p>'+
      table(['Денежный баланс','Значение'],[['Всего поступлений',money(x.receipts)],['Всего выплат',money(x.paid)],['Целевой остаток',money(x.restricted)],['Остаток всех средств',money(x.closing)],['Кассовый разрыв по свободным средствам',money(x.deficit)]]);
  }
  function renderFinance(root,ctx,s=null) {
    const kind=s?.kind==='cash'?'cash':'program', programMode=kind==='program', defs=programMode?FIELDS:CFIELDS, input=s?.input||{};
    const factMetrics=['revenue_k_rub','off_budget_revenue_k_rub'].flatMap(k=>{
      const m=ctx.metric?.(k), v=m?.values?.find(p=>p.year===ctx.year);
      return v?[[esc(m.title),fmt(v.value)+' '+esc(m.unit),esc(v.source||'')]]:[];
    });
    const main=programMode
      ? '<div class="grid2">'+select('type','Контур расчета',TYPES,s?.type||'dpo')+numbers(defs,input,['volume','price','variable','fixed','payroll','collection','investment','term','rate'])+'</div>'
      : '<h4>Остатки и входящие платежи</h4>'+grid(numbers(defs,input,['opening','openingRestricted','tuition','dpo','research','grant','budget','other','restricted']))+'<h4>Выплаты за тот же период</h4>'+grid(numbers(defs,input,['payroll','operating','capex','debt','restrictedPaid']));
    root.innerHTML='<div class="toolbar">'+button('program','Экономика программы',programMode)+button('cash','Денежный баланс',!programMode)+button('saved','Сравнение решений')+'</div>'+
      '<div class="grid2"><section class="panel stack"><div class="panel-head"><h3>'+(programMode?'Экономика программы':'Баланс денежных средств')+'</h3><span class="tag">Сценарий</span></div>'+
      grid(field('name','Название расчета',s?.name)+select('role','Роль варианта',ROLES,s?.role||'decision'))+
      field('source','Основание параметров или описание допущений',s?.source)+main+
      '<div class="toolbar">'+button('save','Сохранить вариант',true)+button('sample','Заполнить учебный пример')+'</div><p data-message role="status"></p></section>'+
      '<section class="panel stack"><h3>Результат расчета</h3><div data-out aria-live="polite"></div><details><summary>Формулы и границы расчета</summary><p>'+
      (programMode?'Цена и объем задаются независимо. Выручка = цена × число платных участников. Маржинальный доход = выручка за вычетом переменных расходов. Операционный результат дополнительно учитывает постоянные расходы и ФОТ. Все операционные расходы оплачены в том же году. Одинаковый годовой денежный поток повторяется в конце каждого года, остаточная стоимость равна нулю, последующее взыскание задолженности не учитывается. NPV = сумма дисконтированных потоков за вычетом первоначальных инвестиций. Дробный срок простой окупаемости предполагает равномерные поступления внутри года.':'Все перечисленные статьи представляют движение денег за один период. Суммы по договорам, грантам и субсидиям распределяются по непересекающимся статьям. Целевые поступления и выплаты уже входят в соответствующие общие итоги. Свободный остаток = начальный свободный остаток + свободные поступления − выплаты из свободных средств. Оценка долгосрочной устойчивости требует графика обязательств и будущих расходов.')+
      '</p></details></section></div>'+
      (factMetrics.length?panel('Финансовый контекст Академии · '+ctx.year,table(['Открытый показатель','Значение','Основание'],factMetrics)+note('Смету программы, объем платных услуг и долю оплаты вводят отдельно.')):'');
    const message=root.querySelector('[data-message]'),out=root.querySelector('[data-out]');
    const vals=()=>take(root,Object.keys(defs));
    function preview() {
      const raw=vals();
      try {
        out.innerHTML=programMode?resultProgram(program(raw)):resultCash(cash(raw));
      } catch(e) {out.innerHTML='';const p=document.createElement('p');p.className='empty';p.textContent=Object.values(raw).some(v=>v!=='')?e.message:'Заполни параметры или открой учебный пример, чтобы увидеть результат.';out.append(p);}
    }
    preview();
    root.oninput=()=>{preview();message.textContent='Изменения еще не сохранены.';};
    root.onclick=e=>{
      const a=e.target.closest('button[data-act]')?.dataset.act;if(!a)return;
      if(a==='saved')return ctx.go('scenarios');
      if(['program','cash'].includes(a)) {if(a!==kind) renderFinance(root,ctx,{kind:a});return;}
      if(a==='sample') {
        for(const [k,v] of Object.entries(sample(kind))) root.querySelector('[name="'+k+'"]').value=v;
        if(!root.querySelector('[name="name"]').value) root.querySelector('[name="name"]').value='Учебный пример · '+(programMode?'программа ДПО':'бюджет периода');
        root.querySelector('[name="source"]').value='Учебные допущения для проверки модели. Сведения об Академии не использовались.';
        preview();message.textContent='Подставлены условные значения. Их можно изменить.';return;
      }
      if(a==='save') {
        try {
          const meta=take(root,['name','role','source','type']);
          const saved={...meta,kind,id:s?.id||crypto.randomUUID(),preferred:s?.preferred===true,input:parseFields(vals(),defs)};
          stored(ctx,saved);s=saved;message.textContent='Вариант сохранен. Он доступен в сравнении решений.';ctx.toast('Сценарий сохранен');
        } catch(err){message.textContent=err.message;}
      }
    };
  }
  function trialStrategy(year) {
    return {name:'Учебный пример · результат программы ДПО',unit:'руб.',base:0,target:200000,start:year,end:year+2,budget:550000,hours:500,seats:80,risk:2,direction:'up',additive:true,
      options:[
        {id:'pilot',name:'Открыть короткий курс',cost:120000,hours:170,seats:25,gain:130000,low:50000,risk:1,group:'',source:'Учебное допущение о смете и наборе на короткий курс.'},
        {id:'partner',name:'Запустить корпоративную группу',cost:240000,hours:180,seats:30,gain:220000,low:150000,risk:2,group:'format',source:'Учебное допущение о числе участников и оплате работодателем.'},
        {id:'modular',name:'Запустить модульную программу',cost:320000,hours:220,seats:40,gain:290000,low:80000,risk:2,group:'format',source:'Учебное допущение о стоимости и загрузке альтернативного формата.'}
      ]};
  }
  function blankGoal(year) {
    return {name:'',unit:'',base:'',target:'',start:year,end:year+1,budget:'',hours:'',seats:'',risk:2,direction:'up',additive:false,options:[]};
  }
  function blankAction() {return {id:crypto.randomUUID(),name:'',source:'',group:'',...Object.fromEntries(Object.keys(ACTION).map(k=>[k,k==='risk'?1:'']))};}
  function renderStrategy(root,ctx,s=null) {
    let draft=s?.input?structuredClone(s.input):blankGoal(new Date().getFullYear());
    let selected=s?.selected||[], currentId=s?.id||null, kpiId=s?.kpiId||'', sort='cost';
    let transferNotice='';
    const seed=ctx.state.scenarios.find(v=>v.id===ctx.params?.programId && v.kind==='program' && validateScenario(v));
    if(!s && seed) {
      const result=program(seed.input), first=draft.start;
      const option={...blankAction(),name:seed.name,cost:result.expenses+Number(seed.input.investment),gain:result.operating,
        source:'Расчет «'+seed.name+'»: '+seed.source};
      draft={...draft,name:'Годовой операционный результат новой программы',unit:'руб.',base:0,start:first,end:first,options:[option]};
      transferNotice='В вариант перенесены годовой операционный результат и денежная потребность на год (операционные расходы и начальные инвестиции). Исходный ноль применяется при запуске новой программы. Для изменения существующей программы введи приросты к ее базовому варианту. Заполни ресурсные ограничения и стресс-оценку.';
    }
    const selectors={cost:'Минимум расходов',low:'Устойчивость в стресс-условиях',hours:'Минимум нагрузки',gain:'Максимум результата'};
    const collect=()=>{
      draft={...draft,...take(root,[...Object.keys(LIMITS),'direction','name','unit']),additive:root.querySelector('[name="additive"]').checked,
        options:[...root.querySelectorAll('[data-option]')].map((el,i)=>({id:draft.options[i].id,...take(el,['name','source','group',...Object.keys(ACTION)])}))};
    };
    function paint(message='') {
      root.innerHTML='<div class="stack">'+panel('Цель и ограничения',
        (ctx.state.kpis?.length?select('link','Связанный KPI',Object.fromEntries([['','Самостоятельная цель'],...ctx.state.kpis.map(k=>[k.id,k.name])]),kpiId):'')+
        grid(field('name','Цель стратегии',draft.name)+field('unit','Единица целевого показателя',draft.unit)+select('direction','Направление улучшения',{up:'Рост',down:'Снижение'},draft.direction)+numbers(LIMITS,draft))+
        note('Исходное значение задает положение к целевому году без вмешательства. Затраты вводятся за весь горизонт. Нагрузка и емкость учитываются при одновременной реализации проектов.')+
        '<div class="toolbar">'+button('example','Загрузить учебную задачу')+'</div>')+
        panel('Кандидаты в портфель',note('Укажи улучшение в единицах цели. Для цели на снижение положительный эффект означает уменьшение показателя. Одинаковая группа означает взаимоисключающие варианты. Риск задает пользователь по шкале от 1 (низкий) до 3 (высокий).')+
        (draft.options.length?draft.options.map((a,i)=>'<details data-option="'+i+'"'+(i===draft.options.length-1&&!a.name?' open':'')+'><summary>'+esc(a.name||'Новое мероприятие')+'</summary><div class="stack">'+
          grid(field('name','Мероприятие',a.name)+field('group','Группа взаимоисключения (если нужна)',a.group)+numbers(ACTION,a))+field('source','Основание эффекта и оценки риска',a.source)+
          '<div>'+button('drop','Убрать из расчета')+'</div></div></details>').join(''):'<p class="empty">Добавь варианты действий для сравнения с сохранением текущего положения.</p>')+
        '<div>'+button('add','Добавить мероприятие')+'</div><label><input type="checkbox" name="additive"'+(draft.additive?' checked':'')+'> Эффекты самостоятельных мероприятий складываются, потребности в ресурсах не дублируются</label>'+
        '<div class="toolbar">'+button('compute','Рассчитать альтернативы',true)+'</div>')+
        '<p data-message role="status">'+esc(message)+'</p><div data-front aria-live="polite"></div></div>';
      root.oninput=e=>{
        if(e.target.name==='sort'||e.target.name==='choice')return;
        root.querySelector('[data-front]').innerHTML='';
        root.querySelector('[data-message]').textContent='Параметры изменены. Пересчитай альтернативы.';
      };
      root.onchange=e=>{
        if(e.target.name==='sort'){sort=e.target.value;show();return;}
        if(e.target.name==='link'){
          collect();kpiId=e.target.value;const k=ctx.state.kpis.find(v=>v.id===kpiId);
          if(k)Object.assign(draft,{name:k.name,unit:k.unit,base:k.base,target:k.target,start:k.startYear,end:k.targetYear,direction:k.direction});
          paint(k?'Параметры цели перенесены из паспорта KPI. Проверь прогноз без вмешательства.':'');return;
        }
        if(e.target.name==='choice') {const res=solve(draft);selected=res.front[Number(e.target.value)].ids;show();}
      };
      root.onclick=e=>{
        const el=e.target.closest('button[data-act]'), a=el?.dataset.act;if(!a)return;
        const msg=root.querySelector('[data-message]');
        try {
          if(a==='example'){draft=trialStrategy(new Date().getFullYear());currentId=null;kpiId='';selected=[];paint('Условная задача, все эффекты заданы для проверки алгоритма.');show();return;}
          if(a==='add'||a==='drop') {
            collect();
            if(a==='add'){if(draft.options.length>=8)throw Error('Для точного перебора доступно до восьми мероприятий.');draft.options.push(blankAction());}
            else draft.options.splice(Number(el.closest('[data-option]').dataset.option),1);
            paint();return;
          }
          if(a==='compute'){collect();show();msg.textContent='Расчет завершен.';return;}
          if(a==='keep'||a==='tasks') {
            collect();const res=solve(draft),row=res.front.find(r=>JSON.stringify(r.ids)===JSON.stringify(selected));
            if(!row) throw Error('Выбери портфель на границе эффективных решений.');
            if(a==='keep'){
              const record={id:currentId||crypto.randomUUID(),name:res.x.name,role:'decision',kind:'strategy',source:'Оценки автора сценария. '+(res.x.options.map(v=>v.name+' — '+v.source).join(' / ').slice(0,1700)||'Без вмешательства.'),input:res.x,selected:row.ids,kpiId};
              stored(ctx,record);currentId=record.id;msg.textContent='Сохранен выбранный портфель и все исходные варианты.';ctx.toast('Стратегия сохранена');return;
            }
            const action=res.x.options.find(v=>v.id===el.dataset.id && row.ids.includes(v.id));
            if(action)ctx.go('projects',{name:action.name,source:action.source,kpiId,budget:action.cost,hours:action.hours*(res.x.end-res.x.start+1),effect:fmt(action.gain)+' '+res.x.unit+' к '+res.x.end+' г. Стресс-оценка '+fmt(action.low)+' '+res.x.unit+'; нагрузка '+fmt(action.hours)+' ч/год за '+res.x.start+'–'+res.x.end+' гг.'});
          }
        } catch(err){msg.textContent=err.message;}
      };
    }
    function show() {
      const res=solve(draft),x=res.x,names=row=>row.ids.map(id=>x.options.find(v=>v.id===id).name).join(' + ')||'Без вмешательства';
      const opts=res.front.map((row,i)=>({row,i})).sort((a,b)=>['gain','low'].includes(sort)?b.row[sort]-a.row[sort]:a.row[sort]-b.row[sort]);
      let i=res.front.findIndex(r=>JSON.stringify(r.ids)===JSON.stringify(selected));if(i<0)i=opts[0].i;
      const chosen=res.front[i];selected=chosen.ids;
      const why={budget:'бюджет',hours:'нагрузка',seats:'емкость',risk:'класс риска',group:'взаимоисключение',independence:'независимость эффектов не подтверждена'};
      const failures=Object.entries(res.rejected).filter(([,n])=>n>0).map(([k,n])=>esc(why[k])+' — '+n).join(', ');
      root.querySelector('[data-front]').innerHTML=panel('Граница эффективных альтернатив',
        '<p class="'+(res.reachCount?'positive':'alert')+'">'+(res.reachCount?'Цель достижима при введенных допущениях. Цели отвечают '+res.reachCount+' из '+res.feasible.length+' допустимых вариантов.':'Среди допустимых вариантов цель недостижима. Недостающее улучшение составляет '+fmt(res.need-res.maxGain)+' '+esc(x.unit)+(x.unit.endsWith('.')?'':'.'))+'</p>'+
        '<p class="muted">Проверено сочетаний: '+res.tested+'. Допустимо: '+res.feasible.length+'. На границе: '+res.front.length+'.'+(failures?' Причины исключений (пересекаются): '+failures+'.':'')+'</p>'+
        select('sort','Порядок просмотра',selectors,sort)+
        table(['Выбор','Состав портфеля','Расходы, руб.','Часы / места','Ожидаемый KPI','KPI при стрессе'],
          opts.map(({row,i:idx})=>['<input type="radio" name="choice" value="'+idx+'" aria-label="Выбрать: '+esc(names(row))+'"'+(idx===i?' checked':'')+'>',esc(names(row)),fmt(row.cost),fmt(row.hours)+' / '+fmt(row.seats),fmt(row.value)+' '+esc(x.unit),fmt(row.stress)+' '+esc(x.unit)]))+
        '<p><b>'+esc(names(chosen))+'</b>. '+(chosen.robust?'В заданных стресс-условиях целевой уровень сохраняется.':'В заданных стресс-условиях целевой уровень не достигается.')+'</p>'+
        '<div class="toolbar">'+button('keep','Сохранить выбранный портфель',true)+'</div>'+
        (chosen.ids.length?'<h4>Дорожная карта</h4>'+chosen.ids.map(id=>{const a=x.options.find(q=>q.id===id);return '<div class="row"><span>'+esc(a.name)+' · '+fmt(a.hours)+' ч/год · '+money(a.cost)+'</span><button class="btn" type="button" data-act="tasks" data-id="'+esc(a.id)+'">В план мероприятий</button></div>';}).join(''):'')+
        '<details><summary>Как получена граница</summary><p>Полный перебор сочетаний. Портфели с превышением любого лимита исключены. При нескольких мероприятиях нужен признак независимости. Класс риска портфеля равен максимальному из заданных классов. Среди достигающих цели вариантов исключены уступающие другому по расходам, нагрузке, местам, риску, ожидаемому или стресс-эффекту без выигрыша по другим критериям. При недостижимой цели сравниваются все допустимые варианты. Вывод относится только к введенным кандидатам и не доказывает причинный эффект.</p></details>');
    }
    paint(transferNotice);if(s?.input){try{show();}catch(e){root.querySelector('[data-message]').textContent=e.message;}}
  }
  function renderComparison(root,ctx,knownKind) {
    const saved=ctx.state.scenarios.filter(validateScenario);
    let kind=knownKind||saved[0]?.kind||'program';
    const kinds={program:'Экономика программы',cash:'Денежный баланс',strategy:'Портфели мероприятий'};
    const metricRows={
      program:[['billed','Начисленная выручка, руб.'],['receipts','Поступления, руб.'],['expenses','Годовые расходы, руб.'],['operating','Операционный результат, руб.'],['annualCash','Годовой денежный поток, руб.'],['npv','NPV за срок проекта, руб.']],
      cash:[['receipts','Поступления, руб.'],['paid','Выплаты, руб.'],['free','Свободный остаток, руб.'],['restricted','Целевой остаток, руб.'],['deficit','Кассовый разрыв, руб.']],
      strategy:[['value','Ожидаемое значение KPI'],['stress','Значение KPI при стрессе'],['cost','Бюджет, руб.'],['hours','Нагрузка, ч/год'],['seats','Места, ед.']]
    };
    function metrics(s) {
      if(s.kind==='program')return program(s.input);if(s.kind==='cash')return cash(s.input);
      return solve(s.input).feasible.find(row=>JSON.stringify(row.ids)===JSON.stringify(s.selected));
    }
    function paint(msg='') {
      const list=ctx.state.scenarios.filter(s=>validateScenario(s) && s.kind===kind);
      const base=list.find(s=>s.id===root.querySelector('[name="baseRef"]')?.value)||list.find(s=>s.role==='base')||list[0];
      const ref=base?metrics(base):null, headers=['Вариант',...metricRows[kind].map(r=>r[1])];
      root.innerHTML='<div class="stack">'+panel('Сопоставление решений','<div class="toolbar">'+select('kind','Предмет расчета',kinds,kind)+button('new','Создать вариант',true)+'</div>'+
        (list.length?select('baseRef','С чем считать отклонение',Object.fromEntries(list.map(s=>[s.id,s.name])),base.id)+
          table(headers,list.map(s=>{
            const v=metrics(s);
            return ['<b>'+esc(s.name)+'</b><br><span class="muted">'+ROLES[s.role]+(s.preferred?' · выбран':'')+'</span>',...metricRows[kind].map(([key])=>{
              const same=kind==='strategy' ? ['name','unit','direction','start','end','base','target'].every(k=>s.input[k]===base.input[k])
                : kind==='program' && key==='npv' ? Number(s.input.term)===Number(base.input.term) && Number(s.input.rate)===Number(base.input.rate):true;
              const delta=v[key]-ref[key],unit=kind==='strategy'&&['value','stress'].includes(key)?' '+esc(s.input.unit):'';
              return fmt(v[key])+unit+(s.id===base.id?'':'<br><small class="muted">'+(same?'Δ '+(delta>0?'+':'')+fmt(delta):'Разные условия сравнения')+'</small>');
            })];
          }))+note('Отклонения отсчитываются от выбранного варианта. Сопоставляй одинаковые границы проекта и платежного периода. Условия и основания доступны в карточках ниже.')
          :'<p class="empty">Сохраненных вариантов пока нет. Создай базовый расчет, затем возьми его за основу и измени одно из условий.</p>'))+
        '<div class="stack">'+list.map(s=>panel(s.name,'<span class="tag">'+ROLES[s.role]+'</span><p>'+esc(summary(s))+'</p>'+note(esc(s.source))+
          '<div class="toolbar" data-id="'+esc(s.id)+'">'+button('edit','Редактировать')+button('copy','Взять за основу')+button('prefer',s.preferred?'Выбранный вариант':'Выбрать решение')+(s.kind==='program'?button('construct','В стратегический конструктор'):'')+button('export','Экспорт JSON')+'</div>')).join('')+'</div><p data-message role="status">'+esc(msg)+'</p></div>';
      root.oninput=null;
      root.onchange=e=>{if(e.target.name==='kind'){kind=e.target.value;paint();}else if(e.target.name==='baseRef')paint();};
      root.onclick=e=>{
        const el=e.target.closest('button[data-act]');if(!el)return;const act=el.dataset.act,s=list.find(v=>v.id===el.parentElement.dataset.id);
        if(act==='new')return ctx.go(kind==='strategy'?'strategy':'finance',{kind});
        if(!s)return;
        if(act==='construct')return ctx.go('strategy',{programId:s.id});
        if(act==='edit'||act==='copy')return ctx.go(s.kind==='strategy'?'strategy':'finance',{scenarioId:s.id,copy:act==='copy'});
        if(act==='export')return ctx.download('unifuture-scenario.json',JSON.stringify({modelVersion:'1.0',scenario:s,result:metrics(s),status:'conditional'},null,2),'application/json');
        if(act==='prefer'){
          const before=ctx.state.scenarios;
          ctx.state.scenarios=before.map(v=>v.kind===s.kind?{...v,preferred:v.id===s.id}:v);
          try {ctx.save('Выбрано решение «'+s.name+'»');paint('Выбранный вариант сохранен.');}
          catch(err){ctx.state.scenarios=before;root.querySelector('[data-message]').textContent=err.message;}
        }
      };
    }
    paint();
  }
  function render(page,root,ctx) {
    root.oninput=null;root.onchange=null;root.onclick=null;
    let s=ctx.state.scenarios.find(v=>v.id===ctx.params?.scenarioId && validateScenario(v));
    if(s&&ctx.params?.copy){
      s={...s,id:null,name:s.name+' · копия',role:'alternative',preferred:false};
      if(s.kind==='strategy')s.input={...s.input,name:s.name};
    }
    if(page==='finance')return renderFinance(root,ctx,s||{kind:ctx.params?.kind});
    if(page==='strategy')return renderStrategy(root,ctx,s);
    return renderComparison(root,ctx,ctx.params?.kind);
  }
  const api={render,program,cash,solve,summary,validateScenario};
  if(typeof window!=='undefined') window.UFFinance=api;
  if(typeof module!=='undefined' && module.exports)module.exports=api;
})();
