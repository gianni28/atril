import * as db from './store.js';
import {openPdf, openMusic, TYPES} from './score.js';
import {detect, direct, CLOSED, closedMsg} from './detect.js';
const $ = id => document.getElementById(id);
let items = [], onlyFav = false;
const status = t => { $('status').hidden = !t; $('status').textContent = t || ''; };
function ask(title, text, buttons) {
  $('dlg-t').textContent = title; $('dlg-p').textContent = text;
  $('dlg-b').replaceChildren(...buttons.map(([label, fn, cls]) => { const b = document.createElement('button'); b.textContent = label; b.className = cls || ''; b.onclick = () => { $('dlg').close(); fn?.(); }; return b; }));
  $('dlg-b').className = buttons.length > 6 ? 'many' : '';
  if (!$('dlg').open) $('dlg').showModal();
}
const fail = (t, e) => { console.error(e); status(); ask(t, e?.message && !/WebMscore|undefined|null/.test(e.message) ? e.message : 'El archivo puede estar dañado o ser de una versión que no reconozco.', [['Cerrar']]); };

/* ---------- Biblioteca ---------- */
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function render() {
  const q = norm($('search').value.trim());
  const show = items.filter(i => (!onlyFav || i.fav) && q.split(/\s+/).every(w => norm(i.title + ' ' + i.composer).includes(w)));
  show.sort($('sort').value === 'title' ? (a, b) => a.title.localeCompare(b.title, 'es', {numeric: true}) : (a, b) => (b.opened || b.added) - (a.opened || a.added));
  $('count').textContent = show.length === 1 ? '1 partitura' : `${show.length} partituras`;
  $('empty').hidden = items.length > 0;
  $('list').replaceChildren(...show.map(i => {
    const li = document.createElement('li'), o = document.createElement('button'), t = document.createElement('span'), m = document.createElement('span');
    o.className = 'open'; t.className = 't'; m.className = 'm'; t.textContent = i.title;
    m.textContent = [i.composer, i.type === 'pdf' ? 'PDF' : 'Con audio', i.semis ? `${i.semis > 0 ? '+' : ''}${i.semis} semitonos` : ''].filter(Boolean).join(' · ');
    o.append(t, m); o.onclick = () => openItem(i);
    const f = document.createElement('button'); f.className = 'ic'; f.textContent = i.fav ? '★' : '☆'; f.setAttribute('aria-pressed', !!i.fav); f.setAttribute('aria-label', `Favorita: ${i.title}`);
    f.onclick = () => { i.fav = !i.fav; db.save(i); render(); };
    const d = document.createElement('button'); d.className = 'ic'; d.textContent = '×'; d.setAttribute('aria-label', `Borrar ${i.title}`);
    d.onclick = () => ask('¿Borrar esta partitura?', `“${i.title}” se quitará de este dispositivo. Tu archivo original no se toca.`, [['Borrar', async () => { await db.remove(i.id); items = items.filter(x => x !== i); render(); }, 'main'], ['Cancelar']]);
    li.append(o, f, d); return li;
  }));
}
async function addFiles(files) {
  let ok = 0, dup = 0; const bad = [], fresh = [];
  for (const [n, f] of [...files].entries()) {
    status(`Agregando ${n + 1} de ${files.length}…`);
    const type = f.name.split('.').pop().toLowerCase(), title = f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();
    if (!TYPES[type]) { bad.push(f.name); continue; }
    if (items.some(i => i.name === f.name && i.size === f.size)) { dup++; continue; }
    const it = {id: Date.now().toString(36) + Math.random().toString(36).slice(2), name: f.name, size: f.size, type, title, composer: '', added: Date.now(), page: 0, semis: 0, tempo: 100};
    try { await db.add(it, new Uint8Array(await f.arrayBuffer())); items.push(it); fresh.push(it); ok++; }
    catch (e) { status(); render(); return ask('No cabe más', `Se agregaron ${ok}. El navegador se quedó sin espacio para guardar “${f.name}”.`, [['Cerrar']]); }
  }
  status(); render(); navigator.storage?.persist?.();
  if (bad.length || dup) ask(`${ok} agregadas`, [dup && `${dup} ya estaban.`, bad.length && `No reconozco: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? '…' : ''}.`].filter(Boolean).join(' '), [['Cerrar']]);
  else if (fresh.length === 1) openItem(fresh[0]);
}

