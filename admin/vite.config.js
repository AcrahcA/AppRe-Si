import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { CSP_SITIO } from './scripts/cabeceras.mjs';

// En desarrollo, /api y /uploads se reenvían a la API local (igual que en producción hace el hosting),
// así el panel usa la cookie de sesión del mismo sitio.
const API = process.env.API_URL || 'http://localhost:5080';

/** En el build agrega la CSP también como <meta> (por si el hosting no manda las cabeceras). */
const cspEnHtml = {
  name: 'resi-csp',
  apply: 'build',
  transformIndexHtml(html) {
    // frame-ancestors y upgrade-insecure-requests no se pueden usar en <meta>: van sólo como cabecera
    const csp = CSP_SITIO.split('; ').filter((d) => !/^(frame-ancestors|upgrade-insecure-requests)/.test(d)).join('; ');
    return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
  },
};

export default defineConfig({
  plugins: [react(), cspEnHtml],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/uploads': { target: API, changeOrigin: true },
    },
  },
  build: { sourcemap: false, assetsInlineLimit: 0 },
});
