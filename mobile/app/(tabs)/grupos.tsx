import { useCallback, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../src/api/client';
import type { GrupoDetalle, GrupoResumen } from '../../src/api/types';
import GrupoImagen, { CATALOGO } from '../../src/components/GrupoImagen';
import Header from '../../src/components/Header';
import { Boton, Campo, ErrorTexto } from '../../src/components/Ui';
import { colores } from '../../src/theme';

const ROL = { Creador: '👑 Creador', Administrador: '🛡️ Admin', Miembro: 'Integrante' };

/** Grupos libres del estudiante + creación de grupos nuevos. */
export default function Grupos() {
  const [grupos, setGrupos] = useState<GrupoResumen[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [crear, setCrear] = useState(false);
  const [form, setForm] = useState({ nombre: '', descripcion: '', imagen: 'catalogo:hoja' });
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setGrupos(await api<GrupoResumen[]>('/grupos'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  const guardar = async () => {
    setGuardando(true);
    try {
      const g = await api<GrupoDetalle>('/grupos', { method: 'POST', body: form });
      setCrear(false);
      setForm({ nombre: '', descripcion: '', imagen: 'catalogo:hoja' });
      router.push(`/grupo/${g.id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header />
      <View style={styles.cabecera}>
        <Text style={{ fontSize: 22 }}>Mis grupos</Text>
        <Boton titulo="+ Crear" onPress={() => setCrear(true)} estilo={{ minWidth: 0, paddingVertical: 8 }} />
      </View>
      <ErrorTexto texto={error} />
      <FlatList
        data={grupos}
        keyExtractor={(g) => String(g.id)}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        ListEmptyComponent={<Text style={styles.vacio}>No estás en ningún grupo. ¡Creá uno con tus compañeros!</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.fila} onPress={() => router.push(`/grupo/${item.id}`)}>
            <GrupoImagen imagen={item.imagen} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 16 }}>{item.nombre}</Text>
              <Text style={styles.chico} numberOfLines={1}>{item.ultimoMensaje ?? item.descripcion ?? ''}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.chico}>{ROL[item.miRol]}</Text>
              <Text style={styles.chico}>{item.cantidadMiembros} 👤</Text>
            </View>
          </Pressable>
        )}
      />

      <Modal visible={crear} animationType="slide" transparent onRequestClose={() => setCrear(false)}>
        <View style={styles.modalFondo}>
          <View style={styles.modal}>
            <Text style={{ fontSize: 22 }}>Nuevo grupo</Text>
            <Campo etiqueta="Nombre" value={form.nombre} onChangeText={(v) => setForm({ ...form, nombre: v })} />
            <Campo etiqueta="Descripción" value={form.descripcion} onChangeText={(v) => setForm({ ...form, descripcion: v })} />
            <Text style={styles.chico}>Imagen</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Object.keys(CATALOGO).map((k) => (
                <Pressable key={k} onPress={() => setForm({ ...form, imagen: `catalogo:${k}` })}
                  style={{ borderWidth: 3, borderRadius: 30, borderColor: form.imagen === `catalogo:${k}` ? colores.verdeFuerte : 'transparent' }}>
                  <GrupoImagen imagen={`catalogo:${k}`} />
                </Pressable>
              ))}
            </View>
            <Boton titulo="Crear grupo" onPress={guardar} cargando={guardando} deshabilitado={form.nombre.trim().length < 2} />
            <Boton titulo="Cancelar" variante="secundario" onPress={() => setCrear(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  cabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  vacio: { textAlign: 'center', color: colores.textoSuave, marginTop: 40 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colores.fondoSuave, padding: 12, borderRadius: 16 },
  chico: { fontSize: 12, color: colores.textoSuave },
  modalFondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modal: { backgroundColor: '#fff', padding: 20, gap: 12, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
});
