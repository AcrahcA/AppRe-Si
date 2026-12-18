import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Lado más largo de la foto que se manda a la IA: suficiente detalle para el modelo de visión y liviano para subir. */
export const LADO_MAXIMO = 1280;
const CALIDAD_JPEG = 0.8;

/**
 * Prepara la foto del residuo antes de subirla:
 * - la achica a 1280 px de lado mayor (una foto de cámara pesa 3–5 MB; así queda en ~150–300 KB → sube mucho más rápido),
 * - la re-codifica en JPEG con la orientación ya aplicada (la IA la recibe derecha),
 * - y al re-codificarla se descartan los metadatos EXIF (ubicación GPS, modelo del celular): más privacidad.
 * Si algo falla, se usa la foto original para no bloquear al alumno.
 */
export async function prepararFotoParaIA(uri: string, ancho?: number, alto?: number): Promise<string> {
  try {
    const horizontal = (ancho ?? 0) >= (alto ?? 0);
    const mayor = Math.max(ancho ?? 0, alto ?? 0);
    const contexto = ImageManipulator.manipulate(uri);
    if (!mayor || mayor > LADO_MAXIMO) {
      contexto.resize(horizontal ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO });
    }
    const imagen = await contexto.renderAsync();
    const resultado = await imagen.saveAsync({ compress: CALIDAD_JPEG, format: SaveFormat.JPEG });
    return resultado.uri;
  } catch (e) {
    console.warn('[foto] no se pudo optimizar, se envía la original', e);
    return uri;
  }
}
