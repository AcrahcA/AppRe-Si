/**
 * Últimos datos vistos, guardados en el celular para abrir sin esperar al servidor.
 * - Cifrados con AES-256-GCM. La llave vive en el almacén seguro del sistema (Keystore / Keychain) y no sale del equipo.
 * - El archivo está en la carpeta de caché privada de la app: no entra en las copias de seguridad.
 * - Qué entra: `datosSeguros.ts`. Cuándo vence y se borra: `boveda.ts`.
 * En la web no se guarda nada (`datosGuardados.web.ts`): ahí no hay dónde poner la llave a salvo.
 */
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { crearBoveda } from './boveda';
import { alRestaurar, CLAVES, filtrar, filtrarPerfil } from './datosSeguros';

const LLAVE = 'resi_llave_datos';
const OPCIONES: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const ruta = () => `${FileSystem.cacheDirectory}resi-datos.bin`;
const bytes = (t: string) => new TextEncoder().encode(t);

async function llave(crear: boolean): Promise<AESEncryptionKey> {
  const guardada = await SecureStore.getItemAsync(LLAVE, OPCIONES);
  if (guardada) return AESEncryptionKey.import(guardada, 'base64');
  if (!crear) throw new Error('Sin llave');
  const nueva = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(LLAVE, await nueva.encoded('base64'), OPCIONES);
  return nueva;
}

export const datosGuardados = crearBoveda({
  async cifrar(texto, marca) {
    const sellado = await aesEncryptAsync(bytes(texto), await llave(true), { additionalData: bytes(marca) });
    return sellado.combined('base64');
  },
  async descifrar(cifrado, marca) {
    const claro = await aesDecryptAsync(AESSealedData.fromCombined(cifrado), await llave(false), { additionalData: bytes(marca) });
    return new TextDecoder().decode(claro);
  },
  leer: async () => ((await FileSystem.getInfoAsync(ruta())).exists ? FileSystem.readAsStringAsync(ruta()) : null),
  escribir: (cifrado) => FileSystem.writeAsStringAsync(ruta(), cifrado),
  async borrar() {
    // primero la llave: sin ella el archivo ya no se puede leer, aunque fallara su borrado
    await SecureStore.deleteItemAsync(LLAVE, OPCIONES);
    await FileSystem.deleteAsync(ruta(), { idempotent: true });
  },
  claves: CLAVES,
  filtrarPerfil,
  filtrar,
  alRestaurar,
});

/** Identifica la sesión sin guardar el token: su huella SHA-256. */
export const marcaDeSesion = (token: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, token);