/* Links: primero directo desde el navegador; si el sitio no deja, por la funcion de Netlify */
const mem = {get key() { try { return localStorage.atrilKey || ''; } catch { return ''; } }, set key(v) { try { localStorage.atrilKey = v; } catch {} }};
function linkDialog(url = '', needKey = !mem.key) { $('url').value = url; $('keybox').hidden = !needKey; $('key').required = needKey; $('key').value = ''; $('ldlg').showModal(); $(url && needKey ? 'key' : 'url').focus(); }
async function openLink(url) {
  let u; try { u = direct(url.trim()); } catch { return ask('Ese link no es válido', 'Revisa que esté completo.', [['Cerrar']]); }
  if (CLOSED.test(u.hostname)) return ask('Descárgala primero', closedMsg, [['Cerrar']]);
  status('Leyendo el link…'); let b, name;
  try { const r = await fetch(u, {credentials: 'omit', signal: AbortSignal.timeout(20000)}); if (r.ok) { b = new Uint8Array(await r.arrayBuffer()); let n = u.pathname.split('/').pop(); try { n = decodeURIComponent(n); } catch {} const t = detect(b); if (t) name = (n.replace(/\.[^.]+$/, '') || u.hostname) + '.' + t; } } catch {}
  if (!name) try {
    const r = await fetch('api/link', {method: 'POST', headers: {'content-type': 'application/json', 'x-atril-key': mem.key}, body: JSON.stringify({url: u.href})});
    if (r.status === 401) { status(); mem.key = ''; return linkDialog(url, true); }
    if (r.headers.get('content-type')?.includes('json')) {
      const j = await r.json(); if (j.error) throw Error(j.error); status();
      if (j.found.length === 1) return openLink(j.found[0].url);
      return ask('¿Cuál abro?', `Encontré ${j.found.length} archivos en esa página.`, [...j.found.map(f => [f.label && !f.name.toLowerCase().includes(f.label.toLowerCase()) ? `${f.name} · ${f.label}` : f.name, () => openLink(f.url)]), ['Cancelar']]);
    }
    if (!r.ok || !r.headers.has('x-name')) throw Error('La función de links no está publicada en este sitio.');
    name = decodeURIComponent(r.headers.get('x-name')); b = new Uint8Array(await r.arrayBuffer());
  } catch (e) { return fail('No pude abrir ese link', e instanceof TypeError ? Error('Revisa tu conexión a internet.') : e); }
  const same = items.find(i => i.name === name && i.size === b.length); status();
  return same ? openItem(same) : addFiles([new File([b], name)]);
}

/* ---------- Atril ---------- */
let it, score, page = 0, token = 0, audio, pos, mp3, lock, busy = false;
const spread = () => innerWidth > innerHeight * 1.25 && innerWidth > 1000 && score.pages > 1 ? 2 : 1;
async function openItem(i) {
  if (busy) return; busy = true; status(i.type === 'pdf' ? 'Abriendo…' : 'Abriendo… la primera vez tarda un poco más');
  try {
    const data = await db.file(i.id); if (!data) throw Error('El navegador borró este archivo. Vuelve a agregarlo.');
    score = i.type === 'pdf' ? await openPdf(data) : await openMusic(i.type, data, i.semis);
    it = i; page = Math.min(i.page || 0, score.pages - 1); i.opened = Date.now();
    if (score.meta && !i.known) { i.known = 1; const {title, composer} = score.meta; if (title?.trim() && !/^(midi?|kar)$/.test(i.type)) i.title = title.trim(); i.composer = composer?.trim() || ''; }
    db.save(i);
    $('title').textContent = i.title; $('music').hidden = i.type === 'pdf'; $('pdf-note').hidden = i.type !== 'pdf';
    $('tempo').value = i.tempo; showTempo(); showKey(); resetAudio();
    $('library').hidden = true; $('reader').hidden = false; $('reader').classList.remove('clean');
    history.pushState({r: 1}, ''); await draw(); $('stage').focus();
    try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    status();
  } catch (e) { $('reader').hidden = true; $('library').hidden = false; fail('No pude abrir esta partitura', e); }
  busy = false;
}
function closeReader() {
  token++; resetAudio(); score?.close(); score = null; lock?.release?.(); lock = null; $('stage').replaceChildren();
  if (document.fullscreenElement) document.exitFullscreen();
  $('reader').hidden = true; $('library').hidden = false; render();
}
async function draw() {
  if (!score) return; const my = ++token, n = spread(), s = score; page = Math.max(0, Math.min(page, s.pages - 1)); if (n === 2) page -= page % 2;
  const clean = $('reader').classList.contains('clean');
  $('stage').style.top = clean ? 0 : $('top').offsetHeight + 'px'; $('stage').style.bottom = clean ? 0 : $('bottom').offsetHeight + 'px'; $('stage').style.paddingBlock = clean ? '' : 0;
  const st = getComputedStyle($('stage')), H = $('stage').clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom), W = $('stage').clientWidth / n, out = [];
  for (let k = page; k < Math.min(page + n, s.pages); k++) {
    const r = await s.size(k), w = Math.min(W, H * r), el = document.createElement('div');
    el.className = 'pg'; el.dataset.n = k; el.style.width = w + 'px'; el.style.height = w / r + 'px';
    el.append(await s.draw(k, w * Math.min(devicePixelRatio, 3))); out.push(el);
  }
  if (my !== token) return; $('stage').replaceChildren(...out); cursor();
  const last = Math.min(page + n, s.pages); $('page').textContent = `${page + 1}${last > page + 1 ? '–' + last : ''} / ${s.pages}`;
  $('prev').disabled = page === 0; $('next').disabled = last >= s.pages;
  if (it.page !== page) { it.page = page; db.save(it); }
  if (last < s.pages) s.draw(last, W).catch(() => {});
}
const turn = d => { const n = spread(), p = page + d * n; if (p >= 0 && p < score.pages) { page = p; draw(); } };

