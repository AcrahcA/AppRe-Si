/*
 * Registro del service worker de la PWA y captura del aviso de instalación (Android / Chrome).
 * Sólo en HTTPS (o en localhost para desarrollo): un service worker nunca se registra en http.
 */
(function () {
  'use strict';
  // Chrome ofrece instalar la app: se guarda el evento para mostrar nuestro propio botón "Instalar"
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.__resiInstalar = e;
    window.dispatchEvent(new Event('resi-instalable'));
  });
  window.addEventListener('appinstalled', function () {
    window.__resiInstalar = null;
    window.dispatchEvent(new Event('resi-instalada'));
  });

  var seguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!('serviceWorker' in navigator) || !seguro) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(function () {});
  });
})();
