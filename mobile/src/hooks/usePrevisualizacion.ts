import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { CameraView } from 'expo-camera';
import { ApiError } from '../api/client';
import { entregasApi } from '../api/servicios';
import { prepararCuadroPrevio } from '../lib/foto';
import type { Previa } from '../api/types';

/** Pausa entre un cuadro y el siguiente (se cuenta desde que terminó el anterior, nunca se superponen). */
const PAUSA_MS = 1200;
/** Cuando ya está todo bien se espacia más: no hace falta mirar tanto. */
const PAUSA_ESTABLE_MS = 2500;
/** Cuadros por sesión de cámara: cada uno consulta a la IA, así que no corre para siempre (≈ 1,5 min). */
const MAX_CUADROS = 70;

/**
 * Detección en vivo mientras el alumno apunta la cámara: cada ~1,2 s manda un cuadro chico al backend
 * (que NO crea ninguna entrega) y devuelve el recuadro del residuo y un aviso.
 *
 * Cuida el costo y la batería:
 * - cuadros de ~320 px (15–30 KB), de a uno por vez;
 * - se detiene con la app en segundo plano, fuera de foco, o al tomar la foto de verdad;
 * - espacia los cuadros cuando ya está todo bien y se corta a los {@link MAX_CUADROS} (con botón para seguir);
 * - si el servidor no tiene la función (404/405, la API vieja) se apaga sola y el escaneo sigue como siempre.
 */
export function usePrevisualizacion(camara: RefObject<CameraView | null>, activa: boolean) {
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [agotada, setAgotada] = useState(false);
  const [rondas, setRondas] = useState(0);
  const parar = useRef(false);
  const enVuelo = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!activa) return;
    parar.current = false;
    let cuadros = 0;
    let fallos = 0;
    let estables = 0;
    const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

    const uno = async () => {
      const f = await camara.current?.takePictureAsync({ quality: 0.5, skipProcessing: false, shutterSound: false, exif: false });
      if (!f?.uri || parar.current) return;
      const chica = await prepararCuadroPrevio(f.uri, f.width, f.height);
      if (!chica || parar.current) return;
      const r = await entregasApi.previsualizar(chica);
      if (parar.current) return;
      fallos = 0;
      cuadros += 1;
      estables = r.estado === 'listo' ? estables + 1 : 0;
      if (__DEV__ && r.estado === 'error') console.warn('[previa] el servidor no pudo analizar:', r.mensaje);
      setPrevia(r.estado === 'error' ? null : r);
    };

    const ciclo = async () => {
      while (!parar.current) {
        if (AppState.currentState !== 'active') { await dormir(800); continue; }
        if (cuadros >= MAX_CUADROS) { setAgotada(true); return; }
        try {
          await uno();
        } catch (e) {
          if (parar.current) return;
          if (__DEV__) console.warn('[previa] falló un cuadro', e instanceof ApiError ? `${e.status} ${e.message}` : e);
          if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return; // el servidor no la tiene
          fallos += 1;
          if (fallos >= 4) return; // sin conexión o fallando: se rinde en silencio, el botón sigue andando
          await dormir(e instanceof ApiError && e.status === 429 ? 6000 : 2500);
        }
        await dormir(estables >= 3 ? PAUSA_ESTABLE_MS : PAUSA_MS);
      }
    };

    setAgotada(false);
    enVuelo.current = ciclo();
    return () => {
      parar.current = true;
      setPrevia(null);
    };
  }, [activa, camara, rondas]);

  /** Frena la vista previa y espera a que termine el cuadro en curso (antes de sacar la foto de verdad). */
  const detener = useCallback(async () => {
    parar.current = true;
    try { await enVuelo.current; } catch { /* ya se manejó adentro */ }
  }, []);

  /** Vuelve a empezar después de haberse agotado. */
  const seguir = useCallback(() => setRondas((n) => n + 1), []);

  return { previa, agotada, detener, seguir };
}
