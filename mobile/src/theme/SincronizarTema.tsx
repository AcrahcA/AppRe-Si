import { useEffect, useRef } from 'react';
import { yoApi } from '../api/servicios';
import { useAuth } from '../context/AuthContext';
import { esPreferenciaTema, useTema } from './tema';

/**
 * Mantiene el tema igual en la cuenta del alumno y en el celular:
 * - al iniciar sesión, si la cuenta ya tiene un tema guardado, se aplica (aunque la app sea una instalación nueva);
 * - si la cuenta no tiene tema pero el alumno ya había elegido uno en este celular, se sube a la cuenta;
 * - cada cambio posterior se guarda en la cuenta.
 * Si el alumno nunca eligió nada, queda el tema claro por defecto.
 */
export default function SincronizarTema() {
  const { usuario } = useAuth();
  const { preferencia, listo, hayPreferenciaLocal, setPreferencia } = useTema();
  const id = usuario?.id;
  const delServidor = usuario?.temaPreferido;
  const enServidor = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    enServidor.current = undefined;
  }, [id]);

  useEffect(() => {
    if (!listo || id == null) return;
    if (enServidor.current === undefined) {
      if (esPreferenciaTema(delServidor)) {
        enServidor.current = delServidor;
        if (delServidor !== preferencia) setPreferencia(delServidor);
        return;
      }
      enServidor.current = null;
    }
    if (!hayPreferenciaLocal || enServidor.current === preferencia) return;
    const anterior = enServidor.current;
    enServidor.current = preferencia;
    yoApi.tema(preferencia).catch(() => {
      enServidor.current = anterior;
    });
  }, [listo, id, delServidor, preferencia, hayPreferenciaLocal, setPreferencia]);

  return null;
}
