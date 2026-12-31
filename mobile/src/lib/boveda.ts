/**
 * El archivo de datos guardados: qué entra, cuánto dura y cuándo se borra. El cifrado y el disco llegan desde
 * afuera (`datosGuardados.ts`), así esta lógica se prueba sin un celular (`npm run test:datos`).
 */
import type { ClaveGuardada } from './datosSeguros';

export const DURACION_MS = 7 * 24 * 60 * 60 * 1000;
const VERSION = 1;

interface Entrada { hora: number; datos: any }
interface Contenido { v: number; perfil: Entrada; listas: Partial<Record<ClaveGuardada, Entrada>> }

export interface Restaurado {
  perfil: any;
  listas: { clave: ClaveGuardada; datos: unknown; hora: number }[];
}

export interface Piezas {
  /** `marca` queda atada al cifrado: con otra marca (otra sesión) no se puede descifrar. */
  cifrar(texto: string, marca: string): Promise<string>;
  descifrar(cifrado: string, marca: string): Promise<string>;
  leer(): Promise<string | null>;
  escribir(cifrado: string): Promise<void>;
  /** Borra el archivo y la llave. */
  borrar(): Promise<void>;
  claves: readonly ClaveGuardada[];
  filtrarPerfil(p: any): any;
  filtrar(clave: ClaveGuardada, datos: unknown): unknown;
  alRestaurar(clave: ClaveGuardada, datos: unknown, hora: number, ahora: number): unknown;
  ahora?(): number;
}

export function crearBoveda(p: Piezas) {
  const ahora = p.ahora ?? Date.now;
  let contenido: Contenido | null = null;
  let marca = '';
  /** Cambia al abrir, iniciar o borrar: lo que se pidió antes ya no puede escribir. */
  let epoca = 0;
  /** Escrituras y borrados van en fila, así un borrado nunca queda pisado por una escritura atrasada. */
  let fila: Promise<unknown> = Promise.resolve();

  const enFila = <T>(paso: () => Promise<T>): Promise<T> => {
    const r = fila.then(paso);
    fila = r.catch(() => {});
    return r;
  };

  const vigente = (e: Entrada | undefined) => {
    const edad = e ? ahora() - e.hora : NaN;
    // una fecha muy en el futuro (reloj atrasado a mano) no alarga la vigencia
    return edad < DURACION_MS && edad > -DURACION_MS;
  };

  const escribir = () => {
    const mia = epoca;
    return enFila(async () => {
      if (mia !== epoca || !contenido) return;
      const cifrado = await p.cifrar(JSON.stringify(contenido), marca);
      if (mia === epoca) await p.escribir(cifrado);
    }).catch(() => {}); // si no se puede guardar, la app sigue igual
  };

  const borrar = () => {
    epoca += 1;
    contenido = null;
    marca = '';
    return enFila(p.borrar).catch(() => {});
  };

  return {
    borrar,

    /** Lo guardado para esta sesión, o `null`. Si está roto, vencido o es de otra sesión, se borra. */
    async abrir(nuevaMarca: string): Promise<Restaurado | null> {
      const mia = ++epoca;
      contenido = null;
      marca = nuevaMarca;
      try {
        const cifrado = await enFila(p.leer);
        if (!cifrado) return null;
        const c: Contenido = JSON.parse(await p.descifrar(cifrado, nuevaMarca));
        if (mia !== epoca) return null;
        if (c.v !== VERSION || !vigente(c.perfil)) throw new Error('vencido');
        const listas: Restaurado['listas'] = [];
        for (const clave of p.claves) {
          const e = c.listas[clave];
          if (e && vigente(e)) listas.push({ clave, hora: e.hora, datos: p.alRestaurar(clave, e.datos, e.hora, ahora()) });
          else delete c.listas[clave];
        }
        contenido = c;
        return { perfil: c.perfil.datos, listas };
      } catch {
        if (mia === epoca) await borrar();
        return null;
      }
    },

    /** Perfil recién pedido al servidor. Con otra sesión o con otro alumno se empieza de cero. */
    guardarPerfil(nuevaMarca: string, perfil: any) {
      const datos = p.filtrarPerfil(perfil);
      if (!datos) return Promise.resolve();
      const mismo = marca === nuevaMarca && contenido?.perfil.datos.id === datos.id;
      if (!mismo) {
        epoca += 1;
        marca = nuevaMarca;
      }
      contenido = { v: VERSION, perfil: { hora: ahora(), datos }, listas: mismo ? contenido!.listas : {} };
      return escribir();
    },

    guardarLista(clave: ClaveGuardada, datos: unknown) {
      if (!contenido) return Promise.resolve();
      contenido.listas[clave] = { hora: ahora(), datos: p.filtrar(clave, datos) };
      return escribir();
    },
  };
}
