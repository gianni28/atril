// Dos tipos de partitura con la misma interfaz: size(n), draw(n, ancho en px) y close()
import {transpose} from './transpose.js';
const base = new URL('.', import.meta.url).href;
export const TYPES = {mscz:'mscz', mscx:'mscx', mxl:'mxl', musicxml:'musicxml', xml:'xml', mid:'midi', midi:'midi', kar:'kar', gp3:'gp3', gp4:'gp4', gp5:'gp5', gpx:'gpx', gp:'gp', pdf:'pdf'};

let pdfjs;
export async function openPdf(data) {
  pdfjs ??= await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({data: data.slice(), isEvalSupported: false, cMapUrl: base + 'vendor/cmaps/', cMapPacked: true, standardFontDataUrl: base + 'vendor/standard_fonts/'}).promise;
  return {
    pages: doc.numPages,
    async size(n) { const v = (await doc.getPage(n + 1)).getViewport({scale: 1}); return v.width / v.height; },
    async draw(n, px) {
      const p = await doc.getPage(n + 1), v = p.getViewport({scale: Math.min(px, 2600) / p.getViewport({scale: 1}).width});
      const c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
      await p.render({canvasContext: c.getContext('2d'), viewport: v}).promise; return c;
    },
    close: () => doc.destroy(),
  };
}

let engine, font;
const loadEngine = () => engine ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = base + 'vendor/webmscore.js';
  s.onload = () => ok(window.WebMscore); s.onerror = () => { engine = null; no(Error('No se pudo cargar el motor de partituras')); };
  document.head.append(s);
});
export async function openMusic(type, data, semis = 0) {
  const M = await loadEngine();
  // El motor pierde la nota raiz de los acordes al importar MusicXML; al pasar por su formato interno reaparece
  const load = async (t, d) => {
    let s = await M.load(t, d);
    if (/xml|mxl/.test(t)) { const m = await s.saveMsc('mscz'); s.destroy(false); s = await M.load('mscz', m); }
    return s;
  };
  let s = await load(TYPES[type], data.slice());
  if (semis) {
    const xml = await s.saveXml(); s.destroy(false);
    s = await load('musicxml', new TextEncoder().encode(transpose(xml, semis)));
  }
  const meta = await s.metadata(), pages = await s.npages(), urls = [];
  return {
    pages, meta,
    async size() { return meta.pageFormat.width / meta.pageFormat.height; },
    async draw(n) {
      urls[n] ??= URL.createObjectURL(new Blob([await s.saveSvg(n, true)], {type: 'image/svg+xml'}));
      const i = new Image(); i.alt = `Página ${n + 1}`; i.draggable = false; i.src = urls[n]; await i.decode().catch(() => {}); return i;
    },
    positions: () => s.measurePositions(),
    pdf: () => s.savePdf(), midi: () => s.saveMidi(), mxl: () => s.saveMxl(),
    async mp3() {
      font ??= fetch(base + 'vendor/sounds.sf3').then(r => { if (!r.ok) throw Error('No se pudieron cargar los sonidos'); return r.arrayBuffer(); }).catch(e => { font = null; throw e; });
      await s.setSoundFont(new Uint8Array(await font).slice()); return s.saveAudio('mp3');
    },
    close() { urls.forEach(u => u && URL.revokeObjectURL(u)); s.destroy(false); },
  };
}
