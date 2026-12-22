import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import type { Caja } from '../api/types';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';

/**
 * Recuadro que sigue al residuo sobre la cámara en vivo. Va dentro del {@link MarcoCamara}, encima de la
 * vista de la cámara, y se desliza suave de una detección a la siguiente.
 */
export default function RecuadroDeteccion({ caja, color }: { caja: Caja | null; color: string }) {
  const reducido = useMovimientoReducido();
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const ancho = useRef(new Animated.Value(0)).current;
  const alto = useRef(new Animated.Value(0)).current;
  const opacidad = useRef(new Animated.Value(0)).current;
  const visible = useRef(false);

  useEffect(() => {
    if (!tam.w) return;
    if (!caja) {
      visible.current = false;
      Animated.timing(opacidad, { toValue: 0, duration: 150, useNativeDriver: false }).start();
      return;
    }
    const meta = { x: caja.x * tam.w, y: caja.y * tam.h, w: caja.ancho * tam.w, h: caja.alto * tam.h };
    if (!visible.current || reducido) {
      // primera vez (o sin animaciones): aparece directo en su lugar
      x.setValue(meta.x); y.setValue(meta.y); ancho.setValue(meta.w); alto.setValue(meta.h);
    } else {
      const t = { duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false };
      Animated.parallel([
        Animated.timing(x, { toValue: meta.x, ...t }),
        Animated.timing(y, { toValue: meta.y, ...t }),
        Animated.timing(ancho, { toValue: meta.w, ...t }),
        Animated.timing(alto, { toValue: meta.h, ...t }),
      ]).start();
    }
    visible.current = true;
    Animated.timing(opacidad, { toValue: 1, duration: reducido ? 0 : 150, useNativeDriver: false }).start();
  }, [caja, tam, reducido, x, y, ancho, alto, opacidad]);

  return (
    <Animated.View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setTam({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <Animated.View
        style={[
          styles.caja,
          { borderColor: color, left: x, top: y, width: ancho, height: alto, opacity: opacidad },
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  caja: { position: 'absolute', borderWidth: 3, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)' },
});
