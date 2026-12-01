import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { crearEstilos, duracion, useColores } from '../../theme';

/**
 * Barra de progreso animada. Anima con translateX (driver nativo) en lugar de width,
 * para no recalcular el layout en cada cuadro.
 */
export function BarraProgreso({
  valor,
  alto = 12,
  color,
  fondo,
  etiqueta,
}: {
  valor: number;
  alto?: number;
  color?: string;
  fondo?: string;
  etiqueta?: string;
}) {
  const styles = useStyles();
  const colores = useColores();
  color = color ?? colores.acento;
  fondo = fondo ?? colores.primarioSuave;
  const [ancho, setAncho] = useState(0);
  const anim = useRef(new Animated.Value(0)).current;
  const v = Math.max(0, Math.min(1, valor || 0));

  useEffect(() => {
    Animated.timing(anim, { toValue: v, duration: duracion.lenta * 2, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, anim]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={etiqueta}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      onLayout={(e) => setAncho(e.nativeEvent.layout.width)}
      style={[styles.pista, { height: alto, borderRadius: alto / 2, backgroundColor: fondo }]}
    >
      <Animated.View
        style={{
          width: ancho,
          height: '100%',
          borderRadius: alto / 2,
          backgroundColor: color,
          transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [-ancho, 0] }) }],
        }}
      />
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  pista: { width: '100%', overflow: 'hidden' },
}));
