import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Guardado clave/valor: en el celular usa SecureStore (cifrado por el sistema);
 * en la web / PWA usa localStorage. En modo privado o con el almacenamiento bloqueado
 * localStorage puede fallar: en ese caso la app sigue funcionando sin recordar la sesión.
 */
function web<T>(accion: () => T, porDefecto: T): Promise<T> {
  try {
    return Promise.resolve(accion());
  } catch {
    return Promise.resolve(porDefecto);
  }
}

export const almacen = {
  leer: (k: string): Promise<string | null> =>
    Platform.OS === 'web' ? web(() => globalThis.localStorage?.getItem(k) ?? null, null) : SecureStore.getItemAsync(k),
  guardar: (k: string, v: string): Promise<void> =>
    Platform.OS === 'web' ? web(() => globalThis.localStorage?.setItem(k, v), undefined) : SecureStore.setItemAsync(k, v),
  borrar: (k: string): Promise<void> =>
    Platform.OS === 'web' ? web(() => globalThis.localStorage?.removeItem(k), undefined) : SecureStore.deleteItemAsync(k),
};
