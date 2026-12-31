import { View } from 'react-native';
import { CloudOff } from 'lucide-react-native';
import { espacio, useColores } from '../theme';
import { Texto } from './ui';

/** Aviso cuando no se pudo actualizar y lo que se ve es de antes (`desde`: cuándo llegó, o `null`). */
export default function AvisoSinActualizar({ desde }: { desde: number | null }) {
  const colores = useColores();
  if (!desde) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.xs, padding: espacio.xs }}
      accessibilityRole="alert">
      <CloudOff size={14} color={colores.textoSuave} />
      <Texto variante="mini" color={colores.textoSuave}>Sin conexión a internet</Texto>
    </View>
  );
}
