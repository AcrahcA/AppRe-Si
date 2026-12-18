import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Lightbulb } from 'lucide-react-native';
import { Presionable, Texto } from '../../components/ui';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { crearEstilos, espacio, iconos, radio, TOQUE_MINIMO, useColores } from '../../theme';

/**
 * Botón de pista con enfriamiento: después de usarlo se "recarga" unos segundos
 * (una barra lo va llenando y la bombilla late) y no se puede volver a tocar hasta que termina.
 */
export default function BotonPista({ onUsar, espera = 8000, deshabilitado }: {
  onUsar: () => void;
  espera?: number;
  deshabilitado?: boolean;
}) {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const [restante, setRestante] = useState(0);
  const [ancho, setAncho] = useState(0);
  const avance = useRef(new Animated.Value(0)).current;
  const latido = useRef(new Animated.Value(1)).current;
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
  const enfriando = restante > 0;

  const parar = () => {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
  };
  useEffect(() => parar, []);

  const usar = useCallback(() => {
    if (reloj.current) return;
    onUsar();
    const fin = Date.now() + espera;
    setRestante(espera);
    avance.setValue(0);
    Animated.timing(avance, { toValue: 1, duration: espera, easing: Easing.linear, useNativeDriver: true }).start();
    reloj.current = setInterval(() => {
      const faltan = fin - Date.now();
      if (faltan <= 0) {
        parar();
        setRestante(0);
      } else {
        setRestante(faltan);
      }
    }, 250);
  }, [onUsar, espera, avance]);

  // La bombilla late mientras se recarga
  useEffect(() => {
    if (!enfriando || reducido) {
      latido.setValue(1);
      return;
    }
    const bucle = Animated.loop(
      Animated.sequence([
        Animated.timing(latido, { toValue: 1.18, duration: 450, useNativeDriver: true }),
        Animated.timing(latido, { toValue: 1, duration: 450, useNativeDriver: true }),
      ]),
    );
    bucle.start();
    return () => bucle.stop();
  }, [enfriando, reducido, latido]);

  const segundos = Math.ceil(restante / 1000);
  const color = enfriando ? colores.textoSuave : colores.primario;
  return (
    <Presionable
      onPress={usar}
      disabled={deshabilitado || enfriando}
      atenuar={!enfriando}
      accessibilityRole="button"
      accessibilityLabel={enfriando ? `Pista disponible en ${segundos} segundos` : 'Pedir una pista'}
      style={[styles.boton, enfriando && styles.recargando]}
    >
      <View style={styles.barraCaja} onLayout={(e) => setAncho(e.nativeEvent.layout.width)} pointerEvents="none">
        {enfriando && (
          <Animated.View
            style={[
              styles.barra,
              { transform: [{ translateX: avance.interpolate({ inputRange: [0, 1], outputRange: [-ancho, 0] }) }] },
            ]}
          />
        )}
      </View>
      <Animated.View style={{ transform: [{ scale: latido }] }}>
        <Lightbulb size={iconos.sm} color={color} />
      </Animated.View>
      <Texto variante="botonChico" color={color}>{enfriando ? `Pista en ${segundos}s` : 'Pista'}</Texto>
    </Presionable>
  );
}

const useStyles = crearEstilos((colores) => ({
  boton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm, overflow: 'hidden',
    minHeight: TOQUE_MINIMO, paddingHorizontal: espacio.lg, borderRadius: radio.pill,
    backgroundColor: colores.superficie, borderWidth: 2, borderColor: colores.primario,
  },
  recargando: { borderColor: colores.borde },
  barraCaja: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden' },
  barra: { ...{ position: 'absolute' as const, top: 0, bottom: 0, left: 0, right: 0 }, backgroundColor: colores.acentoSuave },
}));
