import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { abrir } from '../../src/lib/navegacion';
import { ChevronRight, MessageCircle, Plus, Users, X } from 'lucide-react-native';
import { gruposApi } from '../../src/api/servicios';
import type { GrupoResumen } from '../../src/api/types';
import { rolesDe } from '../../src/constantes/roles';
import Encabezado from '../../src/components/Encabezado';
import GrupoImagen, { CATALOGO } from '../../src/components/GrupoImagen';
import {
  Aparecer, Boton, Campo, EsqueletoPantalla, EstadoVacio, Insignia, MensajeError, Presionable, Texto,
} from '../../src/components/ui';
import AvisoSinActualizar from '../../src/components/AvisoSinActualizar';
import { useCarga } from '../../src/hooks/useCarga';
import { crearEstilos, espacio, radio, useColores } from '../../src/theme';


/** Grupos libres del estudiante + creación de grupos nuevos. */
export default function Grupos() {
  const colores = useColores();
  const styles = useStyles();
  const { datos, error, cargando, refrescando, sinActualizar, recargar } = useCarga('grupos', gruposApi.mios);
  const [crear, setCrear] = useState(false);
  const [form, setForm] = useState({ nombre: '', descripcion: '', imagen: 'catalogo:hoja' });
  const [guardando, setGuardando] = useState(false);
  const [errorCrear, setErrorCrear] = useState<string | null>(null);

  const guardar = async () => {
    setGuardando(true);
    setErrorCrear(null);
    try {
      const g = await gruposApi.crear(form);
      setCrear(false);
      setForm({ nombre: '', descripcion: '', imagen: 'catalogo:hoja' });
      abrir(`/grupo/${g.id}`);
    } catch (e: any) {
      setErrorCrear(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const renderItem = ({ item, index }: { item: GrupoResumen; index: number }) => {
    const rol = rolesDe(colores)[item.miRol];
    return (
      <Aparecer indice={index}>
        <Presionable style={styles.fila} onPress={() => abrir(`/grupo/${item.id}`)}
          accessibilityRole="button" accessibilityLabel={`Abrir grupo ${item.nombre}`}>
          <GrupoImagen imagen={item.imagen} tamano={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Texto variante="cuerpoFuerte" numberOfLines={1}>{item.nombre}</Texto>
            <View style={styles.ultimo}>
              <MessageCircle size={14} color={colores.textoSuave} />
              <Texto variante="chico" color={colores.textoSuave} numberOfLines={1} style={{ flex: 1 }}>
                {item.ultimoMensaje ?? (item.descripcion || 'Sin mensajes todavía')}
              </Texto>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: espacio.xs }}>
            <Insignia texto={rol.texto} icono={rol.icono} color={rol.color} fondo={rol.fondo} />
            <View style={styles.ultimo}>
              <Users size={14} color={colores.textoSuave} />
              <Texto variante="mini" color={colores.textoSuave}>{item.cantidadMiembros}</Texto>
            </View>
          </View>
          <ChevronRight size={18} color={colores.textoSuave} />
        </Presionable>
      </Aparecer>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Mis grupos" subtitulo="Escaneá residuos en equipo con tus compañeros"
        derecha={<Boton titulo="Crear" icono={Plus} variante="acento" tamano="chico" onPress={() => setCrear(true)} />} />
      <AvisoSinActualizar desde={sinActualizar} />
      {cargando && !datos ? (
        <EsqueletoPantalla tarjetas={4} />
      ) : (
        <FlatList
          data={datos ?? []}
          keyExtractor={(g) => String(g.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.lista}
          refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.primario]} />}
          ListHeaderComponent={<MensajeError texto={error} onReintentar={recargar} />}
          ListEmptyComponent={
            <EstadoVacio icono={Users} titulo="No estás en ningún grupo" texto="Creá uno y sumá a tus compañeros por su usuario."
              accion="Crear grupo" onAccion={() => setCrear(true)} />
          }
        />
      )}

      <Modal visible={crear} animationType="slide" transparent onRequestClose={() => setCrear(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalFondo}>
          <View style={styles.modal}>
            <View style={styles.modalCabecera}>
              <Texto variante="h2">Nuevo grupo</Texto>
              <Pressable onPress={() => setCrear(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
                <X size={24} color={colores.textoSuave} />
              </Pressable>
            </View>
            <Campo etiqueta="Nombre" value={form.nombre} onChangeText={(v) => setForm({ ...form, nombre: v })} />
            <Campo etiqueta="Descripción" value={form.descripcion} onChangeText={(v) => setForm({ ...form, descripcion: v })} />
            <Texto variante="chico" color={colores.textoSuave}>Imagen del grupo</Texto>
            <View style={styles.catalogo}>
              {Object.entries(CATALOGO).map(([k, c]) => {
                const activo = form.imagen === `catalogo:${k}`;
                return (
                  <Presionable key={k} onPress={() => setForm({ ...form, imagen: `catalogo:${k}` })}
                    accessibilityRole="radio" accessibilityState={{ selected: activo }} accessibilityLabel={c.nombre}
                    style={[styles.opcionImagen, activo && { borderColor: colores.primario }]}>
                    <GrupoImagen imagen={`catalogo:${k}`} tamano={48} />
                  </Presionable>
                );
              })}
            </View>
            <MensajeError texto={errorCrear} />
            <Boton titulo="Crear grupo" icono={Plus} onPress={guardar} cargando={guardando}
              deshabilitado={form.nombre.trim().length < 2} anchoCompleto />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  lista: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl, flexGrow: 1 },
  fila: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.md, minHeight: 76,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
  },
  ultimo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalFondo: { flex: 1, backgroundColor: colores.velo, justifyContent: 'flex-end' },
  modal: {
    backgroundColor: colores.superficie, padding: espacio.xl, gap: espacio.md,
    borderTopLeftRadius: radio.xl, borderTopRightRadius: radio.xl,
  },
  modalCabecera: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catalogo: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio.sm },
  opcionImagen: { borderWidth: 3, borderColor: 'transparent', borderRadius: 30, padding: 2 },
}));
