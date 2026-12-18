import { memo } from 'react';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

/**
 * Lobo marino chiquito y estático (dibujo propio, con los colores de la mascota de Re Sí).
 * Es liviano para repetirlo en cada casilla del tablero; la mascota animada es LoboMarino.tsx.
 */
function IconoLobo({ tamano = 28 }: { tamano?: number }) {
  return (
    <Svg width={tamano} height={tamano} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {/* cuerpo y cuello */}
      <Path d="M3.5 20.5c0-4.6 2.6-7.9 6.6-9.4 1.7-.6 2.7-1.6 3.1-3.1l3.6 1.2c-.3 2.7-1.6 4.4-3.4 5.6 1.6 1.4 2.4 3.3 2.4 5.7z" fill="#8B5A2B" />
      {/* aleta */}
      <Path d="M9.2 20.5c.4-2 1.8-3.2 3.6-3.4l-.6 3.4z" fill="#6B4423" />
      {/* cabeza */}
      <Circle cx="15.6" cy="7" r="3.7" fill="#8B5A2B" />
      {/* hocico */}
      <Ellipse cx="19" cy="8.1" rx="2.2" ry="1.5" fill="#C69C6D" />
      <Circle cx="20.8" cy="7.6" r="0.7" fill="#0A2F22" />
      {/* ojo */}
      <Circle cx="15.9" cy="6" r="0.85" fill="#0A2F22" />
      {/* piso (arena) */}
      <Path d="M2.5 20.5h17" stroke="#0A2F22" strokeWidth={1.2} strokeLinecap="round" />
    </Svg>
  );
}

export default memo(IconoLobo);
