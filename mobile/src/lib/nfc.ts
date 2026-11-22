import { Platform } from 'react-native';
import { esExpoGo } from './push';

/**
 * Lectura del sticker NFC del tacho.
 * react-native-nfc-manager es un módulo nativo: funciona en el APK (expo build / EAS),
 * pero NO dentro de Expo Go. En ese caso la app ofrece el QR como alternativa.
 */
type NfcModule = typeof import('react-native-nfc-manager');

let modulo: NfcModule | null = null;
function cargar(): NfcModule | null {
  if (modulo || esExpoGo || Platform.OS === 'web') return modulo;
  try {
    modulo = require('react-native-nfc-manager');
  } catch {
    modulo = null;
  }
  return modulo;
}

export async function nfcDisponible(): Promise<boolean> {
  const m = cargar();
  if (!m) return false;
  try {
    const ok = await m.default.isSupported();
    if (!ok) return false;
    await m.default.start();
    return await m.default.isEnabled();
  } catch {
    return false;
  }
}

/** Espera a que el alumno acerque el celular al sticker y devuelve el token grabado (texto NDEF o ID). */
export async function leerTokenNfc(): Promise<string> {
  const m = cargar();
  if (!m) throw new Error('NFC no disponible en este dispositivo');
  const { default: NfcManager, NfcTech, Ndef } = m;
  try {
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage: 'Acercá el celular al sticker del tacho' });
    const tag = await NfcManager.getTag();
    const registro = tag?.ndefMessage?.[0];
    if (registro?.payload) {
      const texto = Ndef.text.decodePayload(Uint8Array.from(registro.payload));
      if (texto) return texto.trim();
    }
    if (tag?.id) return String(tag.id);
    throw new Error('No se pudo leer el sticker');
  } finally {
    NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}

export function cancelarNfc() {
  cargar()?.default.cancelTechnologyRequest().catch(() => {});
}
