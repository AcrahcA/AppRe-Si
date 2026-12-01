import { ReactNode, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { crearEstilos, radio, useColores } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';

/**
 * Marco de la cámara con esquinas de enfoque y, opcionalmente, una línea de escaneo animada
 * (se usa mientras la IA analiza la foto).
 */
export default function MarcoCamara({ children, escaneando, color, proporcion = 0.78 }: {
  children?: ReactNode; escaneando?: boolean; color?: string; proporcion?: number;
}) {
  const styles = useStyles();
  const colores = useColores();
  color = color ?? colores.primarioClaro;
  const reducido = useMovimientoReducido();
  const linea = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!escaneando || reducido) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(linea, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(linea, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [escaneando, reducido, linea]);

  return (
    <View style={[styles.marco, { aspectRatio: proporcion }]}>
      {children}
      {(['tl', 'tr', 'bl', 'br'] as const).map((p) => (
        <View key={p} pointerEvents="none" style={[styles.esquina, styles[p], { borderColor: color }]} />
      ))}
      {escaneando && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.linea,
            { backgroundColor: color, transform: [{ translateY: linea.interpolate({ inputRange: [0, 1], outputRange: [10, 330] }) }] },
          ]}
        />
      )}
    </View>
  );
}

const L = 34;
const useStyles = crearEstilos((colores) => ({
  marco: {
    width: '82%', maxWidth: 340, borderRadius: radio.xl, overflow: 'hidden', backgroundColor: colores.marcaFondo,
    alignItems: 'center', justifyContent: 'center',
  },
  esquina: { position: 'absolute', width: L, height: L, borderWidth: 0 },
  tl: { top: 14, left: 14, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 14 },
  tr: { top: 14, right: 14, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 14 },
  bl: { bottom: 14, left: 14, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 14 },
  br: { bottom: 14, right: 14, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 14 },
  linea: { position: 'absolute', top: 0, left: 20, right: 20, height: 4, borderRadius: 2, opacity: 0.9 },
}));
