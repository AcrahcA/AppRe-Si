import { crearAzar, mezclar, numeroDeDia } from '../comun/azar';
import { ACEPTADAS, LISTA_SOLUCIONES, normalizar } from './palabras';

/**
 * Lógica pura de "Palabra Secreta" (sin React): se puede probar con `npm run test:juegos`.
 * Mecánica clásica de adivinar palabras con pistas por posición (como el juego de mesa Jotto / Mastermind).
 */
export const LARGO = 5;
export const MAX_INTENTOS = 6;

/** Pista de cada letra: en su lugar, está en otro lugar, o no está. */
export type Pista = 'correcta' | 'presente' | 'ausente';

export interface Intento {
  palabra: string;
  pistas: Pista[];
}

export type Resultado = 'jugando' | 'ganada' | 'perdida';

/**
 * Compara un intento con la secreta. Respeta las letras repetidas:
 * primero marca las que están en su lugar y después reparte las "presentes" según cuántas quedan.
 */
export function evaluar(intento: string, secreta: string): Pista[] {
  const i = [...intento];
  const s = [...secreta];
  const pistas: Pista[] = i.map(() => 'ausente');
  const restantes = new Map<string, number>();

  i.forEach((letra, k) => {
    if (letra === s[k]) pistas[k] = 'correcta';
    else restantes.set(s[k], (restantes.get(s[k]) ?? 0) + 1);
  });
  i.forEach((letra, k) => {
    if (pistas[k] === 'correcta') return;
    const quedan = restantes.get(letra) ?? 0;
    if (quedan > 0) {
      pistas[k] = 'presente';
      restantes.set(letra, quedan - 1);
    }
  });
  return pistas;
}

export type Validacion = { ok: true; palabra: string } | { ok: false; motivo: string };

export function validarIntento(texto: string): Validacion {
  const palabra = normalizar(texto);
  if ([...palabra].length < LARGO) return { ok: false, motivo: 'Faltan letras' };
  if (!ACEPTADAS.has(palabra)) return { ok: false, motivo: 'Esa palabra no está en el diccionario' };
  return { ok: true, palabra };
}

export function resultado(intentos: Intento[]): Resultado {
  const ultimo = intentos[intentos.length - 1];
  if (ultimo && ultimo.pistas.every((p) => p === 'correcta')) return 'ganada';
  return intentos.length >= MAX_INTENTOS ? 'perdida' : 'jugando';
}

/** Orden fijo y mezclado de las soluciones (la semilla no cambia, así el desafío diario es igual para todos). */
const ORDEN_DIARIO = mezclar(LISTA_SOLUCIONES, crearAzar(20260418));

/** Palabra del día para una fecha "AAAA-MM-DD". */
export function palabraDelDia(fecha: string): string {
  const n = numeroDeDia(fecha);
  const largo = ORDEN_DIARIO.length;
  return ORDEN_DIARIO[((n % largo) + largo) % largo];
}

/** Palabra al azar para el modo práctica. */
export function palabraAlAzar(azar: () => number = Math.random): string {
  return LISTA_SOLUCIONES[Math.floor(azar() * LISTA_SOLUCIONES.length)];
}

/**
 * Estado del teclado: la mejor pista conocida de cada letra.
 * (correcta > presente > ausente)
 */
export function estadoTeclado(intentos: Intento[]): Record<string, Pista> {
  const rango: Record<Pista, number> = { ausente: 0, presente: 1, correcta: 2 };
  const estado: Record<string, Pista> = {};
  for (const { palabra, pistas } of intentos) {
    [...palabra].forEach((letra, k) => {
      const actual = estado[letra];
      if (!actual || rango[pistas[k]] > rango[actual]) estado[letra] = pistas[k];
    });
  }
  return estado;
}

/** Estadísticas guardadas en el celular. */
export interface Estadisticas {
  jugadas: number;
  ganadas: number;
  rachaActual: number;
  rachaMaxima: number;
  /** Cuántas partidas se ganaron en 1, 2, … 6 intentos. */
  distribucion: number[];
  /** Partida del día en curso (para retomarla si se cierra la app). */
  diaria: { fecha: string; intentos: string[] } | null;
  /** Último día en que se terminó el desafío diario (para la racha). */
  ultimaDiaria: string | null;
}

export const ESTADISTICAS_INICIALES: Estadisticas = {
  jugadas: 0,
  ganadas: 0,
  rachaActual: 0,
  rachaMaxima: 0,
  distribucion: [0, 0, 0, 0, 0, 0],
  diaria: null,
  ultimaDiaria: null,
};

/** Suma una partida terminada a las estadísticas. La racha sólo cuenta desafíos diarios en días seguidos. */
export function registrarPartida(
  e: Estadisticas,
  gano: boolean,
  intentosUsados: number,
  fechaDiaria: string | null,
): Estadisticas {
  const distribucion = [...e.distribucion];
  if (gano) distribucion[intentosUsados - 1] += 1;
  let { rachaActual, ultimaDiaria } = e;
  if (fechaDiaria) {
    const seguido = ultimaDiaria != null && numeroDeDia(fechaDiaria) - numeroDeDia(ultimaDiaria) === 1;
    rachaActual = gano ? (seguido ? rachaActual + 1 : 1) : 0;
    ultimaDiaria = fechaDiaria;
  }
  return {
    ...e,
    jugadas: e.jugadas + 1,
    ganadas: e.ganadas + (gano ? 1 : 0),
    distribucion,
    rachaActual,
    rachaMaxima: Math.max(e.rachaMaxima, rachaActual),
    ultimaDiaria,
  };
}
