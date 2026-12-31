import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { almacen } from '../lib/almacen';
import { ApiError, setApiToken, setOnUnauthorized } from '../api/client';
import { authApi, yoApi } from '../api/servicios';
import type { AuthResponse, Estudiante } from '../api/types';
import { restaurar, setAlRecibir, vaciar as vaciarCache } from '../lib/cache';
import { datosGuardados, marcaDeSesion } from '../lib/datosGuardados';
import { useAlVolverInternet } from '../hooks/useConexion';
import { registrarPush } from '../lib/push';

const KEY = 'resi_token';

// Lo que llega del servidor también queda (filtrado y cifrado) en el celular
setAlRecibir((clave, datos) => void datosGuardados.guardarLista(clave, datos));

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

  /** Cambia al entrar o salir: una respuesta de la sesión anterior se descarta. */
  const sesion = useRef(0);
  const marca = useRef('');

  const cerrarSesion = useCallback(async () => {
    sesion.current += 1;
    setApiToken(null);
    vaciarCache();
    setUsuario(null);
    await Promise.all([store.del(KEY), datosGuardados.borrar()]);
  }, []);

  /** Trae el perfil del servidor y actualiza la copia guardada. */
  const actualizarPerfil = useCallback(async () => {
    const mia = sesion.current;
    const perfil = await yoApi.perfil();
    if (mia !== sesion.current) return;
    setUsuario(perfil);
    void datosGuardados.guardarPerfil(marca.current, perfil);
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      cerrarSesion();
    });
    (async () => {
      try {
        const t = await store.get(KEY);
        if (!t) {
          await datosGuardados.borrar(); // sin sesión no tiene que quedar nada
          return;
        }
        setApiToken(t);
        // si algo del guardado falla, se sigue como si no hubiera nada
        const guardado = await marcaDeSesion(t)
          .then((m) => datosGuardados.abrir((marca.current = m)))
          .catch(() => null);
        if (guardado) {
          guardado.listas.forEach((l) => restaurar(l.clave, l.datos));
          setUsuario(guardado.perfil);
          setCargando(false); // se muestra ya, y el perfil se confirma por detrás
        }
        await actualizarPerfil();
        registrarPush();
      } catch (e) {
        // Sólo un rechazo del servidor cierra la sesión: estar sin red o con el servidor dormido, no
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) await cerrarSesion();
      } finally {
        setCargando(false);
      }
    })();
  }, [cerrarSesion, actualizarPerfil]);

  useAlVolverInternet(() => {
    if (usuario) actualizarPerfil().catch(() => {}); // un 401 lo maneja onUnauthorized
  });

  const guardar = async (r: AuthResponse) => {
    sesion.current += 1;
    vaciarCache();
    await datosGuardados.borrar();
    setApiToken(r.token);
    await store.set(KEY, r.token);
    marca.current = await marcaDeSesion(r.token).catch(() => '');
    if (marca.current) void datosGuardados.guardarPerfil(marca.current, r.usuario);
    setUsuario(r.usuario);
    registrarPush();
  };

  const value: AuthCtx = {
    cargando,
    usuario,
    iniciarSesion: async (username, password) => guardar(await authApi.login(username.trim(), password)),
    registrarse: async (datos) => guardar(await authApi.registro(datos)),
    cerrarSesion,
    refrescarUsuario: actualizarPerfil,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return c;
}
