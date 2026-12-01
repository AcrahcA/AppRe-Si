import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Zap } from 'lucide-react-native';
import { colores, espacio, fuentes, sombras } from '../theme';
import { useAuth } from '../context/AuthContext';
import { ContadorAnimado, Texto } from './ui';

/**
 * Parte superior de las pantallas, SIN barra de color: sólo los botones flotando sobre el fondo
 * (perfil o "volver" a la izquierda y, a la derecha, la píldora de XP u otra acción).
 * Si se pasa `titulo`, se muestra como texto grande debajo de los botones.
 */
export default function Encabezado({
  titulo,
  subtitulo,
  atras = false,
  derecha,
}: {
  titulo?: string;
  subtitulo?: string;
  atras?: boolean;
  derecha?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const inicial = usuario?.nombreCompleto?.[0]?.toUpperCase() ?? '';

  return (
    <View style={[styles.contenedor, { paddingTop: insets.top + espacio.sm }]}>
      <View style={styles.fila}>
        {atras ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={[styles.circulo, styles.volver]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <ChevronLeft size={26} color={colores.primario} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => router.push('/perfil')}
            style={[styles.circulo, styles.perfil]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Abrir mi perfil"
          >
            <Texto variante="h3" color={colores.acento}>{inicial}</Texto>
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        {derecha}
      </View>
      {titulo && (
        <View style={styles.titulos}>
          <Texto variante="h1" numberOfLines={1} accessibilityRole="header">{titulo}</Texto>
          {subtitulo && (
            <Texto variante="chico" color={colores.textoSuave} numberOfLines={1}>{subtitulo}</Texto>
          )}
        </View>
      )}
    </View>
  );
}

/** Píldora con el banco de XP, para la derecha del encabezado. */
export function PildoraXp({ xp, onPress }: { xp: number | string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.xp} accessibilityRole="button" accessibilityLabel={`Banco de XP: ${xp}`}>
      <Zap size={16} color={colores.primario} fill={colores.primario} />
      {typeof xp === 'number' ? (
        <ContadorAnimado valor={xp} sufijo=" XP" variante="chico" color={colores.primario} style={{ fontFamily: fuentes.cuerpoExtra }} />
      ) : (
        <Texto variante="chico" color={colores.primario} style={{ fontFamily: fuentes.cuerpoExtra }}>{xp} XP</Texto>
      )}
    </Pressable>
  );
}

/** Botón redondo para acciones del encabezado (ej. ajustes del grupo). */
export function BotonEncabezado({ children, onPress, etiqueta }: { children: ReactNode; onPress: () => void; etiqueta: string }) {
  return (
    <Pressable onPress={onPress} style={[styles.circulo, styles.volver]} hitSlop={8} accessibilityRole="button" accessibilityLabel={etiqueta}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contenedor: { paddingHorizontal: espacio.lg, paddingBottom: espacio.sm, backgroundColor: colores.fondo },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  circulo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  perfil: { backgroundColor: colores.primario, ...sombras.suave },
  volver: { backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, ...sombras.suave },
  titulos: { marginTop: espacio.md, gap: 2 },
  xp: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40,
    backgroundColor: colores.acento, paddingHorizontal: espacio.md, borderRadius: 999, ...sombras.suave,
  },
});
