import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { api, subirArchivo } from '../../../src/api/client';
import type { GrupoDetalle, Miembro } from '../../../src/api/types';
import GrupoImagen, { CATALOGO } from '../../../src/components/GrupoImagen';
import Header from '../../../src/components/Header';
import { Boton, Campo, ErrorTexto } from '../../../src/components/Ui';
import { useAuth } from '../../../src/context/AuthContext';
import { colores } from '../../../src/theme';

const ROL = { Creador: '👑 Creador', Administrador: '🛡️ Admin', Miembro: 'Integrante' };

/**
 * Ajustes del grupo con jerarquía:
 * - Creador: irrevocable, no se puede expulsar ni degradar.
 * - Administradores: agregan/expulsan, nombran/revocan admins, editan y habilitan permisos.
 * - Integrantes: sólo editan nombre/foto si un admin lo habilitó. Nunca agregan ni cambian roles.
 */
export default function AjustesGrupo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { usuario } = useAuth();
  const [g, setG] = useState<GrupoDetalle | null>(null);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await api<GrupoDetalle>(`/grupos/${id}`);
      setG(d);
      setNombre(d.nombre);
      setDescripcion(d.descripcion);
    } catch {
      router.back();
    }
  }, [id]);

  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  if (!g) return <Header titulo="Grupo" atras />;

  const soyAdmin = g.miRol !== 'Miembro';
  const puedeEditar = soyAdmin || g.miembrosPuedenEditar;

  const ejecutar = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await cargar();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const subirFoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
    if (r.canceled) return;
    ejecutar(() => subirArchivo(`/grupos/${id}/imagen`, 'imagen', r.assets[0].uri));
  };

  const opcionesMiembro = (m: Miembro) => {
    if (!soyAdmin || m.rol === 'Creador' || m.estudianteId === usuario?.id) return;
    Alert.alert(m.nombreCompleto, `@${m.username}`, [
      m.rol === 'Miembro'
        ? { text: 'Nombrar administrador', onPress: () => ejecutar(() => api(`/grupos/${id}/miembros/${m.estudianteId}/rol`, { method: 'PUT', body: { rol: 'Administrador' } })) }
        : { text: 'Quitar administrador', onPress: () => ejecutar(() => api(`/grupos/${id}/miembros/${m.estudianteId}/rol`, { method: 'PUT', body: { rol: 'Miembro' } })) },
      { text: 'Expulsar del grupo', style: 'destructive', onPress: () => ejecutar(() => api(`/grupos/${id}/miembros/${m.estudianteId}`, { method: 'DELETE' })) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const salir = () =>
    Alert.alert('Salir del grupo', '¿Seguro que querés salir?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Salir',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/grupos/${id}/miembros/${usuario?.id}`, { method: 'DELETE' });
            router.replace('/(tabs)/grupos');
          } catch (e: any) {
            setError(e.message);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header titulo="Ajustes del grupo" atras />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <GrupoImagen imagen={g.imagen} tamano={90} />
          <Text style={styles.chico}>Tu rol: {ROL[g.miRol]}</Text>
        </View>

        {puedeEditar ? (
          <>
            <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} />
            <Campo etiqueta="Descripción" value={descripcion} onChangeText={setDescripcion} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Object.keys(CATALOGO).map((k) => (
                <Pressable key={k} onPress={() => ejecutar(() => api(`/grupos/${id}`, { method: 'PUT', body: { imagen: `catalogo:${k}` } }))}>
                  <GrupoImagen imagen={`catalogo:${k}`} tamano={40} />
                </Pressable>
              ))}
            </View>
            <Boton titulo="Subir foto desde el celular" variante="secundario" onPress={subirFoto} />
            <Boton titulo="Guardar cambios" onPress={() => ejecutar(() => api(`/grupos/${id}`, { method: 'PUT', body: { nombre, descripcion } }))} />
          </>
        ) : (
          <>
            <Text style={{ fontSize: 22, textAlign: 'center' }}>{g.nombre}</Text>
            <Text style={{ textAlign: 'center' }}>{g.descripcion}</Text>
          </>
        )}

        {soyAdmin && (
          <View style={styles.fila}>
            <Text style={{ flex: 1 }}>Integrantes pueden editar nombre y foto</Text>
            <Switch
              value={g.miembrosPuedenEditar}
              onValueChange={(v) => ejecutar(() => api(`/grupos/${id}/permisos`, { method: 'PUT', body: { miembrosPuedenEditar: v } }))}
            />
          </View>
        )}

        {soyAdmin && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Campo etiqueta="Agregar integrante (usuario)" value={nuevo} onChangeText={setNuevo} autoCapitalize="none" />
            </View>
            <Boton
              titulo="+"
              estilo={{ minWidth: 0, width: 52 }}
              onPress={() => ejecutar(async () => { await api(`/grupos/${id}/miembros`, { method: 'POST', body: { username: nuevo } }); setNuevo(''); })}
            />
          </View>
        )}

        <ErrorTexto texto={error} />

        <Text style={{ fontSize: 18, marginTop: 8 }}>Integrantes ({g.miembros.length})</Text>
        {g.miembros.map((m) => (
          <Pressable key={m.estudianteId} style={styles.fila} onPress={() => opcionesMiembro(m)}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600' }}>{m.nombreCompleto}{m.estudianteId === usuario?.id ? ' (vos)' : ''}</Text>
              <Text style={styles.chico}>@{m.username}</Text>
            </View>
            <Text style={styles.chico}>{ROL[m.rol]}</Text>
          </Pressable>
        ))}
        {soyAdmin && <Text style={styles.chico}>Tocá un integrante para cambiar su rol o expulsarlo.</Text>}

        {g.miRol !== 'Creador' && <Boton titulo="Salir del grupo" variante="peligro" onPress={salir} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  chico: { fontSize: 12, color: colores.textoSuave },
  fila: { flexDirection: 'row', alignItems: 'center', backgroundColor: colores.fondoSuave, padding: 12, borderRadius: 14, gap: 10 },
});
