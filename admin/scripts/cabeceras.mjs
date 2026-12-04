/**
 * Cabeceras de seguridad del sitio (inicio + panel admin + PWA en /app).
 * Las usa el servidor de prueba local (scripts/servir.mjs) y son las MISMAS que hay que configurar
 * en la API (backend/ReSi.Api/Services/SitioWeb.cs), que es la que sirve el sitio. Si cambiás algo acá, cambialo allá también.
 */
export const API_ORIGEN = new URL(process.env.API_URL || 'https://appre-si.onrender.com').origin;

/** CSP del inicio y del panel: sólo scripts propios, sin servicios de terceros. */
export const CSP_SITIO = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

export const CABECERAS_COMUNES = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // La PWA usa la cámara (escanear); nada más. (Web NFC no se controla por Permissions-Policy)
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
};

export function cabecerasPara(ruta) {
  const h = { ...CABECERAS_COMUNES };
  if (ruta.startsWith('/app')) {
    // La CSP completa de la PWA va en su index.html (generada por mobile/scripts/post-export-web.mjs).
    // Acá sólo se impide que otro sitio la meta en un iframe ('self' deja al visor 3D, que es de la misma app).
    h['X-Frame-Options'] = 'SAMEORIGIN';
    h['Content-Security-Policy'] = "frame-ancestors 'self'";
  } else {
    h['X-Frame-Options'] = 'DENY';
    h['Content-Security-Policy'] = CSP_SITIO;
  }
  // el service worker vive en /app pero cubre todo el sitio (para poder instalar desde la página de inicio)
  if (ruta === '/app/sw.js') h['Service-Worker-Allowed'] = '/';
  if (ruta === '/app/sw.js' || ruta.endsWith('.html') || ruta === '/' || !ruta.includes('.')) h['Cache-Control'] = 'no-cache';
  else if (/^\/(assets|app\/_expo\/static)\//.test(ruta)) h['Cache-Control'] = 'public, max-age=31536000, immutable';
  if (ruta.startsWith('/admin')) h['X-Robots-Tag'] = 'noindex, nofollow';
  return h;
}
