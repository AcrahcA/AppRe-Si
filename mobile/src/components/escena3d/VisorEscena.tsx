import { ComponentType, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { ESCENA_JS } from './codigoEscena';
import type { PropsVisor } from './tipos';

// Los tipos de react-native-webview 14 no coinciden con React 19: se tipa el componente a mano.
const VistaWeb = WebView as unknown as ComponentType<any>;

/** Motor 3D en el CELULAR: la escena corre con Three.js dentro de un WebView. */
export default function VisorEscena({ modelo, gltf, config, onTocar, onError }: PropsVisor) {
  const html = useMemo(() => {
    // JSON seguro para incrustar dentro de <script> (evita que un "</" cierre la etiqueta)
    const seguro = (v: unknown) => JSON.stringify(v).replace(/<\//g, '<\\/');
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
<script>window.RESI = ${seguro({ ...config, modelo, gltf })};</script>
<script>${ESCENA_JS}</script>
</body>
</html>`;
  }, [modelo, gltf, config]);

  return (
    <VistaWeb
      originWhitelist={['*']}
      source={{ html }}
      style={styles.vista}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      onMessage={(ev: any) => {
        try {
          const data = JSON.parse(ev.nativeEvent.data);
          if (data.type === 'tap') onTocar?.();
          else if (data.type === 'error') onError(data.message || 'Error 3D');
        } catch {}
      }}
    />
  );
}

const styles = StyleSheet.create({ vista: { flex: 1, backgroundColor: 'transparent' } });
