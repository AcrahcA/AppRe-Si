/**
 * Servidor de PRUEBA local que se comporta como el hosting de producción:
 *   /            → página de inicio            (admin/dist)
 *   /admin/...   → panel de administración      (admin/dist, ruta de React)
 *   /app/...     → la app como PWA              (mobile/dist)
 *   /api, /uploads → se reenvían a la API (API_URL, por defecto http://localhost:5080)
 * con las mismas cabeceras de seguridad (scripts/cabeceras.mjs).
 *
 * Uso:  npm run build && npm run servir     (antes: cd ../mobile && npm run export:web)
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabecerasPara } from './cabeceras.mjs';

const PUERTO = Number(process.env.PUERTO || 8090);
const API = new URL(process.env.API_URL || 'http://localhost:5080');
const raiz = fileURLToPath(new URL('..', import.meta.url));
const SITIO = join(raiz, 'dist');
const PWA = join(raiz, '..', 'mobile', 'dist');

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.ttf': 'font/ttf',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8',
};

/** Resuelve un archivo dentro de `base` sin permitir salir de la carpeta (../). */
function archivo(base, relativo) {
  const p = normalize(join(base, decodeURIComponent(relativo)));
  if (!p.startsWith(base)) return null;
  return existsSync(p) && statSync(p).isFile() ? p : null;
}

function enviar(res, ruta, path, estado = 200) {
  res.writeHead(estado, { 'Content-Type': TIPOS[extname(path)] || 'application/octet-stream', ...cabecerasPara(ruta) });
  createReadStream(path).pipe(res);
}

createServer((req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;

  if (ruta.startsWith('/api/') || ruta.startsWith('/uploads/')) {
    const prox = request({ host: API.hostname, port: API.port, path: req.url, method: req.method,
      headers: { ...req.headers, host: API.host, 'x-forwarded-proto': 'https' } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    prox.on('error', () => { res.writeHead(502); res.end('API no disponible'); });
    req.pipe(prox);
    return;
  }

  if (ruta === '/app') { res.writeHead(301, { Location: '/app/' }); return res.end(); }
  if (ruta.startsWith('/app/')) {
    const f = archivo(PWA, ruta.slice(5) || 'index.html');
    if (f) return enviar(res, ruta, f);
    const index = archivo(PWA, 'index.html');
    if (index && !extname(ruta)) return enviar(res, ruta, index); // rutas de la app (SPA)
    res.writeHead(404); return res.end('No encontrado');
  }

  const f = ruta !== '/' && archivo(SITIO, ruta.slice(1));
  if (f) return enviar(res, ruta, f);
  const index = archivo(SITIO, 'index.html');
  if (index && !extname(ruta)) return enviar(res, ruta, index); // rutas del sitio (SPA): /, /admin/...
  res.writeHead(404); res.end('No encontrado');
}).listen(PUERTO, () => console.log(`Sitio de prueba en http://localhost:${PUERTO}  (API: ${API.origin})`));
