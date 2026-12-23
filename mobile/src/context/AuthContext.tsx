import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { almacen } from '../lib/almacen';
import { setApiToken, setOnUnauthorized } from '../api/client';
import { authApi, yoApi } from '../api/servicios';
import type { AuthResponse, Estudiante } from '../api/types';
import { vaciar as vaciarCache } from '../lib/cache';
import { registrarPush } from '../lib/push';

const KEY = 'resi_token';

const store = { get: almacen.leer, set: almacen.guardar, del: almacen.borrar };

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
    vaciarCache();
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
          setUsuario(await yoApi.perfil());
          registrarPush();
        } catch {
          await cerrarSesion();
        }
      }
      setCargando(false);
    })();
  }, [cerrarSesion]);

  const guardar = async (r: AuthResponse) => {
    vaciarCache();
    setApiToken(r.token);
    await store.set(KEY, r.token);
    setUsuario(r.usuario);
    registrarPush();
  };

  const value: AuthCtx = {
    cargando,
    usuario,
    iniciarSesion: async (username, password) => guardar(await authApi.login(username.trim(), password)),
    registrarse: async (datos) => guardar(await authApi.registro(datos)),
    cerrarSesion,
    refrescarUsuario: async () => setUsuario(await yoApi.perfil()),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return c;
}
