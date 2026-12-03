import { ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView } from 'react-native-webview';
import { crearEstilos, useColores } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';
import { ESCENA_JS } from './escena3d/escena3d';

// Los tipos de react-native-webview 14 no coinciden con React 19: se tipa el componente a mano.
const VistaWeb = WebView as unknown as ComponentType<any>;

/**
 * Modelos 3D disponibles (ver el mapeo clave → modelo en AvatarArt).
 * 'tomate' y 'mariposa' son archivos .glb; 'hornero' se construye por código dentro de la escena
 * (pájaro + casita de barro), así que no necesita archivo.
 */
export type ClaveModelo = 'tomate' | 'mariposa' | 'hornero';
type ClaveGltf = Exclude<ClaveModelo, 'hornero'>;

interface Props {
  clave: ClaveModelo;
  etapa: number;
  /** Ancho del visor (y alto, si no se indica `alto`). */
  tamano: number;
  /** Alto del visor para formas rectangulares. */
  alto?: number;
  /** Aire alrededor del modelo (1 = justo). En marcos circulares conviene más, porque se recortan las esquinas. */
  margen?: number;
  /** Mostrar la barra de zoom y el botón de reinicio (sólo en vistas grandes). */
  controles?: boolean;
  /** El marco es circular: los controles se ubican más adentro para que no queden recortados. */
  circulo?: boolean;
  onPressModelo?: () => void;
}

/**
 * Cada modelo es UN archivo .glb (geometría + texturas juntas) con nombre único.
 * Así el APK no falla en :app:packageReleaseResources (antes "scene.gltf"/"scene.bin" de dos modelos
 * terminaban con el mismo nombre en res/raw/) y no hay que buscar archivos "hermanos" en tiempo de ejecución,
 * cosa que en el APK no existe. Se generan con herramientas/empaquetar_glb.py.
 */
const MODEL_ASSETS: Record<ClaveGltf, number> = {
  tomate: require('../../assets/models/tomatera.glb'),
  mariposa: require('../../assets/models/mariposa.glb'),
};

const esWeb = Platform.OS === 'web';

