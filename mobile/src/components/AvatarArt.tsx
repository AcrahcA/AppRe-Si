import { useState } from 'react';
import { View } from 'react-native';
import type { FormaAvatar } from '../context/PreferenciasContext';
import { radio } from '../theme';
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
 * 'tomate' → tomatera en maceta · 'mariposa' → butterfly · 'hornero' → pájaro hornero con su casita de barro.
 * Para sumar un modelo nuevo: agregalo en MODEL_ASSETS (Modelo3DViewer.tsx) o en la escena, y mapealo acá.
 */
function modeloDe(clave: string): ClaveModelo {
  return clave === 'hornero' ? 'hornero' : clave === 'mariposa' ? 'mariposa' : 'tomate';
}

/** Desde este tamaño se muestran la barra de zoom y el botón de reinicio. */
const TAMANO_CONTROLES = 150;


/**
 * Avatar del alumno dibujado SIEMPRE con su modelo 3D interactivo (se puede girar y tocar).
 * El visor encuadra el modelo solo, así entra completo y centrado en cualquier forma:
 * - circulo: tamano × tamano, redondo.
 * - cuadrado: tamano × tamano, esquinas redondeadas.
 * - rectangulo: ocupa todo el ancho disponible y `tamano` de alto.
 */
export default function AvatarArt({
  clave,
  etapa,
  tamano = 160,
  fondo = true,
  forma = 'circulo',
  onPressModelo,
}: {
  clave: string;
  etapa: number;
  tamano?: number;
  fondo?: boolean;
  forma?: FormaAvatar;
  onPressModelo?: () => void;
}) {
  const { color } = COLORES[clave] ?? GENERICO;
  const [ancho, setAncho] = useState(0);
  const rect = forma === 'rectangulo';
  const anchoFinal = rect ? ancho : tamano;

  return (
    <View
      accessibilityLabel={`Avatar ${clave}, etapa ${etapa}. Arrastralo para girarlo.`}
      // se mide siempre: si se mide sólo en rectángulo, al cambiar de forma el evento puede no llegar
      onLayout={(e) => setAncho(Math.round(e.nativeEvent.layout.width))}
      style={{
        width: rect ? '100%' : tamano,
        height: tamano,
        borderRadius: forma === 'circulo' ? tamano / 2 : radio.lg,
        backgroundColor: fondo ? color + '55' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {anchoFinal > 0 && (
        <Modelo3DViewer
          // al cambiar de forma o tamaño se vuelve a crear el visor para recalcular el encuadre
          key={`${forma}-${anchoFinal}x${tamano}`}
          clave={modeloDe(clave)}
          etapa={etapa}
          tamano={anchoFinal}
          alto={tamano}
          margen={forma === 'circulo' ? 1.1 : 1.04}
          controles={tamano >= TAMANO_CONTROLES}
          circulo={forma === 'circulo'}
          onPressModelo={onPressModelo}
        />
      )}
    </View>
  );
}
