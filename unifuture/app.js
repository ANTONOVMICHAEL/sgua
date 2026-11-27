(() => {
  "use strict";
  const {domains,lastYear} = window.UF_DATA;
  const byId = id => document.getElementById(id);
  const number = new Intl.NumberFormat("ru-RU", {maximumFractionDigits:2});
  const years = [...new Set(Object.values(domains).flatMap(d=>d.values.map(v=>v.year)))].sort((a,b)=>b-a);
  const viewTitles = {metrics:"Показатели",compare:"Сравнение вузов",goals:"Стратегические цели",sources:"Источники данных"};
  const colors = {education:"#91d9ff",finance:"#a7b3ff",staff:"#b8c5ed",research:"#c7a6ff"};
  const names = {education:"Контингент ВО",finance:"Доходы",staff:"Преподаватели",research:"Объем НИОКР"};
  let domain = "education", year = lastYear;
  const yearSelect = byId("year"), domainSelect=byId("work-domain");
  for(const y of years) yearSelect.add(new Option(y,y,false,y===year));
  for(const d of Object.values(domains)) domainSelect.add(new Option(d.title,d.id));
  const explorer = window.mountExplorer(byId("explorer"),domain);
  const orb = window.mountOrbit(byId("orb"), id=>selectDomain(id));
  function spark(series,color){
    if(!series.length)return "";
    const vals=series.map(v=>v.value),min=Math.min(...vals),max=Math.max(...vals);
    const first=series[0].year, span=Math.max(1,series.at(-1).year-first);
    let path="",end;
    series.forEach((v,i)=>{const x=3+(v.year-first)/span*85,y=max===min?16:27-(v.value-min)/(max-min)*23;path+=(i&&series[i-1].year===v.year-1?"L":"M")+x.toFixed(2)+" "+y.toFixed(2)+" ";end={x,y};});
    return '<svg class="spark" viewBox="0 0 94 32" aria-hidden="true"><path d="'+path+'" stroke="'+color+'" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="'+end.x+'" cy="'+end.y+'" r="2.4" fill="'+color+'"/></svg>';
  }
  const cards={};
  for(const id of Object.keys(domains)){
    const card=document.createElement("button");card.type="button";card.className="metric";cards[id]=card;
    card.addEventListener("click",()=>{selectDomain(id);navigate("metrics");});
    byId("figures").append(card);
  }
  function paint(){
    byId("summary-period").textContent=String(year);
    byId("work-period").textContent="По "+year+" год";
    for(const [id,d] of Object.entries(domains)){
      const series=d.values.filter(v=>v.year<=year), current=series.at(-1), previous=series.at(-2);
      const comparable=current&&previous&&previous.year===current.year-1&&previous.value!==0;
      const change=comparable?(current.value/previous.value-1)*100:null;
      const delta=change===null?"":(change>0?"+":"")+number.format(change)+"% за год";
      const card=cards[id];card.dataset.selected=id===domain;
      card.setAttribute("aria-label",names[id]+", "+(current?number.format(current.value)+" "+d.unit+", "+current.year:"нет данных")+". Открыть динамику");
      card.innerHTML='<small>'+names[id]+'</small><span class="readout"><strong>'+(current?number.format(current.value):"—")+'</strong><span class="unit">'+d.unit+'</span></span><span class="signal">'+(current&&current.year!==year?current.year+" · ":"")+delta+'</span>'+spark(series,colors[id]);
    }
    const selected=domains[domain].values.filter(v=>v.year<=year).at(-1);
    byId("orbit-state").textContent=domains[domain].title+"  /  "+(selected?number.format(selected.value)+" "+domains[domain].unit:"нет данных");
  }
  function selectDomain(id){
    if(!domains[id])return;
    domain=id;orb.setActive(id);domainSelect.value=id;explorer.setDomain(id);paint();
  }
  const motion=byId("motion"),media=window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused=media.matches;
  function showMotion(){
    orb.setMotion(!paused);motion.setAttribute("aria-pressed",String(paused));
    const label=paused?"Включить движение":"Остановить движение";
    motion.title=label;motion.setAttribute("aria-label",label);
    motion.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+(paused?'<path d="M4 2.5 13 8l-9 5.5Z" fill="#d9e7ff"/>':'<path d="M5 2.6v10.8M11 2.6v10.8" stroke="#d9e7ff" stroke-width="2.5"/>')+'</svg>';
  }
  motion.addEventListener("click",()=>{paused=!paused;showMotion();});
  media.addEventListener("change",()=>{paused=media.matches;showMotion();});
  domainSelect.addEventListener("change",()=>selectDomain(domainSelect.value));
  yearSelect.addEventListener("change",()=>{year=Number(yearSelect.value);explorer.setYear(year);paint();});
  function route(scroll=true){
    let target=location.hash.slice(1)||"atlas";
    if(!Object.hasOwn(viewTitles,target))target="atlas";
    const view=target==="atlas"?"metrics":target;
    explorer.setView(view);
    byId("work-title").textContent=viewTitles[view];
    for(const a of document.querySelectorAll(".global a,.tabs a")){
      const active=a.hash==="#"+(a.closest(".global")?target:view);
      if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
    }
    if(scroll){const dest=target==="atlas"?byId("atlas"):byId("workspace");dest.scrollIntoView({block:"start",behavior:media.matches||paused?"instant":"smooth"});}
  }
  function navigate(target){if(location.hash==="#"+target){route();}else{location.hash=target;}}
  document.addEventListener("click",e=>{const a=e.target.closest('a[href^="#"]');if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!["atlas",...Object.keys(viewTitles)].includes(a.hash.slice(1)))return;e.preventDefault();navigate(a.hash.slice(1));});
  window.addEventListener("hashchange",()=>route());
  orb.setActive(domain);showMotion();explorer.setYear(year);paint();route(Boolean(location.hash));
})();
