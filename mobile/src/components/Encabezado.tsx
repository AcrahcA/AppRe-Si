import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Zap } from 'lucide-react-native';
import { crearEstilos, degradados, espacio, fuentes, sombras, useColores } from '../theme';
import { useAuth } from '../context/AuthContext';
import { ContadorAnimado, Texto } from './ui';

/**
 * Parte superior de las pantallas, SIN barra de color: sólo los botones flotando sobre el fondo
 * (perfil o "volver" a la izquierda y, a la derecha, la píldora de XP u otra acción).
 * Si se pasa `titulo`, se muestra como texto grande debajo de los botones.
 * Con `conBarra` se usa la barra turquesa de marca con el título adentro (pestaña Avatares).
 */
export default function Encabezado({
  titulo,
  subtitulo,
  atras = false,
  derecha,
  conBarra = false,
}: {
  titulo?: string;
  subtitulo?: string;
  atras?: boolean;
  derecha?: ReactNode;
  conBarra?: boolean;
}) {
  const colores = useColores();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const inicial = usuario?.nombreCompleto?.[0]?.toUpperCase() ?? '';

  if (conBarra)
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
            style={[styles.circulo, styles.circuloBarra]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <ChevronLeft size={26} color={colores.marcaTexto} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => router.push('/perfil')}
            style={[styles.circulo, styles.perfilBarra]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Abrir mi perfil"
          >
            <Texto variante="h3" color={colores.textoSobreAcento}>{inicial}</Texto>
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <Texto variante="h2" color={colores.marcaTexto} numberOfLines={1} accessibilityRole="header">{titulo}</Texto>
          {subtitulo && <Texto variante="mini" color={colores.marcaTextoSuave} numberOfLines={1}>{subtitulo}</Texto>}
        </View>
        {derecha}
      </LinearGradient>
    );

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
            <Texto variante="h3" color={colores.marcaAcento}>{inicial}</Texto>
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
  const colores = useColores();
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} style={styles.xp} accessibilityRole="button" accessibilityLabel={`Banco de XP: ${xp}`}>
      <Zap size={16} color={colores.textoSobreAcento} fill={colores.textoSobreAcento} />
      {typeof xp === 'number' ? (
        <ContadorAnimado valor={xp} sufijo=" XP" variante="chico" color={colores.textoSobreAcento} style={{ fontFamily: fuentes.cuerpoExtra }} />
      ) : (
        <Texto variante="chico" color={colores.textoSobreAcento} style={{ fontFamily: fuentes.cuerpoExtra }}>{xp} XP</Texto>
      )}
    </Pressable>
  );
}

/** Botón redondo para acciones del encabezado (ej. ajustes del grupo). */
export function BotonEncabezado({ children, onPress, etiqueta }: { children: ReactNode; onPress: () => void; etiqueta: string }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} style={[styles.circulo, styles.volver]} hitSlop={8} accessibilityRole="button" accessibilityLabel={etiqueta}>
      {children}
    </Pressable>
  );
}

const useStyles = crearEstilos((colores) => ({
  barra: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md,
    paddingHorizontal: espacio.lg, paddingBottom: espacio.md,
    borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  circuloBarra: { backgroundColor: 'rgba(255,255,255,0.18)' },
  perfilBarra: { backgroundColor: colores.marcaAcento, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)' },
  contenedor: { paddingHorizontal: espacio.lg, paddingBottom: espacio.sm, backgroundColor: colores.fondo },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  circulo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  perfil: { backgroundColor: colores.marcaFondo, ...sombras.suave },
  volver: { backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, ...sombras.suave },
  titulos: { marginTop: espacio.md, gap: 2 },
  xp: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40,
    backgroundColor: colores.acento, paddingHorizontal: espacio.md, borderRadius: 999, ...sombras.suave,
  },
}));
