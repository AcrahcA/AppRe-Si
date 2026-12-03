import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Cliente HTTP base de la API REST de Re Sí.
 * La URL viene de EXPO_PUBLIC_API_URL (mobile/.env en desarrollo, eas.json en los builds).
 * Si no está definida se usa el servidor desplegado en Render (NUNCA localhost: en un celular
 * "localhost" es el propio celular).
 * Las pantallas no lo usan directo: usan las funciones de ./servicios.ts.
 */
export const URL_SERVIDOR_POR_DEFECTO = 'https://appre-si.onrender.com';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || URL_SERVIDOR_POR_DEFECTO).replace(/\/$/, '');

/**
 * Render (plan gratuito) "duerme" el servidor tras un rato sin uso y tarda 30–50 s en despertar.
 * Por eso el tiempo máximo es amplio y los errores típicos del arranque se reintentan.
 */
const TIEMPO_MAXIMO_MS = 65000;
const REINTENTOS = 2;
const ESTADOS_REINTENTABLES = [502, 503, 504];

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

const SIN_CONEXION = 'No se pudo conectar con el servidor. Revisá tu conexión a internet.';
const SIN_RESPUESTA = 'El servidor tardó demasiado en responder. Probá de nuevo en unos segundos.';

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
      (status === 429 ? 'Demasiados intentos seguidos. Esperá un momento.' : null) ??
      (status >= 500 ? `El servidor tuvo un problema (error ${status}). Probá de nuevo en un rato.` : `Error ${status}`);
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

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const metodo = opts.method ?? 'GET';
  for (let intento = 0; ; intento++) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
    try {
      const res = await fetch(`${API_URL}/api${path}`, {
        method: metodo,
        headers: cabeceras(),
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: control.signal,
      });
      // 502/503/504 los devuelve Render mientras el servidor arranca: la petición no llegó a la API,
      // así que reintentar es seguro también para POST
      if (ESTADOS_REINTENTABLES.includes(res.status) && intento < REINTENTOS) {
        await esperar(3000 * (intento + 1));
        continue;
      }
      return interpretar<T>(res.status, await res.text());
    } catch (e: any) {
      if (e instanceof ApiError) throw e;
      const vencio = e?.name === 'AbortError';
      // sin respuesta: sólo se reintenta si es una consulta (GET), para no duplicar acciones
      if (!vencio && metodo === 'GET' && intento < REINTENTOS) {
        await esperar(2000 * (intento + 1));
        continue;
      }
      throw new ApiError(0, vencio ? SIN_RESPUESTA : SIN_CONEXION);
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * "Despierta" el servidor de Render apenas se abre la app (bienvenida / login / registro),
 * así cuando el alumno toca "Iniciar sesión" ya está listo. No muestra errores.
 */
let despertando: Promise<void> | null = null;
export function despertarServidor(): Promise<void> {
  if (!despertando) {
    despertando = fetch(`${API_URL}/api/health`, { headers: { Accept: 'application/json' } })
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        // permitir volver a despertarlo más tarde (Render lo vuelve a dormir tras ~15 min)
        setTimeout(() => (despertando = null), 60000);
      });
  }
  return despertando;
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
