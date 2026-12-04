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

/* El sitio oficial es https://appre-si.onrender.com (ahí está la API, el panel y la app).
   Si alguien entra por otra dirección de Render (por ejemplo el sitio viejo appre-si-web),
   lo llevamos al oficial: si no, el inicio de sesión del panel no funciona. */
(function () {
  var oficial = 'appre-si.onrender.com';
  var h = location.hostname;
  if (h !== oficial && /\.onrender\.com$/.test(h)) {
    location.replace('https://' + oficial + location.pathname + location.search + location.hash);
  }
})();
