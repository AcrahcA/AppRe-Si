/**
 * Prepara la escena 3D (src/components/escena3d/escena.js) para las dos plataformas, sin CDN externo:
 *  - Web:     public/escena3d/escena.js y vendor/ (Three.js r128 y GLTFLoader). No se suben al repo.
 *  - Celular: assets/escena3d/visor.html, la misma página con todo incrustado, que viaja dentro de la app y
 *             funciona sin conexión. SÍ se sube al repo: Expo Go y el APK la necesitan sin pasos previos.
 * Correr `npm run escena` después de editar la escena o public/escena3d/. También corre solo antes de la web.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(raiz, 'public', 'escena3d');
const celular = join(raiz, 'assets', 'escena3d');
const three = join(raiz, 'node_modules', 'three');
mkdirSync(join(web, 'vendor'), { recursive: true });
mkdirSync(celular, { recursive: true });

copyFileSync(join(raiz, 'src', 'components', 'escena3d', 'escena.js'), join(web, 'escena.js'));
copyFileSync(join(three, 'build', 'three.min.js'), join(web, 'vendor', 'three.min.js'));
copyFileSync(join(three, 'examples', 'js', 'loaders', 'GLTFLoader.js'), join(web, 'vendor', 'GLTFLoader.js'));

const leer = (archivo) => readFileSync(join(web, archivo), 'utf8').replace(/\r\n/g, '\n');
/** Reemplaza exactamente una vez, con función para que los "$" del código no se interpreten. */
const cambiar = (texto, patron, por) => {
  if (!patron.test(texto)) throw new Error(`public/escena3d/index.html cambió: no se encontró ${patron}`);
  return texto.replace(patron, por);
};
let html = leer('index.html');
// Todo va incrustado y nada sale a internet
html = cambiar(html, /script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'/, () => "script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src");
html = cambiar(html, /<link rel="stylesheet" href="([^"]+)" \/>/, (_, f) => `<style>\n${leer(f)}</style>`);
html = cambiar(html, /<script src="([^"]+)"><\/script>/, (t) => t).replace(/<script src="([^"]+)"><\/script>/g, (_, f) => {
  const js = leer(f);
  if (/<\/script/i.test(js)) throw new Error(`${f} contiene "</script": rompería la página`);
  return `<script>\n${js}\n</script>`;
});
writeFileSync(join(celular, 'visor.html'), html);
console.log('✓ Escena 3D lista en public/escena3d/ (web) y assets/escena3d/visor.html (celular)');
