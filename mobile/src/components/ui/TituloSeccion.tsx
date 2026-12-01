import { StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colores, espacio } from '../../theme';
import { Texto } from './Texto';

export function TituloSeccion({ titulo, icono: Icono, color = colores.primario }: { titulo: string; icono?: LucideIcon; color?: string }) {
  return (
    <View style={styles.fila} accessibilityRole="header">
      {Icono && <Icono size={20} color={color} strokeWidth={2.4} />}
      <Texto variante="h3">{titulo}</Texto>
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm, marginTop: espacio.sm },
});
