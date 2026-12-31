import { ReactNode, useLayoutEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { duracion } from '../../theme';

/**
 * Elemento de una lista que, cuando cambia de lugar (se reordena o crece el de arriba), se desliza hasta su nueva
 * posición en vez de saltar. Sólo mueve `translateY`, así la animación no depende de JavaScript.
 */
export function Reubicar({ children }: { children: ReactNode }) {
  const reducido = useMovimientoReducido();
  const vista = useRef<any>(null);
  const y = useRef<number | null>(null);
  const corrido = useRef(new Animated.Value(0)).current;

  // en cada render: la posición nueva ya está calculada pero todavía no se dibujó
  useLayoutEffect(() => {
    const nueva = vista.current?.offsetTop;
    if (typeof nueva !== 'number') return;
    const anterior = y.current;
    y.current = nueva;
    if (reducido || anterior === null || Math.abs(anterior - nueva) < 2) return;
    corrido.setValue(anterior - nueva);
    Animated.timing(corrido, {
      toValue: 0, duration: duracion.lenta, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    }).start();
  });

  return (
    <Animated.View
      ref={vista}
      onLayout={(e) => { y.current = e.nativeEvent.layout.y; }}
      style={{ transform: [{ translateY: corrido }] }}
    >
      {children}
    </Animated.View>
  );
}
