import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// Tipografías del manual de marca: Buenard (principal) y Arial (secundaria, vía Arimo)
import { useFonts, Buenard_400Regular, Buenard_600SemiBold, Buenard_700Bold } from '@expo-google-fonts/buenard';
import { Arimo_400Regular, Arimo_500Medium, Arimo_600SemiBold, Arimo_700Bold } from '@expo-google-fonts/arimo';
import { AuthProvider } from '../src/context/AuthContext';
import { PreferenciasProvider } from '../src/context/PreferenciasContext';
import { TemaProvider, useTema } from '../src/theme';
import { prepararLectorQr } from '../src/lib/lectorQr';

prepararLectorQr();

/** Navegación principal: toma los colores del tema activo (claro u oscuro). */
function Navegacion() {
  const { colores, oscuro } = useTema();
  const [fuentesListas, errorFuentes] = useFonts({
    Buenard_400Regular, Buenard_600SemiBold, Buenard_700Bold,
    Arimo_400Regular, Arimo_500Medium, Arimo_600SemiBold, Arimo_700Bold,
  });

  // Mientras cargan las tipografías se muestra el color de fondo (evita el "salto" de fuentes)
  if (!fuentesListas && !errorFuentes) return <View style={{ flex: 1, backgroundColor: colores.fondo }} />;

  return (
    <>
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
