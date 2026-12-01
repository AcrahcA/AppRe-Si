import { Platform, View } from 'react-native';
import {
  Bean, Bird, Bug, Cherry, Egg, Feather, Flower2, Leaf, Sprout, Worm, type LucideIcon,
} from 'lucide-react-native';
import Modelo3DViewer, { tieneModelo3D } from './Modelo3DViewer';

/** Color e íconos 2D (uno por etapa) de cada avatar. */
const ARTE: Record<string, { color: string; tinta: string; etapas: LucideIcon[] }> = {
  tomate: { color: '#86EFAC', tinta: '#15803D', etapas: [Sprout, Leaf, Flower2, Cherry] },
  mariposa: { color: '#67E8F9', tinta: '#0E7490', etapas: [Egg, Worm, Bean, Bug] },
  hornero: { color: '#FCD9A8', tinta: '#8B5A2B', etapas: [Egg, Feather, Bird, Bird] },
};
const GENERICO = { color: '#D1E7DA', tinta: '#166534', etapas: [Sprout, Leaf, Flower2, Cherry] };

export const colorAvatar = (clave: string) => (ARTE[clave] ?? GENERICO).color;
export const tintaAvatar = (clave: string) => (ARTE[clave] ?? GENERICO).tinta;

/** Tamaño desde el cual se usa el modelo 3D (los chicos usan ícono 2D para no cargar varios WebGL a la vez). */
const MIN_3D = 120;

/**
 * Ilustración del avatar según su etapa (1 a 4).
 * - Modelo 3D interactivo (tomate y mariposa) cuando el avatar se muestra grande.
 * - Ícono vectorial 2D en tamaños chicos, en web y para avatares sin modelo (hornero).
 */
export default function AvatarArt({
  clave,
  etapa,
  tamano = 160,
  fondo = true,
  modo = 'auto',
  onPressModelo,
}: {
  clave: string;
  etapa: number;
  tamano?: number;
  fondo?: boolean;
  modo?: 'auto' | '2d';
  onPressModelo?: () => void;
}) {
  const arte = ARTE[clave] ?? GENERICO;
  const usar3d = modo === 'auto' && tamano >= MIN_3D && Platform.OS !== 'web' && tieneModelo3D(clave);
  const Icono = arte.etapas[Math.max(0, Math.min(3, etapa - 1))];

  return (
    <View
      accessibilityLabel={`Avatar ${clave}, etapa ${etapa}`}
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano / 2,
        backgroundColor: fondo ? arte.color + '66' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {usar3d && tieneModelo3D(clave) ? (
        <Modelo3DViewer clave={clave} etapa={etapa} tamano={tamano} onPressModelo={onPressModelo} />
      ) : (
        <Icono size={tamano * 0.5} color={arte.tinta} strokeWidth={1.8} />
      )}
    </View>
  );
}
