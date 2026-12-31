/** En la web no se guarda nada en el dispositivo: el navegador no tiene un lugar seguro para la llave. */
import type { Restaurado } from './boveda';
import type { ClaveGuardada } from './datosSeguros';

export const datosGuardados = {
  borrar: async () => {},
  abrir: async (_marca: string): Promise<Restaurado | null> => null,
  guardarPerfil: async (_marca: string, _perfil: unknown) => {},
  guardarLista: async (_clave: ClaveGuardada, _datos: unknown) => {},
};

export const marcaDeSesion = async (_token: string) => '';
