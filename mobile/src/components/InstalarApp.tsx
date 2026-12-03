import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Download, Share, SquarePlus, X } from 'lucide-react-native';
import { crearEstilos, espacio, fuentes, iconos, radio, useColores } from '../theme';
import { Boton, Texto } from './ui';
import Logo from './marca/Logo';

const CLAVE_OCULTO = 'resi_instalar_oculto';

type Modo = 'android' | 'ios' | null;

/** ¿Ya se abrió como app instalada (pantalla completa)? */
function enModoApp(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

function esIphone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // iPadOS se presenta como Mac con pantalla táctil
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function leerOculto(): boolean {
  try {
    return localStorage.getItem(CLAVE_OCULTO) === '1';
  } catch {
    return false;
  }
}

/**
 * Tarjeta "Instalá ReSí!" de la versión web (PWA). En el celular no se muestra (ya es una app).
 * - Android / Chrome: botón que abre el instalador del sistema.
 * - iPhone / Safari: Apple no permite un botón; se explica cómo: Compartir → "Agregar a inicio".
 */
export default function InstalarApp({ sobreOscuro = false }: { sobreOscuro?: boolean }) {
  const colores = useColores();
  const styles = useStyles();
  const [modo, setModo] = useState<Modo>(null);
  const [oculto, setOculto] = useState(true);

  useEffect(() => {
    if (Platform.OS !== 'web' || enModoApp()) return;
    setOculto(leerOculto());
    const actualizar = () => setModo((window as any).__resiInstalar ? 'android' : esIphone() ? 'ios' : null);
    const instalada = () => setModo(null);
    actualizar();
    window.addEventListener('resi-instalable', actualizar);
    window.addEventListener('resi-instalada', instalada);
    return () => {
      window.removeEventListener('resi-instalable', actualizar);
      window.removeEventListener('resi-instalada', instalada);
    };
  }, []);

  if (Platform.OS !== 'web' || !modo || oculto) return null;

  const instalar = async () => {
    const evento = (window as any).__resiInstalar;
    if (!evento) return;
    evento.prompt();
    const { outcome } = await evento.userChoice.catch(() => ({ outcome: 'dismissed' }));
    if (outcome === 'accepted') setModo(null);
  };

  const cerrar = () => {
    setOculto(true);
    try {
      localStorage.setItem(CLAVE_OCULTO, '1');
    } catch {}
  };

  const texto = sobreOscuro ? colores.marcaTexto : colores.texto;
  const suave = sobreOscuro ? colores.marcaTextoSuave : colores.textoSuave;

  return (
    <View style={[styles.caja, sobreOscuro ? styles.cajaOscura : styles.cajaClara]} accessibilityRole="summary">
      <Pressable onPress={cerrar} hitSlop={12} style={styles.cerrar} accessibilityRole="button" accessibilityLabel="No mostrar más">
        <X size={iconos.sm} color={suave} />
      </Pressable>
      <View style={styles.fila}>
        <Logo tamano={44} sobreOscuro={sobreOscuro} />
        <View style={{ flex: 1, gap: 2 }}>
          <Texto variante="cuerpoFuerte" color={texto}>Instalá ReSí! en tu celular</Texto>
          <Texto variante="mini" color={suave}>Se abre como una app, a pantalla completa y más rápido.</Texto>
        </View>
      </View>
      {modo === 'android' ? (
        <Boton titulo="Instalar app" icono={Download} variante="acento" onPress={instalar} anchoCompleto />
      ) : (
        <View style={styles.pasos}>
          <View style={styles.paso}>
            <Share size={iconos.sm} color={colores.secundario} />
            <Texto variante="chico" color={texto} style={{ flex: 1 }}>1. Tocá <Texto variante="chico" color={texto} style={{ fontFamily: fuentes.cuerpoExtra }}>Compartir</Texto> en Safari</Texto>
          </View>
          <View style={styles.paso}>
            <SquarePlus size={iconos.sm} color={colores.secundario} />
            <Texto variante="chico" color={texto} style={{ flex: 1 }}>2. Elegí <Texto variante="chico" color={texto} style={{ fontFamily: fuentes.cuerpoExtra }}>Agregar a inicio</Texto></Texto>
          </View>
        </View>
      )}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  caja: { borderRadius: radio.lg, padding: espacio.lg, gap: espacio.md, borderWidth: 1 },
  cajaClara: { backgroundColor: colores.superficie, borderColor: colores.borde },
  cajaOscura: { backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.18)' },
  cerrar: { position: 'absolute', top: espacio.sm, right: espacio.sm, padding: espacio.xs, zIndex: 1 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, paddingRight: espacio.xl },
  pasos: { gap: espacio.sm },
  paso: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm },
}));
