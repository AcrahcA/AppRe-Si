import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Carga datos de la API cada vez que la pantalla vuelve a tener foco.
 * Expone datos, error, estados de carga y recargar() para "tirar para actualizar".
 */
export function useCarga<T>(cargar: () => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const fn = useRef(cargar);
  fn.current = cargar;

  const ejecutar = useCallback(async (manual = false) => {
    if (manual) setRefrescando(true);
    try {
      setDatos(await fn.current());
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? 'Ocurrió un error');
    } finally {
      setCargando(false);
      setRefrescando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      ejecutar();
    }, [ejecutar]),
  );

  return { datos, setDatos, error, cargando, refrescando, recargar: () => ejecutar(true) };
}
