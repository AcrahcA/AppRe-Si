import { Image, View } from 'react-native';
import { Leaf, Recycle, Globe, Fish, Milk, TreePine, type LucideIcon } from 'lucide-react-native';
import { urlArchivo } from '../api/client';

/** Catálogo interno de imágenes de grupo (se guardan como "catalogo:<clave>"). */
export const CATALOGO: Record<string, { icono: LucideIcon; color: string; tinta: string; nombre: string }> = {
  hoja: { icono: Leaf, color: '#BBF7D0', tinta: '#15803D', nombre: 'Hoja' },
  reciclaje: { icono: Recycle, color: '#A7F3D0', tinta: '#047857', nombre: 'Reciclaje' },
  planeta: { icono: Globe, color: '#BAE6FD', tinta: '#0369A1', nombre: 'Planeta' },
  lobo: { icono: Fish, color: '#F5EBDD', tinta: '#8B5A2B', nombre: 'Lobo marino' },
  botella: { icono: Milk, color: '#FEF3C7', tinta: '#B45309', nombre: 'Botella' },
  arbol: { icono: TreePine, color: '#D9F99D', tinta: '#3F6212', nombre: 'Árbol' },
};

export default function GrupoImagen({ imagen, tamano = 48 }: { imagen: string | null; tamano?: number }) {
  if (imagen && !imagen.startsWith('catalogo:'))
    return (
      <Image
        source={{ uri: urlArchivo(imagen) }}
        style={{ width: tamano, height: tamano, borderRadius: tamano / 2 }}
        accessibilityLabel="Imagen del grupo"
      />
    );
  const c = CATALOGO[imagen?.replace('catalogo:', '') ?? 'hoja'] ?? CATALOGO.hoja;
  const Icono = c.icono;
  return (
    <View
      accessibilityLabel={`Imagen del grupo: ${c.nombre}`}
      style={{ width: tamano, height: tamano, borderRadius: tamano / 2, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icono size={tamano * 0.5} color={c.tinta} strokeWidth={2} />
    </View>
  );
}
