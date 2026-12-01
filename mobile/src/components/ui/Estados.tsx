import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { CircleAlert, RefreshCw, type LucideIcon } from 'lucide-react-native';
import { colores, espacio, radio } from '../../theme';
import { Boton } from './Boton';
import { Texto } from './Texto';

export function Cargando({ texto }: { texto?: string }) {
  return (
    <View style={styles.centro} accessibilityLabel={texto ?? 'Cargando'}>
      <ActivityIndicator size="large" color={colores.primario} />
      {texto && <Texto variante="chico" color={colores.textoSuave}>{texto}</Texto>}
    </View>
  );
}

/** Pantalla/sección vacía con ícono, explicación y acción opcional. */
export function EstadoVacio({
  icono: Icono,
  titulo,
  texto,
  accion,
  onAccion,
}: {
  icono: LucideIcon;
  titulo: string;
  texto?: string;
  accion?: string;
  onAccion?: () => void;
}) {
  return (
    <View style={styles.centro}>
      <View style={styles.burbuja}>
        <Icono size={36} color={colores.primario} />
      </View>
      <Texto variante="h3" centrado>{titulo}</Texto>
      {texto && <Texto variante="chico" color={colores.textoSuave} centrado>{texto}</Texto>}
      {accion && onAccion && <Boton titulo={accion} onPress={onAccion} variante="suave" tamano="chico" />}
    </View>
  );
}

/** Mensaje de error en línea, con reintento opcional. */
export function MensajeError({ texto, onReintentar }: { texto?: string | null; onReintentar?: () => void }) {
  if (!texto) return null;
  return (
    <View style={styles.error} accessibilityRole="alert">
      <CircleAlert size={18} color={colores.peligro} />
      <Texto variante="chico" color={colores.peligro} style={{ flex: 1 }}>{texto}</Texto>
      {onReintentar && <Boton titulo="Reintentar" icono={RefreshCw} variante="peligro" tamano="chico" onPress={onReintentar} />}
    </View>
  );
}

const styles = StyleSheet.create({
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espacio.xxl, gap: espacio.md },
  burbuja: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: colores.primarioSuave,
    alignItems: 'center', justifyContent: 'center',
  },
  error: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.sm, padding: espacio.md,
    backgroundColor: colores.peligroSuave, borderRadius: radio.md,
  },
});
