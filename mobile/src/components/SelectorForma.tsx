import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Circle, RectangleHorizontal, Square, type LucideIcon } from 'lucide-react-native';
import { type FormaAvatar, usePreferencias } from '../context/PreferenciasContext';
import { useMovimientoReducido } from '../hooks/useMovimientoReducido';
import { crearEstilos, duracion, radio, useColores } from '../theme';

const OPCIONES: { forma: FormaAvatar; icono: LucideIcon; nombre: string }[] = [
  { forma: 'circulo', icono: Circle, nombre: 'Círculo' },
  { forma: 'cuadrado', icono: Square, nombre: 'Cuadrado' },
  { forma: 'rectangulo', icono: RectangleHorizontal, nombre: 'Rectángulo completo' },
];

const PASO = 42; // ancho de cada botón + separación

/**
 * Selector DESPLEGABLE de la forma del avatar: se ve sólo la forma actual; al tocarla,
 * las otras dos se deslizan hacia afuera para elegir. La elección se guarda en el celular.
 */
export default function SelectorForma({ sobreOscuro }: { sobreOscuro?: boolean }) {
  const styles = useStyles();
  const colores = useColores();
  const reducido = useMovimientoReducido();
  const { formaAvatar, setFormaAvatar } = usePreferencias();
  const [abierto, setAbierto] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: abierto ? 1 : 0,
      duration: reducido ? 0 : duracion.normal,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: false, // anima el ancho del contenedor
    }).start();
  }, [abierto, anim, reducido]);

  const actual = OPCIONES.find((o) => o.forma === formaAvatar) ?? OPCIONES[0];
  const otras = OPCIONES.filter((o) => o.forma !== actual.forma);
  const IconoActual = actual.icono;
  const colorIcono = sobreOscuro ? colores.marcaTexto : colores.texto;

  return (
    <Animated.View
      style={[
        styles.grupo,
        { backgroundColor: sobreOscuro ? 'rgba(255,255,255,0.12)' : colores.primarioSuave },
        { width: anim.interpolate({ inputRange: [0, 1], outputRange: [PASO + 4, PASO * 3 + 4] }) },
      ]}
      accessibilityRole="radiogroup"
      accessibilityLabel="Forma del avatar"
    >
      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setAbierto(!abierto);
        }}
        hitSlop={6}
        style={[styles.opcion, styles.activa]}
        accessibilityRole="button"
        accessibilityState={{ expanded: abierto }}
        accessibilityLabel={`Forma actual: ${actual.nombre}. ${abierto ? 'Cerrar' : 'Cambiar'} forma`}
      >
        <IconoActual size={18} color={colores.textoSobreAcento} strokeWidth={2.2} fill={colores.textoSobreAcento} />
      </Pressable>
      {otras.map(({ forma, icono: Icono, nombre }, i) => (
        <Animated.View
          key={forma}
          pointerEvents={abierto ? 'auto' : 'none'}
          style={{
            opacity: anim,
            transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [-PASO * (i + 1), 0] }) }],
          }}
        >
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setFormaAvatar(forma);
              setAbierto(false);
            }}
            hitSlop={6}
            style={styles.opcion}
            accessibilityRole="radio"
            accessibilityState={{ selected: false }}
            accessibilityLabel={`Ver avatar en ${nombre}`}
          >
            <Icono size={18} color={colorIcono} strokeWidth={2.2} />
          </Pressable>
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const useStyles = crearEstilos((colores) => ({
  grupo: { flexDirection: 'row', borderRadius: radio.pill, padding: 2, gap: 2, overflow: 'hidden', height: 40 },
  opcion: { width: 40, height: 36, borderRadius: radio.pill, alignItems: 'center', justifyContent: 'center' },
  activa: { zIndex: 2, backgroundColor: colores.acento },
}));

