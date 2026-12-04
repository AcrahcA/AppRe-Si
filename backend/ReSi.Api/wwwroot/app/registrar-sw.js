/*
 * Registro del service worker de la PWA y captura del aviso de instalación (Android / Chrome / Edge).
 * Lo cargan la app (/app) y también la página de inicio (/), así el botón "Descargar" de la página
 * instala la app de verdad. Sólo en HTTPS (o localhost): un service worker nunca se registra en http.
 */
(function () {
  'use strict';
  var CLAVE = 'resi_instalada';
  function marcarInstalada() {
    try { localStorage.setItem(CLAVE, '1'); } catch (e) { /* sin almacenamiento */ }
  }

  // El navegador avisa que la app se puede instalar: guardamos el aviso para usarlo con nuestro botón
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.__resiInstalar = e;
    // si el navegador la ofrece, es que (ya) no está instalada
    try { localStorage.removeItem(CLAVE); } catch (err) { /* nada */ }
    window.dispatchEvent(new Event('resi-instalable'));
  });
  window.addEventListener('appinstalled', function () {
    window.__resiInstalar = null;
    marcarInstalada();
    window.dispatchEvent(new Event('resi-instalada'));
  });
  // abierta como app (desde el ícono): queda anotado para que la página muestre "Abrir ReSí!"
  var comoApp = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (comoApp) {
    marcarInstalada();
    // si se agregó a la pantalla desde la página de inicio (iPhone), el ícono abre directo la app
    if (location.pathname === '/') location.replace('/app/?origen=pwa');
  }

  var seguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!('serviceWorker' in navigator) || !seguro) return;
  window.addEventListener('load', function () {
    // alcance "/" (el sitio entero) para que la instalación funcione también desde la página de inicio.
    // El service worker sólo guarda archivos de /app; el resto del sitio pasa directo a la red.
    // Requiere la cabecera "Service-Worker-Allowed: /" en /app/sw.js (render.yaml); si falta, queda en /app/.
    navigator.serviceWorker.register('/app/sw.js', { scope: '/' })
      .then(function () {
        // quitar el registro viejo (alcance /app/) de versiones anteriores
        return navigator.serviceWorker.getRegistrations().then(function (regs) {
          regs.forEach(function (r) {
            if (new URL(r.scope).pathname === '/app/') r.unregister();
          });
        });
      })
      .catch(function () {
        return navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' });
      })
      .catch(function () {});
  });
})();
