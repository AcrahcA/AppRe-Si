import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { crearEstilos, useColores } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';

/** Barra de niveles (8 segmentos) que se van llenando uno por uno al entrar a la pantalla. */
export default function SegmentosNivel({ nivel, total = 8, sobreOscuro }: { nivel: number; total?: number; sobreOscuro?: boolean }) {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const anims = useRef(Array.from({ length: total }, () => new Animated.Value(0))).current;

  useEffect(() => {
    anims.forEach((a) => a.setValue(reducido ? 1 : 0));
    if (reducido) return;
    Animated.stagger(
      90,
      anims.map((a) => Animated.spring(a, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 })),
    ).start();
  }, [nivel, reducido, anims]);

  const vacio = sobreOscuro ? 'rgba(255,255,255,0.14)' : colores.primarioSuave;
  return (
    <View style={styles.fila} accessibilityLabel={`Nivel ${nivel} de ${total}`} accessibilityRole="progressbar">
      {anims.map((a, i) => (
        <View key={i} style={[styles.segmento, { backgroundColor: vacio }]}>
          {i < nivel && <Animated.View style={[styles.lleno, { transform: [{ scaleY: a }], opacity: a }]} />}
        </View>
      ))}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  fila: { flexDirection: 'row', gap: 4, flex: 1 },
  segmento: { flex: 1, height: 20, borderRadius: 6, overflow: 'hidden' },
  lleno: { flex: 1, backgroundColor: colores.acento, borderRadius: 6 },
}));
