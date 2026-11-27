(() => {
  "use strict";
  const nf = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
  const number = value => Number.isFinite(value) ? nf.format(value) : "Нет данных";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch =>
    ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
  const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;
  const select = (name, label, options) => `<label class="ex-field"><span>${esc(label)}</span><select data-select="${name}">${options}</select></label>`;
  const latest = series => series[series.length - 1];
  const empty = text => `<p class="ex-empty">${esc(text)}</p>`;
  const tag = status => ({observed:"Наблюдение",calculated:"Расчет",unavailable:"Нет данных"})[status] || "Наблюдение";
  const csvButton = '<button type="button" class="ex-button" data-evt="csv">Скачать CSV</button>';
  function sourceLink(row) {
    const title = esc(row.source || "Источник не указан");
    try {
      const url = new URL(row.url);
      if (["https:", "http:"].includes(url.protocol)) return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${title}</a>`;
    } catch { /* Some derived series name their archive without a public URL. */ }
    return title;
  }
  function csv(rows) {
    const cell = value => {
      if (typeof value === "number") return String(value).replace(".", ",");
      let text = String(value ?? "");
      if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    return "\uFEFF" + rows.map(row => row.map(cell).join(";")).join("\r\n");
  }
  function exportFile(rows, filename) {
    const href = URL.createObjectURL(new Blob([csv(rows)], {type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = href; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  const storeKey = "unifuture.academy.goals.v1";
  function readGoals() {
    try {
      const items = JSON.parse(localStorage.getItem(storeKey) || "[]");
      return Array.isArray(items) ? items.filter(g => typeof g.key === "string" && Number.isFinite(g.target) && Number.isInteger(g.deadline) && ["up","down"].includes(g.direction)) : [];
    } catch { return []; }
  }

  function drawChart(box, series, unit) {
    const canvas = box.querySelector("canvas");
    const line = box.querySelector(".ex-cursor");
    const readout = box.querySelector("output");
    const has = series.length > 0;
    let selected = series.length - 1;
    let points = [];
    function show(i) {
      selected = Math.max(0, Math.min(series.length - 1, i));
      if (!has) return;
      const p = points[selected], obs = series[selected];
      readout.textContent = obs.year + " · " + number(obs.value) + " " + unit;
      if (p) {
        line.style.left = p[0] + "px";
        line.style.top = p[1] + "px";
      }
    }
    function redraw() {
      if (!canvas.isConnected || !has) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w < 10 || h < 10) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      const left = 57, right = w - 24, top = 17, bottom = h - 30;
      let min = Math.min(...series.map(p => p.value)), max = Math.max(...series.map(p => p.value));
      const allowance = (max - min) * .17 || Math.max(1, Math.abs(min) * .025);
      min = Math.max(min >= 0 ? 0 : -Infinity, min - allowance); max += allowance;
      const firstYear = series[0].year, lastYear = latest(series).year;
      const y = v => bottom - (v - min) / (max - min) * (bottom - top);
      const x = yr => lastYear === firstYear ? (left + right) / 2 : left + (yr - firstYear) / (lastYear - firstYear) * (right - left);
      ctx.font = "12px system-ui, sans-serif"; ctx.textBaseline = "middle";
      for (let i=0; i<=3; i++) {
        const val = min + (max-min) * i/3, py = y(val);
        ctx.strokeStyle = "#d1d2df"; ctx.lineWidth = 1; ctx.setLineDash([3,5]);
        ctx.beginPath(); ctx.moveTo(left,py); ctx.lineTo(right,py); ctx.stroke();
        const text = Math.abs(val) >= 1e4 ? nf.format(Math.round(val/100)/10) + " тыс." : nf.format(Number(val.toPrecision(3)));
        ctx.textAlign = "right"; ctx.fillStyle = "#585a72"; ctx.fillText(text, left-7, py);
      }
      ctx.setLineDash([]);
      points = series.map(row => [x(row.year), y(row.value)]);
      const maxTicks = Math.max(2, Math.floor((right-left) / 55));
      let lastTick = -Infinity;
      const grad = ctx.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0,"rgba(81,76,250,.19)"); grad.addColorStop(1,"rgba(124,133,250,.015)");
      function run(start, end) {
        if(end<=start) return;
        ctx.beginPath(); ctx.moveTo(...points[start]);
        for(let i=start+1;i<=end;i++) ctx.lineTo(...points[i]);
        ctx.strokeStyle="#544be9";ctx.lineWidth=2.8;ctx.lineJoin="round";ctx.stroke();
        ctx.lineTo(points[end][0],bottom);ctx.lineTo(points[start][0],bottom);ctx.closePath();
        ctx.fillStyle=grad;ctx.fill();
      }
      let start=0;
      for(let i=1;i<=series.length;i++) if(i===series.length || series[i].year!==series[i-1].year+1){run(start,i-1);start=i;}
      points.forEach(([px,py],i) => {
        ctx.beginPath();ctx.arc(px,py,3.8,0,Math.PI*2);ctx.fillStyle="#faf9ff";ctx.fill();
        ctx.lineWidth=1.8;ctx.strokeStyle="#544be9";ctx.stroke();
        if (i===series.length-1 || (px-lastTick>=(right-left)/maxTicks && (right-px>=40 || i===0))) {
          ctx.fillStyle="#55576c";ctx.textAlign="center";ctx.fillText(String(series[i].year),px,bottom+17);lastTick=px;
        }
      });
      show(selected);
    }
    function nearest(event) {
      if (!points.length) return;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      let idx=0;
      for(let i=1;i<points.length;i++) if(Math.abs(x-points[i][0])< Math.abs(x-points[idx][0])) idx=i;
      show(idx);
    }
    canvas.addEventListener("pointermove", nearest);
    canvas.addEventListener("pointerdown", nearest);
    canvas.addEventListener("keydown", event => {
      if (["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) {
        event.preventDefault();
        show(event.key==="Home"?0:event.key==="End"?series.length-1:selected+(event.key==="ArrowLeft"?-1:1));
      }
    });
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas); redraw();
    return () => observer.disconnect();
  }

  window.mountExplorer = function mountExplorer(element, initialDomain = "education") {
    const data = window.UF_DATA;
    const domains = data.domains;
    const allMetrics = Object.values(domains).flatMap(d => d.metrics);
    let domain = domains[initialDomain] ? initialDomain : "education";
    let view = "metrics", metricKey = domains[domain].key, year = Infinity;
    let selectedGroup = "named_legal_heads", compareKey = "";
    let exportRows = [], goals = readGoals(), feedback = "", disconnect = () => {};
    element.classList.add("uf-explorer");
    function series(m) { return m.values.filter(row => row.year <= year && Number.isFinite(row.value)).slice().sort((a,b) => a.year-b.year); }
    function metricSelect(m) {
      return select("metric","Показатель",domains[domain].metrics.map(x=>option(x.key,x.title,m.key)).join(""));
    }
    function period(first, last) {return first===last?String(last):first+"–"+last;}
    function metrics(m) {
      const s=series(m), now=latest(s);
      exportRows=[["Показатель","Год","Значение","Единица","Статус","Источник","Адрес"], ...s.map(r=>[m.title,r.year,r.value,m.unit,tag(r.status),r.source,r.url])];
      if (!now) return metricSelect(m)+empty("За выбранный период значений нет.");
      const previous=s.find(row=>row.year===now.year-1);
      const diff=previous && previous.value!==0 ? (now.value/previous.value-1)*100:null;
      const change=Number.isFinite(diff)?`<span class="ex-delta">${diff>0?"+":""}${number(diff)} % к ${now.year-1} г.</span>`:"";
      return `<div class="ex-controls">${metricSelect(m)}${csvButton}</div>
        <div class="ex-split"><section class="ex-plot"><div class="ex-plot-top"><div><p class="ex-kicker">${esc(m.title)}</p>
        <h3 class="ex-readout">${number(now.value)} <small>${esc(m.unit)}</small></h3></div>${change}</div>
        <div class="ex-chart" data-chart><canvas tabindex="0" role="img" aria-label="Динамика показателя, ${esc(m.unit)}. Стрелки вправо и влево выбирают год. Таблица значений ниже."></canvas><i class="ex-cursor"></i><output aria-live="off"></output></div></section>
        <aside class="ex-notes"><h3>О показателе</h3><p>${esc(m.definition || m.title)}</p>
        <dl><dt>Период наблюдений</dt><dd>${period(s[0].year,now.year)}</dd><dt>Последнее значение</dt><dd>${now.year} · ${tag(now.status)}</dd><dt>Источник за ${now.year} год</dt><dd>${sourceLink(now)}</dd></dl></aside></div>
        <details class="ex-detail"><summary>Значения по годам <span>${s.length}</span></summary><div class="ex-scroll"><table><thead><tr><th>Год</th><th>Значение, ${esc(m.unit)}</th><th>Источник</th></tr></thead><tbody>${s.slice().reverse().map(r=>`<tr><td>${r.year}</td><td>${number(r.value)}</td><td>${sourceLink(r)}</td></tr>`).join("")}</tbody></table></div></details>`;
    }
    function compare() {
      const all = data.comparisons.filter(r=>r.year<=year);
      const subset = all.filter(r => r.domain === domain || (domain==="education" && r.domain==="infrastructure"));
      const groups = new Map(subset.map(r=>[r.groupId,r.group]));
      if (!groups.has(selectedGroup)) selectedGroup = groups.keys().next().value || "";
      const inGroup = subset.filter(r => r.groupId===selectedGroup);
      const last = new Map();
      for(const row of inGroup) if(!last.has(row.key)||last.get(row.key).year<row.year) last.set(row.key,row);
      const rows = [...last.values()];
      exportRows=[["Показатель","Группа","Год","СГЮА","Медиана","Минимум","Максимум","Вузов","Единица","Источник"],...rows.map(r=>[r.title,r.group,r.year,r.value,r.median,r.min,r.max,r.n,r.unit,r.source])];
      if(!rows.length) return empty("Для этого направления и периода опубликованных сравнений нет.");
      const r=last.get(compareKey) || rows[0]; compareKey = r.key;
      const nums=[r.value,r.median,r.min,r.max].filter(Number.isFinite);
      const lo=Math.min(...nums),hi=Math.max(...nums);
      const pos = n => hi===lo?50:Math.max(0,Math.min(100,(n-lo)/(hi-lo)*100));
      const mini=(label,n,type)=>`<div><span class="ex-label ${type}">${label}</span><strong>${number(n)} <small>${esc(r.unit)}</small></strong></div>`;
      return `<div class="ex-controls">${select("compareMetric","Показатель",rows.map(a=>option(a.key,a.title,compareKey)).join(""))}${select("group","Группа сравнения",[...groups].map(([key,title])=>option(key,title,selectedGroup)).join(""))}${csvButton}</div>
      <section class="ex-comp"><div class="ex-comp-head"><h3>${esc(r.title)}</h3><span>${r.year} · Аналогов: ${esc(r.n)}</span></div>
      <div class="ex-values">${mini("СГЮА",r.value,"academy")}${mini("Медиана группы",r.median,"peers")}</div>
      ${nums.length?`<div class="ex-range" aria-hidden="true">${Number.isFinite(r.min)&&Number.isFinite(r.max)?`<i class="ex-interval" style="left:${pos(r.min)}%;width:${pos(r.max)-pos(r.min)}%"></i>`:""}${Number.isFinite(r.value)?`<i class="ex-pin academy" style="left:${pos(r.value)}%"></i>`:""}${Number.isFinite(r.median)?`<i class="ex-pin peers" style="left:${pos(r.median)}%"></i>`:""}</div>`:""}
      <p class="ex-small">Диапазон аналогов · ${number(r.min)} – ${number(r.max)} ${esc(r.unit)}</p></section>
      <div class="ex-foot">Источник · ${sourceLink(r)}</div>`;
    }
    function sourceView() {
      const index = new Map();
      function add(row, title) {
        const id=row.source+"|"+(row.url||"");
        if(!index.has(id)) index.set(id,{...row,years:new Set(),metrics:new Set()});
        const entry=index.get(id);entry.years.add(row.year);entry.metrics.add(title);
      }
      for(const metric of domains[domain].metrics) for(const row of series(metric)) add(row,metric.title);
      for(const r of data.comparisons) if(r.year<=year && (r.domain===domain || (domain==="education" && r.domain==="infrastructure"))) add(r,r.title);
      const entries=[...index.values()].sort((a,b)=>Math.max(...b.years)-Math.max(...a.years)||a.source.localeCompare(b.source,"ru"));
      exportRows=[["Источник","Годы","Показатели","Адрес"],...entries.map(r=>[r.source,[...r.years].sort().join(", "),[...r.metrics].join(", "),r.url])];
      if(!entries.length)return empty("По этому направлению и периоду источники отсутствуют.");
      return `<div class="ex-row"><h3>Источники по направлению</h3>${csvButton}</div><div class="ex-source-list">${entries.map(r=>`<details><summary><span>${esc(r.source)}</span><small>${period(Math.min(...r.years),Math.max(...r.years))}</small></summary><p>${esc([...r.metrics].join(" · "))}</p><p>${sourceLink(r)}${!r.url?" · В составе исследовательского комплекта":""}</p></details>`).join("")}</div>`;
    }
    function goalsView(m) {
      const s=series(m), now=latest(s), saved=goals.find(g=>g.key===m.key);
      const floor=(now?.year || (Number.isFinite(year)?year:new Date().getFullYear()))+1;
      const local=goals.filter(g=>domains[domain].metrics.some(metric=>metric.key===g.key));
      let summary="";
      if(saved && now){
        const met=saved.direction==="up"?now.value>=saved.target:now.value<=saved.target;
        const gap=Math.abs(saved.target-now.value);
        summary=`<p class="ex-goal-status">${met?"Цель достигнута по последнему наблюдению":"До целевого значения: "+number(gap)+" "+esc(m.unit)} · факт за ${now.year} год</p>`;
      }
      exportRows=[["Показатель","Условие","Цель","Срок","Единица"],...local.map(g=>{const metric=allMetrics.find(x=>x.key===g.key);return [metric.title,g.direction==="up"?"Не ниже":"Не выше",g.target,g.deadline,metric.unit];})];
      return `<div class="ex-controls">${metricSelect(m)}${local.length?csvButton:""}</div>
      <section class="ex-goal"><div><p class="ex-kicker">Последний факт${now?" · "+now.year:""}</p><h3 class="ex-readout">${now?number(now.value):"Нет данных"} <small>${now?esc(m.unit):""}</small></h3>
      <p>${esc(m.title)}</p>${summary}${saved?`<p class="ex-small">Сохраненная цель · ${saved.direction==="up"?"не ниже":"не выше"} ${number(saved.target)} ${esc(m.unit)} к ${saved.deadline} году.</p>`:""}</div>
      <form class="ex-goal-form"><div class="ex-form-fields">
      ${select("direction","Условие",["up","down"].map(v=>option(v,v==="up"?"Не ниже":"Не выше",saved?.direction||"up")).join(""))}
      <label class="ex-field"><span>Цель, ${esc(m.unit)}</span><input name="target" type="number" step="any" min="0" required ${m.unit==="%"?'max="100"':""} value="${saved?esc(saved.target):""}"></label>
      <label class="ex-field"><span>Год цели</span><input type="number" name="deadline" min="${Math.min(floor,saved?.deadline||floor)}" max="2200" step="1" value="${saved?.deadline||floor}" required></label></div>
      <div class="ex-goal-actions"><button type="submit" class="ex-button solid">Сохранить цель</button>${saved?'<button type="button" data-evt="remove" class="ex-button">Удалить</button>':""}</div>
      <p class="ex-small">Цели хранятся на этом устройстве в текущем браузере.</p><p class="ex-feedback" role="status">${esc(feedback)}</p></form></section>`;
    }
    function render() {
      disconnect(); disconnect=()=>{};
      const m = domains[domain].metrics.find(x=>x.key===metricKey) || domains[domain].metrics[0];
      metricKey = m?.key;
      element.innerHTML = view==="metrics" ? metrics(m) : view==="compare" ? compare() : view==="sources" ? sourceView() : goalsView(m);
      const box = element.querySelector("[data-chart]");
      if(box) disconnect=drawChart(box,series(m),m.unit);
    }
    function writeGoals(values,message) {
      try { localStorage.setItem(storeKey,JSON.stringify(values));goals=values;feedback=message; }
      catch { feedback="Браузер заблокировал сохранение. Проверь разрешения хранилища."; }
      render();
    }
    element.addEventListener("change", e=>{
      const name=e.target.dataset.select;
      if(!["metric","group","compareMetric"].includes(name)) return;
      if(name==="metric")metricKey=e.target.value;
      if(name==="group")selectedGroup=e.target.value;
      if(name==="compareMetric")compareKey=e.target.value;
      feedback="";render();
      element.querySelector(`[data-select="${name}"]`)?.focus({preventScroll:true});
    });
    element.addEventListener("click", e=>{
      const action=e.target.closest("[data-evt]")?.dataset.evt;
      if(action==="csv")exportFile(exportRows,`UniFuture-${domain}-${view}-${Number.isFinite(year)?year:"all"}.csv`);
      if(action==="remove")writeGoals(goals.filter(g=>g.key!==metricKey),"Цель удалена.");
    });
    element.addEventListener("submit", e=>{
      if(!e.target.matches(".ex-goal-form"))return;
      e.preventDefault();
      if(!e.target.reportValidity())return;
      const target=e.target.elements.target.valueAsNumber,deadline=e.target.elements.deadline.valueAsNumber;
      const direction=e.target.querySelector("[data-select=direction]").value;
      if(!Number.isFinite(target)||!Number.isInteger(deadline))return;
      writeGoals([...goals.filter(g=>g.key!==metricKey), {key:metricKey,target,deadline,direction}],"Цель сохранена.");
    });
    render();
    return {
      setDomain(id){if(domains[id] && id!==domain){domain=id;metricKey=domains[id].key;compareKey="";feedback="";render();}},
      setView(id){if(["metrics","compare","goals","sources"].includes(id)){view=id;feedback="";render();}},
      setYear(value){year = Number.isFinite(Number(value))&&Number(value)>0?Number(value):Infinity;feedback="";render();}
    };
  };
})();
