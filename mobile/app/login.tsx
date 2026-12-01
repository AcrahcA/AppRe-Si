import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInputInstance, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AtSign, KeyRound, LogIn } from 'lucide-react-native';
import LoboMarino from '../src/components/LoboMarino';
import { Aparecer, Boton, Campo, MensajeError, Tarjeta, Texto } from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { colores, degradados, espacio } from '../src/theme';

/** Iniciar sesión con el lobo marino interactivo (sigue lo que escribís y se tapa los ojos con la contraseña). */
export default function Login() {
  const { iniciarSesion } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [enPassword, setEnPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const refPassword = useRef<TextInputInstance>(null);

  const entrar = async () => {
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
    <LinearGradient colors={degradados.amanecer} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
            <Texto variante="display" color={colores.primarioOscuro} accessibilityRole="header">Re Sí!</Texto>
            <View style={styles.lobo}>
              <LoboMarino tamano={180} mirar={Math.min(1, username.length / 14)} tapado={enPassword} mensaje={mensaje} />
              <Texto variante="mini" color={colores.textoSuave}>Tocá o arrastrá al lobo marino</Texto>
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
                <Boton titulo="Entrar" icono={LogIn} onPress={entrar} cargando={cargando} anchoCompleto />
              </Tarjeta>
            </Aparecer>
            <Boton titulo="¿No tenés cuenta? Registrate" variante="enlace" onPress={() => router.replace('/registro')} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: espacio.xl, gap: espacio.md, flexGrow: 1, justifyContent: 'center' },
  lobo: { alignItems: 'center', marginTop: -espacio.md },
  tarjeta: { gap: espacio.md },
});
