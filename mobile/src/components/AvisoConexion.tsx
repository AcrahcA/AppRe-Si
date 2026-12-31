import { View } from 'react-native';
import { CloudOff, ServerCrash } from 'lucide-react-native';
import { useSinInternet } from '../hooks/useConexion';
import { espacio, useColores } from '../theme';
import { Texto } from './ui';

/**
 * Dos avisos distintos: sin internet (lo dice el equipo), o internet bien pero el servidor no responde
 * (`servidorCaido`, lo dice el último pedido).
 */
export default function AvisoConexion({ servidorCaido }: { servidorCaido: boolean }) {
  const colores = useColores();
  const sinInternet = useSinInternet();
  if (!sinInternet && !servidorCaido) return null;
  const Icono = sinInternet ? CloudOff : ServerCrash;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.xs, padding: espacio.xs }}
      accessibilityRole="alert">
      <Icono size={14} color={colores.textoSuave} />
      <Texto variante="mini" color={colores.textoSuave}>
        {sinInternet ? 'Sin conexión a internet' : 'El servidor no está disponible'}
      </Texto>
    </View>
  );
}
