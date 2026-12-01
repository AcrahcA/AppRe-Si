import { Text, TextProps } from 'react-native';
import { colores, tipografia } from '../../theme';

type Variante = keyof typeof tipografia;

/** Texto con la escala tipográfica del sistema (Fredoka para títulos, Nunito para cuerpo). */
export function Texto({
  variante = 'cuerpo',
  color = colores.texto,
  centrado,
  style,
  ...props
}: TextProps & { variante?: Variante; color?: string; centrado?: boolean }) {
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[tipografia[variante], { color }, centrado && { textAlign: 'center' }, style]}
      {...props}
    />
  );
}
