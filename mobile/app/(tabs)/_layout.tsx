import { Redirect, Tabs } from 'expo-router';
import TabBar from '../../src/components/TabBar';
import { useAuth } from '../../src/context/AuthContext';
import { Cargando } from '../../src/components/Ui';

export default function TabsLayout() {
  const { cargando, usuario } = useAuth();
  if (cargando) return <Cargando />;
  if (!usuario) return <Redirect href="/bienvenida" />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="avatares" />
      <Tabs.Screen name="escanear" />
      <Tabs.Screen name="historial" />
      <Tabs.Screen name="grupos" />
    </Tabs>
  );
}
