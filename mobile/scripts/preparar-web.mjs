/**
 * Prepara los archivos que la versión web / PWA necesita y que se generan a partir del código:
 *  - public/escena3d/escena.js  ← la escena 3D (mismo código que usa el celular, de codigoEscena.ts)
 *  - public/zxing/zxing_reader.wasm ← lector de QR (ZXing) para la web, sin CDN externo
 *  - public/escena3d/vendor/    ← Three.js r128 y su GLTFLoader, servidos desde el propio sitio
 *                                  (sin CDN externo: más rápido, funciona offline y cumple la CSP).
 * Se ejecuta solo antes de `npm run web` y `npm run export:web`.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'public', 'escena3d');
mkdirSync(join(destino, 'vendor'), { recursive: true });

const fuente = readFileSync(join(raiz, 'src', 'components', 'escena3d', 'codigoEscena.ts'), 'utf8');
const m = fuente.match(/String\.raw`([\s\S]*)`;?\s*$/);
if (!m) throw new Error('No se encontró ESCENA_JS en codigoEscena.ts');
writeFileSync(join(destino, 'escena.js'), `/* Generado por scripts/preparar-web.mjs: no editar. */\n${m[1]}`);

const three = join(raiz, 'node_modules', 'three');
copyFileSync(join(three, 'build', 'three.min.js'), join(destino, 'vendor', 'three.min.js'));
copyFileSync(join(three, 'examples', 'js', 'loaders', 'GLTFLoader.js'), join(destino, 'vendor', 'GLTFLoader.js'));
console.log('✓ Escena 3D web lista en public/escena3d/');

// Lector de QR para navegadores sin BarcodeDetector nativo (iPhone, escritorio): ZXing en WebAssembly
mkdirSync(join(raiz, 'public', 'zxing'), { recursive: true });
copyFileSync(
  join(raiz, 'node_modules', 'zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm'),
  join(raiz, 'public', 'zxing', 'zxing_reader.wasm'),
);
console.log('✓ Lector de QR web listo en public/zxing/');
