/*
 * Service worker de la PWA de ReSí!
 *
 * Qué guarda: SÓLO los archivos estáticos de la app (/app/...): HTML, JavaScript, fuentes, íconos, modelos 3D.
 * Qué NO guarda nunca: pedidos a la API (otro dominio), datos del alumno, fotos ni tokens.
 *   → no hay información personal en la caché del celular.
 * Estrategias:
 *   - Navegación (abrir una pantalla): primero la red; si tarda más de 3 s o no hay conexión, la versión guardada.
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
    // Primero la red, pero si tarda más de 3 s (el servidor gratis de Render "dormido" tarda hasta 1 minuto
    // en despertar) o no hay conexión, se abre al instante la última versión guardada de la app.
    var red = fetch(req);
    e.respondWith(new Promise(function (ok) {
      var listo = false;
      function guardada() {
        if (listo) return;
        caches.match(BASE + 'index.html').then(function (r) {
          if (listo) return;
          if (r) { listo = true; ok(r); }
        });
      }
      var t = setTimeout(guardada, 3000);
      red.then(function (r) {
        clearTimeout(t);
        if (!listo) { listo = true; ok(r); }
      }).catch(function () {
        clearTimeout(t);
        caches.match(BASE + 'index.html').then(function (r) {
          if (listo) return;
          listo = true;
          ok(r || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
        });
      });
    }));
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
