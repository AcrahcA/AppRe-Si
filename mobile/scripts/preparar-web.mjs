/**
 * Prepara los archivos que la versión web / PWA necesita y que se generan a partir del código:
 *  - public/escena3d/           ← la escena 3D y Three.js (ver preparar-escena.mjs)
 *  - public/zxing/zxing_reader.wasm ← lector de QR (ZXing) para la web, sin CDN externo
 * Se ejecuta solo antes de `npm run web` y `npm run export:web`.
 */
import './preparar-escena.mjs';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
// Lector de QR para navegadores sin BarcodeDetector nativo (iPhone, escritorio): ZXing en WebAssembly
mkdirSync(join(raiz, 'public', 'zxing'), { recursive: true });
copyFileSync(
  join(raiz, 'node_modules', 'zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm'),
  join(raiz, 'public', 'zxing', 'zxing_reader.wasm'),
);
console.log('✓ Lector de QR web listo en public/zxing/');
