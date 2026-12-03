import { useEffect, useMemo, useRef, useState, memo } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, G, Line, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { crearEstilos, fuentes, useColores } from '../theme';

/**
 * Logo de Re Sí: lobo marino 2D marroncito e interactivo.
 * - Respira/flota solo y parpadea cada tanto.
 * - Al tocarlo salta, aplaude con la aleta y dice algo.
 * - Al arrastrarlo se inclina siguiendo el dedo y vuelve con un resorte.
 * - `mirar` (0..1) mueve el ojo (ej: según lo que se escribe en el usuario).
 * - `tapado` cierra los ojos y levanta la aleta (ej: al escribir la contraseña).
 */
interface Props {
  tamano?: number;
  mirar?: number;
  tapado?: boolean;
  mensaje?: string | null;
}

const FRASES = ['¡Arf arf!', '¡Separá tus residuos!', '¡Re sí!', '¡Hola!', '¡Botellas al tacho!', '¿Me das un pescadito?'];
const N = 200; // tamaño del viewBox

function LoboMarino({ tamano = 180, mirar = 0.5, tapado = false, mensaje }: Props) {
  const colores = useColores();
  const styles = useStyles();
  const k = tamano / N;

  const flotar = useRef(new Animated.Value(0)).current;
  const salto = useRef(new Animated.Value(0)).current;
  const aplastar = useRef(new Animated.Value(1)).current;
  const inclinar = useRef(new Animated.Value(0)).current;
  const aleta = useRef(new Animated.Value(0)).current;
  const parpado = useRef(new Animated.Value(0)).current;
  const ojoX = useRef(new Animated.Value(0)).current;
  const burbuja = useRef(new Animated.Value(0)).current;
  const [frase, setFrase] = useState<string | null>(null);

  // Respiración / flotación constante
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flotar, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(flotar, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [flotar]);

  // Parpadeo aleatorio (si no tiene los ojos tapados)
  useEffect(() => {
    if (tapado) return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const parpadear = () => {
      if (!vivo) return;
      Animated.sequence([
        Animated.timing(parpado, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(parpado, { toValue: 0, duration: 120, useNativeDriver: true }),
      ]).start();
      t = setTimeout(parpadear, 2500 + Math.random() * 2500);
    };
    t = setTimeout(parpadear, 1800);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [tapado, parpado]);

  // Ojos cerrados + aleta arriba cuando se escribe la contraseña
  useEffect(() => {
    Animated.parallel([
      Animated.timing(parpado, { toValue: tapado ? 1 : 0, duration: 180, useNativeDriver: true }),
      Animated.spring(aleta, { toValue: tapado ? -1.4 : 0, friction: 5, useNativeDriver: true }),
      Animated.spring(inclinar, { toValue: tapado ? -0.25 : 0, friction: 6, useNativeDriver: true }),
    ]).start();
  }, [tapado, parpado, aleta, inclinar]);

  // El ojo sigue lo que se escribe
  useEffect(() => {
    Animated.spring(ojoX, { toValue: Math.max(0, Math.min(1, mirar)), friction: 7, useNativeDriver: true }).start();
  }, [mirar, ojoX]);

  const mostrarFrase = (texto: string) => {
    setFrase(texto);
    burbuja.setValue(0);
    Animated.sequence([
      Animated.spring(burbuja, { toValue: 1, friction: 5, useNativeDriver: true }),
      Animated.delay(1400),
      Animated.timing(burbuja, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => setFrase(null));
  };

  useEffect(() => {
    if (mensaje) mostrarFrase(mensaje);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mensaje]);

  const aplaudir = () =>
    Animated.sequence(
      [0.6, -0.3, 0.6, -0.3, 0].map((v) => Animated.timing(aleta, { toValue: v, duration: 110, useNativeDriver: true })),
    );

  const tocar = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    mostrarFrase(FRASES[Math.floor(Math.random() * FRASES.length)]);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(aplastar, { toValue: 0.82, duration: 90, useNativeDriver: true }),
        Animated.spring(aplastar, { toValue: 1, friction: 3, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.delay(60),
        Animated.timing(salto, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(salto, { toValue: 0, duration: 260, easing: Easing.bounce, useNativeDriver: true }),
      ]),
      aplaudir(),
    ]).start();
  };

  // Arrastrar para inclinarlo
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
        onPanResponderMove: (_, g) => {
          inclinar.setValue(Math.max(-1, Math.min(1, g.dx / 120)));
          aleta.setValue(Math.max(-1, Math.min(0.6, g.dy / 80)));
        },
        onPanResponderRelease: () => {
          Haptics.selectionAsync().catch(() => {});
          Animated.parallel([
            Animated.spring(inclinar, { toValue: 0, friction: 3, tension: 80, useNativeDriver: true }),
            Animated.spring(aleta, { toValue: 0, friction: 3, useNativeDriver: true }),
          ]).start();
        },
      }),
    [inclinar, aleta],
  );

  const rotacion = inclinar.interpolate({ inputRange: [-1, 1], outputRange: ['-25deg', '25deg'] });
  const translateY = Animated.add(
    flotar.interpolate({ inputRange: [0, 1], outputRange: [0, -6 * k] }),
    salto.interpolate({ inputRange: [0, 1], outputRange: [0, -45 * k] }),
  );
  const rotAleta = aleta.interpolate({ inputRange: [-2, 2], outputRange: ['-90deg', '90deg'] });
  const desplOjo = ojoX.interpolate({ inputRange: [0, 1], outputRange: [-2.5 * k, 3 * k] });

  const ojo = { left: 124 * k, top: 38 * k, width: 12 * k, height: 12 * k, borderRadius: 6 * k };
  const hombro = { x: 116, y: 136 };

  return (
    <View style={{ width: tamano, height: tamano + 30 * k, alignItems: 'center' }}>
      {frase && (
        <Animated.View
          style={[
            styles.burbuja,
            { opacity: burbuja, transform: [{ scale: burbuja }], top: -10 * k, right: -20 * k },
          ]}
        >
          <Text style={styles.burbujaTexto}>{frase}</Text>
        </Animated.View>
      )}
      <Pressable onPress={tocar} accessibilityRole="button" accessibilityLabel="Lobo marino de Re Sí">
        <Animated.View
          {...pan.panHandlers}
          style={{
            width: tamano,
            height: tamano,
            marginTop: 30 * k,
            transform: [{ translateY }, { rotate: rotacion }, { scaleY: aplastar }],
          }}
        >
          {/* Cuerpo */}
          <Svg width={tamano} height={tamano} viewBox={`0 0 ${N} ${N}`}>
            <Ellipse cx={95} cy={188} rx={70} ry={7} fill="#000" opacity={0.12} />
            <Path d="M62 176 C42 182 20 190 8 182 C18 170 40 164 62 164 Z" fill={colores.marronOscuro} />
            <Path d="M66 182 C50 192 34 198 22 194 C30 182 48 176 66 174 Z" fill="#5A381C" />
            <Path
              d="M60 186 C28 186 30 140 58 114 C78 95 92 82 98 60 L146 66 C146 100 136 128 134 158 C132 182 112 190 60 186 Z"
              fill={colores.marron}
            />
            <Path d="M126 78 C140 108 132 150 120 184 C108 186 104 180 108 170 C116 140 120 110 112 84 Z" fill={colores.marronClaro} />
            <Ellipse cx={122} cy={52} rx={31} ry={27} fill={colores.marron} />
            <Ellipse cx={103} cy={44} rx={4} ry={6} fill={colores.marronOscuro} />
            <Ellipse cx={151} cy={60} rx={18} ry={12} fill="#A9753F" />
            <Ellipse cx={168} cy={54} rx={6} ry={4.5} fill="#2B1A0E" />
            <Path d="M150 66 Q156 70 162 66" stroke="#2B1A0E" strokeWidth={2} fill="none" strokeLinecap="round" />
            <G stroke="#3B2614" strokeWidth={1.4} strokeLinecap="round">
              <Line x1={156} y1={60} x2={178} y2={64} />
              <Line x1={156} y1={62} x2={176} y2={70} />
              <Line x1={146} y1={60} x2={128} y2={66} />
            </G>
          </Svg>

          {/* Ojo que mira */}
          <Animated.View style={[styles.abs, ojo, { backgroundColor: '#1E120A', transform: [{ translateX: desplOjo }] }]}>
            <View style={{ position: 'absolute', right: 2 * k, top: 2 * k, width: 4 * k, height: 4 * k, borderRadius: 2 * k, backgroundColor: '#fff' }} />
          </Animated.View>
          {/* Párpado */}
          <Animated.View
            style={[
              styles.abs,
              { left: ojo.left - 1.5 * k, top: ojo.top - 1.5 * k, width: 15 * k, height: 15 * k, borderRadius: 7.5 * k },
              { backgroundColor: colores.marron, transform: [{ scaleY: parpado }], alignItems: 'center', justifyContent: 'center' },
            ]}
          >
            <View style={{ width: 11 * k, height: 2 * k, borderRadius: k, backgroundColor: '#2B1A0E' }} />
          </Animated.View>

          {/* Aleta delantera (gira desde el hombro) */}
          <Animated.View
            style={[
              styles.abs,
              { left: (hombro.x - 60) * k, top: (hombro.y - 60) * k, width: 120 * k, height: 120 * k },
              { transform: [{ rotate: rotAleta }] },
            ]}
          >
            <Svg width={120 * k} height={120 * k} viewBox="-60 -60 120 120">
              <Path d="M2 -4 C18 10 34 30 48 46 C30 52 6 42 -10 24 C-14 12 -8 0 2 -4 Z" fill={colores.marronOscuro} />
            </Svg>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  abs: { position: 'absolute' },
  burbuja: {
    position: 'absolute',
    zIndex: 2,
    backgroundColor: colores.superficie,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colores.marron,
    maxWidth: 180,
  },
  burbujaTexto: { color: colores.marronOscuro, fontFamily: fuentes.cuerpoExtra, fontSize: 14 },
}));

/** Memorizado: no se vuelve a dibujar mientras se escribe en otros campos si sus props no cambian. */
export default memo(LoboMarino);
