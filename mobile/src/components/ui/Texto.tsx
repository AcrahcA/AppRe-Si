import { Text, TextProps } from 'react-native';
import { tipografia, useColores } from '../../theme';

type Variante = keyof typeof tipografia;

/** Texto con la escala tipográfica del sistema (Nunito en toda la app). */
export function Texto({
  variante = 'cuerpo',
  color,
  centrado,
  style,
  children,
  ...props
}: TextProps & { variante?: Variante; color?: string; centrado?: boolean }) {
  const colores = useColores();
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[tipografia[variante], { color: color ?? colores.texto }, centrado && { textAlign: 'center' }, style]}
      {...props}
    >
      {children}
    </Text>
  );
}
