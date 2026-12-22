/**
 * Capa de servicios: una función tipada por endpoint de la API.
 * Las pantallas importan desde acá (nunca arman URLs a mano).
 */
import { api, subirArchivo } from './client';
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
  crear: (uriFoto: string) => subirArchivo<Entrega>('/entregas', 'foto', uriFoto),
  /** Mira un cuadro de la cámara sin crear ninguna entrega (la API de producción vieja responde 404). */
  previsualizar: (uriFoto: string) => subirArchivo<Previa>('/entregas/previsualizar', 'foto', uriFoto),
  canjear: (id: number | string, metodo: MetodoValidacion, codigo: string) =>
    api<ResultadoCanje>(`/entregas/${id}/canje`, { method: 'POST', body: { metodo, codigo } }),
};

export const avataresApi = {
  coleccion: () => api<Coleccion>('/avatares'),
  invertir: (id: number, xp: number) => api<ResultadoInversion>(`/avatares/${id}/invertir`, { method: 'POST', body: { xp } }),
  activar: (id: number) => api(`/avatares/${id}/activar`, { method: 'POST' }),
  desbloquear: (avatarId: number) => api(`/avatares/desbloquear/${avatarId}`, { method: 'POST' }),
};

export const gruposApi = {
  mios: () => api<GrupoResumen[]>('/grupos'),
  crear: (datos: { nombre: string; descripcion: string; imagen: string }) =>
    api<GrupoDetalle>('/grupos', { method: 'POST', body: datos }),
  detalle: (id: number | string) => api<GrupoDetalle>(`/grupos/${id}`),
  editar: (id: number | string, datos: { nombre?: string; descripcion?: string; imagen?: string }) =>
    api<GrupoDetalle>(`/grupos/${id}`, { method: 'PUT', body: datos }),
  subirImagen: (id: number | string, uri: string) => subirArchivo<GrupoDetalle>(`/grupos/${id}/imagen`, 'imagen', uri),
  permisos: (id: number | string, miembrosPuedenEditar: boolean) =>
    api(`/grupos/${id}/permisos`, { method: 'PUT', body: { miembrosPuedenEditar } }),
  agregar: (id: number | string, username: string) =>
    api<GrupoDetalle>(`/grupos/${id}/miembros`, { method: 'POST', body: { username } }),
  quitar: (id: number | string, estudianteId: number) => api(`/grupos/${id}/miembros/${estudianteId}`, { method: 'DELETE' }),
  cambiarRol: (id: number | string, estudianteId: number, rol: RolGrupo) =>
    api(`/grupos/${id}/miembros/${estudianteId}/rol`, { method: 'PUT', body: { rol } }),
  mensajes: (id: number | string, despuesDe?: number | null) =>
    api<Mensaje[]>(`/grupos/${id}/mensajes${despuesDe ? `?despuesDe=${despuesDe}` : ''}`),
  enviar: (id: number | string, texto: string) => api<Mensaje>(`/grupos/${id}/mensajes`, { method: 'POST', body: { texto } }),
};
