/** Cliente HTTP de la API REST de Re Sí. La URL viene de EXPO_PUBLIC_API_URL (mobile/.env). */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:5080').replace(/\/$/, '');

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

async function procesar<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (res.status === 401 && token) onUnauthorized?.();
  if (!res.ok) {
    const msg =
      data?.mensaje ??
      (data?.errors ? Object.values(data.errors).flat().join('\n') : null) ??
      data?.title ??
      `Error ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. Revisá tu conexión.');
  }
  return procesar<T>(res);
}

/** Sube un archivo (foto) como multipart/form-data. */
export async function subirArchivo<T = any>(path: string, campo: string, uri: string, nombre = 'foto.jpg'): Promise<T> {
  const form = new FormData();
  form.append(campo, { uri, name: nombre, type: 'image/jpeg' } as any);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method: 'POST', headers, body: form });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con el servidor. Revisá tu conexión.');
  }
  return procesar<T>(res);
}

export const urlArchivo = (path?: string | null) => (path ? `${API_URL}${path}` : undefined);
