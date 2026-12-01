import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, LogOut, Save, Shield, UserPlus, Users } from 'lucide-react-native';
import { gruposApi } from '../../../src/api/servicios';
import type { GrupoDetalle, Miembro } from '../../../src/api/types';
import Encabezado from '../../../src/components/Encabezado';
import GrupoImagen, { CATALOGO } from '../../../src/components/GrupoImagen';
import {
  Aparecer, Boton, Campo, Cargando, Insignia, MensajeError, Presionable, Tarjeta, Texto, TituloSeccion,
} from '../../../src/components/ui';
import { rolesDe } from '../../../src/constantes/roles';
import { useAuth } from '../../../src/context/AuthContext';
import { crearEstilos, espacio, radio, useColores } from '../../../src/theme';

/**
 * Ajustes del grupo con jerarquía:
 * - Creador: irrevocable, no se puede expulsar ni degradar.
 * - Administradores: agregan/expulsan, nombran/revocan admins, editan y habilitan permisos.
 * - Integrantes: sólo editan nombre/foto si un admin lo habilitó. Nunca agregan ni cambian roles.
 */
export default function AjustesGrupo() {
  const colores = useColores();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { usuario } = useAuth();
  const [g, setG] = useState<GrupoDetalle | null>(null);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const d = await gruposApi.detalle(id);
      setG(d);
      setNombre(d.nombre);
      setDescripcion(d.descripcion);
    } catch {
      router.back();
    }
  }, [id]);

  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  if (!g)
    return (
      <View style={{ flex: 1 }}>
        <Encabezado titulo="Ajustes del grupo" atras />
        <Cargando />
      </View>
    );

  const soyAdmin = g.miRol !== 'Miembro';
  const puedeEditar = soyAdmin || g.miembrosPuedenEditar;

  const ejecutar = async (fn: () => Promise<unknown>) => {
    setError(null);
    setGuardando(true);
    try {
      await fn();
      await cargar();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const subirFoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
    if (r.canceled) return;
    ejecutar(() => gruposApi.subirImagen(id, r.assets[0].uri));
  };

  const opcionesMiembro = (m: Miembro) => {
    if (!soyAdmin || m.rol === 'Creador' || m.estudianteId === usuario?.id) return;
    Alert.alert(m.nombreCompleto, `@${m.username}`, [
      m.rol === 'Miembro'
        ? { text: 'Nombrar administrador', onPress: () => ejecutar(() => gruposApi.cambiarRol(id, m.estudianteId, 'Administrador')) }
        : { text: 'Quitar administrador', onPress: () => ejecutar(() => gruposApi.cambiarRol(id, m.estudianteId, 'Miembro')) },
      { text: 'Expulsar del grupo', style: 'destructive', onPress: () => ejecutar(() => gruposApi.quitar(id, m.estudianteId)) },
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
            await gruposApi.quitar(id, usuario!.id);
            router.replace('/(tabs)/grupos');
          } catch (e: any) {
            setError(e.message);
          }
        },
      },
    ]);

  const rolPropio = rolesDe(colores)[g.miRol];

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Ajustes del grupo" subtitulo={g.nombre} atras />
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <Aparecer estilo={{ alignItems: 'center', gap: espacio.sm }}>
          <GrupoImagen imagen={g.imagen} tamano={96} />
          <Insignia texto={`Tu rol: ${rolPropio.texto}`} icono={rolPropio.icono} color={rolPropio.color} fondo={rolPropio.fondo} />
        </Aparecer>

        <Tarjeta estilo={{ gap: espacio.md }}>
          {puedeEditar ? (
            <>
              <Campo etiqueta="Nombre" value={nombre} onChangeText={setNombre} />
              <Campo etiqueta="Descripción" value={descripcion} onChangeText={setDescripcion} />
              <Texto variante="chico" color={colores.textoSuave}>Imagen</Texto>
              <View style={styles.catalogo}>
                {Object.entries(CATALOGO).map(([k, c]) => (
                  <Presionable key={k} accessibilityRole="button" accessibilityLabel={`Usar imagen ${c.nombre}`}
                    onPress={() => ejecutar(() => gruposApi.editar(id, { imagen: `catalogo:${k}` }))}
                    style={[styles.opcionImagen, g.imagen === `catalogo:${k}` && { borderColor: colores.primario }]}>
                    <GrupoImagen imagen={`catalogo:${k}`} tamano={44} />
                  </Presionable>
                ))}
              </View>
              <Boton titulo="Subir foto del celular" icono={ImagePlus} variante="contorno" onPress={subirFoto} anchoCompleto />
              <Boton titulo="Guardar cambios" icono={Save} cargando={guardando} anchoCompleto
                onPress={() => ejecutar(() => gruposApi.editar(id, { nombre, descripcion }))} />
            </>
          ) : (
            <>
              <Texto variante="h2" centrado>{g.nombre}</Texto>
              <Texto variante="cuerpo" color={colores.textoSuave} centrado>{g.descripcion || 'Sin descripción'}</Texto>
            </>
          )}
        </Tarjeta>

        {soyAdmin && (
          <Tarjeta estilo={{ gap: espacio.md }}>
            <TituloSeccion titulo="Administración" icono={Shield} color={colores.secundario} />
            <View style={styles.permiso}>
              <Texto variante="chico" style={{ flex: 1 }}>Los integrantes pueden editar nombre y foto</Texto>
              <Switch
                value={g.miembrosPuedenEditar}
                onValueChange={(v) => ejecutar(() => gruposApi.permisos(id, v))}
                trackColor={{ true: colores.primarioClaro, false: colores.bordeFuerte }}
                thumbColor={colores.superficie}
                accessibilityLabel="Permitir que los integrantes editen el grupo"
              />
            </View>
            <View style={styles.agregar}>
              <View style={{ flex: 1 }}>
                <Campo etiqueta="Agregar integrante (usuario)" icono={UserPlus} value={nuevo} onChangeText={setNuevo}
                  autoCapitalize="none" autoCorrect={false} />
              </View>
              <Boton titulo="Sumar" tamano="chico" estilo={{ minHeight: 48 }} deshabilitado={!nuevo.trim()}
                onPress={() => ejecutar(async () => { await gruposApi.agregar(id, nuevo.trim()); setNuevo(''); })} />
            </View>
          </Tarjeta>
        )}

        <MensajeError texto={error} />

        <TituloSeccion titulo={`Integrantes (${g.miembros.length})`} icono={Users} />
        {g.miembros.map((m, i) => {
          const rol = rolesDe(colores)[m.rol];
          const gestionable = soyAdmin && m.rol !== 'Creador' && m.estudianteId !== usuario?.id;
          return (
            <Aparecer key={m.estudianteId} indice={i}>
              <Presionable style={styles.miembro} atenuar={false} disabled={!gestionable} vibrar={gestionable} onPress={() => opcionesMiembro(m)}
                accessibilityRole={gestionable ? 'button' : undefined} accessibilityLabel={`${m.nombreCompleto}, ${rol.texto}`}>
                <View style={styles.inicial}>
                  <Texto variante="h3" color={colores.primarioOscuro}>{m.nombreCompleto[0]?.toUpperCase()}</Texto>
                </View>
                <View style={{ flex: 1 }}>
                  <Texto variante="cuerpoFuerte">{m.nombreCompleto}{m.estudianteId === usuario?.id ? ' (vos)' : ''}</Texto>
                  <Texto variante="mini" color={colores.textoSuave}>@{m.username}</Texto>
                </View>
                <Insignia texto={rol.texto} icono={rol.icono} color={rol.color} fondo={rol.fondo} />
              </Presionable>
            </Aparecer>
          );
        })}
        {soyAdmin && (
          <Texto variante="mini" color={colores.textoSuave} centrado>Tocá un integrante para cambiar su rol o expulsarlo.</Texto>
        )}

        {g.miRol !== 'Creador' && <Boton titulo="Salir del grupo" icono={LogOut} variante="peligro" onPress={salir} anchoCompleto />}
      </ScrollView>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl },
  catalogo: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio.sm },
  opcionImagen: { borderWidth: 3, borderColor: 'transparent', borderRadius: 28, padding: 2 },
  permiso: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, minHeight: 48 },
  agregar: { flexDirection: 'row', alignItems: 'flex-end', gap: espacio.sm },
  miembro: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.md, minHeight: 64,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
  },
  inicial: { width: 40, height: 40, borderRadius: 20, backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
}));
