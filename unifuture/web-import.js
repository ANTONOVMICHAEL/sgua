/* UniFuture OS • local data interchange. No network connection is used. */
(() => {
  'use strict';
  const columns = ['metric', 'year', 'value', 'unit', 'source', 'url'];
  const aliases = {показатель:'metric', код:'metric', год:'year', значение:'value', единица:'unit', источник:'source', ссылка:'url'};
  const maxFile = 3 * 1024 * 1024, maxPart = 12 * 1024 * 1024, maxRows = 3000;
  const fail = message => { throw new Error(message); };
  const clean = value => String(value ?? '').trim();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  function csvRows(text) {
    text = text.replace(/^\uFEFF/, '');
    const head = text.split(/\r?\n/,1)[0];
    const delimiter = [';', ',', '\t'].sort((a,b) => head.split(b).length - head.split(a).length)[0];
    const rows = [];
    let row = [], cell = '', quoted = false, closed = false;
    function put() { row.push(cell); cell = ''; closed = false; if (row.length > 32) fail('В строке более 32 столбцов. Проверь разделитель.'); }
    function finish() { put(); rows.push(row); row = []; if (rows.length > maxRows + 1) fail('В файле более 3000 строк. Раздели таблицу.'); }
    for (let i=0; i<text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i+1] === '"') { cell += '"'; i++; }
          else { quoted = false; closed = true; }
        } else cell += c;
      } else if (c === delimiter) put();
      else if (c === '\r' || c === '\n') { if (c === '\r' && text[i+1] === '\n') i++; finish(); }
      else if (c === '"' && !cell && !closed) quoted = true;
      else if (c === '"' || (closed && !/\s/.test(c))) fail('Нарушена расстановка кавычек в записи ' + (rows.length+1) + '.');
      else if (!closed) cell += c;
    }
    if (quoted) fail('Последнее текстовое поле не закрыто кавычкой.');
    if (cell || row.length || closed) finish();
    return rows;
  }
  function csvText(rows) {
    const cell = v => {
      let s = String(v ?? '');
      if (typeof v === 'string' && /^[\s]*[=@+\-\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"','""') + '"';
    };
    return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n') + '\r\n';
  }
  function decodeCSV(bytes) {
    try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch { return new TextDecoder('windows-1251').decode(bytes); }
  }
  // XLSX central directory avoids inflating unrelated worksheets, styles, or media.
  async function zipReader(bytes) {
    if (bytes.length > maxFile) fail('Размер файла превышает 3 МиБ.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = at => view.getUint16(at,true), u32 = at => view.getUint32(at,true);
    let end = bytes.length - 22;
    for (; end >= Math.max(0,bytes.length-65557); end--) {
      if (u32(end) === 0x06054b50 && end + 22 + u16(end+20) === bytes.length) break;
    }
    if (end < 0 || bytes.length < 22 || u32(end) !== 0x06054b50) fail('Файл не является книгой XLSX.');
    if (u16(end+4) || u16(end+6)) fail('Многотомные книги не поддерживаются.');
    const count = u16(end+10), items = new Map(), decoder = new TextDecoder('utf-8',{fatal:true});
    let off = u32(end+16), totalSize = 0;
    if (count > 2048 || off + u32(end+12) !== end) fail('Нарушена структура каталога XLSX.');
    for (let i=0; i<count; i++) {
      if (off + 46 > end || u32(off) !== 0x02014b50) fail('Повреждена запись каталога XLSX.');
      const len = u16(off+28), next = off+46+len+u16(off+30)+u16(off+32);
      if (next > end) fail('Повреждена длина записи XLSX.');
      const name = decoder.decode(bytes.subarray(off+46,off+46+len));
      if (items.has(name)) fail('В книге повторяются внутренние имена частей.');
      const size = u32(off+24);
      totalSize += size;
      if (totalSize > 48*1024*1024) fail('Распакованная книга превышает 48 МиБ.');
      items.set(name,{pos:u32(off+42),packed:u32(off+20),size,method:u16(off+10),flags:u16(off+8),crc:u32(off+16)});
      off = next;
    }
    if (off !== end) fail('Каталог XLSX неполон.');
    const crcTable = Uint32Array.from({length:256},(_,index) => {
      let v=index; for(let j=0;j<8;j++) v=(v>>>1)^((v&1)?0xedb88320:0); return v>>>0;
    });
    async function read(name) {
      const entry = items.get(name);
      if (!entry || entry.pos + 30 > bytes.length || u32(entry.pos) !== 0x04034b50) fail('В книге отсутствует или повреждена часть ' + name + '.');
      const {pos,packed,size,flags,method,crc} = entry;
      if (flags & 1 || size > maxPart || ![0,8].includes(method)) fail('Часть книги зашифрована, слишком велика или использует неподдерживаемое сжатие.');
      const start = pos + 30 + u16(pos+26) + u16(pos+28);
      if (start + packed > bytes.length) fail('Данные книги обрываются.');
      let data = bytes.subarray(start,start+packed);
      if (method === 8) {
        if (typeof DecompressionStream !== 'function') fail('Для сжатого XLSX требуется современный браузер. Можно сохранить таблицу в CSV.');
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        data = new Uint8Array(size);
        let offset = 0;
        for (;;) {
          const {done,value} = await stream.read();
          if (done) break;
          if (offset+value.length > size) { await stream.cancel(); fail('Реальный размер части превышает объявленный.'); }
          data.set(value,offset); offset += value.length;
        }
        if (offset !== size) fail('Длина распакованной части не совпала с каталогом.');
      }
      if (data.length !== size) fail('Повреждена длина части XLSX.');
      let actual = 0xffffffff;
      for (const byte of data) actual = (actual>>>8)^crcTable[(actual^byte)&255];
      if (((actual^0xffffffff)>>>0) !== crc) fail('Не совпала контрольная сумма части XLSX.');
      return decoder.decode(data);
    }
    return {read};
  }
  function xmlDoc(text) {
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) fail('Книга содержит неподдерживаемые XML-объявления.');
    const doc = new DOMParser().parseFromString(text,'application/xml');
    if (doc.getElementsByTagNameNS('*','parsererror').length) fail('Повреждена XML-разметка книги.');
    return doc;
  }
  const elements = (node,name) => Array.from(node.getElementsByTagNameNS('*',name));
  const child = (node,name) => Array.from(node.children).find(e=>e.localName===name);
  function relPath(target) {
    if (!target || target.includes('\\') || target.includes(':') || target.split('/').includes('..')) fail('Недопустимый путь листа XLSX.');
    return target.startsWith('/') ? target.slice(1) : 'xl/'+target.replace(/^\.\//,'');
  }
  async function xlsxRows(bytes) {
    const zip = await zipReader(bytes);
    const workbook = xmlDoc(await zip.read('xl/workbook.xml'));
    const rels = elements(xmlDoc(await zip.read('xl/_rels/workbook.xml.rels')),'Relationship');
    const sheets = elements(workbook,'sheet');
    const tab = sheets.find(item => {
      const id = item.getAttribute('r:id') || Array.from(item.attributes).find(a=>a.localName==='id')?.value;
      return item.getAttribute('state') !== 'hidden' && item.getAttribute('state') !== 'veryHidden' &&
        rels.some(r=>r.getAttribute('Id')===id && r.getAttribute('Type')?.endsWith('/worksheet') && !r.getAttribute('TargetMode'));
    });
    if (!tab) fail('В книге нет видимого рабочего листа.');
    const id = Array.from(tab.attributes).find(a=>a.localName==='id')?.value;
    const rel = rels.find(r=>r.getAttribute('Id')===id);
    const sharedRel = rels.find(r=>r.getAttribute('Type')?.endsWith('/sharedStrings') && !r.getAttribute('TargetMode'));
    const rich = node => elements(node,'t').filter(e=>e.parentNode.localName !== 'rPh').map(e=>e.textContent).join('');
    const shared = sharedRel ? elements(xmlDoc(await zip.read(relPath(sharedRel.getAttribute('Target')))),'si').map(rich) : [];
    const sheet = xmlDoc(await zip.read(relPath(rel.getAttribute('Target'))));
    const sheetData = elements(sheet,'sheetData')[0];
    if (!sheetData) fail('В первом видимом листе нет таблицы.');
    const rows = [], indexes = [];
    for (const row of sheetData.children) {
      if (row.localName !== 'row') continue;
      const cells = [];
      for (const c of row.children) {
        if (c.localName !== 'c') continue;
        const val = child(c,'v'), inline = child(c,'is'), formula = child(c,'f');
        if (formula) fail('Лист «'+tab.getAttribute('name')+'», ячейка '+(c.getAttribute('r') || '')+' содержит формулу. Вставь в таблицу ее проверенное значение.');
        if (!val && !inline) continue;
        const ref = /^([A-Z]+)[1-9]\d*$/.exec(c.getAttribute('r')||'');
        const col = ref ? Array.from(ref[1]).reduce((n,k)=>26*n+k.charCodeAt(0)-64,0)-1 : cells.length;
        if (col >= 32 || cells[col] !== undefined) fail('Слишком много столбцов или повторяется адрес ячейки.');
        const type = c.getAttribute('t'), raw = val?.textContent ?? '';
        if (type === 's') {
          if (!/^\d+$/.test(raw) || shared[Number(raw)]===undefined) fail('Неверная ссылка на строку XLSX.');
          cells[col] = shared[Number(raw)];
        } else if (type === 'inlineStr') cells[col] = inline ? rich(inline) : '';
        else if (type === 'e' || type === 'b') fail('В таблице есть ячейка с ошибкой или логическим значением.');
        else cells[col] = raw;
      }
      if (cells.some(v=>clean(v))) {
        if (rows.length >= maxRows+1) fail('В файле более 3000 строк.');
        rows.push(Array.from(cells,v=>v??'')); indexes.push(Number(row.getAttribute('r')) || rows.length);
      }
    }
    return {rows,indexes,sheet:tab.getAttribute('name') || 'Лист'};
  }
  function numberCell(raw) {
    const s = clean(raw);
    if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/.test(s)) return NaN;
    return Number(s.replace(/[ \u00a0\u202f]/g,'').replace(',','.'));
  }
  const short = (s,max=320) => typeof s === 'string' && s.trim().length > 0 && s.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
  function safeUrl(s) {
    if (s === '' || s === undefined) return true;
    if (!short(s,2048)) return false;
    try { const u = new URL(s); return ['https:','http:'].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
  }
  function shape(o) {
    return !!o && typeof o==='object' && short(o.key,100) && Number.isInteger(o.year) && o.year>=1900 && o.year<=new Date().getFullYear() &&
      Number.isFinite(o.value) && o.value>=0 && o.value<=Number.MAX_SAFE_INTEGER && short(o.source,1024) && safeUrl(o.url) && o.status==='user';
  }
  function validateObservation(o,ctx) {
    if (!shape(o)) return false;
    const metric = ctx.metric(o.key);
    return !!metric && (metric.unit!=='%' || o.value<=100) && (metric.unit!=='чел.' || Number.isSafeInteger(o.value));
  }
  const same = (a,b) => a && a.value===b.value && a.source===b.source && (a.url||'')===(b.url||'');
  function validateImport(x) {
    if (!x || !short(x.id,128) || !short(x.label,255) || !short(x.at,40) || !Number.isFinite(Date.parse(x.at))) return false;
    if (![x.added,x.revised,x.skipped].every(v=>Number.isSafeInteger(v) && v>=0 && v<=maxRows)) return false;
    return Array.isArray(x.changes) && x.changes.length===x.added+x.revised && x.changes.length<=maxRows && x.changes.every(c=>
      c && shape(c.entry) && (c.previous===null || (shape(c.previous) && c.entry.key===c.previous.key && c.entry.year===c.previous.year)));
  }
  function indexedContext(ctx) {
    if (typeof ctx.metrics !== 'function') return ctx;
    const directory = new Map(ctx.metrics().map(m=>[m.key,m]));
    return {metric:key=>directory.get(key)};
  }
  function parseTable(rows,ctx,indexes) {
    const lookup=indexedContext(ctx);
    if (!rows.length) fail('Таблица пуста.');
    const first = rows.findIndex(row=>row.some(v=>clean(v)));
    if (first < 0) fail('Таблица пуста.');
    const headers = rows[first].map(s=>{const h=clean(s).toLowerCase();return Object.hasOwn(aliases,h)?aliases[h]:h;});
    for (const required of columns.filter(c=>c!=='url')) if(!headers.includes(required)) fail('Отсутствует столбец '+required+'. Скачай шаблон.');
    if (new Set(headers).size !== headers.length || headers.some(k=>!columns.includes(k))) fail('В заголовке повторяется столбец или присутствует неизвестное поле.');
    const entries=[], errors=[], seen=new Set();
    for(let i=first+1;i<rows.length;i++) {
      if (!rows[i].some(v=>clean(v))) continue;
      const n = indexes?.[i] ?? i+1, cell=k=>clean(rows[i][headers.indexOf(k)]), key=cell('metric');
      try {
        if (entries.length + errors.length >= maxRows) fail('Превышено ограничение в 3000 строк.');
        if (rows[i].slice(headers.length).some(v=>clean(v))) fail('значение расположено за последним столбцом заголовка.');
        const metric = lookup.metric(key);
        if (!metric) fail('неизвестный код показателя «'+key.slice(0,100)+'».');
        if (cell('unit')!==metric.unit) fail('для «'+key+'» требуется единица «'+metric.unit+'».');
        const year = /^\d{4}$/.test(cell('year')) ? Number(cell('year')) : NaN;
        if (!Number.isInteger(year) || year<1900 || year>new Date().getFullYear()) fail('укажи отчетный год от 1900 до текущего.');
        const entry={key,year,value:numberCell(cell('value')),source:cell('source'),url:cell('url'),status:'user'};
        if (!short(entry.source,1024)) fail('укажи источник длиной до 1024 знаков.');
        if (!safeUrl(entry.url)) fail('ссылка должна начинаться с https:// или http:// и не содержать имя пользователя и пароль.');
        if (!validateObservation(entry,lookup)) fail('недопустимое значение в единицах «'+metric.unit+'».');
        const id=key+'|'+year;
        if (seen.has(id)) fail('повтор кода и года в таблице.');
        seen.add(id); entries.push(entry);
      } catch (e) { errors.push('Строка '+n+': '+e.message); }
    }
    if (!entries.length && !errors.length) fail('После заголовка нет данных.');
    return {entries,errors};
  }
  function classify(entries,ctx) {
    const lookup=indexedContext(ctx), yearMaps=new Map();
    function visibleAt(key,year) {
      if (!yearMaps.has(key)) yearMaps.set(key,new Map((lookup.metric(key)?.values || []).map(o=>[o.year,o])));
      return yearMaps.get(key).get(year);
    }
    const local = new Map(ctx.state.observations.map(o=>[o.key+'|'+o.year,o]));
    return entries.map(entry=>{
      const previous = local.get(entry.key+'|'+entry.year) || null;
      const visible = previous || visibleAt(entry.key,entry.year);
      const kind = same(visible,entry) ? 'identical' : visible ? 'revision' : 'addition';
      return {entry,previous,visible,kind};
    });
  }
  function nextImport(entries,label,allowRevisions,ctx) {
    const items = classify(entries,ctx);
    if (items.some(r=>r.kind==='revision') && !allowRevisions) fail('Подтверди локальные уточнения к имеющимся значениям.');
    const changed = items.filter(r=>r.kind!=='identical');
    if (!changed.length) return null;
    const next = structuredClone(ctx.state);
    const idx = new Map(next.observations.map(o=>[o.key+'|'+o.year,o]));
    for (const {entry} of changed) idx.set(entry.key+'|'+entry.year,entry);
    next.observations = Array.from(idx.values());
    next.imports.push({id:crypto.randomUUID(),at:new Date().toISOString(),label:clean(label).slice(0,255),
      added:items.filter(i=>i.kind==='addition').length,revised:items.filter(i=>i.kind==='revision').length,
      skipped:items.length-changed.length,changes:changed.map(({entry,previous})=>({entry,previous}))});
    return next;
  }
  function backupText(state) {
    return JSON.stringify({format:'unifuture-os-backup',version:1,created:new Date().toISOString(),state},null,2);
  }
  function backupState(text,ctx) {
    if (text.length>24*1024*1024) fail('Размер копии превышает 24 МиБ.');
    let body;
    try { body=JSON.parse(text); } catch { fail('Не удалось прочитать файл JSON.'); }
    if (body?.format!=='unifuture-os-backup' || body.version!==1 || body.state?.schema!==1) fail('Файл не является резервной копией UniFuture OS версии 1.');
    ctx.validateState(body.state);
    return body.state;
  }
  async function readTable(file) {
    if (!file || file.size>maxFile) fail('Выбери файл размером до 3 МиБ.');
    const ext = file.name.toLowerCase().split('.').pop();
    if (!['csv','xlsx'].includes(ext)) fail('Поддерживаются форматы CSV и XLSX.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (ext==='xlsx') return await xlsxRows(bytes);
    return {rows:csvRows(decodeCSV(bytes)),sheet:''};
  }
  function render(page,root,ctx) {
    const directory = ctx.metrics(), metadata=new Map(directory.map(m=>[m.key,m]));
    const options = directory.map(m=>'<option value="'+esc(m.key)+'">'+esc(m.title)+'</option>').join('');
    const heads=()=>columns.join(';');
    root.innerHTML=`
      <div class="grid2"><section class="panel stack"><div class="panel-head"><h2>Импорт наблюдений</h2><span class="tag">CSV / XLSX</span></div>
        <p class="muted">Одна строка содержит годовое значение одного показателя СГЮА. Импортированные сведения получают отметку «Ввод пользователя».</p>
        <label class="field">Таблица до 3 МиБ<input type="file" id="uf-data-file" accept=".csv,.xlsx"></label>
        <div class="toolbar"><button type="button" class="btn" data-act="template">Шаблон CSV</button><button type="button" class="btn" data-act="codes">Справочник кодов</button></div>
        <details><summary>Формат таблицы</summary><p>Обязательные поля: metric, year, value, unit, source. Поле url можно пропустить. Возьми код показателя и точную единицу из справочника. Для XLSX используется первый видимый рабочий лист со значениями. Для CSV допустимы запятая, точка с запятой и табуляция. Лимит - 3000 строк.</p></details>
      </section><section class="panel"><div class="panel-head"><h2>Ввод одного значения</h2></div>
        <form id="uf-data-manual" class="stack"><label class="field">Показатель<select name="metric">${options}</select></label>
        <div class="grid2"><label class="field">Отчетный год<input name="year" type="number" step="1" min="1900" max="${new Date().getFullYear()}" value="${esc(ctx.year)}" required></label>
        <label class="field">Значение <span data-unit></span><input name="value" type="text" inputmode="decimal" placeholder="Введите число" required></label></div>
        <label class="field">Источник<input name="source" placeholder="Название документа, дата или номер" maxlength="1024" required></label>
        <label class="field">Ссылка на источник, при наличии<input name="url" type="url" placeholder="https://" maxlength="2048"></label>
        <div><button class="btn" type="submit">Проверить значение</button></div></form></section></div>
      <section id="uf-data-review" class="panel" hidden tabindex="-1" aria-live="polite"></section>
      <section class="panel"><div class="panel-head"><h2>Локальные наблюдения</h2><button class="btn" type="button" data-act="export">Скачать CSV</button></div><div data-observations></div></section>
      <section class="panel"><div class="panel-head"><h2>Протокол импорта</h2></div><div data-history></div></section>
      <section class="panel stack"><div class="panel-head"><h2>Резервная копия рабочего места</h2></div>
        <p class="muted">Файл JSON содержит введенные наблюдения, версии записей, цели, проекты, сценарии и журнал. Сохрани его на устройстве с подходящими правами доступа.</p>
        <div class="toolbar"><button type="button" class="btn" data-act="backup">Скачать копию</button><label class="field">Восстановить из файла<input type="file" id="uf-data-restore" accept=".json,application/json"></label></div>
        <div data-restore-review aria-live="polite"></div></section>`;
    const q=s=>root.querySelector(s), form=q('#uf-data-manual'), fileInput=q('#uf-data-file');
    const review=q('#uf-data-review'), restore=q('[data-restore-review]');
    const setUnit=()=>{q('[data-unit]').textContent='('+metadata.get(form.elements.metric.value).unit+')';};
    if (directory.length) setUnit();
    form.elements.metric.onchange=setUnit;
    function settledRows() {
      const current=ctx.state.observations.slice().sort((a,b)=>b.year-a.year || a.key.localeCompare(b.key));
      q('[data-observations]').innerHTML=current.length?`<p class="muted">Всего ${current.length}. Показаны первые ${Math.min(50,current.length)}.</p><div class="table-wrap"><table><thead><tr><th>Год</th><th>Показатель</th><th>Значение</th><th>Источник</th></tr></thead><tbody>${current.slice(0,50).map(o=>`<tr><td>${esc(o.year)}</td><td>${esc(metadata.get(o.key)?.title||o.key)}</td><td>${esc(ctx.fmt(o.value))} ${esc(metadata.get(o.key)?.unit)}</td><td>${esc(o.source)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Локальных наблюдений пока нет. Открытые исторические ряды уже доступны в диагностике.</p>';
      q('[data-history]').innerHTML=ctx.state.imports.length?ctx.state.imports.slice(-30).reverse().map(b=>`<details><summary>${esc(new Date(b.at).toLocaleString('ru-RU'))} · ${esc(b.label)}</summary><p>Добавлено ${b.added} · уточнено ${b.revised} · совпадений ${b.skipped}.</p><div class="table-wrap"><table><thead><tr><th>Код и год</th><th>Прежний локальный ввод</th><th>Сохранено</th><th>Источник</th></tr></thead><tbody>${b.changes.slice(0,50).map(c=>`<tr><td>${esc(c.entry.key)} · ${esc(c.entry.year)}</td><td>${c.previous?esc(ctx.fmt(c.previous.value)):'Отсутствовал'}</td><td>${esc(ctx.fmt(c.entry.value))}</td><td>${esc(c.entry.source)}</td></tr>`).join('')}</tbody></table></div></details>`).join(''):'<p class="muted">Здесь появятся принятые пакеты и история уточнений.</p>';
    }
    settledRows();
    let pending=null, generation=0, restoreGeneration=0;
    function showReview(html) { review.hidden=false; review.innerHTML=html; }
    function error(msg) { pending=null; showReview('<p class="alert" role="alert">'+esc(msg)+'</p>'); }
    function preview(tbl,label) {
      const p=parseTable(tbl.rows,ctx,tbl.indexes);
      if (p.errors.length) { error('Пакет отклонен. Ошибок: '+p.errors.length+'. '+p.errors.slice(0,8).join(' ')); return; }
      const classified=classify(p.entries,ctx);
      const count = kind=>classified.filter(i=>i.kind===kind).length;
      const revised=count('revision'), modified=count('addition')+revised;
      pending={entries:p.entries,label};
      const descr={addition:'Новое значение',revision:'Локальное уточнение',identical:'Совпадение'};
      showReview(`<h2>Проверка перед сохранением</h2><p>${esc(label)} · новых ${count('addition')} · уточнений ${revised} · совпадений ${count('identical')}.</p>
        <div class="table-wrap"><table><thead><tr><th>Год</th><th>Показатель</th><th>Было</th><th>В таблице</th><th>Источник</th><th>Результат</th></tr></thead><tbody>${classified.slice(0,30).map(({entry:e,visible,kind})=>`<tr><td>${esc(e.year)}</td><td>${esc(metadata.get(e.key).title)}</td><td>${visible?esc(ctx.fmt(visible.value)):'—'}</td><td>${esc(ctx.fmt(e.value))} ${esc(metadata.get(e.key).unit)}</td><td>${esc(e.source)}</td><td>${descr[kind]}</td></tr>`).join('')}</tbody></table></div>
        ${classified.length>30?'<p class="muted">В предпросмотре первые 30 строк. Проверка охватывает весь файл.</p>':''}
        ${revised?'<label class="toolbar"><input type="checkbox" data-consent> Использовать уточненные значения в локальных расчетах. Открытая версия сохраняется в исходном массиве.</label>':''}
        <div class="toolbar">${modified?'<button class="btn primary" data-save type="button">Сохранить наблюдения</button>':''}<button class="btn" data-cancel type="button">Закрыть</button></div>`);
      review.querySelector('[data-cancel]').onclick=()=>{pending=null; review.hidden=true; fileInput.value='';};
      const save=review.querySelector('[data-save]');
      if (save) save.onclick=()=>{
        try {
          const next=nextImport(pending.entries,pending.label,!!review.querySelector('[data-consent]')?.checked,ctx);
          if(next) ctx.replaceState(next,'Импорт наблюдений: '+pending.label);
          pending=null; fileInput.value=''; settledRows(); showReview('<p class="positive" role="status">Наблюдения сохранены. Выбери соответствующий отчетный год для диагностики и прогноза.</p>'); ctx.toast('Пакет сохранен');
        } catch(e) { let el=review.querySelector('[data-error]'); if(!el){el=document.createElement('p');el.setAttribute('data-error','');el.setAttribute('role','alert');review.append(el);} el.textContent=e.message; }
      };
    }
    form.onsubmit=e=>{
      e.preventDefault(); generation++;
      try { const f=form.elements; preview({rows:[columns,[f.metric.value,f.year.value,f.value.value,metadata.get(f.metric.value).unit,f.source.value,f.url.value]]},'Ручной ввод'); review.focus(); }
      catch(ex){ error(ex.message); }
    };
    fileInput.onchange=async()=>{
      const ticket=++generation, file=fileInput.files[0]; if(!file) return;
      pending=null; showReview('<p role="status">Проверяем структуру и значения…</p>');
      try { const tbl=await readTable(file); if(ticket===generation && root.contains(review)) preview(tbl,file.name+(tbl.sheet?' · '+tbl.sheet:'')); }
      catch(e){ if(ticket===generation) error(e.message); }
    };
    q('[data-act=template]').onclick=()=>ctx.download('unifuture-observations-template.csv','\uFEFF'+heads()+'\r\n','text/csv;charset=utf-8');
    q('[data-act=codes]').onclick=()=>ctx.download('unifuture-indicators.csv',csvText([['metric','title','unit','definition'],...directory.map(m=>[m.key,m.title,m.unit,m.definition])]),'text/csv;charset=utf-8');
    q('[data-act=export]').onclick=()=>ctx.download('unifuture-local-observations.csv',csvText([columns,...ctx.state.observations.map(o=>[o.key,o.year,o.value,metadata.get(o.key).unit,o.source,o.url||''])]),'text/csv;charset=utf-8');
    q('[data-act=backup]').onclick=()=>ctx.download('UniFuture-OS-'+new Date().toISOString().slice(0,10)+'.json',backupText(ctx.state),'application/json');
    const restoreInput=q('#uf-data-restore');
    restoreInput.onchange=async()=>{
      const ticket=++restoreGeneration, file=restoreInput.files[0]; if(!file) return;
      restore.textContent='Проверяем копию рабочего места…';
      try {
        if (file.size>24*1024*1024) fail('Размер копии превышает 24 МиБ.');
        const next=backupState(await file.text(),ctx);
        if(ticket!==restoreGeneration || !root.contains(restore)) return;
        restore.innerHTML=`<p>Проверена копия «${esc(file.name)}». Наблюдений ${next.observations.length}, KPI ${next.kpis.length}, проектов ${next.projects.length}, сценариев ${next.scenarios.length}. Рабочее место будет заменено целиком. Текущее состояние можно скачать выше.</p>
          <div class="toolbar"><button class="btn primary" data-confirm>Заменить рабочее место</button><button class="btn" data-stop>Отмена</button></div>`;
        restore.querySelector('[data-stop]').onclick=()=>{restoreInput.value='';restore.textContent='Восстановление отменено.';};
        restore.querySelector('[data-confirm]').onclick=()=>{
          try {ctx.replaceState(next,'Восстановлена резервная копия');ctx.refresh();ctx.toast('Рабочее место восстановлено');}
          catch(e){ restore.textContent='Восстановление отклонено. '+e.message; restoreInput.value=''; }
        };
      } catch(e) { if(ticket===restoreGeneration){restore.textContent='Восстановление отклонено. '+e.message;restoreInput.value='';} }
    };
  }
  window.UFImports={render,csvRows,csvText,decodeCSV,xlsxRows,zipReader,parseTable,classify,nextImport,backupText,backupState,validateObservation,validateImport,readTable};
})();
