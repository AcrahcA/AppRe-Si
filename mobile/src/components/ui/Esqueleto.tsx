import { useEffect, useRef } from 'react';
import { Animated, DimensionValue, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { crearEstilos, espacio, radio } from '../../theme';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';

/**
 * Bloque "esqueleto" con brillo que pasa (shimmer), para mostrar la forma del contenido
 * mientras carga en vez de un spinner (se percibe más rápido).
 */
export function Esqueleto({ ancho = '100%', alto = 16, redondeo = radio.sm, estilo }: {
  ancho?: DimensionValue; alto?: number; redondeo?: number; estilo?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const brillo = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducido) return;
    const loop = Animated.loop(
      Animated.timing(brillo, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [brillo, reducido]);

  return (
    <View style={[{ width: ancho, height: alto, borderRadius: redondeo }, styles.base, estilo]}>
      {!reducido && (
        <Animated.View
          style={[
            styles.brillo,
            { transform: [{ translateX: brillo.interpolate({ inputRange: [0, 1], outputRange: [-220, 420] }) }, { skewX: '-20deg' }] },
          ]}
        />
      )}
    </View>
  );
}

/** Esqueleto de una pantalla de lista/tarjetas (se usa mientras llegan los datos). */
export function EsqueletoPantalla({ tarjetas = 3 }: { tarjetas?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.pantalla} accessibilityLabel="Cargando" accessibilityRole="progressbar">
      {Array.from({ length: tarjetas }).map((_, i) => (
        <View key={i} style={styles.tarjeta}>
          <Esqueleto ancho={56} alto={56} redondeo={28} />
          <View style={{ flex: 1, gap: espacio.sm }}>
            <Esqueleto ancho="70%" alto={16} />
            <Esqueleto ancho="45%" alto={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  base: { backgroundColor: colores.primarioSuave, overflow: 'hidden' },
  brillo: { position: 'absolute', top: 0, bottom: 0, width: 120, backgroundColor: 'rgba(255,255,255,0.55)' },
  pantalla: { padding: espacio.lg, gap: espacio.md },
  tarjeta: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.lg,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
  },
}));
