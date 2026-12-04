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
var VERSION = "fbbc5a959cbd";
var PRECACHE = ["/app/_expo/static/js/web/[id]-72d4c5fef2a7913e775b8a86045165e7.js","/app/_expo/static/js/web/__common-0fdd18751a2ce7d94526e719dd1d6ebd.js","/app/_expo/static/js/web/__expo-metro-runtime-bb21d83bfcba176144b133f9db5631d8.js","/app/_expo/static/js/web/_layout-3cdfa48bbccdcbab7a1a6dfad500d90e.js","/app/_expo/static/js/web/_layout-f58d604f865d91e2b2b3ab0af98e6ff0.js","/app/_expo/static/js/web/ajustes-bdaef398aeae9f81ea9c4ec1ffa7a9b2.js","/app/_expo/static/js/web/avatares-ef46776f2270afd76a509459f898a570.js","/app/_expo/static/js/web/bienvenida-81bcce91de27eb1d08bc2fb296a052f9.js","/app/_expo/static/js/web/entry-e0017675d63febd180603df73344f0c6.js","/app/_expo/static/js/web/escanear-74f9334055356d4188a5901ad1e89c85.js","/app/_expo/static/js/web/grupos-66e07f0b5e6026b49902cef54f0cde98.js","/app/_expo/static/js/web/historial-00525f44f0a3fd73a67d56361b5ea39d.js","/app/_expo/static/js/web/index-0a09176c00412d0493357ef997fbaad3.js","/app/_expo/static/js/web/index-0a13f6647e033be03447025ce6842aa8.js","/app/_expo/static/js/web/index-397539abbe9ec9633111c616ac8c0b22.js","/app/_expo/static/js/web/index-b8a2565b28608ef6b98487b72cbc9982.js","/app/_expo/static/js/web/index-d48664ede05efce753a93a84ea093559.js","/app/_expo/static/js/web/login-227035116f2b56793737410270731419.js","/app/_expo/static/js/web/perfil-48433026845723ad5d94168b4df195ce.js","/app/_expo/static/js/web/registro-c09e7773125121ed182fbf20b8f43e31.js","/app/escena3d/arranque.js","/app/escena3d/escena.js","/app/escena3d/estilo.css","/app/escena3d/index.html","/app/escena3d/vendor/GLTFLoader.js","/app/escena3d/vendor/three.min.js","/app/iconos/apple-touch-icon.png","/app/iconos/favicon-32.png","/app/iconos/icono-192.png","/app/iconos/icono-512.png","/app/iconos/icono-maskable-512.png","/app/iconos/logo.svg","/app/index.html","/app/manifest.webmanifest","/app/registrar-sw.js","/app/zxing/zxing_reader.wasm"];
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
