import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react-native';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { crearEstilos, duracion, espacio, radio, sombras, TOQUE_MINIMO, useColores } from '../../theme';
import { Texto } from './Texto';

export interface OpcionMenu<T extends string> {
  valor: T;
  texto: string;
  icono?: LucideIcon;
  /** Número a la derecha (ej. cantidad de entregas). */
  cantidad?: number;
}

/** Menú desplegable accesible: muestra la opción elegida y, al tocarlo, la lista de opciones. */
export function MenuDesplegable<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
}: {
  etiqueta: string;
  opciones: OpcionMenu<T>[];
  valor: T;
  onCambiar: (v: T) => void;
}) {
  const styles = useStyles();
  const colores = useColores();
  const reducido = useMovimientoReducido();
  const [abierto, setAbierto] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: abierto ? 1 : 0,
      duration: reducido ? 0 : duracion.normal,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [abierto, anim, reducido]);

  const actual = opciones.find((o) => o.valor === valor) ?? opciones[0];
  const IconoActual = actual.icono;

  return (
    <View style={styles.contenedor}>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setAbierto(!abierto);
        }}
        style={[styles.boton, abierto && styles.botonAbierto]}
        accessibilityRole="button"
        accessibilityState={{ expanded: abierto }}
        accessibilityLabel={`${etiqueta}: ${actual.texto}`}
      >
        {IconoActual && <IconoActual size={18} color={colores.secundario} />}
        <View style={{ flex: 1 }}>
          <Texto variante="mini" color={colores.textoSuave}>{etiqueta}</Texto>
          <Texto variante="cuerpoFuerte">{actual.texto}</Texto>
        </View>
        <Animated.View style={{ transform: [{ rotate: anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <ChevronDown size={22} color={colores.texto} />
        </Animated.View>
      </Pressable>

      {abierto && (
        <Animated.View
          style={[
            styles.lista,
            { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] },
          ]}
          accessibilityRole="menu"
        >
          {opciones.map(({ valor: v, texto, icono: Icono, cantidad }) => {
            const elegida = v === valor;
            return (
              <Pressable
                key={v}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onCambiar(v);
                  setAbierto(false);
                }}
                style={({ pressed }) => [styles.opcion, (pressed || elegida) && { backgroundColor: colores.primarioSuave }]}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: elegida }}
                accessibilityLabel={`${texto}${cantidad != null ? `, ${cantidad}` : ''}`}
              >
                {Icono && <Icono size={18} color={colores.secundario} />}
                <Texto variante="cuerpo" style={{ flex: 1 }}>{texto}</Texto>
                {cantidad != null && (
                  <View style={styles.cantidad}>
                    <Texto variante="mini" color={colores.textoSuave}>{cantidad}</Texto>
                  </View>
                )}
                {elegida && <Check size={18} color={colores.acentoOscuro} strokeWidth={3} />}
              </Pressable>
            );
          })}
        </Animated.View>
      )}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenedor: { zIndex: 10 },
  boton: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, minHeight: TOQUE_MINIMO + 8,
    paddingHorizontal: espacio.lg, paddingVertical: espacio.sm, borderRadius: radio.lg,
    backgroundColor: colores.superficie, borderWidth: 1.5, borderColor: colores.borde,
  },
  botonAbierto: { borderColor: colores.secundario },
  lista: {
    position: 'absolute', top: TOQUE_MINIMO + 16, left: 0, right: 0, padding: espacio.xs,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
    ...sombras.media,
  },
  opcion: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, minHeight: TOQUE_MINIMO,
    paddingHorizontal: espacio.md, borderRadius: radio.md,
  },
  cantidad: {
    minWidth: 28, paddingHorizontal: espacio.sm, paddingVertical: 2, borderRadius: radio.pill,
    backgroundColor: colores.superficieAlt, alignItems: 'center',
  },
}));
