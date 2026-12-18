import { crearAzar, entero, mezclar, type Azar } from '../comun/azar';

/**
 * Lógica pura de "Lobos en la Costa" (sin React).
 * Mecánica del puzzle clásico de ubicación tipo "Star Battle" de una estrella: en un tablero N×N dividido
 * en N playas, hay que ubicar N lobos marinos, uno por fila, uno por columna y uno por playa,
 * sin que dos lobos se toquen (ni siquiera en diagonal).
 *
 * Los tableros se GENERAN acá (no hay niveles copiados): se ubica una solución al azar, se hacen crecer
 * las playas desde cada lobo y se descarta el tablero si tiene más de una solución.
 */

export const TAMANOS = [5, 6, 7, 8] as const;
export type Tamano = (typeof TAMANOS)[number];

export interface Tablero {
  n: number;
  /** playas[fila][columna] = número de playa (0..n-1). */
  playas: number[][];
  /** solucion[fila] = columna del lobo en esa fila. */
  solucion: number[];
  semilla: number;
}

/** Estado de una casilla mientras se juega. */
export type Casilla = 'vacia' | 'marca' | 'lobo';

const tocan = (f1: number, c1: number, f2: number, c2: number) =>
  Math.abs(f1 - f2) <= 1 && Math.abs(c1 - c2) <= 1;

/** Ubica n lobos al azar (uno por fila y columna, sin tocarse). */
function solucionAlAzar(n: number, azar: Azar): number[] | null {
  const columnas: number[] = [];
  const usadas = new Set<number>();
  const probar = (fila: number): boolean => {
    if (fila === n) return true;
    for (const c of mezclar([...Array(n).keys()], azar)) {
      if (usadas.has(c)) continue;
      if (fila > 0 && Math.abs(columnas[fila - 1] - c) <= 1) continue;
      columnas.push(c);
      usadas.add(c);
      if (probar(fila + 1)) return true;
      columnas.pop();
      usadas.delete(c);
    }
    return false;
  };
  return probar(0) ? columnas : null;
}

/** Hace crecer una playa desde cada lobo, de a una casilla vecina por vez, hasta cubrir el tablero. */
function crecerPlayas(n: number, solucion: number[], azar: Azar): number[][] {
  const playas = Array.from({ length: n }, () => Array<number>(n).fill(-1));
  const bordes: [number, number][][] = [];
  solucion.forEach((c, f) => {
    playas[f][c] = f;
    bordes.push([[f, c]]);
  });
  let libres = n * n - n;
  const vecinos = (f: number, c: number) =>
    ([[f - 1, c], [f + 1, c], [f, c - 1], [f, c + 1]] as [number, number][])
      .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && playas[a][b] === -1);

  while (libres > 0) {
    const p = entero(azar, n);
    const borde = bordes[p];
    // descartar casillas del borde que ya no tienen vecinos libres
    while (borde.length) {
      const k = entero(azar, borde.length);
      const opciones = vecinos(...borde[k]);
      if (opciones.length === 0) {
        borde.splice(k, 1);
        continue;
      }
      const [f, c] = opciones[entero(azar, opciones.length)];
      playas[f][c] = p;
      borde.push([f, c]);
      libres--;
      break;
    }
  }
  return playas;
}

/**
 * Busca soluciones (corta en `limite`). Recorre por filas: columna libre, playa libre
 * y sin tocar al lobo de la fila anterior. Cada solución es la columna del lobo de cada fila.
 */
export function buscarSoluciones(playas: number[][], limite = 2): number[][] {
  const n = playas.length;
  const cols = Array<boolean>(n).fill(false);
  const usadas = Array<boolean>(n).fill(false);
  const actual: number[] = [];
  const halladas: number[][] = [];
  const probar = (fila: number) => {
    if (halladas.length >= limite) return;
    if (fila === n) {
      halladas.push([...actual]);
      return;
    }
    for (let c = 0; c < n; c++) {
      const p = playas[fila][c];
      if (cols[c] || usadas[p] || (fila > 0 && Math.abs(actual[fila - 1] - c) <= 1)) continue;
      cols[c] = usadas[p] = true;
      actual.push(c);
      probar(fila + 1);
      actual.pop();
      cols[c] = usadas[p] = false;
    }
  };
  probar(0);
  return halladas;
}

export const contarSoluciones = (playas: number[][], limite = 2) => buscarSoluciones(playas, limite).length;

/** ¿La playa `p` sigue conectada si se le saca la casilla (f, c)? */
function sigueConectada(playas: number[][], p: number, f: number, c: number): boolean {
  const n = playas.length;
  const celdas: [number, number][] = [];
  playas.forEach((fila, a) => fila.forEach((v, b) => v === p && !(a === f && b === c) && celdas.push([a, b])));
  if (celdas.length === 0) return false;
  const vistos = new Set([celdas[0].join()]);
  const cola = [celdas[0]];
  while (cola.length) {
    const [a, b] = cola.pop()!;
    for (const [x, y] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) {
      if (x < 0 || y < 0 || x >= n || y >= n || (x === f && y === c) || playas[x][y] !== p) continue;
      const k = `${x},${y}`;
      if (!vistos.has(k)) {
        vistos.add(k);
        cola.push([x, y]);
      }
    }
  }
  return vistos.size === celdas.length;
}

