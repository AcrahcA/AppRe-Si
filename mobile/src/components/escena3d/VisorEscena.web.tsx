import { useCallback, useEffect, useRef } from 'react';
import type { PropsVisor } from './tipos';

/**
 * Motor 3D en la WEB / PWA: la escena corre en una página aparte (public/escena3d) dentro de un iframe con sandbox,
 * que sólo carga archivos del propio sitio. Así la app puede usar una política de seguridad (CSP) estricta.
 * Al avisar "listo" se le manda la configuración y el modelo; después avisa toques y errores.
 */
export default function VisorEscena(props: PropsVisor) {
  const marco = useRef<HTMLIFrameElement>(null);
  const actual = useRef(props);
  actual.current = props;

  const mandar = useCallback((mensaje: unknown) => {
    marco.current?.contentWindow?.postMessage(JSON.stringify(mensaje), '*');
  }, []);
  const iniciar = useCallback(() => {
    const { modelo, gltf, config } = actual.current;
    mandar({ type: 'config', resi: { ...config, modelo, gltf } });
  }, [mandar]);

  // Antes de "listo" la escena lo ignora: arranca con la configuración vigente en ese momento
  useEffect(() => mandar({ type: 'ajustar', resi: props.config }), [mandar, props.config]);

  useEffect(() => {
    const escuchar = (ev: MessageEvent) => {
      if (!marco.current || ev.source !== marco.current.contentWindow) return;
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'listo') iniciar();
        else if (data.type === 'cargada') actual.current.onCargada();
        else if (data.type === 'tap') actual.current.onTocar?.();
        else if (data.type === 'error') actual.current.onError(data.message || 'Error 3D');
      } catch {}
    };
    window.addEventListener('message', escuchar);
    return () => window.removeEventListener('message', escuchar);
  }, [iniciar]);

  return (
    <iframe
      ref={marco}
      title={`Modelo 3D ${props.modelo}`}
      src={`${process.env.EXPO_BASE_URL ?? ''}/escena3d/index.html`}
      sandbox="allow-scripts"
      onLoad={iniciar}
      style={{ border: 0, width: '100%', height: '100%', background: 'transparent' }}
    />
  );
}
