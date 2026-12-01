import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { Cargando } from '../src/components/ui';

export default function Index() {
  const { cargando, usuario } = useAuth();
  if (cargando) return <Cargando />;
  return <Redirect href={usuario ? '/(tabs)' : '/bienvenida'} />;
}
