import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { almacen } from '../lib/almacen';

/** Formas en las que el alumno puede ver su avatar 3D. */
export type FormaAvatar = 'circulo' | 'cuadrado' | 'rectangulo';

const CLAVE = 'resi_forma_avatar';

interface Preferencias {
  formaAvatar: FormaAvatar;
  setFormaAvatar: (f: FormaAvatar) => void;
}

const Ctx = createContext<Preferencias>({ formaAvatar: 'circulo', setFormaAvatar: () => {} });

/** Preferencias visuales del alumno, guardadas en el celular. */
export function PreferenciasProvider({ children }: { children: ReactNode }) {
  const [formaAvatar, setForma] = useState<FormaAvatar>('circulo');

  useEffect(() => {
    almacen.leer(CLAVE).then((v) => {
      if (v === 'circulo' || v === 'cuadrado' || v === 'rectangulo') setForma(v);
    }).catch(() => {});
  }, []);

  const setFormaAvatar = (f: FormaAvatar) => {
    setForma(f);
    almacen.guardar(CLAVE, f).catch(() => {});
  };

  return <Ctx.Provider value={{ formaAvatar, setFormaAvatar }}>{children}</Ctx.Provider>;
}

export const usePreferencias = () => useContext(Ctx);
