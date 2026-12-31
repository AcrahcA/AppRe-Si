/**
 * Caché de las listas que muestran las pestañas (inicio, avatares, historial y grupos).
 *
 * - Un solo pedido por clave a la vez: si dos partes de la app piden lo mismo mientras el pedido está en curso,
 *   las dos reciben el mismo resultado.
 * - Los datos valen `VIGENCIA_MS`. Mientras valen no se vuelve a pedir nada; pasado ese tiempo se muestran igual
 *   y se actualizan por detrás (lo decide `useCarga`).
 * - Una acción real (canjear, escanear, avatares, grupos) los marca como vencidos con `invalidar`; eso se hace
 *   en `api/servicios.ts`, para que ninguna pantalla se tenga que acordar.
 * - Se vacía al iniciar y al cerrar sesión: un usuario nunca ve datos de otro.
 *
 * Esto vive en memoria. En el celular, una parte filtrada se guarda además cifrada (`datosGuardados.ts`) y vuelve
 * con `restaurar` al abrir la app.
 */

/** Cuánto tiempo se consideran frescos los datos, en milisegundos. */
export const VIGENCIA_MS = 60_000;

export type ClaveCache = 'dashboard' | 'coleccion' | 'historial' | 'grupos';

interface Entrada {
  hayDatos: boolean;
  datos: unknown;
  /** Cuándo se guardaron los datos (0 = vencidos). */
  hora: number;
  /** Cuándo llegaron del servidor, aunque después se hayan invalidado. */
  recibidos: number;
  /** Se suma en cada `invalidar`: un pedido que salió antes de la invalidación no puede dejar datos "frescos". */
  version: number;
  pedido: Promise<unknown> | null;
}

const entradas = new Map<ClaveCache, Entrada>();
/** Se suma en cada `vaciar`: un pedido de la sesión anterior no puede guardar sus datos en la sesión nueva. */
let epoca = 0;

function entrada(clave: ClaveCache): Entrada {
  let e = entradas.get(clave);
  if (!e) {
    e = { hayDatos: false, datos: undefined, hora: 0, recibidos: 0, version: 0, pedido: null };
    entradas.set(clave, e);
  }
  return e;
}

let alRecibir: ((clave: ClaveCache, datos: unknown) => void) | null = null;
/** Avisa cada vez que llegan datos del servidor (para guardarlos en el celular). */
export function setAlRecibir(fn: typeof alRecibir) {
  alRecibir = fn;
}

/** Pone datos guardados de antes: se muestran enseguida y quedan vencidos, así se piden de nuevo. */
export function restaurar(clave: ClaveCache, datos: unknown, recibidos: number) {
  Object.assign(entrada(clave), { hayDatos: true, datos, hora: 0, recibidos });
}

/** Cuándo llegaron del servidor los datos de esa clave. */
export function recibidoEn(clave: ClaveCache): number | null {
  return entradas.get(clave)?.recibidos || null;
}

/** Lo guardado para esa clave (aunque esté vencido), o `undefined` si todavía no se pidió. */
export function leer<T>(clave: ClaveCache): { datos: T } | undefined {
  const e = entradas.get(clave);
  return e?.hayDatos ? { datos: e.datos as T } : undefined;
}

/** `true` si hay datos guardados hace menos de `VIGENCIA_MS` y nadie los invalidó. */
export function estaFresca(clave: ClaveCache): boolean {
  const e = entradas.get(clave);
  return !!e?.hayDatos && e.hora > 0 && Date.now() - e.hora < VIGENCIA_MS;
}

/**
 * Pide los datos. Sin `forzar`, si ya hay un pedido en curso se reutiliza. Con `forzar` (tirar para actualizar)
 * siempre se hace uno nuevo.
 */
export function pedir<T>(clave: ClaveCache, cargar: () => Promise<T>, forzar = false): Promise<T> {
  const e = entrada(clave);
  if (e.pedido && !forzar) return e.pedido as Promise<T>;

  const versionAlSalir = e.version;
  const epocaAlSalir = epoca;
  const pedido: Promise<T> = cargar().then(
    (datos) => {
      if (epocaAlSalir === epoca) {
        e.datos = datos;
        e.hayDatos = true;
        e.recibidos = Date.now();
        alRecibir?.(clave, datos);
        // Si invalidaron mientras viajaba el pedido, los datos pueden ser anteriores a la acción: quedan vencidos
        e.hora = e.version === versionAlSalir ? Date.now() : 0;
      }
      if (e.pedido === pedido) e.pedido = null;
      return datos;
    },
    (error) => {
      if (e.pedido === pedido) e.pedido = null;
      throw error;
    },
  );
  e.pedido = pedido;
  return pedido;
}

/** Marca como vencidas esas claves: la próxima vez que se muestre su pantalla se vuelven a pedir. */
export function invalidar(...claves: ClaveCache[]) {
  for (const clave of claves) {
    const e = entradas.get(clave);
    if (!e) continue;
    e.hora = 0;
    e.version += 1;
  }
}

/** Borra todo (al iniciar o cerrar sesión). */
export function vaciar() {
  entradas.clear();
  epoca += 1;
}
