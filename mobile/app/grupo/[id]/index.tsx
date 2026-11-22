import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api/client';
import type { GrupoDetalle, Mensaje } from '../../../src/api/types';
import GrupoImagen from '../../../src/components/GrupoImagen';
import Header from '../../../src/components/Header';
import { useAuth } from '../../../src/context/AuthContext';
import { colores } from '../../../src/theme';

/** Chat interno del grupo (se actualiza cada 4 s; las notificaciones push llegan aunque la app esté cerrada). */
export default function GrupoChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { usuario } = useAuth();
  const [grupo, setGrupo] = useState<GrupoDetalle | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const ultimo = useRef<number | null>(null);
  const lista = useRef<FlatList<Mensaje>>(null);

  const traerNuevos = useCallback(async () => {
    try {
      const q = ultimo.current ? `?despuesDe=${ultimo.current}` : '';
      const nuevos = await api<Mensaje[]>(`/grupos/${id}/mensajes${q}`);
      if (nuevos.length) {
        ultimo.current = nuevos[nuevos.length - 1].id;
        setMensajes((m) => [...m, ...nuevos.filter((n) => !m.some((x) => x.id === n.id))]);
      }
    } catch (e: any) {
      if (e.status === 404) router.back();
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      api<GrupoDetalle>(`/grupos/${id}`).then(setGrupo).catch(() => router.back());
    }, [id]),
  );

  useEffect(() => {
    traerNuevos();
    const t = setInterval(traerNuevos, 4000);
    return () => clearInterval(t);
  }, [traerNuevos]);

  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    setTexto('');
    try {
      await api(`/grupos/${id}/mensajes`, { method: 'POST', body: { texto: t } });
      await traerNuevos();
    } catch {
      setTexto(t);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header titulo={grupo?.nombre ?? 'Grupo'} atras />
      <Pressable style={styles.info} onPress={() => router.push(`/grupo/${id}/ajustes`)}>
        <GrupoImagen imagen={grupo?.imagen ?? null} tamano={40} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1}>{grupo?.descripcion || 'Sin descripción'}</Text>
          <Text style={styles.chico}>{grupo?.miembros.length ?? 0} integrantes · tocá para ver</Text>
        </View>
        <Text>⚙️</Text>
      </Pressable>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={lista}
          data={mensajes}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 12, gap: 6 }}
          onContentSizeChange={() => lista.current?.scrollToEnd({ animated: true })}
          renderItem={({ item }) => {
            const mio = item.autorId === usuario?.id;
            return (
              <View style={[styles.burbuja, mio ? styles.mia : styles.otra]}>
                {!mio && <Text style={styles.autor}>{item.autor}</Text>}
                <Text>{item.texto}</Text>
                <Text style={styles.hora}>{new Date(item.enviadoEn).toLocaleTimeString().slice(0, 5)}</Text>
              </View>
            );
          }}
        />
        <View style={styles.entrada}>
          <TextInput style={styles.input} value={texto} onChangeText={setTexto} placeholder="Escribí un mensaje…" multiline maxLength={1000} />
          <Pressable style={styles.enviar} onPress={enviar}><Text style={{ fontSize: 18 }}>➤</Text></Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  info: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderBottomWidth: 1, borderColor: colores.gris },
  chico: { fontSize: 12, color: colores.textoSuave },
  burbuja: { maxWidth: '80%', padding: 10, borderRadius: 14 },
  mia: { alignSelf: 'flex-end', backgroundColor: colores.verde },
  otra: { alignSelf: 'flex-start', backgroundColor: colores.fondoSuave },
  autor: { fontSize: 12, fontWeight: '700', color: colores.marronOscuro },
  hora: { fontSize: 10, color: colores.textoSuave, alignSelf: 'flex-end' },
  entrada: { flexDirection: 'row', padding: 8, gap: 8, borderTopWidth: 1, borderColor: colores.gris, alignItems: 'flex-end' },
  input: { flex: 1, backgroundColor: colores.fondoSuave, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, maxHeight: 120 },
  enviar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colores.verde, alignItems: 'center', justifyContent: 'center' },
});
