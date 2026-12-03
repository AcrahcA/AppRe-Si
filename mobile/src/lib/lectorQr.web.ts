/**
 * En la web (PWA), expo-camera lee los QR con `barcode-detector` (ZXing en WebAssembly).
 * Por defecto ese paquete baja el .wasm de un CDN externo, que la CSP bloquea a propósito.
 * Acá le decimos que lo tome del propio sitio (scripts/preparar-web.mjs lo copia a public/zxing/).
 * Si el navegador ya trae BarcodeDetector nativo (Chrome en Android), esto ni se usa.
 */
let preparado = false;

export function prepararLectorQr(): void {
  if (preparado) return;
  preparado = true;
  const base = process.env.EXPO_BASE_URL ?? '';
  import('barcode-detector')
    .then(({ setZXingModuleOverrides }) => {
      setZXingModuleOverrides({ locateFile: (archivo: string) => `${base}/zxing/${archivo}` });
    })
    .catch(() => {
      preparado = false;
    });
}
