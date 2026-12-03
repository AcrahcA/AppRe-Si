/*
 * Service worker de la PWA de ReSí!
 *
 * Qué guarda: SÓLO los archivos estáticos de la app (/app/...): HTML, JavaScript, fuentes, íconos, modelos 3D.
 * Qué NO guarda nunca: pedidos a la API (otro dominio), datos del alumno, fotos ni tokens.
 *   → no hay información personal en la caché del celular.
 * Estrategias:
 *   - Navegación (abrir una pantalla): primero la red; sin conexión, la última versión guardada de la app.
 *   - Archivos estáticos (llevan un hash en el nombre): primero la caché, si no la red.
 * VERSION y PRECACHE los completa scripts/post-export-web.mjs al compilar.
 */
'use strict';
var VERSION = '__VERSION__';
var PRECACHE = __PRECACHE__;
var CACHE = 'resi-app-' + VERSION;
var BASE = '/app/';

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(PRECACHE); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (claves) {
        return Promise.all(claves.map(function (k) {
          if (k.indexOf('resi-app-') === 0 && k !== CACHE) return caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // otros dominios (la API, imágenes subidas) y rutas fuera de la app: no se tocan
  if (url.origin !== self.location.origin || url.pathname.indexOf(BASE) !== 0) return;
  if (url.pathname === BASE + 'sw.js') return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(function () {
        return caches.match(BASE + 'index.html').then(function (r) {
          return r || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (guardado) {
      if (guardado) return guardado;
      return fetch(req).then(function (res) {
        if (res.ok && res.type === 'basic') {
          var copia = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copia); });
        }
        return res;
      });
    })
  );
});
