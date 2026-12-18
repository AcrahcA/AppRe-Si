/**
 * Números al azar con semilla (mulberry32): la misma semilla da siempre la misma secuencia.
 * Sirve para que el "desafío del día" sea igual para todos los alumnos y para poder probar los generadores.
 */
export type Azar = () => number;

export function crearAzar(semilla: number): Azar {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Entero al azar entre 0 y max-1. */
export const entero = (azar: Azar, max: number) => Math.floor(azar() * max);

/** Mezcla una copia del arreglo (Fisher-Yates). */
export function mezclar<T>(lista: readonly T[], azar: Azar): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = entero(azar, i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/** Semilla nueva no repetible (para partidas libres). */
export const semillaAleatoria = () => Math.floor(Math.random() * 2 ** 31);

/** Fecha local del celular como "AAAA-MM-DD". */
export function hoy(fecha = new Date()): string {
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${m}-${d}`;
}

/** Número de día (días desde 2026-01-01) a partir de "AAAA-MM-DD". Se usa como semilla del desafío diario. */
export function numeroDeDia(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(2026, 0, 1)) / 86_400_000);
}
