// Transpone un MusicXML por semitonos, moviendo todo sobre el circulo de quintas
// para que las notas queden bien escritas (Sol♯ y La♭ no son lo mismo).
const LINE = 'FCGDAEB', SEMI = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const tpc = (step, alter) => LINE.indexOf(step) + 7 * alter;
const spell = n => { while (n > 20) n -= 12; while (n < -14) n += 12; return [LINE[((n % 7) + 7) % 7], Math.floor(n / 7)]; };
const num = (el, tag) => +(el.querySelector(tag)?.textContent || 0);
function set(el, tag, value, after) {
  let c = el.querySelector(tag);
  if (!value && tag.endsWith('alter')) return c?.remove();
  if (!c) { c = el.ownerDocument.createElementNS(el.namespaceURI, tag); el.querySelector(after).after(c); }
  c.textContent = value;
}
export function fifthsShift(key, semis) {
  const f = (((7 * semis) % 12) + 12) % 12;
  return [f, f - 12].sort((a, b) => Math.abs(key + a) - Math.abs(key + b))[0];
}
export function transpose(xml, semis) {
  if (!semis) return xml;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('MusicXML dañado');
  const shift = fifthsShift(num(doc, 'key fifths'), semis);
  for (const k of doc.querySelectorAll('key fifths')) {
    let v = +k.textContent + shift; if (v > 7) v -= 12; if (v < -7) v += 12; k.textContent = v;
  }
  for (const p of doc.querySelectorAll('note > pitch')) {
    const s = p.querySelector('step').textContent, a = num(p, 'alter'), o = num(p, 'octave');
    const midi = 12 * (o + 1) + SEMI[s] + a + semis, [ns, na] = spell(tpc(s, a) + shift);
    p.querySelector('step').textContent = ns; set(p, 'alter', na, 'step');
    p.querySelector('octave').textContent = (midi - na - SEMI[ns]) / 12 - 1;
  }
  for (const h of doc.querySelectorAll('harmony')) for (const r of ['root', 'bass']) {
    const e = h.querySelector(r); if (!e) continue;
    const st = e.querySelector(r + '-step'); if (!SEMI.hasOwnProperty(st.textContent)) continue;
    const [ns, na] = spell(tpc(st.textContent, num(e, r + '-alter')) + shift);
    st.textContent = ns; set(e, r + '-alter', na, r + '-step');
  }
  // Las alteraciones visibles, trastes y cuerdas se recalculan con las notas nuevas
  doc.querySelectorAll('note > accidental, technical > string, technical > fret').forEach(e => e.remove());
  return new XMLSerializer().serializeToString(doc);
}
