import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { despertarServidor } from '../src/api/client';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, Recycle, Sprout, type LucideIcon } from 'lucide-react-native';
import FondoOrganico from '../src/components/FondoOrganico';
import LoboMarino from '../src/components/LoboMarino';
import Logo from '../src/components/marca/Logo';
import InstalarApp from '../src/components/InstalarApp';
import { Aparecer, Boton, Texto } from '../src/components/ui';
import { crearEstilos, degradados, espacio, fuentes, radio, useColores } from '../src/theme';

const PASOS: { icono: LucideIcon; texto: string }[] = [
  { icono: Camera, texto: 'Sacá una foto en el recreo' },
  { icono: Recycle, texto: 'Tirala en el tacho' },
  { icono: Sprout, texto: 'Hacé crecer tu avatar' },
];

/** Pantalla de bienvenida (diseño 1), con el estilo de la portada del manual de marca. */
export default function Bienvenida() {
  const colores = useColores();
  const styles = useStyles();
  // Render duerme el servidor sin uso: se lo despierta mientras el alumno lee la bienvenida
  useEffect(() => {
    despertarServidor();
  }, []);
  return (
    <LinearGradient colors={degradados.fondoOscuro} style={{ flex: 1 }}>
      <StatusBar style="light" />
      <FondoOrganico />
      <SafeAreaView style={styles.pantalla}>
        <Aparecer>
          <View style={styles.filaMarca}>
            <Logo tamano={76} sobreOscuro />
            <Texto variante="display" color={colores.acento} accessibilityRole="header" style={styles.marca}>ReSí!</Texto>
          </View>
          <Texto variante="h3" color={colores.marcaTexto} style={{ fontFamily: fuentes.tituloRegular }}>
            Te damos la bienvenida
          </Texto>
        </Aparecer>

        <View style={styles.centro}>
          <View style={styles.circulo} />
          <LoboMarino tamano={200} />
        </View>

        <Aparecer indice={2} estilo={styles.pasos}>
          {PASOS.map(({ icono: Icono, texto }, i) => (
            <View key={texto} style={styles.paso}>
              <View style={styles.pasoIcono}>
                <Icono size={22} color={colores.primario} />
              </View>
              <Texto variante="mini" color={colores.marcaTexto} centrado>{`${i + 1}. ${texto}`}</Texto>
            </View>
          ))}
        </Aparecer>

        <Aparecer indice={4} estilo={styles.abajo}>
          <InstalarApp sobreOscuro />
          <Texto variante="chico" color="#B8D9D5" centrado>Continuá con tu progreso o empezá a separar residuos</Texto>
          <Boton titulo="Iniciar sesión" variante="acento" onPress={() => router.push('/login')} anchoCompleto />
          <Boton titulo="Registrarse" variante="contornoClaro" onPress={() => router.push('/registro')} anchoCompleto />
        </Aparecer>
      </SafeAreaView>
    </LinearGradient>
  );
}

const useStyles = crearEstilos((colores) => ({
  pantalla: { flex: 1, paddingHorizontal: espacio.xl, paddingTop: espacio.xxl },
  marca: { fontSize: 64, lineHeight: 70 },
  filaMarca: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 230 },
  circulo: {
    position: 'absolute', width: 236, height: 236, borderRadius: 118,
    backgroundColor: colores.fondo, borderWidth: 6, borderColor: colores.acento,
  },
  pasos: { flexDirection: 'row', justifyContent: 'space-between', gap: espacio.sm, marginBottom: espacio.xl },
  paso: {
    flex: 1, alignItems: 'center', gap: espacio.xs, padding: espacio.sm, borderRadius: radio.md,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(129,203,122,0.35)',
  },
  pasoIcono: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colores.acento,
  },
  abajo: { gap: espacio.md, marginBottom: espacio.xl },
}));
