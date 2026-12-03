import { useEffect, useState } from 'react';

/**
 * Devuelve true cuando una carga lleva más de `ms` milisegundos.
 * Sirve para avisar que el servidor (Render, plan gratuito) se está despertando
 * y la primera respuesta puede tardar hasta un minuto.
 */
export function useServidorLento(cargando: boolean, ms = 6000) {
  const [lento, setLento] = useState(false);
  useEffect(() => {
    if (!cargando) {
      setLento(false);
      return;
    }
    const t = setTimeout(() => setLento(true), ms);
    return () => clearTimeout(t);
  }, [cargando, ms]);
  return lento;
}

export const AVISO_SERVIDOR_LENTO = 'El servidor se está despertando, puede tardar hasta 1 minuto. No cierres la app.';
