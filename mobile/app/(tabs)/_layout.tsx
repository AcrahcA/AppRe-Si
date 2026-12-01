import { Redirect, Tabs } from 'expo-router';
import TabBar from '../../src/components/TabBar';
import { Cargando } from '../../src/components/ui';
import { useAuth } from '../../src/context/AuthContext';
import { useColores } from '../../src/theme';

export default function TabsLayout() {
  const colores = useColores();
  const { cargando, usuario } = useAuth();
  if (cargando) return <Cargando />;
  if (!usuario) return <Redirect href="/bienvenida" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colores.fondo } } as any}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="avatares" />
      <Tabs.Screen name="escanear" />
      <Tabs.Screen name="historial" />
      <Tabs.Screen name="grupos" />
    </Tabs>
  );
}
