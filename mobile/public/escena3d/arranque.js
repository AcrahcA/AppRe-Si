/*
 * Arranque del visor 3D: habla con la app e inicia la escena (escena.js).
 *  - Celular: la app llama a window.resiRecibir(mensaje) y escucha a window.ReactNativeWebView.
 *  - Web: mensajes con la ventana que contiene el iframe (y sólo con ella).
 * Mensajes de la app: { type: 'config', resi: configuración + modelo } inicia la escena.
 *                       { type: 'ajustar', resi: configuración } la cambia sin volver a crearla.
 */
(function () {
  'use strict';
  var escena = null;

  function recibir(datos) {
    if (!datos || typeof datos.resi !== 'object') return;
    if (datos.type === 'config' && !escena) escena = window.ResiEscena(datos.resi) || {};
    else if (datos.type === 'ajustar' && escena && escena.ajustar) escena.ajustar(datos.resi);
  }

  window.resiRecibir = recibir;
  window.addEventListener('message', function (ev) {
    if (window.parent === window || ev.source !== window.parent) return;
    try { recibir(typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data); } catch (_) {}
  });

  // avisa que está listo para recibir la configuración
  var listo = JSON.stringify({ type: 'listo' });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(listo);
  else if (window.parent !== window) window.parent.postMessage(listo, '*');
})();
