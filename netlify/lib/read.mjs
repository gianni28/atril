import http from 'node:http'; import https from 'node:https'; import dns from 'node:dns'; import net from 'node:net'; import zlib from 'node:zlib';
import {detect, direct, EXT, CLOSED, closedMsg} from '../../site/detect.js';
export const MAX = 19 * 1024 * 1024;
export class Oops extends Error {}
// Solo internet publico: nunca redes internas ni la propia maquina
const bad = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) bad.addSubnet(a, p, 'ipv4');
export const isPublic = ip => net.isIPv4(ip) ? !bad.check(ip, 'ipv4') : /^[23]/.test(ip) && !/^(2002|2001:0{0,4}:|64:ff9b)/i.test(ip);

function get(u, allow) {
  return new Promise((ok, no) => {
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || (u.port && !allow.port) || u.username) return no(new Oops('Ese link no es válido.'));
    if (net.isIP(host) && !allow(host)) return no(new Oops('Ese link apunta a una red privada.'));
    // Se valida la IP que de verdad se usa para conectar
    const lookup = (h, o, cb) => dns.lookup(h, {...o, all: true}, (e, list) => {
      if (e) return cb(new Oops('No encuentro ese sitio.'));
      if (!list.length || list.some(a => !allow(a.address))) return cb(new Oops('Ese link apunta a una red privada.'));
      o.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
    });
    const r = (u.protocol === 'http:' ? http : https).get(u, {lookup, headers: {'user-agent': 'Atril/1.0 (lector personal de partituras)', accept: '*/*', 'accept-encoding': 'gzip, identity'}}, ok);
    r.setTimeout(8000, () => r.destroy(new Oops('El sitio tardó demasiado en responder.'))); r.on('error', no);
  });
}
async function body(res) {
  const src = res.headers['content-encoding'] === 'gzip' ? res.pipe(zlib.createGunzip()) : res, out = []; let n = 0;
  for await (const c of src) { n += c.length; if (n > MAX) { res.destroy(); throw new Oops('El archivo pesa más de 19 MB. Descárgalo y ábrelo desde el dispositivo.'); } out.push(c); }
  return new Uint8Array(Buffer.concat(out));
}
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
const plain = s => s.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&(nbsp|#160);/g, ' ').replace(/&#39;|&quot;/g, "'").replace(/\s+/g, ' ').trim();
const fname = u => decode(u.pathname.split('/').pop() || '');

function links(html, base) {
  const b = html.match(/<base[^>]+href=["']([^"']+)/i), seen = new Map(); if (b) try { base = new URL(b[1], base); } catch {}
  const push = (href, label) => { try {
    const u = new URL(href.replace(/&amp;/g, '&'), base); u.hash = '';
    if (!/^https?:$/.test(u.protocol) || !EXT.test(u.pathname) || CLOSED.test(u.hostname) || /sitemap|feed|rss/i.test(u.pathname) || seen.has(u.href)) return;
    seen.set(u.href, {url: u.href, name: fname(u), label: plain(label || '').slice(0, 90)});
  } catch {} };
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi)) push(m[1] ?? m[2] ?? m[3], m[4]);
  for (const m of html.matchAll(/<(?:iframe|embed|object|source)\b[^>]*?\b(?:src|data)\s*=\s*["']([^"']+)/gi)) push(m[1]);
  // Primero lo que se puede reproducir y transponer; los PDF al final
  return [...seen.values()].sort((a, b) => /\.pdf$/i.test(a.name) - /\.pdf$/i.test(b.name)).slice(0, 60);
}

export async function read(text, allow = isPublic) {
  let u; try { u = direct(String(text).trim()); } catch { throw new Oops('Ese link no es válido.'); }
  let res;
  for (let hop = 0; ; hop++) {
    if (CLOSED.test(u.hostname)) throw new Oops(closedMsg);
    res = await get(u, allow);
    if (![301, 302, 303, 307, 308].includes(res.statusCode) || !res.headers.location) break;
    res.resume(); if (hop > 5) throw new Oops('El link da demasiadas vueltas.'); u = new URL(res.headers.location, u);
  }
  if (res.statusCode !== 200) { res.resume(); throw new Oops([401, 402, 403, 429].includes(res.statusCode) ? 'Ese sitio no permite abrirla desde afuera. Descárgala allá y ábrela aquí.' : res.statusCode === 404 ? 'Ese link ya no existe.' : `El sitio respondió con un error (${res.statusCode}).`); }
  const data = await body(res), type = detect(data);
  if (type) {
    const cd = res.headers['content-disposition'] || '', m = cd.match(/filename\*=(?:UTF-8'')?([^;]+)/i) || cd.match(/filename="?([^";]+)/i);
    const name = (m ? decode(m[1]) : fname(u)).replace(/[\\/\r\n]/g, ' ').trim() || u.hostname;
    return {data, type, name: name.replace(EXT, '') + '.' + type};
  }
  const html = Buffer.from(data).toString('utf8');
  if (!/html/i.test(res.headers['content-type'] || '') && !/<html/i.test(html.slice(0, 2000))) throw new Oops('Ese link no lleva a una partitura que pueda leer.');
  const found = links(html, u);
  if (!found.length) throw new Oops('Abrí la página, pero no tiene ningún archivo de partitura enlazado.');
  return {found};
}
