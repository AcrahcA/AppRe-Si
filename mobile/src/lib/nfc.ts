import { Platform } from 'react-native';
import { esExpoGo } from './entorno';

/**
 * Lectura del sticker NFC de los tachos.
 *
 * react-native-nfc-manager es un módulo nativo: funciona en el APK / build de desarrollo,
 * pero NO dentro de Expo Go (ahí la app ofrece el QR).
 *
 * Problemas que resuelve esta versión (antes fallaba):
 * - Sólo se pedía la tecnología NDEF: los stickers sin formatear o con otro formato nunca se detectaban
 *   y la lectura quedaba esperando para siempre. Ahora se aceptan NDEF, NfcA, NfcV, IsoDep y Mifare.
 * - Un registro URI (ej. el que graba "NFC Tools" como "URL") se decodificaba como texto y llegaba basura.
 * - No había límite de tiempo ni forma de saber si el NFC estaba apagado.
 * - start() se llamaba en cada verificación; ahora una sola vez.
 */
type Modulo = typeof import('react-native-nfc-manager');

export type EstadoNfc = 'listo' | 'apagado' | 'no-soportado' | 'expo-go' | 'web';

let modulo: Modulo | null | undefined;
let iniciado: Promise<boolean> | null = null;

function cargar(): Modulo | null {
  if (modulo !== undefined) return modulo;
  if (esExpoGo || Platform.OS === 'web') return (modulo = null);
  try {
    modulo = require('react-native-nfc-manager');
  } catch {
    modulo = null;
  }
  return modulo ?? null;
}

async function iniciar(m: Modulo): Promise<boolean> {
  if (!iniciado) {
    iniciado = (async () => {
      if (!(await m.default.isSupported())) return false;
      await m.default.start();
      return true;
    })().catch(() => {
      iniciado = null;
      return false;
    });
  }
  return iniciado;
}

/**
 * WEB / PWA: Chrome en Android trae "Web NFC" (NDEFReader). Safari (iPhone) y las computadoras no:
 * ahí la app ofrece el QR. Sólo funciona en páginas HTTPS.
 */
const webNfcDisponible = () => Platform.OS === 'web' && typeof window !== 'undefined' && 'NDEFReader' in window;
let lecturaWeb: AbortController | null = null;

function tokenDesdeRegistrosWeb(registros: any[]): string | null {
  for (const r of registros ?? []) {
    try {
      if (!r?.data) continue;
      const texto = new TextDecoder(r.encoding || 'utf-8').decode(r.data).replace(/[\u0000-\u001f]/g, '').trim();
      if (!texto) continue;
      if (r.recordType === 'url' || r.recordType === 'absolute-url') {
        const q = /[?&](?:t|token|tacho)=([^&#]+)/i.exec(texto);
        if (q) return decodeURIComponent(q[1]);
        const partes = texto.split(/[/:]/).filter(Boolean);
        if (partes.length) return partes[partes.length - 1];
      }
      return texto;
    } catch {
      // probar con el siguiente registro
    }
  }
  return null;
}

async function leerTokenNfcWeb(timeoutMs: number): Promise<string> {
  cancelarNfc();
  const control = new AbortController();
  lecturaWeb = control;
  const lector = new (window as any).NDEFReader();
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      control.abort();
      reject(new ErrorNfc('No se detectó ningún sticker. Acercá el celular al centro del sticker y probá de nuevo.'));
    }, timeoutMs);
    const terminar = () => {
      clearTimeout(timer);
      control.abort();
      if (lecturaWeb === control) lecturaWeb = null;
    };
    control.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new ErrorNfc('Lectura cancelada', true));
    });
    lector.onreading = (ev: any) => {
      const token = tokenDesdeRegistrosWeb(ev.message?.records) ?? (ev.serialNumber ? String(ev.serialNumber) : null);
      terminar();
      if (token) resolve(token);
      else reject(new ErrorNfc('No se pudo leer el sticker, probá de nuevo'));
    };
    lector.onreadingerror = () => {
      terminar();
      reject(new ErrorNfc('No se pudo leer el sticker, probá de nuevo'));
    };
    lector.scan({ signal: control.signal }).catch((e: any) => {
      terminar();
      if (e?.name === 'NotAllowedError') reject(new ErrorNfc('Permití el uso de NFC en el navegador para leer el sticker.'));
      else if (e?.name === 'NotReadableError') reject(new ErrorNfc('Activá el NFC del celular y probá de nuevo.'));
      else reject(new ErrorNfc('Este navegador no puede leer NFC. Usá el código QR.'));
    });
  });
}

/** Indica si se puede leer NFC ahora y, si no, por qué. */
export async function estadoNfc(): Promise<EstadoNfc> {
  if (Platform.OS === 'web') return webNfcDisponible() ? 'listo' : 'web';
  if (esExpoGo) return 'expo-go';
  const m = cargar();
  if (!m) return 'no-soportado';
  try {
    if (!(await iniciar(m))) return 'no-soportado';
    // iOS no permite consultar si está encendido: siempre lo está si es compatible
    if (Platform.OS === 'ios') return 'listo';
    return (await m.default.isEnabled()) ? 'listo' : 'apagado';
  } catch {
    return 'no-soportado';
  }
}

