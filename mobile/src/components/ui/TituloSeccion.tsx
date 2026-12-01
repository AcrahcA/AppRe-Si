import { StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { crearEstilos, espacio, useColores } from '../../theme';
import { Texto } from './Texto';

export function TituloSeccion({ titulo, icono: Icono, color }: { titulo: string; icono?: LucideIcon; color?: string }) {
  const styles = useStyles();
  const colores = useColores();
  color = color ?? colores.primario;
  return (
    <View style={styles.fila} accessibilityRole="header">
      {Icono && <Icono size={20} color={color} strokeWidth={2.4} />}
      <Texto variante="h3">{titulo}</Texto>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm, marginTop: espacio.sm },
}));
