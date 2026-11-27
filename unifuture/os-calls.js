/* External calls are a dated, manually verified public register. All local assessments stay in the workspace. */
(() => {
  'use strict';
  const verified='2026-11-27';
  const subjects={private:'Частное право',public:'Публичное право',digital:'Технологии',economy:'Экономика',education:'Образование',research:'Иные исследования'};
  const official=[
    {id:'lspu-2026',title:'Юрист XXI века',organizer:'ЛГПУ имени П. П. Семенова-Тян-Шанского',url:'https://lspu-lipetsk.ru/modules.php?event_id=1600&name=events',opens:'2026-10-20',closes:'2026-11-29',checked:verified,topics:['private','public','digital','education'],fee:1500,
      terms:'Конкурс статей студентов бакалавриата, специалитета и магистратуры. Возможна работа группы до трех авторов.',deliverable:'Проверить статью по положению и подготовить заявку через форму организатора.',limits:'Объявленная стоимость участия 1 500 руб. Для коллективной работы уточни порядок оплаты.'},
    {id:'sibit-2026',title:'Бизнес, право, ИТ и инновационное общество',organizer:'Сибирский институт бизнеса и информационных технологий',url:'https://sibit.sano.ru/nauka/mezhdunarodnyij-konkurs-studencheskix-nauchno-issledovatelskix-rabot-%C2%ABbiznes,-pravo,-it-i-innovaczionnoe-obshhestvo%C2%BB',opens:'2026-10-01',closes:'2027-01-15',checked:verified,topics:['private','economy','digital'],fee:0,
      terms:'Конкурс студенческих исследований. Организатор допускает индивидуальные и коллективные работы объемом до 20 страниц. Среди тем есть гражданское право.',deliverable:'Подготовить рукопись в пределах объема, проверить критерий оригинальности и комплект для регистрации.',limits:'Участие бесплатное. Даты поздних этапов на странице организатора расходятся. Срок приема установлен отдельно.'}
  ];
  const day=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  const localDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Saratov',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const str=(s,max)=>typeof s==='string' && s.trim().length>0 && s.length<=max;
  function link(s) {try{const u=new URL(s);return str(s,1200)&&u.protocol==='https:' && !u.username && !u.password;}catch{return false;}}
  const money=n=>typeof n==='number' && Number.isFinite(n) && n>=0 && n<=1e12;
  const num=s=>s==='' || s==null?null:Number(s);
  function validate(r) {
    return !!r&&str(r.id,100)&&/^[A-Za-z0-9_-]+$/.test(r.id)&&str(r.title,160)&&str(r.organizer,180)&&link(r.url)&&day(r.opens)&&day(r.closes)&&r.opens<=r.closes&&day(r.checked)&&
      Array.isArray(r.topics)&&r.topics.length>0&&r.topics.length<=6&&r.topics.every(k=>Object.hasOwn(subjects,k))&&(r.fee===null||money(r.fee))&&str(r.terms,900)&&str(r.deliverable,700)&&str(r.limits,700);
  }
  function validateRegistry(rows) { return Array.isArray(rows)&&rows.length<=250 && rows.every(r=>validate(r)&&!official.some(k=>k.id===r.id)) && new Set(rows.map(r=>r.id)).size===rows.length; }
  function assess(r,opt={}) {
    if(!validate(r)||!day(opt.date))throw Error('Проверь источник и дату подбора.');
    const topic=!opt.topic||r.topics.includes(opt.topic), window=opt.date<r.opens?'future':opt.date>r.closes?'closed':'open';
    if(opt.budget!=null && !money(opt.budget))throw Error('Проверь доступный бюджет.');
    const fee=r.fee!==null?r.fee:opt.fee;
    if(fee!=null&&!money(fee))throw Error('Проверь размер взноса.');
    const finance=opt.budget==null||fee==null?'unknown':fee>opt.budget?'short':'ok';
    for(const n of [opt.work,opt.capacity])if(n!=null && !money(n))throw Error('Трудоемкость и ресурс задаются неотрицательными числами.');
    const staff=opt.work==null||opt.capacity==null?'unknown':opt.work>opt.capacity?'short':'ok';
    const candidate=topic&&window==='open'&&finance!=='short'&&staff!=='short';
    return {window,topic,finance,staff,candidate,ready:candidate&&finance==='ok'&&staff==='ok'&&opt.confirmed===true,fee};
  }
  const pretty=d=>d.split('-').reverse().join('.');
  function render(root,ctx) {
    const e=ctx.esc,today=localDay(),wrap=document.createElement('section');
    wrap.className='panel stack';root.append(wrap);
    const field=(k,label,type='text',extra='')=>'<label class="field"><span>'+label+'</span><input name="'+k+'" type="'+type+'" '+extra+'></label>';
    const sel=(k,label,options)=>'<label class="field"><span>'+label+'</span><select name="'+k+'">'+Object.entries(options).map(([v,t])=>'<option value="'+e(v)+'">'+e(t)+'</option>').join('')+'</select></label>';
    wrap.innerHTML='<div class="panel-head"><div><p class="eyebrow">Внешние источники</p><h3>Конкурсы и заявки</h3></div></div><p>Подбор по теме, окну подачи и доступным ресурсам. СГЮА может сопровождать студенческую заявку. У каждого объявления указан заявитель и первоисточник.</p>'+
      '<form class="grid3" data-filter>'+sel('topic','Интересующее направление',{'':'Все направления',...subjects})+field('date','Дата подбора','date','required value="'+today+'"')+sel('mode','Показать',{all:'Все по теме',candidates:'Кандидаты по сроку и бюджету',closed:'Прием завершен'})+
      field('budget','Лимит расходов на взнос, руб.','number','min="0" step="any"')+field('capacity','Резерв команды, человеко-часов','number','min="0" step="any"')+'</form><div class="stack" data-list aria-live="polite"></div>'+
      '<details><summary>Добавить свое объявление</summary><form data-new class="stack">'+
      '<div class="grid2">'+field('title','Название конкурса','text','required maxlength="160"')+field('organizer','Организатор','text','required maxlength="180"')+field('url','Постоянная ссылка организатора','url','required maxlength="1200"')+sel('topic','Основное направление',subjects)+
      field('opens','Начало приема включительно','date','required')+field('closes','Конец приема включительно','date','required')+field('fee','Объявленный взнос, руб. · пусто, если неизвестен','number','min="0" step="any"')+field('checked','Дата проверки источника','date','required value="'+today+'" max="'+today+'"')+'</div>'+
      field('terms','Кто и на каких условиях может подать заявку','text','required maxlength="900"')+field('deliverable','Какой комплект нужно подготовить','text','required maxlength="700"')+field('limits','Ограничения, требования и риски','text','required maxlength="700"')+
      '<div><button class="btn" type="submit">Сохранить объявление</button></div></form></details><p data-notice role="status"></p>';
    const filter=wrap.querySelector('[data-filter]'),list=wrap.querySelector('[data-list]'),notice=wrap.querySelector('[data-notice]'),drafts=new Map();
    const rows=()=>[...official,...(ctx.state.settings.externalCalls||[])];
    const criteria=(r,f)=>({topic:f.get('topic'),date:f.get('date'),budget:num(f.get('budget')),capacity:num(f.get('capacity')),...drafts.get(r.id)});
    function repaint(){
      const f=new FormData(filter);
      try {
        const picked=rows().map(r=>[r,assess(r,criteria(r,f))]).filter(([,a])=>a.topic&&(f.get('mode')==='all'||(f.get('mode')==='candidates'?a.candidate:a.window==='closed'))).sort(([a],[b])=>a.closes.localeCompare(b.closes));
        list.innerHTML=picked.map(([r,a])=>{
          const edit=drafts.get(r.id)||{};
          return '<article class="panel stack" data-call="'+e(r.id)+'"><div class="panel-head"><h4>'+e(r.title)+'</h4><span class="tag">'+({open:'В пределах окна',closed:'Окно закрыто',future:'Прием впереди'})[a.window]+'</span></div>'+
          '<p>'+e(r.terms)+'</p><p><b>'+pretty(r.opens)+' – '+pretty(r.closes)+'</b> · '+(r.fee===null?'взнос не указан':r.fee===0?'участие бесплатно':ctx.fmt(r.fee)+' руб.')+' · '+e(r.topics.map(k=>subjects[k]).join(', '))+'</p>'+
          '<p>'+e(r.deliverable)+' '+e(r.limits)+'</p><p class="muted"><a href="'+e(r.url)+'" target="_blank" rel="noopener noreferrer">'+e(r.organizer)+'</a> · источник проверен '+pretty(r.checked)+'</p>'+
          '<div class="grid2">'+field('work','Оценка подготовки, человеко-часов','number','min="0" step="any" value="'+e(edit.work??'')+'"')+(r.fee===null?field('fee','Уточненный взнос по источнику, руб.','number','min="0" step="any" value="'+e(edit.fee??'')+'"'):'')+'</div>'+
          '<label><input name="confirm" type="checkbox"'+(edit.confirmed?' checked':'')+'> Сверены условия заявителя, тема и сроки по последней редакции объявления</label><p class="note" data-assessment></p>'+
          '<div><button class="btn" type="button" data-plan>Подготовить мероприятие</button></div></article>';
        }).join('')||'<p class="empty">По выбранным условиям объявлений нет.</p>';
        list.querySelectorAll('[data-call]').forEach(update);
      } catch(err){list.textContent=err.message;}
    }
    function update(article){
      const r=rows().find(o=>o.id===article.dataset.call),get=name=>article.querySelector('[name="'+name+'"]');
      const d={work:num(get('work').value),fee:num(get('fee')?.value),confirmed:get('confirm').checked};drafts.set(r.id,d);
      const note=article.querySelector('[data-assessment]'),btn=article.querySelector('[data-plan]');
      try {const a=assess(r,criteria(r,new FormData(filter)));const activeNow=today>=r.opens && today<=r.closes;
        note.textContent='Взнос: '+({ok:'в пределах лимита',unknown:'требуется проверка суммы и лимита',short:'выше лимита'})[a.finance]+'. Команда: '+({ok:'часов достаточно',unknown:'укажи трудоемкость и свободные часы',short:'часов недостаточно'})[a.staff]+'.'+(!activeNow?' Текущее число находится за пределами опубликованного окна.':'')+' Окно определяется по календарным датам, точное время и изменения следует сверить у организатора.';
        btn.disabled=!(a.ready&&activeNow);
      } catch(err){note.textContent=err.message;btn.disabled=true;}
    }
    filter.addEventListener('input',repaint);filter.addEventListener('submit',ev=>ev.preventDefault());
    list.addEventListener('input',ev=>{const a=ev.target.closest('[data-call]');if(a)update(a);});
    list.addEventListener('click',ev=>{
      if(!ev.target.closest('[data-plan]'))return;
      const r=rows().find(o=>o.id===ev.target.closest('[data-call]').dataset.call),c=criteria(r,new FormData(filter)),a=assess(r,c);
      if(!a.ready||today<r.opens||today>r.closes)return;
      ctx.go('projects',{name:'Подготовить заявку · '+r.title,source:r.organizer+' '+r.url,budget:a.fee,hours:c.work,due:r.closes,effect:'Комплект для подачи до '+pretty(r.closes)+'. '+r.deliverable+' Введенный бюджет покрывает только взнос.'});
    });
    wrap.querySelector('[data-new]').addEventListener('submit',ev=>{
      ev.preventDefault();const f=new FormData(ev.target),r={id:crypto.randomUUID()};
      for(const k of ['title','organizer','url','opens','closes','checked','terms','deliverable','limits'])r[k]=String(f.get(k)||'').trim();
      Object.assign(r,{topics:[f.get('topic')],fee:num(f.get('fee'))});
      const before=ctx.state.settings.externalCalls||[], next=[...before,r];
      try {if(!validateRegistry(next)||r.checked>today)throw Error('Проверь поля, даты, число записей и ссылку HTTPS на источник.');
        ctx.state.settings.externalCalls=next;ctx.save('Добавлено внешнее объявление · '+r.title);
        ev.target.reset();repaint();notice.textContent='Объявление сохранено на устройстве.';
      } catch(err){if(!before.length)delete ctx.state.settings.externalCalls;else ctx.state.settings.externalCalls=before;notice.textContent=err.message;}
    });
    repaint();
  }
  const api={official,assess,validateRegistry,render};
  if(typeof window!=='undefined')window.UFCalls=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
