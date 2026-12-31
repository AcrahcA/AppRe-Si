/**
 * Saca la imagen fija de cada avatar (assets/avatares/<modelo>.webp) de la misma escena 3D que usa la app.
 * Correrlo si cambian los modelos o la escena (después de `npm run escena`).
 *
 * Requiere Playwright y Chrome, que no son dependencias de la app: instalá Playwright en una carpeta aparte y corré
 *   node herramientas/fotos_avatares.mjs <carpeta-donde-instalaste-playwright>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(join(resolve(process.argv[2] ?? '.'), 'x.js'))('playwright');
const ARCHIVOS = { tomate: 'tomatera.glb', mariposa: 'mariposa.glb', hornero: null };
const LADO = 128; // con densidad 2 quedan de 256 px: alcanza para los 84 dp en que se muestran

const navegador = await chromium.launch({ channel: 'chrome' });
try {
  for (const [modelo, archivo] of Object.entries(ARCHIVOS)) {
    const pagina = await navegador.newPage({ viewport: { width: LADO, height: LADO }, deviceScaleFactor: 2 });
    await pagina.goto(pathToFileURL(join(raiz, 'assets', 'escena3d', 'visor.html')).href);
    const gltf = archivo && readFileSync(join(raiz, 'assets', 'models', archivo)).toString('base64');
    // etapa 4 (escala 1) y marco circular, como AvatarArt; `reducido` la deja quieta y de frente
    await pagina.evaluate((resi) => window.resiRecibir({ type: 'config', resi }),
      { modelo, gltf, escala: 1, margen: 1.1, controles: false, circulo: true, reducido: true, activa: true });
    const cargo = () => pagina.evaluate(() => document.getElementById('status').style.display === 'none');
    for (let i = 0; !(await cargo()); i++) {
      if (i > 100) throw new Error(`${modelo}: la escena no cargó`);
      await pagina.waitForTimeout(200);
    }
    await pagina.waitForTimeout(800);
    const png = (await pagina.screenshot({ omitBackground: true })).toString('base64');
    const webp = await pagina.evaluate(async (datos) => {
      const img = new Image();
      img.src = `data:image/png;base64,${datos}`;
      await img.decode();
      const lienzo = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      lienzo.getContext('2d').drawImage(img, 0, 0);
      return lienzo.toDataURL('image/webp', 0.9).split(',')[1];
    }, png);
    const salida = join(raiz, 'assets', 'avatares', `${modelo}.webp`);
    writeFileSync(salida, Buffer.from(webp, 'base64'));
    console.log(`${modelo}: ${Math.round(readFileSync(salida).length / 1024)} KB`);
    await pagina.close();
  }
} finally {
  await navegador.close();
}
