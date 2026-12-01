import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Cliente HTTP base de la API REST de Re Sí. La URL viene de EXPO_PUBLIC_API_URL (mobile/.env).
 * Las pantallas no lo usan directo: usan las funciones de ./servicios.ts.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:5080').replace(/\/$/, '');

const TIEMPO_MAXIMO_MS = 20000;

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const setApiToken = (t: string | null) => {
  token = t;
};
export const setOnUnauthorized = (fn: () => void) => {
  onUnauthorized = fn;
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) {
    super(message);
  }
}

const SIN_CONEXION = 'No se pudo conectar con el servidor. Revisá tu conexión.';

/** Convierte una respuesta (status + texto) en datos o en ApiError con un mensaje legible. */
function interpretar<T>(status: number, texto: string): T {
  let data: any = null;
  try {
    data = texto ? JSON.parse(texto) : null;
  } catch {
    data = texto;
  }
  if (status === 401 && token) onUnauthorized?.();
  if (status < 200 || status >= 300) {
    const msg =
      data?.mensaje ??
      (data?.errors ? Object.values(data.errors).flat().join('\n') : null) ??
      data?.title ??
      (status >= 500 ? 'El servidor tuvo un problema. Probá de nuevo en un rato.' : `Error ${status}`);
    throw new ApiError(status, msg, data);
  }
  return data as T;
}

function cabeceras(json = true): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (json) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
  try {
    const res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method ?? 'GET',
      headers: cabeceras(),
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: control.signal,
    });
    return interpretar<T>(res.status, await res.text());
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, SIN_CONEXION);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sube una foto como multipart/form-data.
 * En el celular usa el uploader nativo de Expo (más confiable con fotos grandes de la cámara);
 * en web usa fetch + FormData.
 */
export async function subirArchivo<T = any>(path: string, campo: string, uri: string, nombre = 'foto.jpg'): Promise<T> {
  const url = `${API_URL}/api${path}`;

  if (Platform.OS === 'web') {
    try {
      const blob = await (await fetch(uri)).blob();
      const form = new FormData();
      form.append(campo, blob, nombre);
      const res = await fetch(url, { method: 'POST', headers: cabeceras(false), body: form });
      return interpretar<T>(res.status, await res.text());
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, SIN_CONEXION);
    }
  }

  const uriNormalizada = uri.startsWith('file://') || uri.startsWith('content://') ? uri : `file://${uri}`;
  let result: FileSystem.FileSystemUploadResult;
  try {
    result = await FileSystem.uploadAsync(url, uriNormalizada, {
      fieldName: campo,
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      mimeType: 'image/jpeg',
      parameters: {},
      headers: cabeceras(false),
    });
  } catch (err: any) {
    const detalle = err?.message ? ` (${err.message})` : '';
    throw new ApiError(0, `${SIN_CONEXION}${detalle}`);
  }
  return interpretar<T>(result.status, result.body);
}

export const urlArchivo = (path?: string | null) => (path ? `${API_URL}${path}` : undefined);
