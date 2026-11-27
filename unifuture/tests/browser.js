/* Same-origin end-to-end acceptance. Requires the trial marker; never opens production storage. */
(() => {
  'use strict';
  const frame=document.querySelector('#trial'), button=document.querySelector('#run'), status=document.querySelector('#summary'), list=document.querySelector('#steps');
  const doc=()=>frame.contentDocument, win=()=>frame.contentWindow;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const assert=(ok,msg)=>{if(!ok)throw new Error(msg);};
  function el(selector,root=doc()){
    const n=root.querySelector(selector);
    if(!n) throw new Error('В интерфейсе отсутствует '+selector);
    return n;
  }
  async function until(fn,why) {
    for(let i=0;i<120;i++){const value=fn();if(value)return value;await wait(50);}
    throw new Error(why);
  }
  function click(selector,root){el(selector,root).click();}
  function input(selector,value,root){
    const n=el(selector,root);n.value=String(value);
    assert(n.value===String(value),'Недоступное значение '+selector+' = '+value);
    n.dispatchEvent(new (win().Event)(n.tagName==='SELECT'?'change':'input',{bubbles:true}));
  }
  function fill(fields,root){for(const [k,v] of Object.entries(fields))input('[name="'+k+'"]',v,root);}
  function submit(selector){const form=el(selector);assert(form.reportValidity(),'Заполнены не все обязательные поля формы '+selector);form.requestSubmit();}
  function text(selector,root){return el(selector,root).textContent.replace(/[\u00a0\u202f]/g,' ');}
  const compact=s=>s.replace(/\s+/g,'').replace(/[−–]/g,'-');
  function numberIn(selector,num){assert(compact(text(selector)).includes(String(num)),'В результате '+selector+' отсутствует '+num);}
  let id='';
  async function ready(){
    await until(()=>doc()?.readyState==='complete' && doc()?.querySelector('#module') && doc().documentElement.dataset.trial===id,
      'Приложение не подтвердило изоляцию тестового рабочего места или не завершило загрузку');
  }
  async function go(page,selector){
    await ready();
    if(win().location.hash!=='#'+page) {
      click('#menu a[href="#'+page+'"]');
      await until(()=>win().location.hash==='#'+page,'Не состоялся переход в раздел '+page);
    }
    await until(()=>doc()?.querySelector('#module')?.querySelector(selector),'Не загрузился раздел '+page+' ('+selector+')');
  }
  async function refresh(){await new Promise(resolve=>{frame.addEventListener('load',resolve,{once:true});win().location.reload();});await ready();}
  function reportText(content,label){assert(content.includes(label),'В выгрузке отсутствует '+label);}
  const cases=[
    ['Комплексная диагностика',async()=>{
      await go('diagnosis','[data-dg=domain]');
      input('[data-dg=domain]','education');
      const card=Array.from(doc().querySelectorAll('#module details.panel')).find(d=>d.querySelector('summary')?.textContent.includes('Контингент высшего образования'));
      assert(card,'Отсутствует паспорт контингента');card.open=true;
      assert(compact(card.textContent).includes('11601') && card.querySelector('a[href*="monitoring.miccedu.ru"]'),'Не подтверждены значение и первичный источник за 2024 год');
      input('#year',2023);input('[data-dg=domain]','education');numberIn('#module',11927);
      input('#year',2024);input('[data-dg=domain]','research');
      assert(text('#module').includes('НИОКР'),'Нет научных показателей');
      return 'Срез 2024 года: проверены контингент 11 601 человек, ссылка ГИВЦ и научное направление.';
    }],
    ['Оценка резервов',async()=>{
      await go('reserves','[data-dg=group]');input('[data-dg=domain]','research');
      const group=el('[data-dg=group]'), first=group.value, alternative=Array.from(group.options).find(o=>o.value!==first && o.value.includes('nearest'));
      assert(alternative,'Недоступна альтернативная группа');const initial=text('#module summary strong');
      input('[data-dg=group]',alternative.value);
      const card=el('#module details.panel'); card.open=true;
      assert(text('#module').includes('Медиана минус Академия') && text('#module').includes('Достижимый эффект') && card.querySelectorAll('tbody tr').length>=2,'Нет сопоставительной базы или оговорки о достижимости');
      await go('sectors','[data-sector=peers]');click('[data-sector=peers]');input('[name=peer-metric]','dorm_unmet_need_pct');
      assert(el('[data-profile]').querySelectorAll('tbody tr').length===5,'Неверный состав группы специализированных вузов');
      input('[name=peerset]','area');assert(el('[data-profile]').querySelectorAll('tbody tr').length===6,'СГУ не включен в расширенное сравнение');
      return initial+' · проверены медианы и чувствительность к включению СГУ.';
    }],
    ['Расчет прогноза и условной траектории',async()=>{
      await go('forecast','#fc-metric');input('#fc-metric','student_stock');input('#fc-end',2024);input('#fc-mode','forecast');input('#fc-target',2025);
      assert(text('#fc-result').includes('Перенос последнего уровня') && text('#fc-result').includes('Какова ошибка'),'Отсутствует модель или проверка ошибки');
      numberIn('#fc-result h2',11601);
      input('#fc-mode','scenario');input('#fc-target',2025);input('#fc-rate',10);
      numberIn('#fc-result h2',12761);
      return 'Перенос уровня дал 11 601, условный годовой рост на 10% дал 12 761 человека.';
    }],
    ['Экономика платной программы',async()=>{
      await go('finance','[name=volume]');
      fill({name:'Учебный поток А',role:'base',source:'Приемочный пример. Заданные цены и смета.',volume:40,price:15000,variable:10000,fixed:50000,payroll:30000,collection:100,investment:0,term:1,rate:0});
      numberIn('[data-out] .number',120000);click('[data-act=save]');
      assert(text('[data-message]').includes('сохранен'),'Не сохранен базовый вариант');
      await go('sectors','[name=education-program]');input('[name=education-program]','40.05.04');
      assert(el('[name=limit]').value==='497','Лимит платных мест программы не подставлен');
      click('[data-sector=dpo]');const group=el('#module form');
      fill({count:35,limit:30,price:20000,variable:7000,fixed:200000},group);group.requestSubmit();numberIn('[data-sector-pane] [role=status]',190000);
      return 'Результат 120 000 руб. при 40 участниках. Проверены плановые места 40.05.04 и ограниченный по вместимости поток ДПО.';
    }],
    ['Поиск и проверка возможностей',async()=>{
      await go('opportunities','[data-dg=domain]');input('[data-dg=domain]','research');
      await until(()=>doc().querySelector('form[data-review]'),'Для науки отсутствуют возможности для проверки');
      const form=el('form[data-review]'); const key=form.dataset.review;
      form.closest('details').open=true;form.closest('details.panel').open=true;
      assert(form.closest('details.panel').querySelector('a[href]'),'Отсутствует ссылка на источник возможности');
      fill({cost:25000,months:3,effect:0,priority:2,reason:'Условная проверка процедуры. Эффект еще предстоит проверить.'},form);form.requestSubmit();
      const f=el('form[data-filters]');f.closest('details').open=true;fill({cost:30000},f);f.requestSubmit();
      assert(doc().querySelectorAll('form[data-review]').length===1 && el('form[data-review]').dataset.review===key,'Фильтр по смете не отобрал оцененную возможность');
      return 'Учтены источник, экспертное основание, затраты и трехмесячный срок; проверен фильтр 30 000 руб.';
    }],
    ['KPI, утвержденный план и факт',async()=>{
      await go('kpis','form[data-form=kpi]');
      fill({name:'Учебный KPI',unit:'ед.',owner:'Рабочая группа',baseSource:'Контрольный набор',startYear:2022,base:10,targetYear:2026,target:30,definition:'Учебный агрегат для проверки расчета.'},el('form[data-form=kpi]'));
      submit('form[data-form=kpi]');
      for(const [type,value] of [['plan',20],['fact',18]]){
        const f=el('form[data-form=checkpoint]');fill({type,year:2024,value,source:'Протокол испытания'},f);submit('form[data-form=checkpoint]');
      }
      const result=compact(text('#module'));
      assert(result.includes('-2ед.') && result.includes('6ед./год'),'Не получены отклонение −2 и требуемый прирост 6 ед./год');
      return 'План 20, факт 18, цель 30 к 2026 году. Проверены отклонение и темп.';
    }],
    ['Портфель при ресурсных ограничениях',async()=>{
      await go('strategy','[data-act=example]');click('[data-act=example]');click('[data-act=compute]');
      assert(text('[data-front]').includes('Цель достижима') && el('[data-front]').querySelectorAll('input[name=choice]').length>1,'Не построены альтернативы');
      input('[name=budget]',0);click('[data-act=compute]');
      assert(text('[data-front]').includes('цель недостижима'),'Нулевой бюджет не исключил проекты');
      await go('sectors','[data-sector=research]');click('[data-sector=research]');const science=el('#module form');
      fill({base:20,target:25,size:2,hours:100,available:260},science);science.requestSubmit();
      assert(compact(text('[data-sector-pane] [role=status]')).includes('Остаетсябезресурса1млнруб.'),'Ошибка оценки кадрового ограничения научных работ');
      click('[data-sector=resources]');const capacity=el('#module form');
      fill({people:41,group:20,teaching:40,free:60,rooms:80,allowance:120},capacity);capacity.requestSubmit();
      assert(compact(text('[data-sector-pane] [role=status]')).includes('Дефицитаудиторныхчасов40'),'Ошибка оценки аудиторных часов');
      return 'Для трех кандидатов перебраны восемь сочетаний. Проверены дефицит бюджета, трудоемкость НИОКР и часы аудиторий.';
    }],
    ['Предупреждение о риске',async()=>{
      await go('risks','[data-dg=relative]');input('[data-dg=domain]','management');
      const card=el('#module details.panel');card.open=true;
      assert(card.textContent.includes('Учебный KPI') && card.textContent.includes('Нарушена утвержденная пользователем граница KPI') && compact(card.textContent).includes('-2'),'Отсутствует доказательство отклонения KPI');
      await go('sectors','[data-sector=rankings]');click('[data-sector=rankings]');const ranks=el('#module form');
      fill({total:100,degree:80,after:120,afterDegree:90},ranks);ranks.requestSubmit();
      assert(compact(text('[data-sector-pane] [role=status]')).includes('-5п.п.'),'Неправильное изменение доли ППС со степенью');
      return 'Проверены предупреждение об отклонении и расчет исходного рейтингового критерия при изменении кадрового состава.';
    }],
    ['Загрузка CSV и использование результата',async()=>{
      await go('data','#uf-data-file');
      const w=win(),transfer=new w.DataTransfer();
      transfer.items.add(new w.File(['metric;year;value;unit;source;url\nstudent_stock;2024;12000;чел.;Учебная корректировка;\n'],'inspection.csv',{type:'text/csv'}));
      const f=el('#uf-data-file');f.files=transfer.files;f.dispatchEvent(new w.Event('change',{bubbles:true}));
      await until(()=>doc().querySelector('#uf-data-review [data-consent]'),'Нет предпросмотра уточнения и согласования замены');click('[data-consent]');click('[data-save]');
      assert(text('[data-observations]').includes('Учебная корректировка'),'Наблюдение не сохранено');
      await refresh();await go('forecast','#fc-mode');input('#fc-metric','student_stock');input('#fc-mode','scenario');input('#fc-rate',10);
      numberIn('#fc-result h2',13200);
      return 'CSV уточнил 2024 год до 12 000 человек. После перезагрузки расчет при +10% дал 13 200.';
    }],
    ['Дорожная карта и исполнение',async()=>{
      await go('projects','form[data-form=project]');const f=el('form[data-form=project]');
      assert(f.elements.kpiId.selectedOptions[0]?.textContent==='Учебный KPI','Связанный KPI отсутствует');
      fill({name:'Проверить эффект учебного потока',owner:'Команда программы',start:'2026-01-01',due:'2026-12-31',hours:40,budget:20000,resources:'Аудитория',effect:'Сверка расходов по итогам потока'},f);
      submit('form[data-form=project]');
      fill({status:'active',progress:50,spent:7000,nextCheck:'2026-12-01',reason:'Промежуточный результат проверен'},el('form[data-form=progress]'));
      submit('form[data-form=progress]');assert(el('#module progress').value===50 && text('#module').includes('Учебный KPI'),'Исполнение мероприятия не связано с KPI');
      return 'Созданы запись и контроль. Подтверждены исполнение 50% и связь с KPI.';
    }],
    ['Сопоставление и выбор вариантов',async()=>{
      await go('scenarios','[data-act=copy]');click('[data-act=copy]');
      await until(()=>doc().querySelector('[name=price]'),'Сценарий не скопирован');input('[name=name]','Учебный поток Б');input('[name=price]',20000);
      numberIn('[data-out] .number',320000);click('[data-act=save]');click('[data-act=saved]');
      await until(()=>doc().querySelectorAll('[data-act=prefer]').length===2,'Отсутствуют два независимых варианта');
      assert(compact(text('#module table')).includes('Δ+200000'),'Не получена разница результатов 200 000 руб.');
      const alt=Array.from(doc().querySelectorAll('section.panel')).find(p=>p.querySelector('h3')?.textContent==='Учебный поток Б');
      click('[data-act=prefer]',alt);await refresh();
      assert(text('#module table').includes('выбран'),'Предпочтение не сохранено');
      return 'Вариант Б с новой ценой увеличил результат на 200 000 руб.; выбор сохранился после перезагрузки.';
    }],
    ['Экспорт аналитического отчета',async()=>{
      await go('report','[data-export-report]');
      const include=el('#include-local');
      assert(!include.checked && !text('#report-body').includes('Учебная корректировка') && !text('#report-body').includes('Учебный поток Б'),'Публичная редакция записки содержит локальные данные');
      include.click();
      const exportButton=el('[data-export-report]');
      assert(exportButton,'Кнопка экспорта HTML отсутствует');let payload;
      const previous=win().URL.createObjectURL;
      win().URL.createObjectURL=function(blob){payload=blob;return previous.call(this,blob);};
      const prevent=e=>{if(e.target.closest?.('a[download]'))e.preventDefault();};
      doc().addEventListener('click',prevent,true);
      try {exportButton.click();await until(()=>payload,'Браузер не получил файл');}
      finally {win().URL.createObjectURL=previous;doc().removeEventListener('click',prevent,true);}
      const report=await payload.text();assert(/<!doctype html|<html/i.test(report),'Неверный формат отчета');
      for(const term of ['Учебный KPI','Учебный поток Б','Прогноз','Источни','Учебная корректировка'])reportText(report,term);
      return 'Получен самостоятельный HTML-файл с локальным фактом, целью, сценарием, прогнозом и источниками.';
    }]
  ];
  async function run(){
    if(button.disabled)return;button.disabled=true;list.replaceChildren();let failures=0;
    try{
      id=crypto.randomUUID();status.textContent='Запуск изолированного рабочего места…';
      frame.src='../index.html?trial='+id+'#home';await ready();
      for(const [name,fn] of cases){
        const li=document.createElement('li');li.textContent=name;list.append(li);
        const info=document.createElement('small');li.append(info);
        try{info.textContent=await fn();li.dataset.result='passed';}
        catch(error){li.dataset.result='failed';info.textContent='Ошибка: '+error.message;failures++;}
      }
      status.textContent='Успешно: '+(cases.length-failures)+' из '+cases.length+'. Ошибок: '+failures+'.';
      status.dataset.outcome=failures?'failed':'passed';
    }catch(error){status.textContent='Испытание остановлено: '+error.message;status.dataset.outcome='failed';}
    finally{button.disabled=false;}
  }
  button.addEventListener('click',run);
  if(new URLSearchParams(location.search).get('run')==='1')run();
})();
