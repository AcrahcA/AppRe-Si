/**
 * Copia el sitio completo ya compilado (admin/dist: inicio + panel + app en /app) a la carpeta wwwroot de la API.
 * La API lo sirve en su misma dirección (https://appre-si.onrender.com), así en Render sólo hay que
 * redesplegar la API. Uso:  npm run publicar   (exporta la app, compila el sitio y lo copia)
 */
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const sitio = join(raiz, 'dist');
const destino = join(raiz, '..', 'backend', 'ReSi.Api', 'wwwroot');

if (!existsSync(join(sitio, 'index.html')) || !existsSync(join(sitio, 'app', 'sw.js'))) {
  console.error('✗ Falta el sitio compilado. Corré "npm run publicar" (o build:sitio) primero.');
  process.exit(1);
}
rmSync(destino, { recursive: true, force: true });
cpSync(sitio, destino, { recursive: true, filter: (f) => !f.endsWith('.map') });
console.log('✓ Sitio copiado a backend/ReSi.Api/wwwroot. Subí los cambios (git) y redesplegá la API en Render.');
