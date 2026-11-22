import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, urlArchivo } from '../../src/api/client';
import type { Entrega, EstadoEntrega } from '../../src/api/types';
import Header from '../../src/components/Header';
import { ErrorTexto } from '../../src/components/Ui';
import { colores } from '../../src/theme';

const ESTADO: Record<EstadoEntrega, { texto: string; color: string }> = {
  EnAnalisis: { texto: 'En análisis', color: '#E0E0E0' },
  Pendiente: { texto: 'Puntos pendientes', color: '#FBEDC4' },
  Canjeado: { texto: 'Canjeado', color: '#D8F0CB' },
  Rechazado: { texto: 'Rechazado', color: '#F6D4CF' },
};

/** Historial cronológico de entregas (regla 9). Las pendientes se pueden validar desde acá. */
export default function Historial() {
  const [items, setItems] = useState<Entrega[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setItems(await api<Entrega[]>('/entregas'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header />
      <Text style={styles.titulo}>Mis entregas</Text>
      <ErrorTexto texto={error} />
      <FlatList
        data={items}
        keyExtractor={(e) => String(e.id)}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={cargar} />}
        ListEmptyComponent={!cargando ? <Text style={styles.vacio}>Todavía no reciclaste nada. ¡Esperá el recreo y tocá el botón central! ♻️</Text> : undefined}
        renderItem={({ item }) => {
          const est = ESTADO[item.estado];
          return (
            <Pressable
              disabled={item.estado !== 'Pendiente'}
              onPress={() => router.push(`/canje/${item.id}`)}
              style={styles.fila}
            >
              {item.fotoUrl ? <Image source={{ uri: urlArchivo(item.fotoUrl) }} style={styles.foto} /> : <View style={[styles.foto, { backgroundColor: colores.gris }]} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: '700' }}>{item.materialDetectado ?? 'Residuo'}</Text>
                <Text style={styles.chico}>{new Date(item.fechaHora).toLocaleString()}</Text>
                {item.tacho && <Text style={styles.chico}>Tacho: {item.tacho} ({item.metodoValidacion})</Text>}
                {item.motivoRechazo && <Text style={[styles.chico, { color: colores.rojo }]}>{item.motivoRechazo}</Text>}
                {item.estado === 'Pendiente' && <Text style={[styles.chico, { color: colores.marronOscuro }]}>Tocá para validar en el tacho →</Text>}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <View style={[styles.badge, { backgroundColor: est.color }]}><Text style={{ fontSize: 11 }}>{est.texto}</Text></View>
                {item.xpOtorgada > 0 && <Text style={{ fontWeight: '800', color: colores.verdeFuerte }}>+{item.xpOtorgada} XP</Text>}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { fontSize: 22, paddingHorizontal: 16, paddingTop: 12 },
  vacio: { textAlign: 'center', color: colores.textoSuave, marginTop: 40 },
  fila: { flexDirection: 'row', gap: 12, backgroundColor: colores.fondoSuave, borderRadius: 16, padding: 10, alignItems: 'center' },
  foto: { width: 56, height: 56, borderRadius: 12 },
  chico: { fontSize: 12, color: colores.textoSuave },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});
