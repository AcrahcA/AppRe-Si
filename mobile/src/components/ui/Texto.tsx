import { Children, ReactNode } from 'react';
import { StyleSheet, Text, TextProps } from 'react-native';
import { fuentes, tipografia, useColores } from '../../theme';

type Variante = keyof typeof tipografia;

const ES_BUENARD = /^Buenard/;

/**
 * Buenard (tipografía principal del manual) sólo trae números "de estilo antiguo"
 * (el 0 parece una O y el 1 queda chico). Para que XP, niveles y horarios se lean bien,
 * los dígitos dentro de un texto en Buenard se dibujan con la secundaria (Arial/Arimo).
 */
function numerosLegibles(children: ReactNode): ReactNode {
  return Children.map(children, (hijo) => {
    if (typeof hijo !== 'string' && typeof hijo !== 'number') return hijo;
    const partes = String(hijo).split(/(\d[\d.,:]*)/);
    if (partes.length === 1) return hijo;
    return partes.map((p, i) =>
      /^\d/.test(p) ? (
        <Text key={i} style={styles.numero}>{p}</Text>
      ) : (
        p
      ),
    );
  });
}

/** Texto con la escala tipográfica del sistema (Buenard para títulos y botones, Arial/Arimo para el texto). */
export function Texto({
  variante = 'cuerpo',
  color,
  centrado,
  style,
  children,
  ...props
}: TextProps & { variante?: Variante; color?: string; centrado?: boolean }) {
  const colores = useColores();
  color = color ?? colores.texto;
  const plano = StyleSheet.flatten([tipografia[variante], style]) ?? {};
  const enBuenard = typeof plano.fontFamily === 'string' && ES_BUENARD.test(plano.fontFamily);

  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[tipografia[variante], { color }, centrado && { textAlign: 'center' }, style]}
      {...props}
    >
      {enBuenard ? numerosLegibles(children) : children}
    </Text>
  );
}

const styles = StyleSheet.create({
  numero: { fontFamily: fuentes.cuerpoExtra },
});