/** Escucha cuando el usuario enciende/apaga el NFC (Android). Devuelve la función para dejar de escuchar. */
export function escucharCambiosNfc(onCambio: () => void): () => void {
  const m = cargar();
  if (!m) return () => {};
  try {
    m.default.setEventListener(m.NfcEvents.StateChanged, () => onCambio());
  } catch {
    return () => {};
  }
  return () => {
    try {
      m.default.setEventListener(m.NfcEvents.StateChanged, null);
    } catch {}
  };
}

/** Abre los ajustes de NFC del sistema (sólo Android). */
export async function abrirAjustesNfc() {
  const m = cargar();
  if (m && Platform.OS === 'android') await m.default.goToNfcSetting().catch(() => false);
}

export class ErrorNfc extends Error {
  constructor(message: string, public cancelado = false) {
    super(message);
  }
}

/** Decodifica bytes UTF-8 sin depender de TextDecoder (no siempre existe en Hermes). */
function bytesAString(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xc0 && b < 0xe0) out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else if (b >= 0xe0 && b < 0xf0)
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    else i += 3; // caracteres de 4 bytes (emojis) se ignoran
  }
  return out;
}

/** Extrae el token de un registro NDEF (texto, URI o payload crudo). */
function tokenDesdeNdef(m: Modulo, registros: any[] | undefined): string | null {
  if (!registros?.length) return null;
  const { Ndef } = m;
  for (const r of registros) {
    const payload = Uint8Array.from(r.payload ?? []);
    if (!payload.length) continue;
    try {
      if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_TEXT)) {
        const t = Ndef.text.decodePayload(payload).trim();
        if (t) return t;
      }
      if (Ndef.isType(r, Ndef.TNF_WELL_KNOWN, Ndef.RTD_URI)) {
        const uri = Ndef.uri.decodePayload(payload).trim();
        // Admite "resi://tacho/NFC-XXXX", "https://.../tacho?t=NFC-XXXX" o el token solo
        const q = /[?&](?:t|token|tacho)=([^&#]+)/i.exec(uri);
        if (q) return decodeURIComponent(q[1]);
        const partes = uri.split(/[/:]/).filter(Boolean);
        if (partes.length) return partes[partes.length - 1];
      }
      // MIME u otro: se interpreta el payload como texto UTF-8
      const crudo = bytesAString(Array.from(payload)).replace(/[\u0000-\u001f]/g, '').trim();
      if (crudo) return crudo;
    } catch {
      // probar con el siguiente registro
    }
  }
  return null;
}

/**
 * Espera a que el alumno acerque el celular al sticker y devuelve el token:
 * el texto NDEF grabado o, si el sticker está vacío, el ID (número de serie) del chip.
 */
export async function leerTokenNfc(timeoutMs = 30000): Promise<string> {
  if (webNfcDisponible()) return leerTokenNfcWeb(timeoutMs);
  const m = cargar();
  if (!m) throw new ErrorNfc('El NFC no está disponible en este dispositivo');
  if (!(await iniciar(m))) throw new ErrorNfc('Este celular no tiene NFC');

  const { default: NfcManager, NfcTech } = m;
  const tecnologias =
    Platform.OS === 'ios'
      ? [NfcTech.Ndef, NfcTech.MifareIOS, NfcTech.Iso15693IOS]
      : [NfcTech.Ndef, NfcTech.NfcA, NfcTech.NfcV, NfcTech.IsoDep, NfcTech.MifareClassic, NfcTech.MifareUltralight];

  let timer: ReturnType<typeof setTimeout> | undefined;
  let venció = false;
  try {
    // Una lectura anterior colgada bloquea la nueva: se cancela por las dudas
    await NfcManager.cancelTechnologyRequest().catch(() => {});

    const espera = NfcManager.requestTechnology(tecnologias, {
      alertMessage: 'Acercá el celular al sticker del tacho',
    });
    timer = setTimeout(() => {
      venció = true;
      NfcManager.cancelTechnologyRequest().catch(() => {});
    }, timeoutMs);
    await espera;

    const tag = await NfcManager.getTag();
    const token = tokenDesdeNdef(m, tag?.ndefMessage) ?? (tag?.id ? String(tag.id) : null);
    if (!token) throw new ErrorNfc('No se pudo leer el sticker, probá de nuevo');

    if (Platform.OS === 'ios') await NfcManager.setAlertMessage('¡Sticker leído!').catch(() => {});
    return token;
  } catch (e: any) {
    if (e instanceof ErrorNfc) throw e;
    if (venció) throw new ErrorNfc('No se detectó ningún sticker. Acercá el celular al centro del sticker y probá de nuevo.');
    const msg = String(e?.message ?? e ?? '');
    if (/cancel/i.test(msg) || e?.constructor?.name === 'UserCancel')
      throw new ErrorNfc('Lectura cancelada', true);
    throw new ErrorNfc('Se perdió la conexión con el sticker. Mantené el celular quieto sobre él.');
  } finally {
    if (timer) clearTimeout(timer);
    NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}

export function cancelarNfc() {
  if (Platform.OS === 'web') {
    lecturaWeb?.abort();
    lecturaWeb = null;
    return;
  }
  cargar()?.default.cancelTechnologyRequest().catch(() => {});
}
