import { memo } from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { useTema } from '../../theme';
import { CAPAS_LOGO, TRAZOS_LOGO, VARIANTES_LOGO, VIEWBOX_LOGO, type VarianteLogo } from './trazosLogo';

/**
 * Logo de ReSí! (las dos flechas de reciclaje con el pájaro y la mariposa), vectorial y sin fondo.
 * - Sin `variante`: la PRINCIPAL (colores originales) en modo claro y la "negativo" en modo oscuro.
 * - `sobreOscuro`: para superficies siempre oscuras (bienvenida, login): usa la "negativo".
 * Todas las variantes están en docs/logos/ (SVG y PNG).
 */
function Logo({
  tamano = 64,
  variante,
  sobreOscuro = false,
}: {
  tamano?: number;
  variante?: VarianteLogo;
  sobreOscuro?: boolean;
}) {
  const { oscuro } = useTema();
  const v = variante ?? (sobreOscuro || oscuro ? 'negativo' : 'principal');
  const colores = VARIANTES_LOGO[v];
  return (
    <Svg
      width={tamano}
      height={(tamano * 727) / 777}
      viewBox={VIEWBOX_LOGO}
      accessibilityRole="image"
      accessibilityLabel="Logo de ReSí!"
    >
      <G fillRule="evenodd">
        {CAPAS_LOGO.map((capa, i) => (
          <Path key={capa} d={TRAZOS_LOGO[capa]} fill={colores[i]} stroke={colores[i]} strokeWidth={0.8} strokeLinejoin="round" />
        ))}
      </G>
    </Svg>
  );
}

export default memo(Logo);