/**
 * Si hay otra solución además de la buscada, le pasa a una playa vecina una casilla donde esa
 * otra solución pone un lobo (así esa alternativa deja de valer). Repite hasta que quede una sola.
 */
function hacerUnica(playas: number[][], solucion: number[], azar: Azar): boolean {
  const n = playas.length;
  for (let paso = 0; paso < n * n * 2; paso++) {
    const halladas = buscarSoluciones(playas, 2);
    const otra = halladas.find((s) => s.some((c, f) => c !== solucion[f]));
    if (!otra) return true;
    const candidatas = mezclar(
      otra.map((c, f) => [f, c] as [number, number]).filter(([f, c]) => solucion[f] !== c),
      azar,
    );
    let movida = false;
    for (const [f, c] of candidatas) {
      const p = playas[f][c];
      if (!sigueConectada(playas, p, f, c)) continue;
      const vecinas = mezclar(
        ([[f - 1, c], [f + 1, c], [f, c - 1], [f, c + 1]] as [number, number][])
          .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && playas[a][b] !== p)
          .map(([a, b]) => playas[a][b]),
        azar,
      );
      if (vecinas.length === 0) continue;
      playas[f][c] = vecinas[0];
      movida = true;
      break;
    }
    if (!movida) return false;
  }
  return contarSoluciones(playas) === 1;
}

/** Genera un tablero con UNA sola solución. La misma semilla da siempre el mismo tablero. */
export function generarTablero(n: number, semilla: number): Tablero {
  const azar = crearAzar(semilla);
  for (let intento = 0; intento < 500; intento++) {
    const solucion = solucionAlAzar(n, azar);
    if (!solucion) continue;
    const playas = crecerPlayas(n, solucion, azar);
    if (hacerUnica(playas, solucion, azar)) return { n, playas, solucion, semilla };
  }
  throw new Error(`No se pudo generar un tablero de ${n}×${n}`);
}

/**
 * Casillas en conflicto: lobos que comparten fila, columna o playa, o que se tocan.
 * Devuelve claves "fila,columna".
 */
export function conflictos(tablero: Tablero, casillas: Casilla[][]): Set<string> {
  const lobos: [number, number][] = [];
  casillas.forEach((fila, f) => fila.forEach((c, k) => c === 'lobo' && lobos.push([f, k])));
  const malos = new Set<string>();
  for (let i = 0; i < lobos.length; i++)
    for (let j = i + 1; j < lobos.length; j++) {
      const [f1, c1] = lobos[i];
      const [f2, c2] = lobos[j];
      if (f1 === f2 || c1 === c2 || tablero.playas[f1][c1] === tablero.playas[f2][c2] || tocan(f1, c1, f2, c2)) {
        malos.add(`${f1},${c1}`);
        malos.add(`${f2},${c2}`);
      }
    }
  return malos;
}

/** Ganó si hay exactamente n lobos y ninguno está en conflicto (con solución única, coincide con la solución). */
export function resuelto(tablero: Tablero, casillas: Casilla[][]): boolean {
  const total = casillas.flat().filter((c) => c === 'lobo').length;
  return total === tablero.n && conflictos(tablero, casillas).size === 0;
}

export const tableroVacio = (n: number): Casilla[][] =>
  Array.from({ length: n }, () => Array<Casilla>(n).fill('vacia'));

/** Ciclo al tocar: vacía → marca (✕) → lobo → vacía. */
export const siguiente = (c: Casilla): Casilla => (c === 'vacia' ? 'marca' : c === 'marca' ? 'lobo' : 'vacia');

/**
 * Pista: si hay lobos mal puestos, los saca; si no, ubica un lobo correcto que falte.
 * Devuelve el tablero nuevo, o null si ya está todo resuelto.
 */
export function darPista(tablero: Tablero, casillas: Casilla[][]): Casilla[][] | null {
  const nuevo = casillas.map((fila) => [...fila]);
  let cambio = false;
  nuevo.forEach((fila, f) =>
    fila.forEach((c, k) => {
      if (c === 'lobo' && tablero.solucion[f] !== k) {
        fila[k] = 'vacia';
        cambio = true;
      }
    }),
  );
  if (cambio) return nuevo;
  const fila = tablero.solucion.findIndex((c, f) => nuevo[f][c] !== 'lobo');
  if (fila === -1) return null;
  nuevo[fila][tablero.solucion[fila]] = 'lobo';
  return nuevo;
}
