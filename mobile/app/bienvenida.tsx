import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import LoboMarino from '../src/components/LoboMarino';
import { Boton } from '../src/components/Ui';
import { colores } from '../src/theme';

/** Pantalla de bienvenida (diseño 1). */
export default function Bienvenida() {
  return (
    <SafeAreaView style={styles.pantalla}>
      <View style={styles.arriba}>
        <Text style={styles.titulo}>Re Sí!</Text>
        <Text style={styles.sub}>Te damos la{'\n'}bienvenida</Text>
      </View>
      <View style={styles.centro}>
        <LoboMarino tamano={200} />
      </View>
      <View style={styles.abajo}>
        <Text style={styles.leyenda}>continúa con tu progreso{'\n'}o comienza a separar residuos</Text>
        <Boton titulo="iniciar sesión" variante="texto" onPress={() => router.push('/login')} />
        <Boton titulo="registrarse" variante="texto" onPress={() => router.push('/registro')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.gris, paddingHorizontal: 24 },
  arriba: { marginTop: 50 },
  titulo: { fontSize: 52, color: colores.texto },
  sub: { fontSize: 18, color: colores.texto, marginTop: 6 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  abajo: { alignItems: 'center', gap: 4, marginBottom: 40 },
  leyenda: { textAlign: 'center', color: colores.textoSuave, marginBottom: 12, fontSize: 13 },
});
