import { Grid3x3, SpellCheck, type LucideIcon } from 'lucide-react-native';

/**
 * Catálogo de minijuegos. Para sumar un juego nuevo:
 *   1. crear su carpeta en src/juegos/<id>/ (lógica pura + componentes),
 *   2. crear la pantalla en app/juegos/<id>.tsx,
 *   3. agregarlo acá.
 * Todos los juegos son de código propio (sin código ni listas de terceros).
 */
export interface Juego {
  id: string;
  nombre: string;
  descripcion: string;
  ruta: '/juegos/palabra-secreta' | '/juegos/lobos-en-la-costa';
  icono: LucideIcon;
}

export const JUEGOS: Juego[] = [
  {
    id: 'palabra-secreta',
    nombre: 'Palabra Secreta',
    descripcion: 'Adiviná la palabra de 5 letras en 6 intentos con las pistas de colores.',
    ruta: '/juegos/palabra-secreta',
    icono: SpellCheck,
  },
  {
    id: 'lobos-en-la-costa',
    nombre: 'Lobos en la Costa',
    descripcion: 'Ubicá un lobo marino por fila, columna y playa, sin que se toquen.',
    ruta: '/juegos/lobos-en-la-costa',
    icono: Grid3x3,
  },
];
