import { View } from 'react-native';
import { CloudOff } from 'lucide-react-native';
import { espacio, useColores } from '../theme';
import { Texto } from './ui';

const dos = (n: number) => String(n).padStart(2, '0');

/** Aviso cuando no se pudo actualizar y lo que se ve es de antes. */
export default function AvisoSinActualizar({ desde }: { desde: number | null }) {
  const colores = useColores();
  if (!desde) return null;
  const f = new Date(desde);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.xs, padding: espacio.xs }}
      accessibilityRole="alert">
      <CloudOff size={14} color={colores.textoSuave} />
      <Texto variante="mini" color={colores.textoSuave}>
        No pudimos actualizar. Datos del {dos(f.getDate())}/{dos(f.getMonth() + 1)} a las {dos(f.getHours())}:{dos(f.getMinutes())}.
      </Texto>
    </View>
  );
}
