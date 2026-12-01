import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Zap } from 'lucide-react-native';
import { colores, degradados, espacio, fuentes } from '../theme';
import { useAuth } from '../context/AuthContext';
import { ContadorAnimado, Texto } from './ui';

/**
 * Barra superior en el turquesa oscuro de la marca (degradado sutil, como la portada del manual).
 * Muestra el círculo de perfil (o "volver"), el título y un espacio a la derecha (ej. XP).
 */
export default function Encabezado({
  titulo = 'Re Sí!',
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
    <LinearGradient
      colors={degradados.marca}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.barra, { paddingTop: insets.top + espacio.sm }]}
    >
      {atras ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.circulo}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <ChevronLeft size={26} color={colores.textoInverso} />
        </Pressable>
      ) : (
        <Pressable
          onPress={() => router.push('/perfil')}
          style={[styles.circulo, styles.perfil]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Abrir mi perfil"
        >
          <Texto variante="h3" color={colores.primario}>{inicial}</Texto>
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <Texto variante="h2" color={colores.textoInverso} numberOfLines={1} accessibilityRole="header">
          {titulo}
        </Texto>
        {subtitulo && (
          <Texto variante="mini" color="#B8D9D5" numberOfLines={1}>{subtitulo}</Texto>
        )}
      </View>
      {derecha}
    </LinearGradient>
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

const styles = StyleSheet.create({
  barra: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md,
    paddingHorizontal: espacio.lg, paddingBottom: espacio.md,
    borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  circulo: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  perfil: { backgroundColor: colores.acento, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
  xp: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36,
    backgroundColor: colores.acentoSuave, paddingHorizontal: espacio.md, borderRadius: 999,
  },
});
