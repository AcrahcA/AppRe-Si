import { useEffect, useRef } from 'react';
import { useNetworkState } from 'expo-network';

/** `true` sólo si el equipo dice que no hay internet (no si el que falla es el servidor). */
export function useSinInternet(): boolean {
  const red = useNetworkState();
  return red.isConnected === false || red.isInternetReachable === false;
}

/** Ejecuta `alVolver` cada vez que internet vuelve después de haberse cortado. */
export function useAlVolverInternet(alVolver: () => void) {
  const sinInternet = useSinInternet();
  const estaba = useRef(sinInternet);
  const fn = useRef(alVolver);
  fn.current = alVolver;

  useEffect(() => {
    if (estaba.current && !sinInternet) fn.current();
    estaba.current = sinInternet;
  }, [sinInternet]);
}
