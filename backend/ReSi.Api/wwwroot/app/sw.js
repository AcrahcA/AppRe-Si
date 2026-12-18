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
var VERSION = "352a6840faca";
var PRECACHE = ["/app/escena3d/arranque.js","/app/escena3d/escena.js","/app/escena3d/estilo.css","/app/escena3d/index.html","/app/escena3d/vendor/GLTFLoader.js","/app/escena3d/vendor/three.min.js","/app/iconos/apple-touch-icon.png","/app/iconos/favicon-32.png","/app/iconos/icono-192.png","/app/iconos/icono-512.png","/app/iconos/icono-maskable-512.png","/app/iconos/logo.svg","/app/index.html","/app/manifest.webmanifest","/app/registrar-sw.js","/app/zxing/zxing_reader.wasm","/app/_expo/static/js/web/ajustes-8311bfb8e6ed82656ca6984dbd7df55b.js","/app/_expo/static/js/web/avatares-aacc7ea0cc8b2e2691231b6cfa8b80e0.js","/app/_expo/static/js/web/bienvenida-6f1546aeba8595f9059a819a0d09ffe4.js","/app/_expo/static/js/web/entry-55994f152e318e52caad95f94822ecec.js","/app/_expo/static/js/web/escanear-fc41b9f6adfae7fb55439c83fac3c330.js","/app/_expo/static/js/web/grupos-91edae17e603c13ed0593993cd488374.js","/app/_expo/static/js/web/historial-c79695969c9b1ca1d45dae57fab5dbd0.js","/app/_expo/static/js/web/index-49dcde8c7bdbf5ee62b30d83a8aea4f9.js","/app/_expo/static/js/web/index-680cc656c4138a0e62671435ad6d5033.js","/app/_expo/static/js/web/index-732eaec6b269f54416bad8fc1f30c048.js","/app/_expo/static/js/web/index-85d76c64cac48c3383f206f73d148099.js","/app/_expo/static/js/web/index-cbcb55a9b872fa7befa460fbf3104d91.js","/app/_expo/static/js/web/index-fd90eeac2b4625ce9dd31be62fffbbe1.js","/app/_expo/static/js/web/lobos-en-la-costa-ad4308084f5597cc05fe3f3e7a89c9a6.js","/app/_expo/static/js/web/login-54313b1af524924b12555533737dd2c0.js","/app/_expo/static/js/web/palabra-secreta-d69943975d35988953c2428f0b063ec4.js","/app/_expo/static/js/web/perfil-d4ea200b0919cd54001fafd7e2642e87.js","/app/_expo/static/js/web/registro-f3519b8fc0ee6fd4e1852f50e6a64aef.js","/app/_expo/static/js/web/[id]-8f4a082aecc14967bb818b5420c72325.js","/app/_expo/static/js/web/_layout-52a4418d944ca518908333e0630b9045.js","/app/_expo/static/js/web/_layout-91e49a2d106e7d90b1572e4029c64921.js","/app/_expo/static/js/web/__common-b2e3fcea5937a1f6a2c55e14b4f15f17.js","/app/_expo/static/js/web/__expo-metro-runtime-a75cbb0a3bb0b930e7b6db73a09a7b53.js"];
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
