import { router, type Href } from 'expo-router';

/**
 * Navegación a prueba de toques repetidos.
 *
 * Si la pantalla tarda en aparecer (o el hilo de JavaScript está ocupado), el usuario vuelve a tocar y cada toque
 * apilaba una pantalla más (el perfil abierto dos veces) o encolaba otro cambio de pestaña, que se ejecutaba solo
 * cuando la app se liberaba. Todas las navegaciones pasan por acá: un toque que llega demasiado pronto después de
 * otro se ignora. El reloj se mira al PROCESAR el toque, así que los toques que se acumularon mientras la app
 * estaba ocupada también quedan descartados (llegan todos juntos).
 */

/** Pausa mínima entre dos navegaciones de pantallas (abrir, volver). */
const PAUSA_PANTALLA_MS = 700;
/** Pausa mínima entre dos cambios de pestaña: más corta, para que cambiar de pestaña siga siendo ágil. */
const PAUSA_PESTANA_MS = 250;

let ultima = 0;

/** `true` si ya pasó la pausa desde la última navegación (y la registra); si no, el toque se ignora. */
export function puedeNavegar(pausaMs: number = PAUSA_PANTALLA_MS): boolean {
  const ahora = Date.now();
  if (ahora - ultima < pausaMs) return false;
  ultima = ahora;
  return true;
}

/** Cambio de pestaña de la barra inferior (pausa corta). */
export function puedeCambiarDePestana(): boolean {
  return puedeNavegar(PAUSA_PESTANA_MS);
}

/** Abre una pantalla encima de la actual. */
export function abrir(ruta: Href) {
  if (puedeNavegar()) router.push(ruta);
}

/** Abre el perfil sin duplicarlo: si ya está en la pila, vuelve a él en lugar de apilar otro. */
export function abrirPerfil() {
  if (puedeNavegar()) router.navigate('/perfil');
}

/** Vuelve a la pantalla anterior (o al inicio si no hay historial). Dos toques seguidos no retroceden dos pantallas. */
export function volver() {
  if (!puedeNavegar()) return;
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}
