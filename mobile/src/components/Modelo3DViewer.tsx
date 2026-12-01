import { ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { WebView } from 'react-native-webview';
import { colores } from '../theme';

// Los tipos de react-native-webview 14 no coinciden con React 19: se tipa el componente a mano.
const VistaWeb = WebView as unknown as ComponentType<any>;

/** Modelos 3D disponibles (ver el mapeo clave → modelo en AvatarArt). */
export type ClaveModelo = 'tomate' | 'mariposa';
export const tieneModelo3D = (clave: string): clave is ClaveModelo => clave === 'tomate' || clave === 'mariposa';

interface Props {
  clave: ClaveModelo;
  etapa: number;
  /** Ancho del visor (y alto, si no se indica `alto`). */
  tamano: number;
  /** Alto del visor para formas rectangulares. */
  alto?: number;
  /** Aire alrededor del modelo (1 = justo). En marcos circulares conviene más, porque se recortan las esquinas. */
  margen?: number;
  onPressModelo?: () => void;
}

interface ModelBundle {
  gltf: number;
  bin: number;
  textures: Record<string, number>;
}

const MODEL_ASSETS: Record<ClaveModelo, ModelBundle> = {
  tomate: {
    gltf: require('../../assets/models/tomatera_cg/scene.gltf'),
    bin: require('../../assets/models/tomatera_cg/scene.bin'),
    textures: {
      'tomate_baseColor.jpeg': require('../../assets/models/tomatera_cg/textures/tomate_baseColor.jpeg'),
      'tomatera_baseColor.png': require('../../assets/models/tomatera_cg/textures/tomatera_baseColor.png'),
    },
  },
  mariposa: {
    gltf: require('../../assets/models/butterfly/scene.gltf'),
    bin: require('../../assets/models/butterfly/scene.bin'),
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

/**
 * Caché en memoria: el glTF embebido (varios MB en base64) se arma UNA sola vez por modelo,
 * aunque haya varios avatares en pantalla o se vuelva a entrar a la pestaña.
 */
const cacheModelos = new Map<ClaveModelo, Promise<string>>();

function obtenerGltfEmbebido(clave: ClaveModelo): Promise<string> {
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

async function construirGltfEmbebido(clave: ClaveModelo): Promise<string> {
  const bundle = MODEL_ASSETS[clave];

  const gltfAsset = Asset.fromModule(bundle.gltf);
  await gltfAsset.downloadAsync();
  const gltfUri = gltfAsset.localUri || gltfAsset.uri;
  if (!gltfUri) throw new Error('No se encontró scene.gltf');

  const gltfTexto = await leerTexto(gltfUri);
  const gltfJson = JSON.parse(gltfTexto);

  if (Array.isArray(gltfJson.buffers) && gltfJson.buffers.length > 0) {
    const binB64 = await descargarAssetBase64(bundle.bin);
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

export default function Modelo3DViewer({ clave, etapa, tamano, alto, margen = 1.06, onPressModelo }: Props) {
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
        const embebido = await obtenerGltfEmbebido(clave);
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
    const safeGltfJson = JSON.stringify(gltfPayload);

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; touch-action: none; }
  canvas { display: block; width: 100%; height: 100%; }
  #status { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-family: sans-serif; font-size: 11px; color: #222; pointer-events: none; }
</style>
</head>
<body>
<div id="status">3D...</div>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
<script>
(function () {
  const statusEl = document.getElementById('status');
  function reportError(msg) {
    statusEl.textContent = '3D err';
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: String(msg) }));
    } catch (_) {}
  }

  window.onerror = function (msg, url, line) { reportError(msg + ' (L' + line + ')'); };

  if (!window.THREE || !THREE.GLTFLoader) {
    reportError('No cargó Three.js');
    return;
  }

  const scene = new THREE.Scene();
  const width = window.innerWidth || 160;
  const height = window.innerHeight || 160;

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 100);
  // Dirección de la cámara: de frente y apenas desde arriba. La distancia se calcula al cargar el modelo.
  const DIRECCION = new THREE.Vector3(0, 0.35, 3.0).normalize();
  camera.position.copy(DIRECCION).multiplyScalar(3.0);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputEncoding = THREE.sRGBEncoding;
  document.body.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x888888, 1.4);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.6);
  dirLight.position.set(3, 4, 5);
  scene.add(dirLight);

  const backLight = new THREE.DirectionalLight(0xffffff, 0.8);
  backLight.position.set(-3, 2, -4);
  scene.add(backLight);

  const pivot = new THREE.Group();
  scene.add(pivot);

  let mixer = null;
  let pulse = 0;

  const loader = new THREE.GLTFLoader();
  loader.parse(
    ${safeGltfJson},
    '',
    function (gltf) {
      const obj = gltf.scene;
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const targetSize = 1.75 * ${escalaEtapa};
      const scale = targetSize / maxDim;

      obj.scale.setScalar(scale);
      obj.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      pivot.add(obj);

      // ENCUADRE AUTOMÁTICO como cilindro: el modelo gira sobre su eje vertical, así que se mide
      // su radio horizontal (r) y su media altura (h) reales, y la cámara se aleja lo justo para que el
      // modelo de la etapa 4 entre completo en cualquier ángulo de giro y en cualquier forma de marco.
      pivot.updateMatrixWorld(true);
      let r = 0, h = 0;
      const v = new THREE.Vector3();
      obj.traverse(function (n) {
        const pos = n.isMesh && n.geometry && n.geometry.attributes.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld);
          r = Math.max(r, Math.hypot(v.x, v.z));
          h = Math.max(h, Math.abs(v.y));
        }
      });
      const k = 0.999 / ${escalaEtapa}; // medidas de la etapa 4
      r = (r || 1) * k; h = (h || 1) * k;
      const fovV = THREE.MathUtils.degToRad(camera.fov);
      const fovH = 2 * Math.atan(Math.tan(fovV / 2) * camera.aspect);
      const distancia = Math.max(
        h / Math.tan(fovV / 2) + r, // alto: el borde más cercano del cilindro se ve más grande
        r / Math.sin(fovH / 2)       // ancho: silueta del cilindro
      ) * ${margen};
      camera.position.copy(DIRECCION).multiplyScalar(distancia);
      camera.near = distancia / 100;
      camera.far = distancia * 4;
      camera.updateProjectionMatrix();
      camera.lookAt(0, 0, 0);

      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(obj);
        gltf.animations.forEach(function (clip) { mixer.clipAction(clip).play(); });
      }

      statusEl.style.display = 'none';
    },
    function (err) {
      reportError((err && err.message) || err || 'Error parseando glTF');
    }
  );

  let dragging = false, moved = false, prevX = 0, prevY = 0, velY = 0;
  // Vaivén suave alrededor de la mejor pose en lugar de girar sin parar:
  // así la mariposa nunca queda de canto y la tomatera no muestra sus hojas planas de costado.
  const VAIVEN = 0.35;
  let tiempo = 0;
  const dom = renderer.domElement;

  dom.addEventListener('pointerdown', function (e) {
    dragging = true; moved = false; prevX = e.clientX; prevY = e.clientY;
  });

  window.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
    prevX = e.clientX; prevY = e.clientY;
    velY = dx * 0.014;
    pivot.rotation.y += dx * 0.014;
    pivot.rotation.x = Math.max(-0.9, Math.min(0.9, pivot.rotation.x + dy * 0.01));
  });

  window.addEventListener('pointerup', function () {
    if (dragging && !moved) {
      pulse = 1;
      try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'tap' })); } catch (_) {}
    }
    dragging = false;
  });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    if (mixer) mixer.update(dt);
    if (!dragging) {
      tiempo += dt;
      if (Math.abs(velY) > 0.002) {
        // inercia después de arrastrar
        pivot.rotation.y += velY;
        velY *= 0.92;
      } else {
        // vuelve despacio a la mejor pose y se balancea
        velY = 0;
        const objetivo = Math.sin(tiempo * 0.8) * VAIVEN;
        const actual = pivot.rotation.y;
        const dif = Math.atan2(Math.sin(objetivo - actual), Math.cos(objetivo - actual));
        pivot.rotation.y = actual + dif * 0.04;
        pivot.rotation.x += (0 - pivot.rotation.x) * 0.04;
      }
    }
    if (pulse > 0) {
      pulse = Math.max(0, pulse - dt * 2.5);
      pivot.scale.setScalar(1 + Math.sin(pulse * Math.PI) * 0.08);
    } else {
      pivot.scale.setScalar(1);
    }
    renderer.render(scene, camera);
  }
  animate();
})();
</script>
</body>
</html>`;
  }, [gltfPayload, escalaEtapa, margen]);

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
        <iframe title={`Modelo 3D ${clave}`} srcDoc={html} style={{ border: 0, width: '100%', height: '100%', background: 'transparent' }} />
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

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: 'transparent' },
  center: { alignItems: 'center', justifyContent: 'center' },
  webview: { flex: 1, backgroundColor: 'transparent' },
  errTxt: { fontSize: 10, color: colores.textoSuave, textAlign: 'center', fontWeight: '600' },
});