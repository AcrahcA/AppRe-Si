import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { colores } from '../theme';

const ICONOS: Record<string, string> = { index: '🏠', avatares: '🐾', historial: '🧾', grupos: '👥' };
const ETIQUETAS: Record<string, string> = { index: 'Inicio', avatares: 'Avatares', historial: 'Historial', grupos: 'Grupos' };

function IconoEscanear() {
  return (
    <Svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round">
      <Path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
      <Rect x={7} y={7} width={4} height={4} rx={0.5} />
      <Rect x={13} y={13} width={4} height={4} rx={0.5} />
      <Path d="M13 7h4v2M7 15v2h2" />
    </Svg>
  );
}

/** Barra inferior: 4 botones circulares y el botón central de escanear residuos. */
export default function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const rutas = state.routes;
  const ir = (_nombre: string, idx: number) => {
    if (idx >= 0 && state.index !== idx) navigateToTab(rutas[idx].key);
  };
  const boton = (nombre: string) => {
    const idx = rutas.findIndex((r) => r.name === nombre);
    const activo = state.index === idx;
    return (
      <Pressable key={nombre} onPress={() => ir(nombre, idx)} style={styles.item} accessibilityLabel={ETIQUETAS[nombre]}>
        <View style={[styles.circulo, activo && styles.activo]}>
          <Text style={{ fontSize: 20 }}>{ICONOS[nombre]}</Text>
        </View>
      </Pressable>
    );
  };
  const idxEsc = rutas.findIndex((r) => r.name === 'escanear');

  return (
    <View style={[styles.barra, { paddingBottom: insets.bottom + 6 }]}>
      {boton('index')}
      {boton('avatares')}
      <Pressable onPress={() => ir('escanear', idxEsc)} style={styles.central} accessibilityLabel="Escanear residuo">
        <IconoEscanear />
      </Pressable>
      {boton('historial')}
      {boton('grupos')}
    </View>
  );
}

const styles = StyleSheet.create({
  barra: { flexDirection: 'row', backgroundColor: colores.barra, alignItems: 'center', justifyContent: 'space-around', paddingTop: 6 },
  item: { alignItems: 'center' },
  circulo: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#6E6E6E', alignItems: 'center', justifyContent: 'center' },
  activo: { backgroundColor: colores.verdeFuerte },
  central: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: '#6E6E6E', alignItems: 'center', justifyContent: 'center',
    marginTop: -28, borderWidth: 4, borderColor: '#fff',
  },
});
