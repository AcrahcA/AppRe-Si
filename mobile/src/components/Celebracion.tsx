import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import AvatarArt from './AvatarArt';
import { Boton } from './Ui';
import { colores } from '../theme';

const CONFETI = ['🎉', '✨', '♻️', '🌿', '⭐', '🎊', '💚', '🌟'];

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
  const escala = useRef(new Animated.Value(0)).current;
  const giro = useRef(new Animated.Value(0)).current;
  const caida = useRef(CONFETI.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!visible) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    escala.setValue(0);
    giro.setValue(0);
    caida.forEach((c) => c.setValue(0));
    Animated.parallel([
      Animated.spring(escala, { toValue: 1, friction: 4, tension: 60, useNativeDriver: true }),
      Animated.timing(giro, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
      Animated.stagger(
        90,
        caida.map((c) => Animated.timing(c, { toValue: 1, duration: 1800, easing: Easing.in(Easing.quad), useNativeDriver: true })),
      ),
    ]).start();
  }, [visible, escala, giro, caida]);

  const rot = giro.interpolate({ inputRange: [0, 1], outputRange: ['-30deg', '0deg'] });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar}>
      <View style={styles.fondo}>
        {CONFETI.map((e, i) => (
          <Animated.Text
            key={i}
            style={[
              styles.confeti,
              {
                left: `${8 + i * 11}%`,
                transform: [
                  { translateY: caida[i].interpolate({ inputRange: [0, 1], outputRange: [-60, 700] }) },
                  { rotate: caida[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${i % 2 ? 360 : -360}deg`] }) },
                ],
              },
            ]}
          >
            {e}
          </Animated.Text>
        ))}
        <Animated.View style={[styles.caja, { transform: [{ scale: escala }, { rotate: rot }] }]}>
          {clave && etapa ? <AvatarArt clave={clave} etapa={etapa} tamano={150} /> : <Text style={{ fontSize: 80 }}>🎉</Text>}
          <Text style={styles.titulo}>{titulo}</Text>
          {subtitulo ? <Text style={styles.sub}>{subtitulo}</Text> : null}
          <Boton titulo="¡Genial!" onPress={onCerrar} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  caja: { backgroundColor: '#fff', borderRadius: 28, padding: 28, alignItems: 'center', gap: 14, width: '100%', maxWidth: 360 },
  titulo: { fontSize: 28, fontWeight: '800', color: colores.verdeFuerte, textAlign: 'center' },
  sub: { fontSize: 16, color: colores.textoSuave, textAlign: 'center' },
  confeti: { position: 'absolute', top: 0, fontSize: 30 },
});
