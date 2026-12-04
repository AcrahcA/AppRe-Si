/**
 * Cliente de la API REST.
 * El panel y la API se sirven desde el mismo sitio (el hosting reenvía /api y /uploads a la API),
 * así la sesión del admin viaja en una cookie HttpOnly + Secure + SameSite=Strict que JavaScript
 * no puede leer (protege contra robo de sesión por XSS). Nada se guarda en localStorage.
 * En desarrollo, Vite hace el mismo reenvío (ver vite.config.js).
 */
const CSRF = { 'X-ReSi-Csrf': '1' }; // la API rechaza cambios con cookie que no traigan esta cabecera

export const RUTA_LOGIN = '/admin/login';
export const SITIO_OFICIAL = 'https://appre-si.onrender.com';
const SIN_API = `No se pudo conectar con el servidor. Entrá desde ${SITIO_OFICIAL}/admin`;

export async function api(path, { method = 'GET', body, redirigir = true } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...CSRF },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && redirigir) {
    olvidarSesion();
    if (window.location.pathname !== RUTA_LOGIN) window.location.assign(RUTA_LOGIN);
    throw new Error('Tu sesión terminó. Volvé a iniciar sesión.');
  }
  const text = await res.text();
  // Si la respuesta no es de la API (por ejemplo, se abrió el panel desde otro sitio que no tiene la API)
  const esJson = (res.headers.get('content-type') || '').includes('json');
  if (res.ok && text && !esJson) throw new Error(SIN_API);
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = data?.mensaje || (data?.errors && Object.values(data.errors).flat().join(' ')) || data?.title
      || (res.status === 429 ? 'Demasiados intentos. Esperá un minuto y probá de nuevo.' : `Error ${res.status}`);
    throw new Error(msg);
  }
  return data;
}

/* ---------- Sesión del admin (la cookie la maneja el navegador; acá sólo sabemos si hay sesión) ---------- */
let sesionActual; // undefined = sin verificar, null = sin sesión, objeto = admin

export async function verificarSesion() {
  if (sesionActual !== undefined) return sesionActual;
  try {
    sesionActual = await api('/auth/admin/sesion', { redirigir: false });
  } catch {
    sesionActual = null;
  }
  return sesionActual;
}

export async function iniciarSesion(username, password) {
  const r = await api('/auth/admin/login', { method: 'POST', body: { username, password }, redirigir: false });
  if (!r) throw new Error(SIN_API);
  sesionActual = r.usuario ?? r.user ?? { username };
  return sesionActual;
}

export async function cerrarSesion() {
  try {
    await api('/auth/admin/logout', { method: 'POST', redirigir: false });
  } finally {
    olvidarSesion();
  }
}

function olvidarSesion() {
  sesionActual = null;
}

/** Las fotos las sirve la API en /uploads/… (mismo sitio gracias al reenvío). */
export const fotoUrl = (path) => (path && path.startsWith('/uploads/') ? path : null);

export const TURNOS = { Manana: 'Mañana', Tarde: 'Tarde' };
export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const ESTADOS = { EnAnalisis: 'En análisis', Pendiente: 'Pendiente', Canjeado: 'Canjeado', Rechazado: 'Rechazado' };
