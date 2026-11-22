import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { colores } from '../theme';
import { useAuth } from '../context/AuthContext';

/** Barra superior gris "Re Sí!" con el círculo de perfil (como en el diseño). */
export default function Header({ titulo = 'Re Sí!', atras = false }: { titulo?: string; atras?: boolean }) {
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const inicial = usuario?.nombreCompleto?.[0]?.toUpperCase() ?? '';
  return (
    <View style={[styles.barra, { paddingTop: insets.top + 8 }]}>
      {atras ? (
        <Pressable onPress={() => router.back()} style={styles.circulo} accessibilityLabel="Volver">
          <Text style={styles.inicial}>‹</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => router.push('/perfil')} style={styles.circulo} accessibilityLabel="Perfil">
          <Text style={styles.inicial}>{inicial}</Text>
        </Pressable>
      )}
      <Text style={styles.titulo} numberOfLines={1}>{titulo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  barra: { backgroundColor: colores.barra, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8, gap: 12 },
  circulo: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#5F5F5F', alignItems: 'center', justifyContent: 'center' },
  inicial: { color: '#fff', fontWeight: '700', fontSize: 18 },
  titulo: { fontSize: 22, color: colores.texto, flex: 1 },
});
