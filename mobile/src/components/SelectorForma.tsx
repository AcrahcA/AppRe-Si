import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Circle, RectangleHorizontal, Square, type LucideIcon } from 'lucide-react-native';
import { type FormaAvatar, usePreferencias } from '../context/PreferenciasContext';
import { colores, radio } from '../theme';

const OPCIONES: { forma: FormaAvatar; icono: LucideIcon; nombre: string }[] = [
  { forma: 'circulo', icono: Circle, nombre: 'Círculo' },
  { forma: 'cuadrado', icono: Square, nombre: 'Cuadrado' },
  { forma: 'rectangulo', icono: RectangleHorizontal, nombre: 'Rectángulo completo' },
];

/** Botonera para elegir cómo ver el avatar (la elección se guarda en el celular). */
export default function SelectorForma({ sobreOscuro }: { sobreOscuro?: boolean }) {
  const { formaAvatar, setFormaAvatar } = usePreferencias();
  return (
    <View
      style={[styles.grupo, { backgroundColor: sobreOscuro ? 'rgba(255,255,255,0.12)' : colores.primarioSuave }]}
      accessibilityRole="radiogroup"
      accessibilityLabel="Forma del avatar"
    >
      {OPCIONES.map(({ forma, icono: Icono, nombre }) => {
        const activa = formaAvatar === forma;
        const color = activa ? colores.primario : sobreOscuro ? colores.textoInverso : colores.primario;
        return (
          <Pressable
            key={forma}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setFormaAvatar(forma);
            }}
            hitSlop={6}
            style={[styles.opcion, activa && styles.activa]}
            accessibilityRole="radio"
            accessibilityState={{ selected: activa }}
            accessibilityLabel={`Ver avatar en ${nombre}`}
          >
            <Icono size={18} color={color} strokeWidth={2.2} fill={activa ? colores.primario : 'transparent'} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: { flexDirection: 'row', borderRadius: radio.pill, padding: 3, gap: 2 },
  opcion: { width: 40, height: 36, borderRadius: radio.pill, alignItems: 'center', justifyContent: 'center' },
  activa: { backgroundColor: colores.acento },
});
