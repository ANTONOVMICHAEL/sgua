/* Open Academy monitor: both views encode the same annual observations. */
(() => {
  'use strict';
  const config=[
    ['education','student_stock','Образование'],['finance','revenue_k_rub','Финансы'],
    ['staff','staff_headcount','Кадры'],['research','research_k_rub','Наука']
  ];
  const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  const compact=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0});
  const svgNS='http://www.w3.org/2000/svg';
  function series(data,until) {
    return config.flatMap(([domain,key,label])=>{
      const metric=(data?.domains?.[domain]?.metrics||[]).find(m=>m.key===key);
      if(!metric)return [];
      const values=metric.values.filter(v=>Number.isSafeInteger(v.year)&&v.year<=until&&Number.isFinite(v.value)&&v.status==='observed').slice().sort((a,b)=>a.year-b.year);
      return [{...metric,domain,key,label,values}];
    });
  }
  function geometry(values){
    if(!values.length)return null;
    const min=Math.min(...values.map(v=>v.value)),max=Math.max(...values.map(v=>v.value)),lo=values[0].year,hi=values[values.length-1].year;
    const span=max-min;const fraction=v=>span?(v-min)/span:.5;
    const polar=(angle,r)=>[147+Math.cos(angle)*r,115+Math.sin(angle)*r];
    const points=values.map(v=>{
      const time=lo===hi?.5:(v.year-lo)/(hi-lo),t=Math.PI*(.73+1.54*time),radius=55+fraction(v.value)*39;
      const [x,y]=polar(t,radius);
      return {x,y,t,year:v.year,value:v.value,tx:22+time*506,ty:44-fraction(v.value)*28};
    });
    return {points,min,max,polar,lo,hi};
  }
  function segments(points){
    const groups=[];
    for(const p of points){const g=groups[groups.length-1];if(!g||g[g.length-1].year+1!==p.year)groups.push([p]);else g.push(p);}
    return groups;
  }
  function el(tag,cls,txt){const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a;}
  function svg(tag,attrs={},txt){const a=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(txt!==undefined)a.textContent=txt;return a;}
  function clear(n){while(n.firstChild)n.removeChild(n.firstChild);}
  function safeLink(raw){try{const u=new URL(raw);return u.protocol==='https:'?u.href:null;}catch{return null;}}
  const sign=v=>(v>0?'+':v<0?'−':'')+fmt.format(Math.abs(v));
  function panel(opts={}){
    const list=series(opts.data||(typeof window!=='undefined'?window.UF_DATA:null),Number.isInteger(opts.year)?opts.year:new Date().getFullYear());
    if(!list.length||typeof document==='undefined')return null;
    let active=list.find(m=>m.key===opts.metric)||list[0],index=0,geometryNow;
    const root=el('section','uf-course');root.setAttribute('aria-label','Открытые показатели Академии');
    const choices=el('div','uf-course-choices');choices.setAttribute('role','group');choices.setAttribute('aria-label','Направление деятельности');
    const controls=[];
    for(const m of list){
      const b=el('button','uf-course-choice',m.label);b.type='button';b.dataset.metric=m.key;b.onclick=()=>select(m.key);controls.push(b);choices.append(b);
    }
    const body=el('div','uf-course-body'),left=el('div','uf-course-left'),hint=el('div','uf-course-kicker','Открытые наблюдения · ГИВЦ'),title=el('h2','uf-course-title'),number=el('output','uf-course-number'),unit=el('div','uf-course-unit'),diff=el('div','uf-course-change'),orb=el('div','uf-course-orb');
    const localNote=el('p','uf-course-note');
    localNote.hidden=true;
    left.append(hint,title,number,unit,diff,localNote);body.append(left,orb);
    const bottom=el('div','uf-course-bottom'),trace=el('div','uf-course-line'),tools=el('div','uf-course-tools'),source=el('a','uf-course-source','Источник'),action=el('button','uf-course-forecast','Модель и прогноз'),live=el('span','uf-course-sr');
    source.target='_blank';source.rel='noopener noreferrer';action.type='button';action.title='Открыть расчет по ряду рабочего места';action.onclick=()=>opts.onForecast?.(active.key);
    if(!opts.onForecast)action.hidden=true;tools.append(source,action);live.setAttribute('aria-live','polite');bottom.append(trace,tools);root.append(choices,body,bottom,live);
    let dot,beam,trail,cursor,orbitYear,chart,track;
    function select(key){
      const item=list.find(m=>m.key===key);if(!item)return;
      active=item;index=Math.max(0,active.values.length-1);geometryNow=geometry(active.values);
      for(const b of controls)b.setAttribute('aria-pressed',String(b.dataset.metric===key));
      title.textContent=active.title;clear(orb);clear(trace);
      if(!geometryNow){number.textContent='—';unit.textContent=active.unit;diff.textContent='Нет открытых наблюдений за период.';source.hidden=true;showLocal(opts.year);opts.onSelect?.(key);return;}
      draw();point(index,false);opts.onSelect?.(key);
    }
    function line(points,axes){return points.map((p,i)=>(i?'L':'M')+p[axes[0]].toFixed(2)+','+p[axes[1]].toFixed(2)).join(' ');}
    function draw(){
      const g=geometryNow,groups=segments(g.points);
      chart=svg('svg',{viewBox:'0 0 295 235',class:'uf-course-dial',role:'slider',tabindex:'0','aria-label':'Год наблюдения: стрелки для выбора даты','aria-orientation':'horizontal','aria-valuemin':g.lo,'aria-valuemax':g.hi});
      const mesh=svg('g',{class:'uf-course-mesh'});
      const circle=(r,cls)=>svg('circle',{cx:147,cy:115,r,class:cls});
      mesh.append(circle(114,'uc-boundary'),circle(105,'uc-inner'));
      for(let i=0;i<80;i++){
        const a=i/80*2*Math.PI,outer=i%5?111:114,small=i%5?109:106,from=g.polar(a,outer),to=g.polar(a,small);
        mesh.append(svg('line',{x1:from[0],y1:from[1],x2:to[0],y2:to[1],class:i%5?'uc-tick':'uc-tick-major'}));
      }
      for(const r of [55,74.5,94]){
        const s=g.polar(.73*Math.PI,r),end=g.polar(2.27*Math.PI,r);
        mesh.append(svg('path',{d:'M'+s.join(',')+'A'+r+','+r+' 0 1 1 '+end.join(','),class:'uc-guide'}));
      }
      for(const p of g.points){
        const inner=g.polar(p.t,54),outer=g.polar(p.t,95);
        mesh.append(svg('line',{x1:inner[0],y1:inner[1],x2:outer[0],y2:outer[1],class:'uc-spoke'}));
      }
      for(const group of groups){
        const first=group[0],last=group[group.length-1],s=g.polar(first.t,55),end=g.polar(last.t,55);
        const area=group.length<2?'':line(group,['x','y'])+'L'+end.join(',')+'A55,55 0 '+(last.t-first.t>Math.PI?1:0)+' 0 '+s.join(',')+'Z';
        if(area)mesh.append(svg('path',{d:area,class:'uc-area'}));
        mesh.append(svg('path',{d:line(group,['x','y']),class:'uc-stitch'}));
      }
      g.points.forEach((p,i)=>{const c=svg('circle',{cx:p.x,cy:p.y,r:2.6,class:'uc-observation'});c.addEventListener('pointerenter',()=>point(i,false));mesh.append(c);});
      beam=svg('line',{x1:147,y1:115,class:'uc-beam'});dot=svg('circle',{r:5.7,class:'uc-dot'});
      mesh.append(beam,dot,circle(35,'uc-hub'));orbitYear=svg('text',{x:147,y:120,'text-anchor':'middle',class:'uc-year'});
      mesh.append(orbitYear,svg('text',{x:147,y:135,'text-anchor':'middle',class:'uc-caption'},'год'));
      const r1=g.polar(.73*Math.PI,100),r2=g.polar(2.27*Math.PI,100);
      if(g.lo!==g.hi)mesh.append(svg('text',{x:r1[0]-1,y:r1[1]+11,class:'uc-scale','text-anchor':'middle'},g.lo),svg('text',{x:r2[0]+1,y:r2[1]+11,class:'uc-scale','text-anchor':'middle'},g.hi));
      chart.append(mesh);orb.append(chart);
      track=svg('svg',{viewBox:'0 0 550 67',preserveAspectRatio:'none','aria-hidden':'true',class:'uf-course-track'});
      track.append(svg('path',{d:'M22 44H528 M22 16H528',class:'uc-guide'}));
      for(const group of groups){
        const first=group[0],last=group[group.length-1];
        if(group.length>1)track.append(svg('path',{d:line(group,['tx','ty'])+' L'+last.tx+',49 L'+first.tx+',49 Z',class:'uc-strip'}));
        track.append(svg('path',{d:line(group,['tx','ty']),class:'uc-stitch'}));
      }
      for(const p of g.points)track.append(svg('circle',{cx:p.tx,cy:p.ty,r:2.5,class:'uc-observation'}));
      const labels=g.points.filter((p,i)=>i===0||i===g.points.length-1||g.points.length>=7&&i===Math.floor(g.points.length/2));
      for(const p of labels)track.append(svg('text',{x:p.tx,y:64,class:'uc-scale','text-anchor':'middle'},p.year));
      cursor=svg('line',{y1:7,y2:49,class:'uc-cursor'});trail=svg('circle',{r:4.7,class:'uc-dot'});track.append(cursor,trail);trace.append(track);
      const note=el('span','uf-course-sr','Угол и положение по горизонтали обозначают год. Радиус кольца и высота линии показывают значение в диапазоне выбранного ряда.');orb.append(note);
      function locate(e,target,linear){
        const matrix=target.getScreenCTM();if(!matrix)return;
        const pt=target.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const a=pt.matrixTransform(matrix.inverse());
        const distance=p=>linear?Math.abs(p.tx-a.x):Math.hypot(p.x-a.x,p.y-a.y);
        if(!linear&&Math.hypot(a.x-147,a.y-115)<39)return;
        const nearest=g.points.reduce((best,p,i)=>distance(p)<distance(g.points[best])?i:best,0);point(nearest,false);
      }
      for(const [target,linear] of [[chart,false],[track,true]]){
        target.addEventListener('pointermove',ev=>{if(ev.pointerType!=='touch')locate(ev,target,linear);});target.addEventListener('pointerdown',ev=>locate(ev,target,linear));
      }
      chart.addEventListener('keydown',ev=>{const to={ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1,Home:0,End:g.points.length-1}[ev.key];if(to!==undefined){ev.preventDefault();point(to,true);}});
    }
    function showLocal(year,record){
      let local=opts.localObservation?.(active.key,year);
      if(!local && index===active.values.length-1 && opts.year>year) local=opts.localObservation?.(active.key,opts.year);
      localNote.hidden=!local || !Number.isFinite(local.value);
      localNote.textContent=localNote.hidden?'':'В рабочем месте за '+local.year+' г. введено '+fmt.format(local.value)+' '+active.unit.replace(/\.$/,'')+'. '+(record?'На графике за '+record.year+' г. показано '+fmt.format(record.value)+' '+active.unit+' по данным ГИВЦ.':'За этот период данных ГИВЦ нет.');
    }
    function point(i,announce){
      const g=geometryNow;index=Math.min(Math.max(0,i),g.points.length-1);
      const p=g.points[index],record=active.values[index],previous=active.values[index-1],delta=previous&&previous.year===p.year-1?record.value-previous.value:null;
      number.textContent=fmt.format(record.value);unit.textContent=active.unit+' · '+record.year+' год';
      diff.textContent=delta===null?'Предыдущий год: нет данных':sign(delta)+' '+active.unit+' за год';
      showLocal(p.year,record);
      source.title=(record.source||'')+' · '+record.year;source.setAttribute('aria-label','Источник за '+record.year+' год: '+(record.source||''));const url=safeLink(record.url);source.hidden=!url;
      if(url)source.href=url;else source.removeAttribute('href');
      dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);beam.setAttribute('x2',p.x);beam.setAttribute('y2',p.y);orbitYear.textContent=p.year;
      trail.setAttribute('cx',p.tx);trail.setAttribute('cy',p.ty);cursor.setAttribute('x1',p.tx);cursor.setAttribute('x2',p.tx);
      chart.setAttribute('aria-valuenow',p.year);chart.setAttribute('aria-valuetext',p.year+' год, '+number.textContent+' '+active.unit);
      if(announce)live.textContent=active.title+', '+p.year+', '+number.textContent+' '+active.unit;
    }
    root.selectMetric=select;select(active.key);return root;
  }
  function mountHome(root,ctx){
    if(!root)return null;
    const hero=root.querySelector('.hero-grid'),prev=hero?.querySelector('.trajectory');if(!prev)return null;
    const oldChoice=prev.querySelector('#chartchoice');
    const cards=[...root.querySelectorAll('.statband button[data-key]')];
    const localByMetric=new Map();
    function localObservation(key,year){
      if(!localByMetric.has(key))localByMetric.set(key,new Map((ctx.metric?.(key)?.values||[]).filter(o=>o.status==='user').map(o=>[o.year,o])));
      return localByMetric.get(key).get(year);
    }
    const node=panel({data:window.UF_DATA,year:ctx.year,metric:oldChoice?.value,localObservation,
      onSelect:key=>{
        for(const card of cards)card.setAttribute('aria-pressed',String(card.dataset.key===key));
        if(oldChoice && oldChoice.value!==key){oldChoice.value=key;oldChoice.onchange?.({target:oldChoice});}
      },
      onForecast:key=>ctx.go('forecast',{metric:key})});
    if(!node)return null;
    const details=el('details','uf-course-legacy');
    details.append(el('summary',null,'График с прогнозом и внесенными показателями'));
    hero.after(details);prev.replaceWith(node);details.append(prev);
    oldChoice?.addEventListener('change',()=>node.selectMetric(oldChoice.value));
    for(const card of cards){
      const original=card.onclick;
      card.onclick=function(event){original?.call(this,event);node.selectMetric(card.dataset.key);};
    }
    return node;
  }
  const api={panel,mountHome,series,geometry};if(typeof window!=='undefined')window.UFAcademyMotion=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
