import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { api, setApiToken, setOnUnauthorized } from '../api/client';
import type { AuthResponse, Estudiante } from '../api/types';
import { registrarPush } from '../lib/push';

const KEY = 'resi_token';

// SecureStore no existe en web: se usa localStorage como respaldo
const store = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k)),
};

interface AuthCtx {
  cargando: boolean;
  usuario: Estudiante | null;
  iniciarSesion: (username: string, password: string) => Promise<void>;
  registrarse: (datos: Record<string, unknown>) => Promise<void>;
  cerrarSesion: () => Promise<void>;
  refrescarUsuario: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [usuario, setUsuario] = useState<Estudiante | null>(null);

  const cerrarSesion = useCallback(async () => {
    setApiToken(null);
    setUsuario(null);
    await store.del(KEY);
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      cerrarSesion();
    });
    (async () => {
      const t = await store.get(KEY);
      if (t) {
        setApiToken(t);
        try {
          setUsuario(await api<Estudiante>('/me'));
          registrarPush();
        } catch {
          await cerrarSesion();
        }
      }
      setCargando(false);
    })();
  }, [cerrarSesion]);

  const guardar = async (r: AuthResponse) => {
    setApiToken(r.token);
    await store.set(KEY, r.token);
    setUsuario(r.usuario);
    registrarPush();
  };

  const value: AuthCtx = {
    cargando,
    usuario,
    iniciarSesion: async (username, password) =>
      guardar(await api<AuthResponse>('/auth/login', { method: 'POST', body: { username, password } })),
    registrarse: async (datos) => guardar(await api<AuthResponse>('/auth/register', { method: 'POST', body: datos })),
    cerrarSesion,
    refrescarUsuario: async () => setUsuario(await api<Estudiante>('/me')),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return c;
}
