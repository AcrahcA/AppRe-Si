import { ReactNode, useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, ViewStyle } from 'react-native';
import { duracion } from '../../theme';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';

/**
 * Hace aparecer su contenido con fade + desplazamiento hacia arriba.
 * Usá `indice` para escalonar listas (stagger de 60 ms). Respeta "Reducir movimiento".
 */
export function Aparecer({ children, indice = 0, estilo }: { children: ReactNode; indice?: number; estilo?: StyleProp<ViewStyle> }) {
  const reducido = useMovimientoReducido();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: reducido ? 0 : duracion.lenta,
      delay: reducido ? 0 : Math.min(indice, 8) * 60,
      easing: Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    }).start();
  }, [anim, indice, reducido]);

  return (
    <Animated.View
      style={[
        estilo,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
