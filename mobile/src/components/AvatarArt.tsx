import { View } from 'react-native';
import Modelo3DViewer from './Modelo3DViewer';

const COLORES: Record<string, string> = {
  tomate: '#A6E08C',
  mariposa: '#7FD3CF',
  hornero: '#E8C99B',
};

export const colorAvatar = (clave: string) => COLORES[clave] ?? '#D9D9D9';

export default function AvatarArt({
  clave,
  etapa,
  tamano = 160,
  fondo = true,
  onPressModelo,
}: {
  clave: string;
  etapa: number;
  tamano?: number;
  fondo?: boolean;
  onPressModelo?: () => void;
}) {
  const color = colorAvatar(clave);
  // Sin emojis: 'tomate' usa tomatera_cg; 'mariposa' y 'hornero' (sin modelo propio aún) usan butterfly
  const modeloClave: 'tomate' | 'mariposa' = clave === 'tomate' ? 'tomate' : 'mariposa';
  const tamanoVisible = Math.max(104, tamano);

  return (
    <View
      style={{
        width: tamanoVisible,
        height: tamanoVisible,
        borderRadius: tamanoVisible / 2,
        backgroundColor: fondo ? color + '55' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Modelo3DViewer
        clave={modeloClave}
        etapa={etapa}
        tamano={tamanoVisible}
        onPressModelo={onPressModelo}
      />
    </View>
  );
}