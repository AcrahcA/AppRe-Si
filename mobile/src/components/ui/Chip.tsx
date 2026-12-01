import { StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { crearEstilos, espacio, iconos, radio, useColores } from '../../theme';
import { Presionable } from './Presionable';
import { Texto } from './Texto';

/** Opción seleccionable (escuela, curso, turno, filtros…). */
export function Chip({ texto, activo, onPress, icono: Icono }: { texto: string; activo: boolean; onPress: () => void; icono?: LucideIcon }) {
  const colores = useColores();
  const styles = useStyles();
  return (
    <Presionable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: activo }}
      style={[styles.chip, activo && styles.activo]}
    >
      <View style={styles.fila}>
        {Icono && <Icono size={iconos.sm} color={activo ? colores.textoInverso : colores.primario} />}
        <Texto variante="chico" color={activo ? colores.textoInverso : colores.primario}>{texto}</Texto>
      </View>
    </Presionable>
  );
}

/** Etiqueta pequeña de estado (Canjeado, Pendiente, Admin…). */
export function Insignia({ texto, color, fondo, icono: Icono }: { texto: string; color: string; fondo: string; icono?: LucideIcon }) {
  const styles = useStyles();
  return (
    <View style={[styles.insignia, { backgroundColor: fondo }]}>
      {Icono && <Icono size={14} color={color} strokeWidth={2.4} />}
      <Texto variante="mini" color={color}>{texto}</Texto>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  chip: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: espacio.lg, borderRadius: radio.pill,
    backgroundColor: colores.superficie, borderWidth: 1.5, borderColor: colores.borde,
  },
  activo: { backgroundColor: colores.primario, borderColor: colores.primario },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.xs },
  insignia: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    paddingHorizontal: espacio.sm, paddingVertical: 3, borderRadius: radio.pill,
  },
}));
