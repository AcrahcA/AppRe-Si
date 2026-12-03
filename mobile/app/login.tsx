import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInputInstance, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AtSign, KeyRound, LogIn } from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import FondoOrganico from '../src/components/FondoOrganico';
import LoboMarino from '../src/components/LoboMarino';
import Logo from '../src/components/marca/Logo';
import { Aparecer, Boton, Campo, MensajeError, Tarjeta, Texto } from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { despertarServidor } from '../src/api/client';
import { AVISO_SERVIDOR_LENTO, useServidorLento } from '../src/hooks/useServidorLento';
import { crearEstilos, degradados, espacio, radio, useColores } from '../src/theme';

/** Iniciar sesión con el lobo marino interactivo (sigue lo que escribís y se tapa los ojos con la contraseña). */
export default function Login() {
  const colores = useColores();
  const styles = useStyles();
  const { iniciarSesion } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [enPassword, setEnPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const refPassword = useRef<TextInputInstance>(null);
  const lento = useServidorLento(cargando);

  // se despierta el servidor apenas se abre la pantalla, mientras el alumno escribe
  useEffect(() => {
    despertarServidor();
  }, []);

  const entrar = async () => {
    if (cargando) return; // evita el doble envío
    if (!username.trim() || !password) {
      setError('Completá tu usuario y tu contraseña');
      return;
    }
    setError(null);
    setCargando(true);
    try {
      await iniciarSesion(username, password);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(e.message);
      setMensaje('¡Ups! Probá de nuevo');
    } finally {
      setCargando(false);
    }
  };

  return (
    <LinearGradient colors={degradados.fondoOscuro} style={{ flex: 1 }}>
      <StatusBar style="light" />
      <FondoOrganico opacidad={0.16} />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={styles.contenido}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="none"
            automaticallyAdjustKeyboardInsets
          >
            <View style={styles.filaMarca}>
              <Logo tamano={56} sobreOscuro />
              <Texto variante="display" color={colores.acento} accessibilityRole="header">ReSí!</Texto>
            </View>
            <View style={styles.lobo}>
              <LoboMarino tamano={170} mirar={Math.min(1, username.length / 14)} tapado={enPassword} mensaje={mensaje} />
              <Texto variante="mini" color="#B8D9D5">Tocá o arrastrá al lobo marino</Texto>
            </View>
            <Aparecer>
              <Tarjeta estilo={styles.tarjeta}>
                <Texto variante="h2">Iniciar sesión</Texto>
                <Campo
                  etiqueta="Usuario"
                  icono={AtSign}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  placeholder="tu_usuario"
                  returnKeyType="next"
                  onSubmitEditing={() => refPassword.current?.focus()}
                  onFocus={() => setEnPassword(false)}
                />
                <Campo
                  ref={refPassword}
                  etiqueta="Contraseña"
                  icono={KeyRound}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
                  placeholder="••••••"
                  returnKeyType="go"
                  onFocus={() => {
                    setEnPassword(true);
                    setMensaje('¡No miro!');
                  }}
                  onBlur={() => setEnPassword(false)}
                  onSubmitEditing={entrar}
                />
                <MensajeError texto={error} />
                {lento && (
                  <Texto variante="chico" color={colores.textoSuave} centrado accessibilityLiveRegion="polite">
                    {AVISO_SERVIDOR_LENTO}
                  </Texto>
                )}
                <Boton titulo="Iniciar sesión" icono={LogIn} onPress={entrar} cargando={cargando} anchoCompleto />
              </Tarjeta>
            </Aparecer>
            <Boton titulo="¿No tenés cuenta? Registrate" variante="contornoClaro" onPress={() => router.replace('/registro')} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const useStyles = crearEstilos((colores) => ({
  // Sin justifyContent:'center': al abrirse el teclado el contenido no se recentra (evita que el formulario "salte")
  contenido: { padding: espacio.xl, paddingTop: espacio.xxl, gap: espacio.md, flexGrow: 1 },
  filaMarca: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  lobo: { alignItems: 'center', marginTop: -espacio.md },
  tarjeta: { gap: espacio.md, borderRadius: radio.xl, padding: espacio.xl, borderTopWidth: 6, borderTopColor: colores.acento },
}));
