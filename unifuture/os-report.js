(() => {
  'use strict';
  function build(ctx,privateData=false){
    const c=privateData?ctx:{...ctx,state:UFCore.blank(),metrics:()=>UFCore.catalog(ctx.data,[]),metric:key=>UFCore.catalog(ctx.data,[]).find(m=>m.key===key)};
    const {esc:e,fmt:f}=c, year=c.year, a=UFDiagnosis.analyze(c);
    const table=(headers,rows)=>rows.length?'<div class="table-wrap"><table><thead><tr>'+headers.map(t=>'<th>'+e(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(t=>'<td>'+e(t??'нет данных')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="muted">Записей для выбранного среза нет.</p>';
    const sources=new Map();
    function add(source,url){
      if(!source)return;
      const link=/^https?:\/\//i.test(url||'')?url:'',key=source+' '+link;
      sources.set(key,[source,link]);
    }
    const rows=c.metrics().map(m=>{const v=m.values.find(x=>x.year===year);if(!v)return null;add(v.source,v.url);const prev=m.values.find(x=>x.year===year-1);if(prev)add(prev.source,prev.url);return [m.title,f(v.value)+' '+m.unit,prev?f(v.value-prev.value)+' '+(m.unit==='%'?'п.п.':m.unit):'нет данных',v.status==='user'?'Локальный ввод':v.status==='calculated'?'Расчет по открытому массиву':'Открытый факт',v.source];}).filter(Boolean);
    const estimates=['student_stock','full_time_stock','staff_headcount','research_k_rub','revenue_k_rub'].map(key=>{
      const m=c.metric(key),r=UFForecast.calculate(m,{end:year,horizon:1}),point=r.points.at(-1);
      if(point)r.history.forEach(v=>add(v.source,v.url));
      return [m.title,point?point.year:'нет расчета',point?f(point.value)+' '+m.unit:'нет данных',r.label,r.backtest?.n?f(r.backtest.mae)+' '+m.unit+' · '+r.backtest.n+' срезов':'нет данных',r.note];
    });
    const findings=(items)=>{for(const r of items)for(const v of r.refs||[])add(v.source||v.title,v.url);return table(['Основание','Результат','Источник'],items.map(x=>[x.title,x.detail,x.source]));};
    const signals=findings(a.signals),opps=findings(a.opportunities),structure=findings(a.structure||[]);
    c.data.comparisons.filter(v=>v.year===year).forEach(b=>add(b.source,b.url));
    const kpis=c.state.kpis.map(k=>{const a=UFPlanning.assess(k,year,c.metric(k.metricKey)?.values||[]);if(a.latest)add(a.latest.source,a.latest.url);return [k.name,k.owner,f(k.target)+' '+k.unit+' · '+k.targetYear,a.latest?f(a.latest.value)+' · '+a.latest.year:'нет данных',a.delta==null?'нет данных':f(a.delta)+' '+k.unit,a.status];});
    const projects=c.state.projects.map(p=>{const s=UFPlanning.projectStatus(p);return [p.name,c.state.kpis.find(k=>k.id===p.kpiId)?.name,p.owner,p.due,s.status+' · '+f(p.progress)+'%',s.late?'Истек срок исполнения':s.controlDue?'Наступил срок контроля':'По реестру'];});
    const scenarios=c.state.scenarios.map(s=>[s.name,UFFinance.summary(s),s.source||'Ввод пользователя',s.preferred?'Выбран':'Альтернатива']);
    const section=(name,body)=>'<section class="panel"><h3>'+e(name)+'</h3>'+body+'</section>';
    return '<header><p class="eyebrow">Саратовская государственная юридическая академия</p><h2>Состояние и решения Академии</h2><p>Показатели за '+year+' год. Подготовлено '+e(new Date().toLocaleDateString('ru-RU'))+'. '+(privateData?'Включены сведения текущего рабочего места. Исполнение мероприятий приведено на дату формирования.':'Публичная редакция по открытым данным.')+'</p></header>'+
      section('Факты и годовое изменение',table(['Показатель','Значение','Изменение за год','Статус','Источник'],rows))+
      section('Структурные изменения',structure)+section('Риски и контрольные сигналы',signals)+section('Возможности для проверки',opps)+
      section('Прогноз на следующий отчетный год',table(['Показатель','Год','Оценка','Модель','Средняя абсолютная ошибка на прошлых срезах','Ограничение'],estimates))+
      (privateData?section('Управление KPI',table(['KPI','Ответственный','Цель','Факт','Отклонение от плана','Статус'],kpis))+section('Условные сценарии и решения',table(['Вариант','Расчет','Основание','Выбор'],scenarios))+section('Исполнение мероприятий',table(['Мероприятие','KPI','Ответственный','Срок','Ход','Контроль'],projects)):'')+
      section('Источники и пределы интерпретации','<ul>'+[...sources.values()].map(([source,url])=>'<li>'+e(source)+(url?' · <a rel="noopener noreferrer" href="'+e(url)+'">'+e(url)+'</a>':'')+'</li>').join('')+'</ul><p>Номинальные денежные суммы зависят от цен соответствующего периода. Группы аналогов различаются составом и размером. Разрыв требует проверки ресурсов и условий. Прогнозные ошибки относятся к указанным срезам, а эффекты сценариев зависят от введенных предпосылок.</p>');
  }
  function render(root,ctx){
    root.innerHTML='<div class="panel no-print"><div class="toolbar"><label><span><input id="include-local" type="checkbox"> Включить локальные факты, KPI, сценарии и проекты</span></label><button class="btn primary" data-export-report>Скачать записку HTML</button><button class="btn" data-print>Печать / PDF</button></div></div><article id="report-body" class="stack" style="margin-top:18px"></article>';
    const body=root.querySelector('#report-body'),box=root.querySelector('#include-local');
    const paint=()=>body.innerHTML=build(ctx,box.checked);box.onchange=paint;paint();
    root.querySelector('[data-print]').onclick=()=>window.print();
    root.querySelector('[data-export-report]').onclick=()=>{
      const style='body{font:15px/1.5 system-ui,sans-serif;color:#14273b;max-width:1250px;margin:2em auto;padding:0 1em}table{border-collapse:collapse;width:100%;font-size:.87em}td,th{border:1px solid #c5d1da;padding:.5em;vertical-align:top;text-align:left}th{background:#e8f0f5}h2,h3{color:#154969}section{margin:2em 0}a{overflow-wrap:anywhere;color:#175a8c}@media print{body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}}';
      ctx.download('UniFuture-SGUA-'+ctx.year+(box.checked?'-local':'-public')+'.html','<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Аналитическая записка СГЮА · '+ctx.year+'</title><style>'+style+'</style></head><body>'+body.innerHTML+'</body></html>','text/html;charset=utf-8');ctx.toast('Записка сформирована');
    };
  }
  window.UFReport={render,build};
})();