async function leerBase64Web(uri: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Caché en memoria: el .glb se lee UNA sola vez por modelo,
 * aunque haya varios avatares en pantalla o se vuelva a entrar a la pestaña.
 */
const cacheModelos = new Map<ClaveGltf, Promise<string>>();

function obtenerModeloBase64(clave: ClaveGltf): Promise<string> {
  let p = cacheModelos.get(clave);
  if (!p) {
    p = leerModelo(clave).catch((e) => {
      cacheModelos.delete(clave); // permitir reintentar si falló
      throw e;
    });
    cacheModelos.set(clave, p);
  }
  return p;
}

async function leerModelo(clave: ClaveGltf): Promise<string> {
  const asset = Asset.fromModule(MODEL_ASSETS[clave]);
  // en el APK copia el recurso de res/raw a un archivo local; en Expo Go lo descarga de Metro
  await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  if (!uri) throw new Error('No se encontró el modelo 3D');
  if (esWeb || /^https?:/.test(uri)) return leerBase64Web(uri);
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

export default function Modelo3DViewer({
  clave, etapa, tamano, alto, margen = 1.06, controles = false, circulo = false, onPressModelo,
}: Props) {
  const reducido = useMovimientoReducido();
  const iframeRef = useRef<any>(null);
  const colores = useColores();
  const styles = useStyles();
  const altoFinal = alto ?? tamano;
  const webRef = useRef<any>(null);
  const [gltfPayload, setGltfPayload] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    setErrorMsg(null);
    setGltfPayload(null);

    (async () => {
      try {
        // el hornero se arma por código: no hay archivo que preparar
        const embebido = clave === 'hornero' ? 'null' : await obtenerModeloBase64(clave);
        if (activo) setGltfPayload(embebido);
      } catch (e: any) {
        console.warn('[Modelo3DViewer]', clave, e);
        if (activo) setErrorMsg(e?.message ?? 'Error preparando modelo 3D');
      }
    })();

    return () => {
      activo = false;
    };
  }, [clave]);

  const escalaEtapa = useMemo(() => {
    const clamped = Math.max(1, Math.min(4, etapa));
    // Crece con la etapa, pero en la etapa 4 el modelo sigue entrando completo en el encuadre
    return 0.88 + (clamped - 1) * 0.04;
  }, [etapa]);

  const config = useMemo(
    () => ({ modelo: clave, escala: escalaEtapa, margen, controles, circulo, reducido }),
    [clave, escalaEtapa, margen, controles, circulo, reducido],
  );

  const html = useMemo(() => {
    if (!gltfPayload || esWeb) return '';
    // JSON seguro para incrustar dentro de <script> (evita que un "</" cierre la etiqueta)
    const seguro = (v: unknown) => JSON.stringify(v).replace(/<\//g, '<\\/');
    // La configuración y el glTF van como JSON; el código de la escena está en escena3d/escena3d.ts
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; touch-action: none; user-select: none; }
  canvas { display: block; width: 100%; height: 100%; }
  #status { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-family: sans-serif; font-size: 11px; color: #4A6560; pointer-events: none; }
</style>
</head>
<body>
<div id="status">3D…</div>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
<script>window.RESI = Object.assign(${seguro(config)}, { gltf: ${clave === 'hornero' ? 'null' : seguro(gltfPayload)} });</script>
<script>${ESCENA_JS}</script>
</body>
</html>`;
  }, [gltfPayload, clave, config]);

  /**
   * WEB / PWA: la escena corre en una página aparte (public/escena3d) dentro de un iframe con sandbox,
   * que sólo carga archivos del propio sitio. Así la app puede usar una política de seguridad (CSP) estricta.
   * Al avisar "listo" se le manda la configuración y el modelo; después avisa toques y errores.
   */
  const enviarConfig = () => {
    if (!gltfPayload) return;
    const resi = { ...config, gltf: clave === 'hornero' ? null : gltfPayload };
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ type: 'config', resi }), '*');
  };
  const enviarConfigRef = useRef(enviarConfig);
  enviarConfigRef.current = enviarConfig;
  const onPressRef = useRef(onPressModelo);
  onPressRef.current = onPressModelo;

  useEffect(() => {
    if (!esWeb) return;
    const escuchar = (ev: MessageEvent) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'listo') enviarConfigRef.current();
        else if (data.type === 'tap') onPressRef.current?.();
        else if (data.type === 'error') setErrorMsg(data.message || 'Error 3D');
      } catch {}
    };
    window.addEventListener('message', escuchar);
    return () => window.removeEventListener('message', escuchar);
  }, []);

  if (errorMsg) {
    return (
      <View style={[styles.box, styles.center, { width: tamano, height: altoFinal }]}>
        <Text style={styles.errTxt} numberOfLines={3}>{errorMsg}</Text>
      </View>
    );
  }

  if (!gltfPayload) {
    return (
      <View style={[styles.box, styles.center, { width: tamano, height: altoFinal }]}>
        <ActivityIndicator color={colores.primario} />
      </View>
    );
  }

  // En la versión web se usa un iframe (react-native-webview no funciona en el navegador)
  if (esWeb) {
    return (
      <View style={[styles.box, { width: tamano, height: altoFinal }]}>
        {/* @ts-ignore: elemento HTML nativo, sólo existe en web */}
        <iframe
          ref={iframeRef}
          title={`Modelo 3D ${clave}`}
          src={`${process.env.EXPO_BASE_URL ?? ''}/escena3d/index.html`}
          sandbox="allow-scripts"
          onLoad={enviarConfig}
          style={{ border: 0, width: '100%', height: '100%', background: 'transparent' }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.box, { width: tamano, height: altoFinal }]}>
      <VistaWeb
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        onMessage={(ev: any) => {
          try {
            const data = JSON.parse(ev.nativeEvent.data);
            if (data.type === 'tap') onPressModelo?.();
            else if (data.type === 'error') {
              console.warn('[Modelo3DViewer]', clave, data.message);
              setErrorMsg(data.message || 'Error 3D');
            }
          } catch {}
        }}
      />
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  box: { overflow: 'hidden', backgroundColor: 'transparent' },
  center: { alignItems: 'center', justifyContent: 'center' },
  webview: { flex: 1, backgroundColor: 'transparent' },
  errTxt: { fontSize: 10, color: colores.textoSuave, textAlign: 'center', fontWeight: '600' },
}));