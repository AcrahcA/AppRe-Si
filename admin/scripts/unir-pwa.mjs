/**
 * Junta todo en un solo sitio estático (admin/dist):
 *   /        → página de inicio      /admin → panel      /app → la app (PWA, exportada desde mobile/)
 * Antes hay que exportar la PWA:  cd mobile && npm run export:web
 */
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const pwa = join(raiz, '..', 'mobile', 'dist');
const destino = join(raiz, 'dist', 'app');

if (!existsSync(join(pwa, 'index.html')) || !existsSync(join(pwa, 'sw.js'))) {
  console.error('✗ No encuentro la PWA exportada en mobile/dist. Corré primero:  cd mobile && npm run export:web');
  process.exit(1);
}
if (!readFileSync(join(pwa, 'index.html'), 'utf8').includes('Content-Security-Policy')) {
  console.error('✗ mobile/dist/index.html no tiene la CSP: exportá con "npm run export:web" (no con "expo export" a secas).');
  process.exit(1);
}
rmSync(destino, { recursive: true, force: true });
cpSync(pwa, destino, { recursive: true, filter: (f) => !f.endsWith('.map') });
console.log('✓ Sitio completo en admin/dist: inicio (/), panel (/admin) y app (/app)');

