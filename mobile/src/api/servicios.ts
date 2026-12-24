/**
 * Capa de servicios: una función tipada por endpoint de la API.
 * Las pantallas importan desde acá (nunca arman URLs a mano).
 */
import { api, subirArchivo } from './client';
import { invalidar, type ClaveCache } from '../lib/cache';
import type {
  AuthResponse,
  Avatar,
  AvatarColeccion,
  Dashboard,
  Entrega,
  Previa,
  EscuelaPublica,
  Estudiante,
  EstadoRecreo,
  GrupoDetalle,
  GrupoResumen,
  MetodoValidacion,
  Mensaje,
  RolGrupo,
} from './types';

export interface Coleccion { xpBanco: number; coleccion: AvatarColeccion[]; bloqueados: Avatar[] }
export interface ResultadoInversion {
  resultado: { xpUsada: number; nivelAnterior: number; nivelNuevo: number; subioNivel: boolean; cambioEtapa: boolean };
  avatar: AvatarColeccion;
  xpBanco: number;
}
export interface ResultadoCanje { entrega: Entrega; xpBanco: number; rachaActual: number; totalReciclajes: number }

/**
 * Tras una acción real (haya salido bien o no: un canje vencido o un escaneo rechazado también quedan en el historial)
 * marca como vencidas las listas que cambia, para que se vuelvan a pedir la próxima vez que se muestren.
 */
function tras<T>(pedido: Promise<T>, ...claves: ClaveCache[]): Promise<T> {
  return pedido.finally(() => invalidar(...claves));
}

export const authApi = {
  login: (username: string, password: string) =>
    api<AuthResponse>('/auth/login', { method: 'POST', body: { username, password } }),
  registro: (datos: Record<string, unknown>) => api<AuthResponse>('/auth/register', { method: 'POST', body: datos }),
};

export const publicoApi = {
  escuelas: () => api<EscuelaPublica[]>('/public/escuelas'),
  avatares: () => api<Avatar[]>('/public/avatares'),
};

export const yoApi = {
  perfil: () => api<Estudiante>('/me'),
  dashboard: () => api<Dashboard>('/me/dashboard'),
  pushToken: (token: string) => api('/me/push-token', { method: 'PUT', body: { token } }),
  tema: (tema: string) => api('/me/tema', { method: 'PUT', body: { tema } }),
};

export const recreosApi = {
  estado: () => api<EstadoRecreo>('/recreos/estado'),
};

export const entregasApi = {
  historial: () => api<Entrega[]>('/entregas'),
  crear: (uriFoto: string) => tras(subirArchivo<Entrega>('/entregas', 'foto', uriFoto), 'historial', 'dashboard'),
  /** Mira un cuadro de la cámara sin crear ninguna entrega (la API de producción vieja responde 404). */
  previsualizar: (uriFoto: string) => subirArchivo<Previa>('/entregas/previsualizar', 'foto', uriFoto),
  canjear: (id: number | string, metodo: MetodoValidacion, codigo: string) =>
    tras(api<ResultadoCanje>(`/entregas/${id}/canje`, { method: 'POST', body: { metodo, codigo } }), 'dashboard', 'historial', 'coleccion'),
};

export const avataresApi = {
  coleccion: () => api<Coleccion>('/avatares'),
  invertir: (id: number, xp: number) =>
    tras(api<ResultadoInversion>(`/avatares/${id}/invertir`, { method: 'POST', body: { xp } }), 'coleccion', 'dashboard'),
  activar: (id: number) => tras(api(`/avatares/${id}/activar`, { method: 'POST' }), 'coleccion', 'dashboard'),
  desbloquear: (avatarId: number) =>
    tras(api(`/avatares/desbloquear/${avatarId}`, { method: 'POST' }), 'coleccion', 'dashboard'),
};

export const gruposApi = {
  mios: () => api<GrupoResumen[]>('/grupos'),
  crear: (datos: { nombre: string; descripcion: string; imagen: string }) =>
    tras(api<GrupoDetalle>('/grupos', { method: 'POST', body: datos }), 'grupos'),
  detalle: (id: number | string) => api<GrupoDetalle>(`/grupos/${id}`),
  editar: (id: number | string, datos: { nombre?: string; descripcion?: string; imagen?: string }) =>
    tras(api<GrupoDetalle>(`/grupos/${id}`, { method: 'PUT', body: datos }), 'grupos'),
  subirImagen: (id: number | string, uri: string) =>
    tras(subirArchivo<GrupoDetalle>(`/grupos/${id}/imagen`, 'imagen', uri), 'grupos'),
  permisos: (id: number | string, miembrosPuedenEditar: boolean) =>
    tras(api(`/grupos/${id}/permisos`, { method: 'PUT', body: { miembrosPuedenEditar } }), 'grupos'),
  agregar: (id: number | string, username: string) =>
    tras(api<GrupoDetalle>(`/grupos/${id}/miembros`, { method: 'POST', body: { username } }), 'grupos'),
  quitar: (id: number | string, estudianteId: number) =>
    tras(api(`/grupos/${id}/miembros/${estudianteId}`, { method: 'DELETE' }), 'grupos'),
  cambiarRol: (id: number | string, estudianteId: number, rol: RolGrupo) =>
    tras(api(`/grupos/${id}/miembros/${estudianteId}/rol`, { method: 'PUT', body: { rol } }), 'grupos'),
  mensajes: (id: number | string, despuesDe?: number | null) =>
    api<Mensaje[]>(`/grupos/${id}/mensajes${despuesDe ? `?despuesDe=${despuesDe}` : ''}`),
  // La lista de grupos muestra el último mensaje
  enviar: (id: number | string, texto: string) =>
    tras(api<Mensaje>(`/grupos/${id}/mensajes`, { method: 'POST', body: { texto } }), 'grupos'),
};
