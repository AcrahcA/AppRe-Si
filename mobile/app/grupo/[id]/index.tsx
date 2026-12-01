import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, MessageCircle, Send, Settings } from 'lucide-react-native';
import { gruposApi } from '../../../src/api/servicios';
import type { GrupoDetalle, Mensaje } from '../../../src/api/types';
import Encabezado from '../../../src/components/Encabezado';
import GrupoImagen from '../../../src/components/GrupoImagen';
import { EstadoVacio, Presionable, Texto } from '../../../src/components/ui';
import { useAuth } from '../../../src/context/AuthContext';
import { colores, espacio, fuentes, radio, TOQUE_MINIMO } from '../../../src/theme';

// Colores de autor derivados de la paleta de marca (todos con contraste AA sobre blanco)
const COLORES_AUTOR = ['#177A72', '#2F7A29', '#0A2F22', '#6B4423', '#1E5F8C', '#7A3E62'];
const colorAutor = (id: number) => COLORES_AUTOR[id % COLORES_AUTOR.length];

/** Chat interno del grupo (se actualiza cada 4 s; las notificaciones push llegan aunque la app esté cerrada). */
export default function GrupoChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { usuario } = useAuth();
  const insets = useSafeAreaInsets();
  const [grupo, setGrupo] = useState<GrupoDetalle | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const ultimo = useRef<number | null>(null);
  const lista = useRef<FlatList<Mensaje>>(null);

  const traerNuevos = useCallback(async () => {
    try {
      const nuevos = await gruposApi.mensajes(id, ultimo.current);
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
      gruposApi.detalle(id).then(setGrupo).catch(() => router.back());
    }, [id]),
  );

  useEffect(() => {
    traerNuevos();
    const t = setInterval(traerNuevos, 4000);
    return () => clearInterval(t);
  }, [traerNuevos]);

  const enviar = async () => {
    const t = texto.trim();
    if (!t || enviando) return;
    setTexto('');
    setEnviando(true);
    try {
      await gruposApi.enviar(id, t);
      await traerNuevos();
    } catch {
      setTexto(t);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo={grupo?.nombre ?? 'Grupo'} subtitulo={grupo ? `${grupo.miembros.length} integrantes` : undefined} atras
        derecha={
          <Presionable onPress={() => router.push(`/grupo/${id}/ajustes`)} style={styles.ajustes}
            accessibilityRole="button" accessibilityLabel="Ajustes del grupo">
            <Settings size={22} color={colores.textoInverso} />
          </Presionable>
        } />
      <Presionable style={styles.info} onPress={() => router.push(`/grupo/${id}/ajustes`)} accessibilityRole="button"
        accessibilityLabel="Ver integrantes y ajustes">
        <GrupoImagen imagen={grupo?.imagen ?? null} tamano={40} />
        <Texto variante="chico" color={colores.textoSuave} numberOfLines={1} style={{ flex: 1 }}>
          {grupo?.descripcion || 'Sin descripción'}
        </Texto>
        <ChevronRight size={18} color={colores.textoSuave} />
      </Presionable>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
        <FlatList
          ref={lista}
          data={mensajes}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={styles.lista}
          onContentSizeChange={() => lista.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={<EstadoVacio icono={MessageCircle} titulo="¡Arranquen la charla!" texto="Mandá el primer mensaje al grupo." />}
          renderItem={({ item }) => {
            const mio = item.autorId === usuario?.id;
            return (
              <View style={[styles.burbuja, mio ? styles.mia : styles.otra]}>
                {!mio && <Texto variante="mini" color={colorAutor(item.autorId)}>{item.autor}</Texto>}
                <Texto variante="cuerpo" color={mio ? colores.textoInverso : colores.texto}>{item.texto}</Texto>
                <Texto variante="mini" color={mio ? '#B8D9D5' : colores.textoSuave} style={{ alignSelf: 'flex-end' }}>
                  {new Date(item.enviadoEn).toLocaleTimeString().slice(0, 5)}
                </Texto>
              </View>
            );
          }}
        />
        <View style={[styles.entrada, { paddingBottom: Math.max(insets.bottom, espacio.sm) }]}>
          <TextInput
            style={styles.input}
            value={texto}
            onChangeText={setTexto}
            placeholder="Escribí un mensaje…"
            placeholderTextColor="#7E918C"
            multiline
            maxLength={1000}
            accessibilityLabel="Mensaje"
          />
          <Presionable onPress={enviar} disabled={!texto.trim() || enviando} style={styles.enviar}
            accessibilityRole="button" accessibilityLabel="Enviar mensaje">
            <Send size={20} color={colores.textoInverso} />
          </Presionable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  ajustes: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  info: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, paddingHorizontal: espacio.lg, paddingVertical: espacio.sm,
    backgroundColor: colores.superficie, borderBottomWidth: 1, borderColor: colores.borde,
  },
  lista: { padding: espacio.lg, gap: espacio.sm, flexGrow: 1 },
  burbuja: { maxWidth: '82%', paddingHorizontal: espacio.md, paddingVertical: espacio.sm, borderRadius: radio.lg, gap: 2 },
  mia: { alignSelf: 'flex-end', backgroundColor: colores.primario, borderBottomRightRadius: 6 },
  otra: { alignSelf: 'flex-start', backgroundColor: colores.superficie, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: colores.borde },
  entrada: {
    flexDirection: 'row', paddingHorizontal: espacio.md, paddingTop: espacio.sm, gap: espacio.sm, alignItems: 'flex-end',
    backgroundColor: colores.superficie, borderTopWidth: 1, borderColor: colores.borde,
  },
  input: {
    flex: 1, minHeight: TOQUE_MINIMO, maxHeight: 120, backgroundColor: colores.superficieAlt, borderRadius: radio.lg,
    paddingHorizontal: espacio.lg, paddingVertical: espacio.md, fontFamily: fuentes.cuerpo, fontSize: 16, color: colores.texto,
    borderWidth: 1, borderColor: colores.borde,
  },
  enviar: {
    width: TOQUE_MINIMO, height: TOQUE_MINIMO, borderRadius: TOQUE_MINIMO / 2, backgroundColor: colores.primario,
    alignItems: 'center', justifyContent: 'center',
  },
});
