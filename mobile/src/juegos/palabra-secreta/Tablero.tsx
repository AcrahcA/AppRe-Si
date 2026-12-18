import { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Text, View, useWindowDimensions } from 'react-native';
import { Check } from 'lucide-react-native';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { crearEstilos, espacio, fuentes, radio, type Paleta, useColores } from '../../theme';
import { LARGO, MAX_INTENTOS, type Intento, type Pista } from './logica';

/** Colores de cada pista, tomados del manual de marca (válidos en tema claro y oscuro). */
export function coloresPista(colores: Paleta): Record<Pista, { fondo: string; texto: string }> {
  return {
    correcta: { fondo: colores.acento, texto: colores.textoSobreAcento },
    presente: { fondo: colores.secundario, texto: colores.textoInverso },
    ausente: { fondo: colores.borde, texto: colores.textoSuave },
  };
}

export const NOMBRE_PISTA: Record<Pista, string> = {
  correcta: 'en su lugar',
  presente: 'está en otro lugar',
  ausente: 'no está',
};

const Casilla = memo(function Casilla({
  letra, pista, lado, indice, reducido,
}: { letra: string; pista?: Pista; lado: number; indice: number; reducido: boolean }) {
  const colores = useColores();
  const styles = useStyles();
  const giro = useRef(new Animated.Value(pista ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(1)).current;

  // Al revelar la pista, las casillas se dan vuelta en cascada (60 ms entre una y otra)
  useEffect(() => {
    if (!pista) return;
    if (reducido) return giro.setValue(1);
    Animated.sequence([
      Animated.delay(indice * 60),
      Animated.timing(giro, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [pista, indice, giro, reducido]);

  // Al escribir una letra, la casilla late apenas (90 ms, sin resortes)
  useEffect(() => {
    if (!letra || pista || reducido) return;
    pop.setValue(1.1);
    Animated.timing(pop, { toValue: 1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [letra, pista, pop, reducido]);

  const c = pista ? coloresPista(colores)[pista] : null;
  const escala = pista ? giro.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.85, 1] }) : pop;
  return (
    <Animated.View
      style={[
        styles.casilla,
        { width: lado, height: lado, transform: [{ scale: escala }] },
        c ? { backgroundColor: c.fondo, borderColor: c.fondo } : letra ? styles.conLetra : null,
      ]}
    >
      <Text style={[styles.letra, { fontSize: lado * 0.5, lineHeight: lado * 0.62, color: c?.texto ?? colores.texto }]}>
        {letra}
      </Text>
      {/* Marca de forma además del color (para quien no distingue colores) */}
      {pista === 'correcta' && <Check size={lado * 0.22} color={c!.texto} strokeWidth={3.5} style={styles.marca} />}
      {pista === 'presente' && <View style={[styles.punto, { backgroundColor: c!.texto }]} />}
    </Animated.View>
  );
});

const Fila = memo(function Fila({ intento, escribiendo, lado, sacudir }: {
  intento?: Intento; escribiendo?: string; lado: number; sacudir?: Animated.Value;
}) {
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const letras = [...(intento?.palabra ?? escribiendo ?? '')];
  const etiqueta = intento
    ? [...intento.palabra].map((l, i) => `${l} ${NOMBRE_PISTA[intento.pistas[i]]}`).join(', ')
    : escribiendo
      ? `Escribiendo: ${letras.join(' ')}`
      : 'Fila vacía';
  return (
    <Animated.View
      style={[styles.fila, sacudir && { transform: [{ translateX: sacudir }] }]}
      accessible
      accessibilityLabel={etiqueta}
    >
      {Array.from({ length: LARGO }).map((_, i) => (
        <Casilla key={i} letra={letras[i] ?? ''} pista={intento?.pistas[i]} lado={lado} indice={i} reducido={reducido} />
      ))}
    </Animated.View>
  );
});

/** Grilla de 6 intentos × 5 letras. `sacudir` mueve la fila actual cuando el intento no es válido. */
function Tablero({ intentos, actual, sacudir, terminado }: {
  intentos: Intento[]; actual: string; sacudir: Animated.Value; terminado: boolean;
}) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  // Casillas grandes, pero que entren el tablero y el teclado sin scroll en celulares chicos
  const lado = Math.floor(Math.max(34, Math.min(62, (Math.min(width, 480) - espacio.lg * 2 - 7 * (LARGO - 1)) / LARGO, (height - 440) / MAX_INTENTOS)));
  return (
    <View style={styles.tablero}>
      {Array.from({ length: MAX_INTENTOS }).map((_, i) =>
        i < intentos.length ? (
          <Fila key={i} intento={intentos[i]} lado={lado} />
        ) : i === intentos.length && !terminado ? (
          <Fila key={i} escribiendo={actual} lado={lado} sacudir={sacudir} />
        ) : (
          <Fila key={i} lado={lado} />
        ),
      )}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  tablero: { gap: 7, alignSelf: 'center' },
  fila: { flexDirection: 'row', gap: 7 },
  casilla: {
    borderRadius: radio.sm, borderWidth: 2, borderColor: colores.borde, backgroundColor: colores.superficie,
    alignItems: 'center', justifyContent: 'center',
  },
  conLetra: { borderColor: colores.primario },
  letra: { fontFamily: fuentes.cuerpoExtra, includeFontPadding: false },
  marca: { position: 'absolute', top: 3, right: 3 },
  punto: { position: 'absolute', top: 5, right: 5, width: 6, height: 6, borderRadius: 3 },
}));

export default memo(Tablero);
