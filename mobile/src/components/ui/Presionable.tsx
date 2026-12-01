import { ReactNode, useRef } from 'react';
import { Animated, Pressable, PressableProps, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { duracion } from '../../theme';

/** Propiedades de layout que tienen que ir en el contenedor externo para que flex/anchos funcionen. */
const EXTERNAS = [
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'minWidth', 'maxWidth',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical',
  'position', 'top', 'bottom', 'left', 'right',
] as const;

function separar(style: StyleProp<ViewStyle>) {
  const plano: Record<string, any> = { ...(StyleSheet.flatten(style) ?? {}) };
  const externo: Record<string, any> = {};
  for (const k of EXTERNAS) {
    if (plano[k] !== undefined) {
      externo[k] = plano[k];
      delete plano[k];
    }
  }
  // Si el contenedor se estira, el contenido animado también
  const estira = externo.flex !== undefined || externo.alignSelf === 'stretch' || externo.width !== undefined;
  return { externo, interno: estira ? { ...plano, flexGrow: 1 } : plano };
}

/**
 * Pressable con efecto "squish": se achica levemente al presionar (resorte) y vibra suave.
 * La escala no cambia el tamaño del layout, así que no mueve el contenido de alrededor.
 */
export function Presionable({
  children,
  style,
  escala = 0.96,
  vibrar = true,
  atenuar = true,
  onPress,
  disabled,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  escala?: number;
  vibrar?: boolean;
  /** Si es false, el elemento deshabilitado no se ve semitransparente (filas informativas). */
  atenuar?: boolean;
}) {
  const valor = useRef(new Animated.Value(1)).current;
  const { externo, interno } = separar(style);
  const animar = (a: number) =>
    Animated.spring(valor, { toValue: a, useNativeDriver: true, speed: 40, bounciness: a === 1 ? 8 : 0 }).start();

  return (
    <Pressable
      {...props}
      style={externo}
      disabled={disabled}
      onPressIn={(e) => {
        if (disabled) return;
        animar(escala);
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animar(1);
        props.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (vibrar) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.(e);
      }}
      accessibilityState={{ disabled: !!disabled, ...props.accessibilityState }}
    >
      <Animated.View style={[interno, { transform: [{ scale: valor }], opacity: disabled && atenuar ? 0.5 : 1 }]}>{children}</Animated.View>
    </Pressable>
  );
}

export const DURACION_PRESION = duracion.rapida;
