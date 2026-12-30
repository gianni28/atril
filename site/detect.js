// Compartido por la pagina y la funcion de Netlify
export const EXT = /\.(mscz|mscx|mxl|musicxml|xml|midi?|kar|gp[345x]?|pdf)$/i;
// Catalogos con acceso propio: se descargan alli con la cuenta de cada quien
export const CLOSED = /(?!)/;
export const closedMsg = 'Ese sitio maneja sus propias descargas. Bájala allá con tu cuenta y ábrela aquí con “Agregar partituras”.';
// Reconoce el formato por su contenido, no por el nombre
export function detect(b) {
  const s = new TextDecoder('latin1').decode(b.subarray(0, 4096));
  if (s.slice(0, 1024).includes('%PDF-')) return 'pdf';
  if (s.startsWith('MThd')) return 'mid';
  if (/^BCF[ZS]/.test(s)) return 'gpx';
  const gp = s.slice(0, 40).match(/FICHIER GUITAR PRO v([345])/); if (gp) return 'gp' + gp[1];
  if (s.startsWith('PK')) {
    const all = new TextDecoder('latin1').decode(b);
    return all.includes('score.gpif') ? 'gp' : /\.mscx/.test(all) ? 'mscz' : all.includes('META-INF/container.xml') ? 'mxl' : null;
  }
  const x = s.replace(/\0/g, '');
  return /<score-(partwise|timewise)/.test(x) ? 'musicxml' : /<museScore/.test(x) ? 'mscx' : null;
}
// Los links "para ver" de estos servicios se cambian por el del archivo
export function direct(text) {
  const u = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text); let m;
  if (u.hostname === 'github.com' && (m = u.pathname.match(/^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)/))) return new URL(`https://raw.githubusercontent.com/${m[1]}/${m[2]}`);
  if (/(^|\.)dropbox\.com$/.test(u.hostname)) u.searchParams.set('dl', '1');
  if (u.hostname === 'drive.google.com' && (m = u.pathname.match(/\/file\/d\/([^/]+)/) || [0, u.searchParams.get('id')])[1]) return new URL('https://drive.google.com/uc?export=download&id=' + encodeURIComponent(m[1]));
  return u;
}
