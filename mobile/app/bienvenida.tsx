import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, LogIn, Recycle, Sprout, UserPlus, type LucideIcon } from 'lucide-react-native';
import LoboMarino from '../src/components/LoboMarino';
import { Aparecer, Boton, Texto } from '../src/components/ui';
import { colores, degradados, espacio, radio } from '../src/theme';

const PASOS: { icono: LucideIcon; texto: string; color: string; fondo: string }[] = [
  { icono: Camera, texto: 'Sacá una foto en el recreo', color: colores.secundario, fondo: colores.secundarioSuave },
  { icono: Recycle, texto: 'Tirala en el tacho', color: colores.primario, fondo: colores.primarioSuave },
  { icono: Sprout, texto: 'Hacé crecer tu avatar', color: colores.acentoOscuro, fondo: colores.acentoSuave },
];

/** Pantalla de bienvenida (diseño 1). */
export default function Bienvenida() {
  return (
    <LinearGradient colors={degradados.amanecer} style={{ flex: 1 }}>
      <SafeAreaView style={styles.pantalla}>
        <Aparecer>
          <Texto variante="display" color={colores.primarioOscuro} accessibilityRole="header">Re Sí!</Texto>
          <Texto variante="h3" color={colores.secundario}>Te damos la bienvenida</Texto>
        </Aparecer>

        <View style={styles.centro}>
          <View style={styles.circulo} />
          <LoboMarino tamano={200} />
        </View>

        <Aparecer indice={2} estilo={styles.pasos}>
          {PASOS.map(({ icono: Icono, texto, color, fondo }) => (
            <View key={texto} style={styles.paso}>
              <View style={[styles.pasoIcono, { backgroundColor: fondo }]}>
                <Icono size={22} color={color} />
              </View>
              <Texto variante="mini" color={colores.texto} centrado>{texto}</Texto>
            </View>
          ))}
        </Aparecer>

        <Aparecer indice={4} estilo={styles.abajo}>
          <Texto variante="chico" color={colores.textoSuave} centrado>
            Continuá con tu progreso o empezá a separar residuos
          </Texto>
          <Boton titulo="Iniciar sesión" icono={LogIn} onPress={() => router.push('/login')} anchoCompleto />
          <Boton titulo="Crear cuenta" icono={UserPlus} variante="fantasma" onPress={() => router.push('/registro')} anchoCompleto />
        </Aparecer>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, paddingHorizontal: espacio.xl, paddingTop: espacio.xxl },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 230 },
  circulo: {
    position: 'absolute', width: 230, height: 230, borderRadius: 115,
    backgroundColor: 'rgba(255,255,255,0.65)', borderWidth: 6, borderColor: 'rgba(255,255,255,0.9)',
  },
  pasos: { flexDirection: 'row', justifyContent: 'space-between', gap: espacio.sm, marginBottom: espacio.xl },
  paso: { flex: 1, alignItems: 'center', gap: espacio.xs, backgroundColor: 'rgba(255,255,255,0.75)', padding: espacio.sm, borderRadius: radio.md },
  pasoIcono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  abajo: { gap: espacio.md, marginBottom: espacio.xl },
});
