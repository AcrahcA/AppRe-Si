import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colores, espacio, radio, sombras } from '../../theme';

/** Superficie blanca con sombra suave. `tono` agrega un fondo de color suave (ej. colores.acentoSuave). */
export function Tarjeta({ children, tono, estilo }: { children: ReactNode; tono?: string; estilo?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tarjeta, tono ? { backgroundColor: tono, borderColor: 'transparent' } : null, estilo]}>{children}</View>;
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.lg,
    padding: espacio.lg,
    borderWidth: 1,
    borderColor: colores.borde,
    ...sombras.suave,
  },
});
