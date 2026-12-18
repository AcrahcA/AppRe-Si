import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferenciasProvider } from '../src/context/PreferenciasContext';
import { SincronizarTema, TemaProvider, useTema } from '../src/theme';
import { prepararLectorQr } from '../src/lib/lectorQr';

prepararLectorQr();

/** Navegación principal: toma los colores del tema activo (claro u oscuro). */
function Navegacion() {
  const { colores, oscuro, listo: temaListo } = useTema();
  const [fuentesListas, errorFuentes] = useFonts({
    Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold,
  });

  // Mientras cargan las tipografías se muestra el color de fondo (evita el "salto" de fuentes)
  if (!temaListo || (!fuentesListas && !errorFuentes)) return <View style={{ flex: 1, backgroundColor: colores.fondo }} />;

  return (
    <>
      <SincronizarTema />
      <StatusBar style={oscuro ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colores.fondo },
        }}
      >
        <Stack.Screen name="bienvenida" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <TemaProvider>
        <AuthProvider>
          <PreferenciasProvider>
            <Navegacion />
          </PreferenciasProvider>
        </AuthProvider>
      </TemaProvider>
    </SafeAreaProvider>
  );
}
