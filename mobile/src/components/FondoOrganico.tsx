import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Leaf, Recycle, Sprout, type LucideIcon } from 'lucide-react-native';
import { colores } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';

const FORMAS: { icono: LucideIcon; x: number; y: number; tam: number; color: string; dur: number }[] = [
  { icono: Leaf, x: 0.08, y: 0.12, tam: 34, color: colores.acento, dur: 7000 },
  { icono: Recycle, x: 0.82, y: 0.08, tam: 30, color: colores.secundarioClaro, dur: 9000 },
  { icono: Sprout, x: 0.86, y: 0.42, tam: 28, color: colores.acento, dur: 8000 },
  { icono: Leaf, x: 0.12, y: 0.55, tam: 24, color: colores.secundarioClaro, dur: 10000 },
  { icono: Leaf, x: 0.5, y: 0.03, tam: 20, color: colores.acento, dur: 8500 },
];

/**
 * Fondo decorativo: hojas y símbolos de reciclaje que flotan lento sobre el turquesa oscuro.
 * Es puramente decorativo (oculto a lectores de pantalla) y se queda quieto con "Reducir movimiento".
 */
export default function FondoOrganico({ opacidad = 0.22 }: { opacidad?: number }) {
  const { width, height } = useWindowDimensions();
  const reducido = useMovimientoReducido();
  const anims = useRef(FORMAS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (reducido) return;
    const loops = anims.map((a, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(a, { toValue: 1, duration: FORMAS[i].dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(a, { toValue: 0, duration: FORMAS[i].dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [anims, reducido]);

  const formas = useMemo(() => FORMAS, []);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {formas.map(({ icono: Icono, x, y, tam, color }, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: x * width,
            top: y * height,
            opacity: opacidad,
            transform: [
              { translateY: anims[i].interpolate({ inputRange: [0, 1], outputRange: [0, -18] }) },
              { rotate: anims[i].interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '14deg'] }) },
            ],
          }}
        >
          <Icono size={tam} color={color} strokeWidth={1.8} />
        </Animated.View>
      ))}
    </View>
  );
}
