import { Platform, View } from 'react-native';
import { Bird, Bug, Sprout } from 'lucide-react-native';
import Modelo3DViewer, { type ClaveModelo } from './Modelo3DViewer';

/** Colores de fondo y de detalle de cada avatar (derivados de la paleta de marca). */
const COLORES: Record<string, { color: string; tinta: string }> = {
  tomate: { color: '#81CB7A', tinta: '#2F7A29' },
  mariposa: { color: '#5FC0B6', tinta: '#177A72' },
  hornero: { color: '#D9C2A3', tinta: '#7A5A35' },
};
const GENERICO = { color: '#B8D9D5', tinta: '#0A2F22' };

export const colorAvatar = (clave: string) => (COLORES[clave] ?? GENERICO).color;
export const tintaAvatar = (clave: string) => (COLORES[clave] ?? GENERICO).tinta;

/**
 * Modelo 3D que usa cada avatar:
 * 'tomate' → tomatera_cg; 'mariposa' y 'hornero' (sin modelo propio aún) → butterfly.
 * Para sumar un modelo nuevo: agregalo en MODEL_ASSETS (Modelo3DViewer.tsx) y mapealo acá.
 */
function modeloDe(clave: string): ClaveModelo {
  return clave === 'tomate' ? 'tomate' : 'mariposa';
}

/** Ícono de respaldo SÓLO para la versión web, donde el visor 3D (WebView) no funciona. */
const RESPALDO_WEB = { tomate: Sprout, mariposa: Bug, hornero: Bird } as const;

/**
 * Avatar del alumno dibujado SIEMPRE con su modelo 3D interactivo (se puede girar y tocar).
 * El glTF se arma una sola vez por modelo gracias al caché de Modelo3DViewer.
 */
export default function AvatarArt({
  clave,
  etapa,
  tamano = 160,
  fondo = true,
  onPressModelo,
}: {
  clave: string;
  etapa: number;
  tamano?: number;
  fondo?: boolean;
  onPressModelo?: () => void;
}) {
  const { color, tinta } = COLORES[clave] ?? GENERICO;
  const Respaldo = RESPALDO_WEB[clave as keyof typeof RESPALDO_WEB] ?? Sprout;

  return (
    <View
      accessibilityLabel={`Avatar ${clave}, etapa ${etapa}`}
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano / 2,
        backgroundColor: fondo ? color + '55' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {Platform.OS === 'web' ? (
        <Respaldo size={tamano * 0.5} color={tinta} strokeWidth={1.8} />
      ) : (
        <Modelo3DViewer clave={modeloDe(clave)} etapa={etapa} tamano={tamano} onPressModelo={onPressModelo} />
      )}
    </View>
  );
}
