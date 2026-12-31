import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Lock, Star } from 'lucide-react-native';
import type { Avatar, AvatarColeccion } from '../api/types';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';
import { crearEstilos, duracion, espacio, fuentes, radio, useColores, useTema } from '../theme';
import AvatarArt, { colorAvatar, tintaAvatar } from './AvatarArt';
import { BarraProgreso, Presionable, Texto } from './ui';

/** Cuánto se inclinan las tarjetas y sus textos. El modelo 3D queda derecho. */
const INCLINACION = '-6deg';
/** Las tarjetas salen del borde izquierdo de la pantalla: al inclinarlas no tiene que verse el corte. */
const SANGRIA = espacio.lg + 14;
const TAMANO_ABIERTA = 190;
const TAMANO_CERRADA = 96;

/** De 0 a 1 al montarse: la tarjeta que se abre (o se cierra) entra con un solo movimiento. */
function useEntrada() {
  const reducido = useMovimientoReducido();
  const entrada = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entrada, {
      toValue: 1, duration: reducido ? 0 : duracion.lenta, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    }).start();
  }, [entrada, reducido]);
  return (desde: number, hasta: number) => entrada.interpolate({ inputRange: [0, 1], outputRange: [desde, hasta] });
}

/** Fondo con el lado derecho en diagonal y las puntas redondeadas. Es SVG: `skew` no es confiable en Android. */
function FondoDiagonal({ color, borde, corte = 26, punta = 16 }: { color: string; borde?: string; corte?: number; punta?: number }) {
  const [t, setT] = useState({ w: 0, h: 0 });
  const { w, h } = t;
  const largo = Math.hypot(corte, h) || 1;
  const ux = (-corte / largo) * punta;
  const uy = (h / largo) * punta;
  const d = `M0 1 H${w - punta} Q${w - 1} 1 ${w + ux} ${uy} L${w - corte - ux} ${h - uy} Q${w - corte} ${h - 1} ${w - corte - punta} ${h - 1} H0 Z`;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setT({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}
    >
      {w > 0 && h > 0 && (
        <Svg width={w} height={h}>
          <Path d={d} fill={color} stroke={borde} strokeWidth={borde ? 1.5 : 0} />
        </Svg>
      )}
    </View>
  );
}

/** Personaje sin elegir: tarjeta chica con su imagen. Al tocarla se abre (también si está bloqueado). */
export function TarjetaCerrada({ avatar, propio, onAbrir }: { avatar: Avatar; propio?: AvatarColeccion; onAbrir: () => void }) {
  const colores = useColores();
  const styles = useStyles();
  const entre = useEntrada();
  const detalle = propio ? `Nivel ${propio.nivel} · ${propio.nombreEtapa}` : `${avatar.costoDesbloqueo} XP`;
  return (
    <Presionable
      onPress={onAbrir}
      style={styles.cerrada}
      accessibilityRole="button"
      accessibilityLabel={propio ? `Ver ${avatar.nombre}, nivel ${propio.nivel}` : `Vista previa de ${avatar.nombre}, bloqueado`}
    >
      <Animated.View style={[styles.inclinadaCerrada, { opacity: entre(0.3, 1), transform: [{ translateX: entre(24, 0) }, { rotate: INCLINACION }] }]}>
        <FondoDiagonal color={propio ? colorAvatar(avatar.clave) + '55' : colores.superficieAlt} borde={colores.borde} />
        <View style={styles.bandaCerrada}>
          <FondoDiagonal color={propio ? tintaAvatar(avatar.clave) : colores.borde} corte={10} punta={4} />
          <Texto variante="mini" color={propio ? colores.marcaTexto : colores.textoSuave} numberOfLines={1}>{avatar.clase}</Texto>
        </View>
        <Texto variante="h3" color={propio ? colores.texto : colores.textoSuave} numberOfLines={1} style={styles.nombreCerrada}>
          {avatar.nombre.toUpperCase()}
        </Texto>
        <View style={styles.fila}>
          {!propio && <Lock size={13} color={colores.textoSuave} />}
          {propio?.esActivo && <Star size={13} color={colores.texto} fill={colores.texto} />}
          <Texto variante="mini" color={colores.textoSuave} numberOfLines={1}>{detalle}</Texto>
        </View>
      </Animated.View>
      <View style={[styles.modeloCerrada, !propio && { opacity: 0.6 }]} pointerEvents="none">
        <AvatarArt clave={avatar.clave} etapa={propio?.etapa ?? 4} tamano={TAMANO_CERRADA} fondo={false} fijo />
      </View>
    </Presionable>
  );
}

/**
 * Personaje abierto: tarjeta grande con el modelo 3D para girarlo y tocarlo. Sin `propio` es la vista previa de uno
 * bloqueado: se puede mirar pero no usar. Las acciones (invertir, desbloquear…) van en `children`.
 */
