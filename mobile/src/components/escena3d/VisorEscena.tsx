import { ComponentType, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Asset } from 'expo-asset';
import { WebView } from 'react-native-webview';
import type { PropsVisor } from './tipos';

// Los tipos de react-native-webview 14 no coinciden con React 19: se tipa el componente a mano.
const VistaWeb = WebView as unknown as ComponentType<any>;

/** Página del visor con Three.js y la escena adentro (la genera `npm run escena`): no necesita internet. */
let pagina: Promise<string> | null = null;
function obtenerPagina(): Promise<string> {
  pagina ??= Asset.fromModule(require('../../../assets/escena3d/visor.html'))
    .downloadAsync()
    .then((a) => {
      if (!a.localUri) throw new Error('No se encontró el visor 3D');
      return a.localUri;
    })
    .catch((e) => {
      pagina = null; // permitir reintentar si falló
      throw e;
    });
  return pagina;
}

/**
 * Motor 3D en el CELULAR: la escena corre con Three.js dentro de un WebView que abre una página local.
 * Al avisar "listo" se le manda la configuración y el modelo; después avisa toques y errores.
 */
export default function VisorEscena(props: PropsVisor) {
  const vista = useRef<any>(null);
  const actual = useRef(props);
  actual.current = props;
  const [uri, setUri] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    obtenerPagina().then(
      (u) => vigente && setUri(u),
      (e) => vigente && actual.current.onError(e?.message ?? 'Error 3D'),
    );
    return () => {
      vigente = false;
    };
  }, []);

  const mandar = useCallback((mensaje: unknown) => {
    vista.current?.injectJavaScript(`window.resiRecibir && window.resiRecibir(${JSON.stringify(mensaje)}); true;`);
  }, []);

  // Antes de "listo" la escena lo ignora: arranca con la configuración vigente en ese momento
  useEffect(() => mandar({ type: 'ajustar', resi: props.config }), [mandar, props.config]);

  if (!uri) return null;
  return (
    <VistaWeb
      key={intento}
      ref={vista}
      originWhitelist={['*']}
      source={{ uri }}
      allowFileAccess
      allowingReadAccessToURL={uri}
      style={styles.vista}
      javaScriptEnabled
      scrollEnabled={false}
      // El sistema puede matar el proceso del WebView por falta de memoria: esa vista ya no sirve, se crea otra
      onRenderProcessGone={() => setIntento((n) => n + 1)}
      onContentProcessDidTerminate={() => setIntento((n) => n + 1)}
      onMessage={(ev: any) => {
        try {
          const data = JSON.parse(ev.nativeEvent.data);
          const { modelo, gltf, config } = actual.current;
          if (data.type === 'listo') mandar({ type: 'config', resi: { ...config, modelo, gltf } });
          else if (data.type === 'cargada') actual.current.onCargada();
          else if (data.type === 'tap') actual.current.onTocar?.();
          else if (data.type === 'error') actual.current.onError(data.message || 'Error 3D');
        } catch {}
      }}
    />
  );
}

const styles = StyleSheet.create({ vista: { flex: 1, backgroundColor: 'transparent' } });
