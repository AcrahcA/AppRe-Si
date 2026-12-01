import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, TextProps } from 'react-native';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { Texto } from './Texto';
import { fuentes, tipografia } from '../../theme';

/**
 * Número que "cuenta" desde el valor anterior hasta el nuevo (XP, reciclajes, racha).
 * Da sensación de logro cuando sube. Con "Reducir movimiento" muestra el valor directo.
 */
export function ContadorAnimado({
  valor,
  sufijo = '',
  variante = 'h1',
  color,
  duracionMs = 900,
  ...props
}: TextProps & { valor: number; sufijo?: string; variante?: keyof typeof tipografia; color?: string; duracionMs?: number }) {
  const reducido = useMovimientoReducido();
  const anim = useRef(new Animated.Value(0)).current;
  const [mostrado, setMostrado] = useState(reducido ? valor : 0);
  const anterior = useRef(0);

  useEffect(() => {
    if (reducido) {
      setMostrado(valor);
      anterior.current = valor;
      return;
    }
    anim.setValue(anterior.current);
    const id = anim.addListener(({ value }) => setMostrado(Math.round(value)));
    Animated.timing(anim, { toValue: valor, duration: duracionMs, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(
      () => {
        anterior.current = valor;
      },
    );
    return () => anim.removeListener(id);
  }, [valor, reducido, anim, duracionMs]);

  return (
    <Texto variante={variante} color={color} accessibilityLabel={`${valor}${sufijo}`} {...props}
      style={[{ fontFamily: fuentes.cuerpoExtra, fontVariant: ['tabular-nums'] }, props.style]}>
      {mostrado}
      {sufijo}
    </Texto>
  );
}
