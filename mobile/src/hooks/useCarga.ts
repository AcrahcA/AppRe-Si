import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { estaFresca, leer, pedir, recibidoEn, type ClaveCache } from '../lib/cache';

/**
 * Carga datos de la API para una pantalla, con caché (ver `lib/cache.ts`):
 * - Primera vez: pide los datos (`cargando` mientras tanto).
 * - Al volver a la pantalla con datos de menos de 1 minuto: los muestra al instante y no pide nada.
 * - Pasado el minuto (o tras una acción que los cambió): muestra lo guardado y los actualiza por detrás,
 *   sin esqueleto de carga.
 * - `recargar()` ("tirar para actualizar") siempre pide de nuevo.
 * Expone datos, error, estados de carga y recargar().
 */
export function useCarga<T>(clave: ClaveCache, cargar: () => Promise<T>) {
  const guardado = leer<T>(clave);
  const [datos, setDatos] = useState<T | null>(guardado ? guardado.datos : null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(!guardado);
  const [refrescando, setRefrescando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const fn = useRef(cargar);
  fn.current = cargar;
  const hayDatos = useRef(!!guardado);

  const ejecutar = useCallback(
    async (manual = false) => {
      if (manual) setRefrescando(true);
      try {
        const nuevos = await pedir(clave, () => fn.current(), manual);
        hayDatos.current = true;
        setDatos(nuevos);
        setError(null);
        setFallo(false);
      } catch (e: any) {
        setFallo(true);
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

  const sinActualizar = fallo && datos ? recibidoEn(clave) : null;

  return { datos, setDatos, error, cargando, refrescando, sinActualizar, recargar: () => ejecutar(true) };
}
