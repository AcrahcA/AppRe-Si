/* Aplica el tema elegido (claro / oscuro) antes de pintar la página, para que no "parpadee".
   Es un archivo aparte (no un script en línea) para poder usar una CSP estricta. */
(function () {
  try {
    var t = localStorage.getItem('resi_tema');
    if (t === 'claro' || t === 'oscuro') document.documentElement.setAttribute('data-tema', t);
  } catch (e) {
    /* modo privado o almacenamiento bloqueado: se usa el tema del sistema */
  }
})();
