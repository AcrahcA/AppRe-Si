import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

/** Carga datos de la API y expone recargar(). */
export function useApi(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    setCargando(true);
    try {
      setData(await api(path));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, [path]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  return { data, error, cargando, recargar };
}

/** Ejecuta una acción mostrando errores con alert. */
export async function accion(fn, ok) {
  try {
    await fn();
    ok?.();
  } catch (e) {
    alert(e.message);
  }
}
