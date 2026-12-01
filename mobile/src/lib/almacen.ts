import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** Guardado clave/valor en el celular (SecureStore) o en el navegador (localStorage). */
export const almacen = {
  leer: (k: string): Promise<string | null> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k),
  guardar: (k: string, v: string): Promise<void> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v),
  borrar: (k: string): Promise<void> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k),
};
