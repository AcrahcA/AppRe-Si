import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import type { ClaveModelo } from './tipos';

/**
 * Archivo de cada modelo, o `null` si se construye por código dentro de la escena.
 * Cada modelo es UN archivo .glb (geometría + texturas juntas) con nombre único.
 * Así el APK no falla en :app:packageReleaseResources (antes "scene.gltf"/"scene.bin" de dos modelos
 * terminaban con el mismo nombre en res/raw/) y no hay que buscar archivos "hermanos" en tiempo de ejecución,
 * cosa que en el APK no existe. Se generan con herramientas/empaquetar_glb.py.
 */
const ARCHIVOS: Record<ClaveModelo, number | null> = {
  tomate: require('../../../assets/models/tomatera.glb'),
  mariposa: require('../../../assets/models/mariposa.glb'),
  hornero: null,
};

async function leerBase64Web(uri: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function leer(archivo: number): Promise<string> {
  const asset = Asset.fromModule(archivo);
  // en el APK copia el recurso de res/raw a un archivo local; en Expo Go lo descarga de Metro
  await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  if (!uri) throw new Error('No se encontró el modelo 3D');
  if (Platform.OS === 'web' || /^https?:/.test(uri)) return leerBase64Web(uri);
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

/** Cada .glb se lee UNA sola vez, aunque haya varios avatares en pantalla o se vuelva a entrar a la pestaña. */
const leidos = new Map<ClaveModelo, Promise<string | null>>();

/** El modelo en base64 (`null` si no necesita archivo). */
export function obtenerModelo(clave: ClaveModelo): Promise<string | null> {
  let p = leidos.get(clave);
  if (!p) {
    const archivo = ARCHIVOS[clave];
    p = (archivo === null ? Promise.resolve(null) : leer(archivo)).catch((e) => {
      leidos.delete(clave); // permitir reintentar si falló
      throw e;
    });
    leidos.set(clave, p);
  }
  return p;
}
