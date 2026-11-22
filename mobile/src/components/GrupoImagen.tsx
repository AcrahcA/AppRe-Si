import { Image, Text, View } from 'react-native';
import { urlArchivo } from '../api/client';

/** Catálogo interno de imágenes de grupo (se guardan como "catalogo:<clave>"). */
export const CATALOGO: Record<string, { emoji: string; color: string }> = {
  hoja: { emoji: '🍃', color: '#A6E08C' },
  reciclaje: { emoji: '♻️', color: '#9FD8B4' },
  planeta: { emoji: '🌎', color: '#9CC9F0' },
  lobo: { emoji: '🦭', color: '#E8C99B' },
  botella: { emoji: '🧴', color: '#F4D58D' },
  arbol: { emoji: '🌳', color: '#B9E4A0' },
};

export default function GrupoImagen({ imagen, tamano = 48 }: { imagen: string | null; tamano?: number }) {
  if (imagen && !imagen.startsWith('catalogo:'))
    return <Image source={{ uri: urlArchivo(imagen) }} style={{ width: tamano, height: tamano, borderRadius: tamano / 2 }} />;
  const c = CATALOGO[imagen?.replace('catalogo:', '') ?? 'hoja'] ?? CATALOGO.hoja;
  return (
    <View style={{ width: tamano, height: tamano, borderRadius: tamano / 2, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: tamano * 0.5 }}>{c.emoji}</Text>
    </View>
  );
}
