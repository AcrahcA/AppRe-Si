import { useState } from 'react';
import { Image, View } from 'react-native';
import type { FormaAvatar } from '../context/PreferenciasContext';
import { radio } from '../theme';
import Escena3D, { escalaDe } from './escena3d/Escena3D';
import type { ClaveModelo } from './escena3d/tipos';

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
 * Para sumar un modelo nuevo: agregalo en escena3d/tipos.ts y escena3d/modelos.ts, y mapealo acá.
 */
function modeloDe(clave: string): ClaveModelo {
  return clave === 'hornero' ? 'hornero' : clave === 'mariposa' ? 'mariposa' : 'tomate';
}

/** Imagen de cada modelo en etapa 4, sacada de la misma escena 3D (herramientas/fotos_avatares.mjs). */
const IMAGENES: Record<ClaveModelo, number> = {
  tomate: require('../../assets/avatares/tomate.webp'),
  mariposa: require('../../assets/avatares/mariposa.webp'),
  hornero: require('../../assets/avatares/hornero.webp'),
};

/** Desde este tamaño se muestran la barra de zoom y el botón de reinicio. */
const TAMANO_CONTROLES = 150;

/**
 * Avatar del alumno con su modelo 3D interactivo (se puede girar y tocar), o con `fijo`, una imagen de ese modelo.
 * Cada 3D es un WebView entero: en las listas va UNO vivo (el elegido) y el resto con `fijo`.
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
  fijo = false,
  controles = tamano >= TAMANO_CONTROLES,
  demora,
  onPressModelo,
}: {
  clave: string;
  etapa: number;
  tamano?: number;
  fondo?: boolean;
  forma?: FormaAvatar;
  /** Imagen quieta en lugar del 3D. Los toques pasan al botón que la contiene. */
  fijo?: boolean;
  /** Barra de zoom y botón de reinicio (por defecto, en los tamaños grandes). */
  controles?: boolean;
  /** Milisegundos con la imagen antes de encender el 3D. */
  demora?: number;
  onPressModelo?: () => void;
}) {
  const { color } = COLORES[clave] ?? GENERICO;
  const [ancho, setAncho] = useState(0);
  const rect = forma === 'rectangulo';
  const anchoFinal = rect ? ancho : tamano;
  const imagen = (
    <Image
      source={IMAGENES[modeloDe(clave)]}
      style={{ width: tamano, height: tamano, transform: [{ scale: escalaDe(etapa) }] }}
      resizeMode="contain"
      fadeDuration={0}
    />
  );

  return (
    <View
      accessibilityLabel={`Avatar ${clave}, etapa ${etapa}.${fijo ? '' : ' Arrastralo para girarlo.'}`}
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
      {fijo ? imagen : anchoFinal > 0 && (
        <Escena3D
          modelo={modeloDe(clave)}
          etapa={etapa}
          ancho={anchoFinal}
          alto={tamano}
          margen={forma === 'circulo' ? 1.1 : 1.04}
          controles={controles}
          circulo={forma === 'circulo'}
          espera={imagen}
          demora={demora}
          onTocar={onPressModelo}
        />
      )}
    </View>
  );
}
