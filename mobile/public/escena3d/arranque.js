/*
 * Arranque del visor 3D en la web: espera la configuración que manda la app (sólo de la ventana que lo contiene)
 * y recién ahí carga la escena (escena.js, generada desde src/components/escena3d/codigoEscena.ts).
 */
(function () {
  'use strict';
  var iniciado = false;
  window.addEventListener('message', function (ev) {
    if (iniciado || ev.source !== window.parent) return;
    var datos;
    try { datos = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data; } catch (_) { return; }
    if (!datos || datos.type !== 'config' || typeof datos.resi !== 'object') return;
    iniciado = true;
    window.RESI = datos.resi;
    var s = document.createElement('script');
    s.src = 'escena.js';
    document.body.appendChild(s);
  });
  // avisa que está listo para recibir la configuración
  window.parent.postMessage(JSON.stringify({ type: 'listo' }), '*');
})();
