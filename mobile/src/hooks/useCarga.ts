import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { ApiError } from '../api/client';
import { estaFresca, invalidar, leer, pedir, type ClaveCache } from '../lib/cache';
import { useAlVolverInternet } from './useConexion';

/**
 * Carga datos de la API para una pantalla, con caché (ver `lib/cache.ts`):
 * - Primera vez: pide los datos (`cargando` mientras tanto).
 * - Al volver a la pantalla con datos de menos de 1 minuto: los muestra al instante y no pide nada.
 * - Pasado el minuto (o tras una acción que los cambió): muestra lo guardado y los actualiza por detrás,
 *   sin esqueleto de carga.
 * - `recargar()` ("tirar para actualizar") siempre pide de nuevo.
 * - Cuando vuelve internet se actualiza solo (y las pestañas ocultas, al abrirlas).
 * Expone datos, error, estados de carga y recargar().
 */
export function useCarga<T>(clave: ClaveCache, cargar: () => Promise<T>) {
  const guardado = leer<T>(clave);
  const [datos, setDatos] = useState<T | null>(guardado ? guardado.datos : null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(!guardado);
  const [refrescando, setRefrescando] = useState(false);
  const [caido, setCaido] = useState(false);
  const enFoco = useIsFocused();
  /** Número del último pedido: si uno anterior termina después, se ignora. */
  const turno = useRef(0);
  const fn = useRef(cargar);
  fn.current = cargar;
  const hayDatos = useRef(!!guardado);

  const ejecutar = useCallback(
    async (manual = false, forzar = manual) => {
      const mio = ++turno.current;
      if (manual) setRefrescando(true);
      try {
        const nuevos = await pedir(clave, () => fn.current(), forzar);
        if (mio !== turno.current) return;
        hayDatos.current = true;
        setDatos(nuevos);
        setError(null);
        setCaido(false);
      } catch (e: any) {
        if (mio !== turno.current) return;
        // sin respuesta o error 5xx: el problema es la conexión o el servidor (cuál de las dos lo dice el equipo)
        setCaido(e instanceof ApiError && (e.status === 0 || e.status >= 500));
        // Una actualización por detrás que falla no tiene que tapar datos que sí se pueden mostrar
        if (manual || !hayDatos.current) setError(e?.message ?? 'Ocurrió un error');
      } finally {
        setCargando(false);
        setRefrescando(false);
      }
    },
    [clave],
  );

  useFocusEffect(
    useCallback(() => {
      const guardado = leer<T>(clave);
      if (guardado) {
        hayDatos.current = true;
        setDatos(guardado.datos);
        setCargando(false);
      }
      if (!estaFresca(clave)) ejecutar();
    }, [clave, ejecutar]),
  );

  useAlVolverInternet(() => {
    invalidar(clave);
    setCaido(false);
    // pedido nuevo: el que haya quedado de cuando no había internet no sirve
    if (enFoco) ejecutar(false, true);
  });

  return { datos, setDatos, error, cargando, refrescando, servidorCaido: caido && !!datos, recargar: () => ejecutar(true) };
}
