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
 * 'tomate' y 'mariposa' son archivos glTF; 'hornero' se construye por código dentro de la escena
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

interface ModelBundle {
  gltf: number;
  textures: Record<string, number>;
}

const MODEL_ASSETS: Record<ClaveGltf, ModelBundle> = {
  tomate: {
    gltf: require('../../assets/models/tomatera_cg/scene.gltf'),
    textures: {
      'tomate_baseColor.jpeg': require('../../assets/models/tomatera_cg/textures/tomate_baseColor.jpeg'),
      'tomatera_baseColor.png': require('../../assets/models/tomatera_cg/textures/tomatera_baseColor.png'),
    },
  },
  mariposa: {
    gltf: require('../../assets/models/butterfly/scene.gltf'),
    textures: {
      'mat1_baseColor.jpeg': require('../../assets/models/butterfly/textures/mat1_baseColor.jpeg'),
    },
  },
};

function mimeDesdeRuta(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

const esWeb = Platform.OS === 'web';

/** En web no existe expo-file-system: se lee el asset con fetch. */
async function leerTexto(uri: string): Promise<string> {
  if (esWeb) return (await fetch(uri)).text();
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
}

async function leerBase64Web(uri: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function descargarAssetBase64(mod: number): Promise<string> {
  const asset = Asset.fromModule(mod);
  await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  if (!uri) throw new Error('Asset sin URI local');
  if (esWeb) return leerBase64Web(uri);
  return FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

async function leerBinDesdeGltfUri(gltfUri: string, gltfJson: any): Promise<string> {
  const nombreBin =
    typeof gltfJson?.buffers?.[0]?.uri === 'string' && !gltfJson.buffers[0].uri.startsWith('data:')
      ? gltfJson.buffers[0].uri.split('/').pop() || 'scene.bin'
      : 'scene.bin';

  const binUri = gltfUri.replace(/[^/?#]+(\?[^#]*)?$/, `${nombreBin}$1`);

  if (esWeb || binUri.startsWith('http://') || binUri.startsWith('https://')) {
    return leerBase64Web(binUri);
  }

  return FileSystem.readAsStringAsync(binUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
}

/**
 * Caché en memoria: el glTF embebido (varios MB en base64) se arma UNA sola vez por modelo,
 * aunque haya varios avatares en pantalla o se vuelva a entrar a la pestaña.
 */
const cacheModelos = new Map<ClaveGltf, Promise<string>>();

function obtenerGltfEmbebido(clave: ClaveGltf): Promise<string> {
  let p = cacheModelos.get(clave);
  if (!p) {
    p = construirGltfEmbebido(clave).catch((e) => {
      cacheModelos.delete(clave); // permitir reintentar si falló
      throw e;
    });
    cacheModelos.set(clave, p);
  }
  return p;
}

async function construirGltfEmbebido(clave: ClaveGltf): Promise<string> {
  const bundle = MODEL_ASSETS[clave];

  const gltfAsset = Asset.fromModule(bundle.gltf);
  await gltfAsset.downloadAsync();
  const gltfUri = gltfAsset.localUri || gltfAsset.uri;
  if (!gltfUri) throw new Error('No se encontró scene.gltf');

  const gltfTexto = await leerTexto(gltfUri);
  const gltfJson = JSON.parse(gltfTexto);

  if (Array.isArray(gltfJson.buffers) && gltfJson.buffers.length > 0) {
    const binB64 = await leerBinDesdeGltfUri(gltfUri, gltfJson);
    gltfJson.buffers[0].uri = `data:application/octet-stream;base64,${binB64}`;
  }

  if (Array.isArray(gltfJson.images)) {
    for (const img of gltfJson.images) {
      if (typeof img?.uri !== 'string' || img.uri.startsWith('data:')) continue;
      const nombreArchivo = img.uri.split('/').pop() || img.uri;
      const texMod = bundle.textures[img.uri] ?? bundle.textures[nombreArchivo];
      if (texMod) {
        const texB64 = await descargarAssetBase64(texMod);
        img.uri = `data:${mimeDesdeRuta(nombreArchivo)};base64,${texB64}`;
      } else {
        delete img.uri;
      }
    }
  }

  return JSON.stringify(gltfJson);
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
        const embebido = clave === 'hornero' ? 'null' : await obtenerGltfEmbebido(clave);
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

  const html = useMemo(() => {
    if (!gltfPayload) return '';
    // JSON seguro para incrustar dentro de <script> (evita que un "</" cierre la etiqueta)
    const seguro = (v: unknown) => JSON.stringify(v).replace(/<\//g, '<\\/');
    const config = {
      modelo: clave,
      escala: escalaEtapa,
      margen,
      controles,
      circulo,
      reducido,
    };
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
  }, [gltfPayload, clave, escalaEtapa, margen, controles, circulo, reducido]);

  // En web, el iframe avisa los toques con postMessage
  useEffect(() => {
    if (!esWeb || !onPressModelo) return;
    const escuchar = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      try {
        if (JSON.parse(ev.data).type === 'tap') onPressModelo();
      } catch {}
    };
    window.addEventListener('message', escuchar);
    return () => window.removeEventListener('message', escuchar);
  }, [onPressModelo]);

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
        <iframe ref={iframeRef} title={`Modelo 3D ${clave}`} srcDoc={html} style={{ border: 0, width: '100%', height: '100%', background: 'transparent' }} />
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