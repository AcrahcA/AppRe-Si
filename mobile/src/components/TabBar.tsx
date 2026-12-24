import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { History, House, PawPrint, ScanLine, Users, type LucideIcon } from 'lucide-react-native';
import { crearEstilos, degradados, espacio, fuentes, sombras, useColores } from '../theme';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';
import { puedeCambiarDePestana } from '../lib/navegacion';
import { Texto } from './ui';

/** Pestañas de la barra inferior: ícono + etiqueta (nunca sólo ícono). */
const PESTANAS: Record<string, { icono: LucideIcon; etiqueta: string }> = {
  index: { icono: House, etiqueta: 'Inicio' },
  avatares: { icono: PawPrint, etiqueta: 'Avatares' },
  historial: { icono: History, etiqueta: 'Historial' },
  grupos: { icono: Users, etiqueta: 'Grupos' },
};

function Pestana({ nombre, activa, onPress }: { nombre: string; activa: boolean; onPress: () => void }) {
  const colores = useColores();
  const styles = useStyles();
  const { icono: Icono, etiqueta } = PESTANAS[nombre];
  const anim = useRef(new Animated.Value(activa ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, { toValue: activa ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 10 }).start();
  }, [activa, anim]);

  const color = activa ? colores.primario : colores.textoSuave;
  return (
    <Pressable
      onPress={onPress}
      style={styles.item}
      accessibilityRole="tab"
      accessibilityState={{ selected: activa }}
      accessibilityLabel={etiqueta}
    >
      <View style={styles.iconoCaja}>
        <Animated.View style={[styles.pildora, { opacity: anim, transform: [{ scaleX: anim }] }]} />
        <Animated.View style={{ transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }] }}>
          <Icono size={22} color={activa ? colores.textoSobreAcento : colores.textoSuave} strokeWidth={activa ? 2.5 : 2} />
        </Animated.View>
      </View>
      <Texto variante="mini" color={color} style={activa && { fontFamily: fuentes.cuerpoExtra }}>{etiqueta}</Texto>
    </Pressable>
  );
}

/** Botón central "Escanear" con halo que late suavemente para invitar a escanear. */
function BotonCentral({ onPress, activa }: { onPress: () => void; activa: boolean }) {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const halo = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducido) return;
    const loop = Animated.loop(
      Animated.timing(halo, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [halo, reducido]);

  return (
    <Pressable onPress={onPress} style={styles.centralZona} accessibilityRole="tab" accessibilityLabel="Escanear residuo"
      accessibilityState={{ selected: activa }}>
      {!reducido && (
        <Animated.View
          style={[
            styles.halo,
            {
              opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
              transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
            },
          ]}
        />
      )}
      <LinearGradient colors={degradados.marca} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.central}>
        <ScanLine size={30} color={colores.acento} strokeWidth={2.4} />
      </LinearGradient>
      <Texto variante="mini" color={colores.primario} style={{ marginTop: 2, fontFamily: fuentes.tituloFuerte, letterSpacing: 0.6 }}>
        ESCANEAR
      </Texto>
    </Pressable>
  );
}

/** Barra inferior: 4 pestañas con ícono y etiqueta + botón central de escaneo. */
export default function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const rutas = state.routes;

  const ir = (nombre: string) => {
    const idx = rutas.findIndex((r) => r.name === nombre);
    if (idx < 0 || state.index === idx) return;
    // Toques a lo loco: los que llegan pegados al anterior (o acumulados mientras la app estaba ocupada) se ignoran
    if (!puedeCambiarDePestana()) return;
    Haptics.selectionAsync().catch(() => {});
    navigateToTab(rutas[idx].key);
  };
  const activa = (nombre: string) => rutas[state.index]?.name === nombre;

  return (
    <View style={[styles.barra, { paddingBottom: Math.max(insets.bottom, espacio.sm) }]} accessibilityRole="tablist">
      <Pestana nombre="index" activa={activa('index')} onPress={() => ir('index')} />
      <Pestana nombre="avatares" activa={activa('avatares')} onPress={() => ir('avatares')} />
      <BotonCentral onPress={() => ir('escanear')} activa={activa('escanear')} />
      <Pestana nombre="historial" activa={activa('historial')} onPress={() => ir('historial')} />
      <Pestana nombre="grupos" activa={activa('grupos')} onPress={() => ir('grupos')} />
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  barra: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    backgroundColor: colores.superficie, paddingTop: espacio.sm,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: colores.borde,
    ...sombras.media,
  },
  item: { alignItems: 'center', minWidth: 64, minHeight: 52, gap: 2 },
  iconoCaja: { width: 56, height: 32, alignItems: 'center', justifyContent: 'center' },
  pildora: { position: 'absolute', width: 56, height: 32, borderRadius: 16, backgroundColor: colores.acento },
  centralZona: { alignItems: 'center', marginTop: -30, minWidth: 72 },
  central: {
    width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: colores.acento, ...sombras.media,
  },
  halo: { position: 'absolute', top: 0, width: 64, height: 64, borderRadius: 32, backgroundColor: colores.acento },
}));
