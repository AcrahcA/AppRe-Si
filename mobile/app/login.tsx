import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import LoboMarino from '../src/components/LoboMarino';
import { Boton, Campo, ErrorTexto } from '../src/components/Ui';
import { useAuth } from '../src/context/AuthContext';
import { colores } from '../src/theme';

/** Iniciar sesión con el lobo marino interactivo. */
export default function Login() {
  const { iniciarSesion } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [enPassword, setEnPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const entrar = async () => {
    if (!username || !password) {
      setError('Completá usuario y contraseña');
      return;
    }
    setError(null);
    setCargando(true);
    try {
      await iniciarSesion(username, password);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(e.message);
      setMensaje('¡Ups! Probá de nuevo 🙈');
    } finally {
      setCargando(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colores.gris }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Text style={styles.titulo}>Re Sí!</Text>
          <LoboMarino
            tamano={190}
            mirar={Math.min(1, username.length / 14)}
            tapado={enPassword}
            mensaje={mensaje}
          />
          <Text style={styles.ayuda}>Tocá o arrastrá al lobo marino 🦭</Text>
          <Campo
            etiqueta="Usuario"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="tu_usuario"
            onFocus={() => setEnPassword(false)}
          />
          <Campo
            etiqueta="Contraseña"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••"
            onFocus={() => {
              setEnPassword(true);
              setMensaje('¡No miro! 🙈');
            }}
            onBlur={() => setEnPassword(false)}
            onSubmitEditing={entrar}
          />
          <ErrorTexto texto={error} />
          <Boton titulo="Iniciar sesión" onPress={entrar} cargando={cargando} estilo={{ alignSelf: 'stretch' }} />
          <Boton titulo="¿No tenés cuenta? Registrate" variante="texto" onPress={() => router.replace('/registro')} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: 24, gap: 14, alignItems: 'center', flexGrow: 1, justifyContent: 'center' },
  titulo: { fontSize: 44, color: colores.texto, alignSelf: 'flex-start' },
  ayuda: { color: colores.textoSuave, fontSize: 12, marginTop: -6 },
});
