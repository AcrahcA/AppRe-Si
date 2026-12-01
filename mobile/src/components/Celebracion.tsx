import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Heart, Leaf, PartyPopper, Recycle, Sparkles, Star, Trophy, type LucideIcon } from 'lucide-react-native';
import AvatarArt from './AvatarArt';
import { Boton, Texto } from './ui';
import { crearEstilos, espacio, radio, sombras, useColores, type Paleta } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';

const confetiDe = (colores: Paleta): { icono: LucideIcon; color: string }[] => [
  { icono: Sparkles, color: colores.acento },
  { icono: Star, color: colores.secundarioClaro },
  { icono: Recycle, color: colores.acento },
  { icono: Leaf, color: colores.secundario },
  { icono: Heart, color: colores.superficie },
  { icono: Sparkles, color: colores.secundarioClaro },
  { icono: Star, color: colores.acento },
  { icono: Leaf, color: colores.superficie },
];

/** Pantalla de celebración al subir de nivel / etapa o al canjear XP. */
export default function Celebracion({
  visible,
  titulo,
  subtitulo,
  clave,
  etapa,
  onCerrar,
}: {
  visible: boolean;
  titulo: string;
  subtitulo?: string;
  clave?: string;
  etapa?: number;
  onCerrar: () => void;
}) {
  const colores = useColores();
  const CONFETI = confetiDe(colores);
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const escala = useRef(new Animated.Value(0)).current;
  const caida = useRef(CONFETI.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!visible) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    escala.setValue(reducido ? 1 : 0.6);
    caida.forEach((c) => c.setValue(0));
    Animated.parallel([
      Animated.spring(escala, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
      ...(reducido
        ? []
        : [
            Animated.stagger(
              90,
              caida.map((c) => Animated.timing(c, { toValue: 1, duration: 2000, easing: Easing.in(Easing.quad), useNativeDriver: true })),
            ),
          ]),
    ]).start();
  }, [visible, escala, caida, reducido]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar} statusBarTranslucent>
      <View style={styles.fondo}>
        {!reducido &&
          CONFETI.map(({ icono: Icono, color }, i) => (
            <Animated.View
              key={i}
              pointerEvents="none"
              style={[
                styles.confeti,
                {
                  left: `${6 + i * 11.5}%`,
                  transform: [
                    { translateY: caida[i].interpolate({ inputRange: [0, 1], outputRange: [-60, 760] }) },
                    { rotate: caida[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${i % 2 ? 360 : -360}deg`] }) },
                  ],
                },
              ]}
            >
              <Icono size={28} color={color} fill={color} />
            </Animated.View>
          ))}
        <Animated.View style={[styles.caja, { transform: [{ scale: escala }] }]} accessibilityViewIsModal>
          <View style={styles.medalla}>
            {clave && etapa ? (
              <AvatarArt clave={clave} etapa={etapa} tamano={150} />
            ) : (
              <View style={styles.trofeo}>
                <Trophy size={64} color={colores.primario} fill={colores.acento} />
              </View>
            )}
          </View>
          <View style={styles.titulo}>
            <PartyPopper size={24} color={colores.secundario} />
            <Texto variante="h1" color={colores.primario} centrado accessibilityRole="header">{titulo}</Texto>
          </View>
          {subtitulo ? <Texto variante="cuerpo" color={colores.textoSuave} centrado>{subtitulo}</Texto> : null}
          <Boton titulo="¡Genial!" onPress={onCerrar} anchoCompleto />
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = crearEstilos((colores) => ({
  fondo: { flex: 1, backgroundColor: colores.velo, alignItems: 'center', justifyContent: 'center', padding: espacio.xl },
  caja: {
    backgroundColor: colores.superficie, borderRadius: radio.xl, padding: espacio.xl, alignItems: 'center',
    gap: espacio.md, width: '100%', maxWidth: 380, borderWidth: 3, borderColor: colores.acento, ...sombras.media,
  },
  medalla: { marginTop: -espacio.xxxl - espacio.lg },
  trofeo: {
    width: 130, height: 130, borderRadius: 65, backgroundColor: colores.acentoSuave, alignItems: 'center',
    justifyContent: 'center', borderWidth: 4, borderColor: colores.superficie,
  },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm, flexWrap: 'wrap', justifyContent: 'center' },
  confeti: { position: 'absolute', top: 0 },
}));