export function TarjetaAbierta({ avatar, propio, children }: { avatar: Avatar; propio?: AvatarColeccion; children?: ReactNode }) {
  const colores = useColores();
  const styles = useStyles();
  const { oscuro } = useTema();
  const entre = useEntrada();
  const tinta = tintaAvatar(avatar.clave);
  const sobreColor = colores.textoSobreAcento;
  const pista = 'rgba(255,255,255,0.6)';
  // cada etapa son dos niveles
  const evolucion = !propio ? 0 : propio.completo ? 1
    : (propio.etapa - 1 + ((propio.nivel - 1) % 2 + propio.xpEnNivel / Math.max(1, propio.xpParaSiguiente)) / 2) / 4;

  return (
    <View style={styles.abierta}>
      <View style={styles.escenario}>
        <Animated.View style={[styles.inclinadaAbierta, { opacity: entre(0.3, 1), transform: [{ translateX: entre(-48, 0) }, { rotate: INCLINACION }] }]}>
          <View style={styles.titulo}>
            {(!propio || propio.esActivo) && (
              <Texto variante="mini" color={colores.textoSuave}>{propio ? '(seleccionado)' : '(vista previa)'}</Texto>
            )}
            <Texto variante="h1" color={oscuro ? colorAvatar(avatar.clave) : tinta} numberOfLines={1} accessibilityRole="header">
              {avatar.nombre.toUpperCase()}
            </Texto>
          </View>
          <View style={styles.cuerpo}>
            <FondoDiagonal color={colorAvatar(avatar.clave)} />
            <View style={styles.banda}>
              <FondoDiagonal color={tinta} corte={14} punta={4} />
              <Texto variante="chico" color={colores.marcaTexto} numberOfLines={1}>Clase: {avatar.clase}</Texto>
            </View>
            <View style={styles.columna}>
              {propio ? (
                <>
                  <BarraProgreso valor={propio.completo ? 1 : propio.xpEnNivel / Math.max(1, propio.xpParaSiguiente)} alto={8}
                    color={tinta} fondo={pista} etiqueta="XP del nivel" />
                  <View style={[styles.pildora, { backgroundColor: sobreColor }]}>
                    <Texto variante="h3" color={colores.marcaTexto}>Nivel {propio.nivel}</Texto>
                  </View>
                  <Texto variante="mini" color={sobreColor} numberOfLines={1}>Etapa: {propio.nombreEtapa}</Texto>
                </>
              ) : (
                <>
                  <View style={[styles.pildora, styles.fila, { backgroundColor: sobreColor }]}>
                    <Lock size={16} color={colores.marcaTexto} />
                    <Texto variante="h3" color={colores.marcaTexto}>Bloqueado</Texto>
                  </View>
                  <Texto variante="mini" color={sobreColor} numberOfLines={3}>{avatar.nombresEtapas.join(' → ')}</Texto>
                </>
              )}
            </View>
            {propio && (
              <View style={styles.pie}>
                <Texto variante="mini" color={sobreColor} numberOfLines={2}>
                  {propio.etapa}/4 etapas ·{' '}
                  {propio.completo ? '¡Completo!' : (
                    <>Próxima: <Texto variante="mini" color={sobreColor} style={{ fontFamily: fuentes.cuerpoFuerte }}>{propio.proximaEtapa}</Texto></>
                  )}
                </Texto>
                <BarraProgreso valor={evolucion} alto={10} color={tinta} fondo={pista} etiqueta="Progreso de evolución" />
              </View>
            )}
          </View>
        </Animated.View>
        {/* crece desde el tamaño que tenía en la tarjeta chica */}
        <Animated.View style={[styles.modeloAbierta, { transform: [{ translateX: entre(-24, 0) }, { scale: entre(TAMANO_CERRADA / TAMANO_ABIERTA, 1) }] }]}>
          <AvatarArt clave={avatar.clave} etapa={propio?.etapa ?? 4} tamano={TAMANO_ABIERTA} fondo={false} forma="cuadrado"
            controles={false} demora={duracion.lenta + 60} />
        </Animated.View>
      </View>
      <Animated.View style={[styles.acciones, { opacity: entre(0, 1) }]}>{children}</Animated.View>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.xs },

  abierta: { gap: espacio.sm },
  acciones: { gap: espacio.sm },
  escenario: { minHeight: 250 },
  inclinadaAbierta: { marginLeft: -SANGRIA, marginRight: espacio.md, marginVertical: 22 },
  titulo: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', gap: espacio.xs, paddingRight: espacio.xs },
  cuerpo: { minHeight: 172, paddingVertical: espacio.md, paddingLeft: SANGRIA + espacio.md, gap: espacio.sm },
  banda: { width: '56%', marginLeft: -(SANGRIA + espacio.md), paddingLeft: SANGRIA + espacio.md, paddingRight: espacio.lg, paddingVertical: espacio.xs },
  columna: { width: '46%', gap: espacio.xs, alignItems: 'flex-start' },
  pildora: { paddingHorizontal: espacio.md, paddingVertical: espacio.xs, borderRadius: radio.md },
  pie: { width: '52%', gap: espacio.xs },
  modeloAbierta: { position: 'absolute', right: -espacio.sm, top: 38 },

  cerrada: { alignSelf: 'stretch' },
  inclinadaCerrada: {
    width: '80%', minHeight: 88, marginLeft: -SANGRIA, marginVertical: 14, paddingVertical: espacio.sm,
    paddingLeft: SANGRIA + espacio.md, gap: 2,
  },
  bandaCerrada: { width: '62%', marginLeft: -(SANGRIA + espacio.md), paddingLeft: SANGRIA + espacio.md, paddingRight: espacio.md, paddingVertical: 2 },
  nombreCerrada: { width: '58%' },
  modeloCerrada: { position: 'absolute', left: '47%', top: 2 },
}));
