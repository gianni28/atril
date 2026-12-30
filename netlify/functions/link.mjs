import {createHash, timingSafeEqual} from 'node:crypto';
import {read, Oops} from '../lib/read.mjs';
// Huella de tu clave. Para cambiarla: printf %s 'clave-nueva' | sha256sum
const HASH = 'fbde52611a33ca9596e76c3bc565509b2c40e71c549062f1874badfba36e6b96';
const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
export default async req => {
  if (req.method !== 'POST') return json({error: 'Usa POST'}, 405);
  const h = createHash('sha256').update(req.headers.get('x-atril-key') || '').digest();
  if (!timingSafeEqual(h, Buffer.from(HASH, 'hex'))) return json({error: 'Clave incorrecta'}, 401);
  try {
    const r = await read((await req.json()).url);
    if (r.found) return json({found: r.found});
    const {data} = r, step = 65536; let i = 0;
    // Por partes: asi Netlify deja pasar archivos de mas de 6 MB
    const stream = new ReadableStream({pull(c) { if (i >= data.length) return c.close(); c.enqueue(data.subarray(i, i += step)); }});
    return new Response(stream, {headers: {'content-type': 'application/octet-stream', 'x-name': encodeURIComponent(r.name), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}});
  } catch (e) { if (!(e instanceof Oops)) console.error(e); return json({error: e instanceof Oops ? e.message : 'No pude conectarme con ese sitio.'}, 422); }
};
export const config = {path: '/api/link'};
