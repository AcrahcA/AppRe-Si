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

/**
 * Lado más largo del cuadro de la vista previa. 640 px es lo que espera el modelo: con 320 la confianza baja y pierde
 * la botella; con 640 el cuadro igual pesa sólo ~15–25 KB.
 */
export const LADO_PREVIA = 640;

/**
 * Achica un cuadro de la cámara para la vista previa en vivo. Si ya viene chico (la cámara lo entrega con
 * `scale`) no se toca. Si algo falla devuelve `null`: ese cuadro simplemente se saltea.
 */
export async function prepararCuadroPrevio(uri: string, ancho?: number, alto?: number): Promise<string | null> {
  try {
    const mayor = Math.max(ancho ?? 0, alto ?? 0);
    if (mayor && mayor <= LADO_PREVIA * 1.5) return uri;
    const horizontal = (ancho ?? 0) >= (alto ?? 0);
    const contexto = ImageManipulator.manipulate(uri);
    contexto.resize(horizontal ? { width: LADO_PREVIA } : { height: LADO_PREVIA });
    const imagen = await contexto.renderAsync();
    return (await imagen.saveAsync({ compress: 0.6, format: SaveFormat.JPEG })).uri;
  } catch (e) {
    if (__DEV__) console.warn('[previa] no se pudo achicar el cuadro', e);
    return null;
  }
}