/* Audio: se genera el MP3 completo una vez; el tempo solo cambia la velocidad sin mover el tono */
function resetAudio() { audio?.pause(); if (audio) URL.revokeObjectURL(audio.src); audio = pos = mp3 = null; $('play').textContent = 'Reproducir'; $('seek').value = 0; document.getElementById('cur')?.remove(); }
async function getMp3() { if (mp3) return mp3; const s = score, b = await s.mp3(); if (s !== score) throw Error('Se cerró la partitura'); return mp3 = b; }
async function play() {
  if (busy) return;
  if (!audio) {
    busy = true; status('Preparando el audio…');
    try {
      const b = await getMp3(); pos = await score.positions();
      audio = new Audio(URL.createObjectURL(new Blob([b], {type: 'audio/mpeg'}))); audio.preservesPitch = true; showTempo();
      await new Promise((ok, no) => { audio.onloadedmetadata = ok; audio.onerror = () => no(Error('El audio no se pudo leer')); audio.load(); });
      audio.onplay = () => { $('play').textContent = 'Pausar'; tick(); };
      audio.onpause = () => $('play').textContent = 'Reproducir';
      audio.onended = () => { audio.currentTime = 0; };
    } catch (e) { fail('No pude preparar el audio', e); }
    status(); busy = false; if (!audio) return;
  } else if (!audio.paused) return audio.pause();
  // iOS puede pedir un segundo toque si el audio tardo en prepararse
  audio.play().catch(() => status('Listo. Toca Reproducir otra vez.') || setTimeout(status, 2500));
}
function tick() { if (!audio) return; if (audio.duration) $('seek').value = audio.currentTime / audio.duration * 1000; cursor(true); if (!audio.paused) setTimeout(tick, 120); }
function cursor(follow) {
  if (!audio || !pos?.events?.length) return; const ms = audio.currentTime * 1000 + 40; let e = pos.events[0];
  for (const x of pos.events) if (x.position <= ms) e = x; else break;
  const m = pos.elements.find(x => x.id === e.elid); if (!m) return;
  const pg = document.querySelector(`.pg[data-n="${m.page}"]`);
  if (!pg) { if (follow && !audio.paused && page !== m.page) { page = m.page; draw(); } return; }
  let c = $('cur'); if (!c) { c = document.createElement('div'); c.id = 'cur'; } if (c.parentNode !== pg) pg.append(c);
  const pc = (v, t) => v / t * 100 + '%', {width: w, height: h} = pos.pageSize;
  Object.assign(c.style, {left: pc(m.x, w), top: pc(m.y, h), width: pc(m.sx, w), height: pc(m.sy, h)});
}
const showTempo = () => { $('tempo-o').textContent = $('tempo').value + '%'; if (audio) audio.playbackRate = $('tempo').value / 100; };
const showKey = () => { $('key-o').textContent = (it.semis > 0 ? '+' : '') + it.semis; $('down').disabled = it.semis <= -11; $('up').disabled = it.semis >= 11; };
async function changeKey(d) {
  if (busy) return; busy = true; status('Transponiendo…');
  try {
    const next = await openMusic(it.type, await db.file(it.id), it.semis + d);
    resetAudio(); score.close(); score = next; it.semis += d; db.save(it); showKey(); await draw(); status();
  } catch (e) { fail('No pude transponer', e); }
  busy = false;
}

