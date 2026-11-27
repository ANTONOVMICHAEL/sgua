/* UniFuture OS. Runtime forecasts. All numeric amounts retain the input unit.
   Stage 0.2: monitoring/src/run_models.py; version 0.5: unifuture/projections.py.
   The group rates are dimensionless archived inputs, not stored predictions. */
(() => {
  'use strict';
  const MODELS = Object.freeze({
    student_stock: {method:'last', wape:[4.020407,7.069623], base:[4.020407,7.069623]},
    full_time_stock: {method:'shrink', wape:[4.057224,7.624780], base:[4.648039,8.778506]},
    staff_headcount: {method:'last', wape:[3.046865,4.987780], base:[3.046865,4.987780]},
    revenue_k_rub: {method:'shrink', wape:[10.861189,15.901864], base:[12.667989,20.943059]},
    research_k_rub: {method:'last', wape:[20.287560,30.430859], base:[20.287560,30.430859]}
  });
  // Median normalized annual drift among public heads with law enrollment; excludes SSLA.
  // Five or more consecutive observations ending at the row's year, same rule as stage 0.2.
  const PEER = {
    2018:[-.00659116976971,.02508795748233], 2019:[-.00924675076914,.04137002374147],
    2020:[-.00460337034283,.04433543653633], 2021:[-.00010167657622,.03900949973578],
    2022:[.00338777979431,.04520455002083], 2023:[.00630731162971,.05033952776330],
    2024:[.00875927452597,.05928499495528]
  };
  const LABELS = {last:'Перенос последнего уровня', shrink:'Дрейф с поправкой на аналоги', scenario:'Постоянный годовой темп'};
  const own = (obj,key) => Object.hasOwn(obj,key);
  function median(xs) {
    const sorted = xs.slice().sort((a,b) => a-b), i = Math.floor(sorted.length/2);
    return sorted.length % 2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
  }
  function trailing(rows) {
    let i = rows.length-1;
    while(i>0 && rows[i].year===rows[i-1].year+1) i--;
    return rows.slice(Math.max(i,0));
  }
  function slopeFor(key, rows, method) {
    if(method==='last') return 0;
    const field = key==='full_time_stock' ? 0 : 1;
    const peer = PEER[rows.at(-1).year]?.[field];
    if(!Number.isFinite(peer)) return null;
    const vals = rows.map(r=>r.value);
    return (median(vals.slice(1).map((v,i)=>v-vals[i])) + median(vals)*peer)/2;
  }
  function validateRun(metric, options) {
    if(!metric || !Array.isArray(metric.values)) return 'Показатель отсутствует в базе.';
    if(!Number.isInteger(options.horizon) || options.horizon<1 || options.horizon>30) return 'Укажи горизонт от 1 до 30 годовых шагов.';
    if(!Number.isInteger(options.start) || !Number.isInteger(options.end) || options.start>options.end) return 'Проверь начальный и последний отчетные годы.';
    if(!['scenario','forecast'].includes(options.mode)) return 'Неизвестный вид расчета.';
    return '';
  }
  function retrospective(key,history,horizon,method) {
    const rows=[], lookup = new Map(history.map(r=>[r.year,r]));
    for(let i=4; i<history.length; i++) {
      const train = trailing(history.slice(0,i+1)), origin=train.at(-1), target=lookup.get(origin.year+horizon);
      if(train.length<5 || train.some(r=>r.value<0 || r.status!=='observed') || !target || target.status!=='observed') continue;
      const slope = slopeFor(key,train,method);
      if(slope===null) continue;
      const prediction = Math.max(0,origin.value+horizon*slope);
      rows.push({origin:origin.year, year:target.year, actual:target.value, predicted:prediction, baseline:origin.value, error:prediction-target.value});
    }
    const sum = rows.reduce((v,r)=>v+Math.abs(r.error),0);
    const sumBase = rows.reduce((v,r)=>v+Math.abs(r.baseline-r.actual),0);
    const denom = rows.reduce((v,r)=>v+Math.abs(r.actual),0);
    return {n:rows.length,mae:rows.length ? sum/rows.length : null,wape:denom ? 100*sum/denom : null,baseWape:denom ? 100*sumBase/denom : null,rows};
  }
  function scenarioAt(base,rate,h) { return base*Math.pow(1+rate/100,h); }
  function calculate(metric, input={}) {
    const years=(metric?.values||[]).map(r=>r.year).filter(Number.isInteger);
    const o={start:Math.min(...years), end:Math.max(...years), horizon:1, mode:'forecast',org:'ssla', ...input};
    const result={status:'unavailable',label:'Нет расчета',note:'',points:[],history:[],backtest:{n:0,mae:null,wape:null,baseWape:null,rows:[]},control:null};
    function fail(message){result.note=message;return result;}
    const error=validateRun(metric,o);
    if(error) return fail(error);
    const history=metric.values.filter(r=>r.year>=o.start && r.year<=o.end).slice().sort((a,b)=>a.year-b.year);
    result.history=history;
    if(!history.length || history.at(-1).year!==o.end) return fail('За год отсечения нет наблюдения. Выбери последний год с фактом.');
    if(history.some((r,i)=>!Number.isInteger(r.year)||!Number.isFinite(r.value)||(i>0 && r.year===history[i-1].year))) return fail('В выборке есть повтор года или некорректное наблюдение. Проверь источник.');
    const last=history.at(-1);
    if(o.mode==='scenario') {
      if(!Number.isFinite(o.rate) || o.rate< -100) return fail('Укажи ежегодное изменение в процентах. Нижняя граница равна −100 %.');
      const points=Array.from({length:o.horizon},(_,i)=>({year:o.end+i+1,value:scenarioAt(last.value,o.rate,i+1)}));
      if(points.some(p=>!Number.isFinite(p.value))) return fail('Заданные темп и горизонт превышают числовой диапазон модели.');
      if(metric.key.endsWith('_pct') && points.some(p=>p.value<0 || p.value>100)) return fail('Траектория доли выходит за пределы 0–100 %. Измени темп или горизонт.');
      Object.assign(result,{status:'scenario',label:LABELS.scenario,points,rate:o.rate,note:'Заданный темп применяется ежегодно к последнему факту. Темп, внешняя среда и ресурсы требуют обоснования пользователем.'});
      return result;
    }
    if(o.horizon>2) return fail('Историческая проверка охватывает один и два года. Для более дальнего горизонта задай темп в условном сценарии.');
    if(!own(MODELS,metric.key)) return fail('Для этого ряда в UniFuture отсутствует рабочая прогнозная модель. Доступен условный сценарий с заданным темпом.');
    if(o.org!=='ssla') return fail('Параметры этого выпуска относятся к СГЮА. Для другой организации доступен условный сценарий.');
    const training=trailing(history);
    if(training.length<5) return fail('Нужны пять последовательных годовых наблюдений, включая год отсечения. Пропуски не заполняются.');
    if(training.some(r=>r.status!=='observed' || r.value<0)) return fail('В обучающей части есть локально введенные или несопоставимые значения. Используй условный сценарий либо открытый ряд мониторинга.');
    const spec=MODELS[metric.key];
    const slope=slopeFor(metric.key,training,spec.method);
    if(slope===null) return fail('Для года отсечения нет сопоставимой группы. Измени период или используй условный сценарий.');
    const points=Array.from({length:o.horizon},(_,i)=>({year:o.end+i+1,value:Math.max(0,last.value+(i+1)*slope)}));
    Object.assign(result,{status:'forecast',label:LABELS[spec.method],points,slope,method:spec.method,usedFrom:training[0].year,
      backtest:retrospective(metric.key,history,o.horizon,spec.method),
      control:{n:o.horizon===1 ? 182 : 181,wape:spec.wape[o.horizon-1],baselineWape:spec.base[o.horizon-1],year:2022+o.horizon},
      note:'Базовый прогноз по отчетным периодам. Групповая ошибка и ретроспектива одной академии не дают надежного индивидуального прогностического интервала.'});
    return result;
  }
  function chart(result,f,e) {
    const facts=result.history, projection=result.points;
    if(!facts.length || !projection.length) return '';
    const all=[...facts,...projection], first=all[0].year, last=all.at(-1).year;
    const low=Math.min(...all.map(p=>p.value)), high=Math.max(...all.map(p=>p.value));
    const span=high-low || Math.max(1,Math.abs(high)*.1), lo=low-span*.12, hi=high+span*.12;
    const x=(year)=>70+480*(year-first)/Math.max(last-first,1), y=(value)=>130-105*(value-lo)/(hi-lo);
    const coords=r=>`${x(r.year).toFixed(2)} ${y(r.value).toFixed(2)}`;
    const actual=facts.map((r,i)=>`${i && r.year===facts[i-1].year+1?'L':'M'}${coords(r)}`).join(' ');
    const projected=[facts.at(-1),...projection].map((r,i)=>`${i?'L':'M'}${coords(r)}`).join(' ');
    const ticks=[lo+(hi-lo)*.1,lo+(hi-lo)*.5,lo+(hi-lo)*.9];
    const mark=(r,c)=>`<circle cx="${x(r.year)}" cy="${y(r.value)}" r="3" fill="${c}"><title>${r.year} · ${e(f(r.value))}</title></circle>`;
    return `<svg width="100%" viewBox="0 0 580 155" role="img" aria-label="Динамика показателя. Сплошная линия показывает наблюдения, пунктирная — расчет. Значения доступны в таблицах ниже.">${ticks.map(n=>`<line x1="70" x2="550" y1="${y(n)}" y2="${y(n)}" stroke="#344b65" stroke-opacity=".6"/><text x="64" y="${y(n)+4}" text-anchor="end" font-size="10" fill="#becbda">${e(f(n))}</text>`).join('')}<path fill="none" stroke="#83d6ff" stroke-width="2.5" d="${actual}"/><path fill="none" stroke="#c2b9ff" stroke-width="2.5" stroke-dasharray="5 5" d="${projected}"/>${facts.map(r=>mark(r,'#83d6ff')).join('')}${projection.map(r=>mark(r,'#c2b9ff')).join('')}<text x="70" y="151" font-size="11" fill="#becbda">${first}</text><text x="550" y="151" text-anchor="end" font-size="11" fill="#becbda">${last}</text></svg>`;
  }
  function render(page,root,ctx) {
    const e=ctx.esc, f=ctx.fmt, metrics=ctx.metrics();
    const first=metrics.find(m=>m.key===ctx.params?.metric) || metrics.find(m=>m.key==='student_stock') || metrics[0];
    if(!first){root.innerHTML='<div class="empty">Доступные показатели отсутствуют.</div>';return;}
    const field=(id,label,body)=>`<label class="field">${label}<select id="${id}">${body}</select></label>`;
    const option=(val,label,selected=false)=>`<option value="${e(String(val))}"${selected?' selected':''}>${e(String(label))}</option>`;
    const metricOptions=metrics.map(m=>option(m.key,m.title,m.key===first.key)).join('');
    root.innerHTML=`<div class="stack"><section class="panel stack"><div class="toolbar">${field('fc-metric','Показатель',metricOptions)}${field('fc-mode','Вид расчета',option('forecast','Краткосрочный прогноз')+option('scenario','Условный сценарий'))}</div><div class="toolbar">${field('fc-start','История с','')}${field('fc-end','По год включительно','')}${field('fc-target','Рассчитать до','')}<label class="field" id="fc-rate-wrap">Годовой темп, %<input id="fc-rate" type="number" step="any" min="-100" placeholder="Задай допущение"></label></div></section><div id="fc-result" class="stack" aria-live="polite"></div></div>`;
    const id=s=>root.querySelector('#fc-'+s), key=id('metric'), mode=id('mode'), start=id('start'), end=id('end'), target=id('target'), rate=id('rate');
    const selectedMetric=()=>metrics.find(m=>m.key===key.value);
    function setYears(){
      const m=selectedMetric(), ys=m.values.map(r=>r.year).filter(y=>y<=ctx.year).sort((a,b)=>a-b);
      end.innerHTML=ys.map(y=>option(y,y,y===ys.at(-1))).join('');
      mode.value=ys.length && calculate(m,{end:ys.at(-1),org:ctx.org}).status==='forecast'?'forecast':'scenario';
      start.innerHTML='';range(true);
    }
    function range(resetTarget=false){
      const m=selectedMetric(), y=Number(end.value), currentStart=Number(start.value);
      const ys=m.values.map(v=>v.year).filter(v=>v<=y).sort((a,b)=>a-b);
      start.innerHTML=ys.map(v=>option(v,v,ys.includes(currentStart)?v===currentStart:v===ys[0])).join('');
      const saved=Number(target.value);let horizons=[y+1,y+2];
      if(mode.value==='scenario') horizons=[...new Set([...horizons,...[2030,2035,2040].filter(v=>v>y && v<=y+30)])].sort((a,b)=>a-b);
      target.innerHTML=y?horizons.map(v=>option(v,v,!resetTarget && horizons.includes(saved)?v===saved:v===horizons[0])).join(''):'';
      id('rate-wrap').hidden=mode.value!=='scenario';id('rate-wrap').style.display=mode.value==='scenario'?'':'none';draw();
    }
    function valueTable(headers,body) {return `<div class="table-wrap"><table><thead><tr>${headers.map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;}
    function source(r){const title=e(r.source || 'Источник не указан');try{const u=new URL(r.url);if(['https:','http:'].includes(u.protocol))return `<a href="${e(u.href)}" target="_blank" rel="noopener noreferrer">${title}</a>`;}catch{}return title;}
    function draw(){
      const m=selectedMetric(), origin=Number(end.value), h=Number(target.value)-origin, rateValue=rate.value.trim()===''?null:rate.valueAsNumber;
      const result=calculate(m,{org:ctx.org,start:Number(start.value),end:origin,horizon:h,mode:mode.value,rate:rateValue});
      const unit=e(m.unit), val=n=>f(n,m.unit==='чел.'?0:2), fmt=n=>n===null?'нет данных':f(n,2), out=id('result');
      const inputTable=`<details class="panel"><summary>Исходные значения и источники (${result.history.length})</summary><p>${e(m.definition||'')}</p>${valueTable(['Год',`Значение, ${unit}`,'Основание'],result.history.map(r=>`<tr><td>${r.year}</td><td>${e(val(r.value))}</td><td>${source(r)}</td></tr>`).join(''))}</details>`;
      if(!result.points.length){out.innerHTML=`<div class="note">${e(result.note)}</div>${inputTable}`;return;}
      const final=result.points.at(-1), last=result.history.at(-1);
      const formula=result.status==='scenario'?'X(t + h) = X(t) × (1 + r / 100)ʰ':result.method==='last'?'X(t + h) = X(t)':'X(t + h) = max(0, X(t) + h × d)';
      const detail=result.status==='scenario'?`r задает пользователь. Исходный уровень ${e(val(last.value))} ${unit}, принятый темп ${e(f(result.rate))} % в год.`:result.method==='shrink'?`Годовой сдвиг d = ${e(f(result.slope))} ${unit}. Половину веса имеет медиана годовых изменений в Академии, половину — медианный относительный дрейф аналогов, умноженный на медианный уровень Академии. В выборку аналогов входят государственные головные вузы с юридическим контингентом. СГЮА исключена из расчета группового дрейфа.`:'Модель сохраняет последнее наблюдение на каждый шаг. Устойчивый выигрыш более сложного метода на историческом контроле отсутствует.';
      let evaluation='';
      if(result.status==='forecast'){
        const bt=result.backtest, c=result.control;
        evaluation=`<section class="panel stack"><h3>Какова ошибка</h3><div class="grid2"><div><strong>СГЮА · ${bt.n} проверок</strong><p>${bt.n?`Средняя абсолютная ошибка ${e(fmt(bt.mae))} ${unit}. WAPE — ${e(fmt(bt.wape))} %. У переноса последнего уровня — ${e(fmt(bt.baseWape))} %.`:'Для проверки нужны пять лет обучения и последующее наблюдение на выбранном горизонте.'}</p></div><div><strong>Контроль 0.2 · ${c.year}</strong><p>На ${c.n} вузах WAPE правила — ${e(fmt(c.wape))} %, простого переноса — ${e(fmt(c.baselineWape))} %. Оба расчета зафиксированы в эксперименте с отсечением 2022 года.</p></div></div><p class="muted">В каждой локальной проверке обучение заканчивается до прогнозируемого года. Применяется одно и то же правило для всех отсечений. При выборе более короткой истории групповая ошибка остается архивной справкой. Даты поздних исправлений всех волн неизвестны.</p>${bt.rows.length?`<details><summary>Ошибки по годам</summary>${valueTable(['Отсечение','Проверяемый год','Прогноз','Факт','Прогноз минус факт'],bt.rows.map(r=>`<tr><td>${r.origin}</td><td>${r.year}</td><td>${e(val(r.predicted))}</td><td>${e(val(r.actual))}</td><td>${e(val(r.error))}</td></tr>`).join(''))}</details>`:''}<p class="muted">WAPE = 100 × сумма абсолютных ошибок / сумма абсолютных фактов. Использованы головные государственные вузы с юридическим контингентом. Исходные группы и прогнозы рассчитаны по материалам ГИВЦ в обработке К. Губы, Р. Кучакова и проекта «Если быть точным». <a href="https://tochno.st/datasets/performance" target="_blank" rel="noopener noreferrer">Описание набора</a>.</p></section>`;
      } else {
        const trial=[result.rate-1,result.rate+1].filter(r=>r>=-100).map(r=>[r,scenarioAt(last.value,r,h)]).filter(([,v])=>Number.isFinite(v) && (!m.key.endsWith('_pct') || v<=100));
        evaluation=`<section class="panel stack"><h3>Чувствительность к темпу</h3><p>Что меняется при отклонении заданного темпа на один процентный пункт ежегодно.</p>${valueTable(['Годовой темп',`Уровень в ${final.year}, ${unit}`],trial.map(([r,v])=>`<tr><td>${e(f(r))} %</td><td>${e(val(v))}</td></tr>`).join(''))}<p class="muted">Числа показывают цену допущения. Вероятности сценариев и эффект конкретного решения не оценены.</p></section>`;
      }
      const series=result.points.map(p=>`<tr><td>${p.year}</td><td>${e(val(p.value))}</td><td>${result.status==='forecast'?'Прогноз':'Условный сценарий'}</td></tr>`).join('');
      out.innerHTML=`<section class="panel stack"><div class="panel-head"><div><small class="eyebrow">${result.status==='forecast'?'Базовый прогноз':'Условный сценарий'} · ${final.year}</small><h2>${e(val(final.value))} <small>${unit}</small></h2></div><span class="tag">${e(result.label)}</span></div>${chart(result,val,e)}<p class="muted">Сплошная линия — исходный ряд, пунктирная — ${result.status==='forecast'?'прогноз':'сценарий'} от уровня за ${origin} год. Разрывы в наблюдениях сохранены.</p><details><summary>Расчет по годам</summary>${valueTable(['Год',`Значение, ${unit}`,'Тип'],series)}</details></section><section class="panel stack"><h3>Модель и границы расчета</h3><p><strong>${formula}</strong></p><p>${detail}</p><p class="note">${e(result.note)} ${m.key.includes('rub')?'Денежные суммы выражены в ценах соответствующих лет. Поправка на инфляцию отсутствует.':''}</p></section>${evaluation}${inputTable}`;
    }
    key.onchange=setYears;mode.onchange=()=>range(true);end.onchange=()=>range(true);start.onchange=draw;target.onchange=draw;rate.oninput=draw;setYears();
  }
  window.UFForecast=Object.freeze({render,calculate});
})();
