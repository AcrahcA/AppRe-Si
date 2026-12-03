import { Image, View } from 'react-native';
import { Leaf, Recycle, Globe, Fish, Milk, TreePine, type LucideIcon } from 'lucide-react-native';
import { urlArchivo } from '../api/client';

/** Catálogo interno de imágenes de grupo (se guardan como "catalogo:<clave>"). */
export const CATALOGO: Record<string, { icono: LucideIcon; color: string; tinta: string; nombre: string }> = {
  // Tintes de la paleta de marca
  hoja: { icono: Leaf, color: '#E7F5E5', tinta: '#2F7A29', nombre: 'Hoja' },
  reciclaje: { icono: Recycle, color: '#81CB7A', tinta: '#0A2F22', nombre: 'Separación' },
  planeta: { icono: Globe, color: '#DDF0EE', tinta: '#177A72', nombre: 'Planeta' },
  lobo: { icono: Fish, color: '#F5EBDD', tinta: '#6B4423', nombre: 'Lobo marino' },
  botella: { icono: Milk, color: '#1F9188', tinta: '#FFFFFF', nombre: 'Botella' },
  arbol: { icono: TreePine, color: '#0A2F22', tinta: '#81CB7A', nombre: 'Árbol' },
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
