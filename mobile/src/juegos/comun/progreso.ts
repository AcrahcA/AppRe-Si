import { almacen } from '../../lib/almacen';

/**
 * Guarda el progreso de los minijuegos SÓLO en el celular (no se manda al servidor).
 * SecureStore admite valores chicos, así que cada juego guarda un JSON corto con su propia clave.
 */
const PREFIJO = 'resi_juego_';

export async function leerProgreso<T>(juego: string, porDefecto: T): Promise<T> {
  try {
    const crudo = await almacen.leer(PREFIJO + juego);
    return crudo ? { ...porDefecto, ...JSON.parse(crudo) } : porDefecto;
  } catch {
    return porDefecto;
  }
}

export async function guardarProgreso<T>(juego: string, valor: T): Promise<void> {
  try {
    await almacen.guardar(PREFIJO + juego, JSON.stringify(valor));
  } catch {
    // Sin almacenamiento (modo privado del navegador): se juega igual, sólo no se recuerda.
  }
}
