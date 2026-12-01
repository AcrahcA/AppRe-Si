import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { almacen } from '../lib/almacen';
import { paletaClara, paletaOscura, type Paleta } from './tokens';

/** Preferencia de tema del alumno: claro, oscuro o el del sistema del celular. */
export type PreferenciaTema = 'claro' | 'oscuro' | 'sistema';

const CLAVE = 'resi_tema';

interface TemaCtx {
  colores: Paleta;
  oscuro: boolean;
  preferencia: PreferenciaTema;
  setPreferencia: (p: PreferenciaTema) => void;
}

const Ctx = createContext<TemaCtx>({
  colores: paletaClara,
  oscuro: false,
  preferencia: 'sistema',
  setPreferencia: () => {},
});

/** Provee la paleta activa (clara u oscura) a toda la app. La preferencia se guarda en el celular. */
export function TemaProvider({ children }: { children: ReactNode }) {
  const sistema = useColorScheme();
  const [preferencia, setPref] = useState<PreferenciaTema>('sistema');

  useEffect(() => {
    almacen.leer(CLAVE).then((v) => {
      if (v === 'claro' || v === 'oscuro' || v === 'sistema') setPref(v);
    }).catch(() => {});
  }, []);

  const oscuro = preferencia === 'oscuro' || (preferencia === 'sistema' && sistema === 'dark');
  const valor = useMemo<TemaCtx>(
    () => ({
      colores: oscuro ? paletaOscura : paletaClara,
      oscuro,
      preferencia,
      setPreferencia: (p) => {
        setPref(p);
        almacen.guardar(CLAVE, p).catch(() => {});
      },
    }),
    [oscuro, preferencia],
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useTema = () => useContext(Ctx);
/** Colores del tema activo (usar dentro de componentes). */
export const useColores = () => useContext(Ctx).colores;

/**
 * Crea un hook de estilos que se recalcula al cambiar de tema.
 *   const useStyles = crearEstilos((colores) => ({ caja: { backgroundColor: colores.superficie } }));
 *   function Pantalla() { const styles = useStyles(); ... }
 * Los estilos se cachean por paleta, así no se recrean en cada render.
 */
type Estilos = Parameters<typeof StyleSheet.create>[0];

export function crearEstilos<T extends Estilos>(fabrica: (colores: Paleta) => T) {
  const cache = new Map<Paleta, Readonly<T>>();
  return function useEstilos(): Readonly<T> {
    const colores = useColores();
    let estilos = cache.get(colores);
    if (!estilos) {
      estilos = StyleSheet.create(fabrica(colores));
      cache.set(colores, estilos);
    }
    return estilos;
  };
}
