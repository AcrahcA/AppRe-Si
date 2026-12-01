// Cliente de la API REST. La URL se toma de VITE_API_URL (archivo .env)
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5080').replace(/\/$/, '');

const TOKEN_KEY = 'resi_admin_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    setToken(null);
    window.location.href = '/login';
    throw new Error('Sesión expirada');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = data?.mensaje || (data?.errors && Object.values(data.errors).flat().join(' ')) || data?.title || `Error ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export const fotoUrl = (path) => (path ? `${API_URL}${path}` : null);

export const TURNOS = { Manana: 'Mañana', Tarde: 'Tarde' };
export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const ESTADOS = { EnAnalisis: 'En análisis', Pendiente: 'Pendiente', Canjeado: 'Canjeado', Rechazado: 'Rechazado' };
