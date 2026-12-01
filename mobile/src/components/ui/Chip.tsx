import { StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colores, espacio, iconos, radio } from '../../theme';
import { Presionable } from './Presionable';
import { Texto } from './Texto';

/** Opción seleccionable (escuela, curso, turno, filtros…). */
export function Chip({ texto, activo, onPress, icono: Icono }: { texto: string; activo: boolean; onPress: () => void; icono?: LucideIcon }) {
  return (
    <Presionable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: activo }}
      style={[styles.chip, activo && styles.activo]}
    >
      <View style={styles.fila}>
        {Icono && <Icono size={iconos.sm} color={activo ? colores.textoInverso : colores.primarioOscuro} />}
        <Texto variante="chico" color={activo ? colores.textoInverso : colores.primarioOscuro}>{texto}</Texto>
      </View>
    </Presionable>
  );
}

/** Etiqueta pequeña de estado (Canjeado, Pendiente, Admin…). */
export function Insignia({ texto, color, fondo, icono: Icono }: { texto: string; color: string; fondo: string; icono?: LucideIcon }) {
  return (
    <View style={[styles.insignia, { backgroundColor: fondo }]}>
      {Icono && <Icono size={14} color={color} strokeWidth={2.4} />}
      <Texto variante="mini" color={color}>{texto}</Texto>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: espacio.lg, borderRadius: radio.pill,
    backgroundColor: colores.superficie, borderWidth: 1.5, borderColor: colores.bordeFuerte,
  },
  activo: { backgroundColor: colores.primario, borderColor: colores.primario },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.xs },
  insignia: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    paddingHorizontal: espacio.sm, paddingVertical: 3, borderRadius: radio.pill,
  },
});
