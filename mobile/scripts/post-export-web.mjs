/**
 * Pasos finales de la versión web / PWA (después de `expo export -p web`):
 *  1. Agrega la Política de Seguridad de Contenido (CSP) al index.html: la app sólo puede ejecutar
 *     sus propios scripts y sólo puede conectarse a sí misma y a la API.
 *  2. Completa el service worker: versión (para que se actualice) y lista de archivos a guardar offline.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const api = new URL(process.env.EXPO_PUBLIC_API_URL || 'https://appre-si.onrender.com').origin;

const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'", // sólo permite compilar WebAssembly (lector de QR), no eval de JS
  "style-src 'self' 'unsafe-inline'", // react-native-web inyecta estilos en tiempo de ejecución
  `img-src 'self' data: blob: ${api}`,
  "font-src 'self' data:",
  `connect-src 'self' blob: data: ${api}`, // blob:/data: = la foto recién sacada, antes de subirla
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "manifest-src 'self'",
].join('; ');

const indexPath = join(dist, 'index.html');
let html = readFileSync(indexPath, 'utf8');
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) {
  throw new Error('index.html tiene scripts en línea: la CSP los bloquearía. Revisá el template.');
}
// la CSP va justo después del charset (el charset tiene que quedar en los primeros bytes del archivo)
html = html.replace(/(<meta charset="utf-8" \/>)/i, `$1\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
if (!html.includes('Content-Security-Policy')) throw new Error('No se pudo agregar la CSP al index.html');
writeFileSync(indexPath, html);

// Archivos para usar sin conexión: el "esqueleto" de la app (no las fotos, que no hay, ni la API)
const todos = [];
(function recorrer(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) recorrer(p);
    else todos.push(relative(dist, p).split(sep).join('/'));
  }
})(dist);
const precache = todos
  .filter((f) => /^(index\.html|manifest\.webmanifest|registrar-sw\.js|iconos\/|escena3d\/|zxing\/|_expo\/static\/(js|css)\/)/.test(f))
  .filter((f) => !f.endsWith('.map'))
  .map((f) => `/app/${f}`);

const hash = createHash('sha256');
for (const f of todos.sort()) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest('hex').slice(0, 12);

const swPath = join(dist, 'sw.js');
const sw = readFileSync(swPath, 'utf8')
  .replace("'__VERSION__'", JSON.stringify(version))
  .replace('__PRECACHE__', JSON.stringify(precache));
writeFileSync(swPath, sw);

console.log(`✓ PWA lista: CSP aplicada (API ${api}), service worker v${version}, ${precache.length} archivos para offline`);