/* Descargas */
const OUT = {pdf: ['PDF', 'application/pdf'], mp3: ['MP3', 'audio/mpeg'], mid: ['MIDI', 'audio/midi'], mxl: ['MusicXML', 'application/vnd.recordare.musicxml']};
function exportMenu() {
  ask('Descargar', it.semis ? 'Se guarda en el tono que tienes en pantalla.' : 'Elige el formato.', [...Object.keys(OUT).filter(k => k === 'pdf' || it.type !== 'pdf').map(k => [OUT[k][0], () => make(k)]), ['Cancelar']]);
}
async function make(k) {
  if (busy) return; busy = true; status(`Preparando ${OUT[k][0]}…`);
  try {
    const b = it.type === 'pdf' ? await db.file(it.id) : await {pdf: score.pdf, mid: score.midi, mxl: score.mxl, mp3: getMp3}[k]();
    const name = it.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + (it.semis ? ` (${it.semis > 0 ? '+' : ''}${it.semis})` : '') + '.' + k, f = new File([b], name, {type: OUT[k][1]});
    const down = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
    const touch = matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [f]});
    status(); ask('Listo', name, [...(touch ? [['Guardar o compartir', () => navigator.share({files: [f]}).catch(e => e.name !== 'AbortError' && down()), 'main']] : []), ['Descargar', down, touch ? '' : 'main'], ['Cerrar']]);
  } catch (e) { fail(`No pude crear el ${OUT[k][0]}`, e); }
  busy = false;
}

/* ---------- Eventos ---------- */
$('link').onclick = () => linkDialog(); $('lcancel').onclick = () => $('ldlg').close();
$('lform').onsubmit = e => { e.preventDefault(); if ($('key').value.trim()) mem.key = $('key').value.trim(); $('ldlg').close(); openLink($('url').value); };
$('add').onclick = () => $('files').click();
$('files').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; await addFiles(f); };
$('demo').onclick = async () => addFiles([new File([await (await fetch('ejemplo.musicxml')).blob()], 'Himno a la alegría.musicxml')]);
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (!score) addFiles(e.dataTransfer.files); });
$('search').oninput = $('sort').onchange = render;
$('f-all').onclick = $('f-fav').onclick = e => { onlyFav = e.target.id === 'f-fav'; $('f-all').setAttribute('aria-pressed', !onlyFav); $('f-fav').setAttribute('aria-pressed', onlyFav); render(); };
$('back').onclick = () => history.back(); addEventListener('popstate', () => score && closeReader());
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1);
$('play').onclick = play; $('export').onclick = exportMenu; $('down').onclick = () => changeKey(-1); $('up').onclick = () => changeKey(1);
$('tempo').oninput = showTempo; $('tempo').onchange = () => { it.tempo = +$('tempo').value; db.save(it); };
$('seek').oninput = () => { if (audio?.duration) { audio.currentTime = $('seek').value / 1000 * audio.duration; cursor(true); } };
$('contrast').onclick = () => { const on = $('reader').classList.toggle('hi'); $('contrast').setAttribute('aria-pressed', on); };
$('full').hidden = !document.documentElement.requestFullscreen; $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('reader').requestFullscreen().catch(() => {});
let x0, y0; $('stage').onpointerdown = e => { x0 = e.isPrimary ? e.clientX : null; y0 = e.clientY; };
$('stage').onpointerup = e => {
  if (x0 == null || !e.isPrimary || (visualViewport?.scale || 1) > 1.05) return; const dx = e.clientX - x0, dy = e.clientY - y0, x = e.clientX / innerWidth;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) turn(dx < 0 ? 1 : -1); else if (Math.hypot(dx, dy) < 12) x < .3 ? turn(-1) : x > .7 ? turn(1) : ($('reader').classList.toggle('clean'), draw());
};
addEventListener('keydown', e => {
  if (!score || $('dlg').open || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (['ArrowRight', 'PageDown', 'ArrowDown'].includes(e.key)) turn(1); else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) turn(-1);
  else if (e.key === ' ' && e.target.tagName !== 'BUTTON' && it.type !== 'pdf') play(); else if (e.key === 'Escape') history.back(); else return; e.preventDefault();
});
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(draw, 150); });
document.addEventListener('visibilitychange', async () => { if (score && !document.hidden) try { lock = await navigator.wakeLock?.request('screen'); } catch {} });
db.all().then(r => { items = r; render(); }).catch(e => fail('No puedo guardar partituras aquí', Error('Este navegador bloquea el almacenamiento. Prueba fuera del modo privado.')));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
