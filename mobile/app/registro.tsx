import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import type { Avatar, EscuelaPublica, Turno } from '../src/api/types';
import AvatarArt, { colorAvatar } from '../src/components/AvatarArt';
import LoboMarino from '../src/components/LoboMarino';
import { Boton, Campo, ErrorTexto } from '../src/components/Ui';
import { useAuth } from '../src/context/AuthContext';
import { colores, radio } from '../src/theme';

function Chip({ texto, activo, onPress }: { texto: string; activo: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, activo && { backgroundColor: colores.verde }]}>
      <Text>{texto}</Text>
    </Pressable>
  );
}

/** Registro en 3 pasos: datos personales, escuela/curso/turno y avatar inicial (permanente). */
export default function Registro() {
  const { registrarse } = useAuth();
  const [paso, setPaso] = useState(1);
  const [escuelas, setEscuelas] = useState<EscuelaPublica[]>([]);
  const [avatares, setAvatares] = useState<Avatar[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [f, setF] = useState({
    nombreCompleto: '',
    username: '',
    password: '',
    password2: '',
    escuelaId: 0,
    cursoId: 0,
    turno: 'Manana' as Turno,
    avatarId: 0,
  });

  useEffect(() => {
    Promise.all([api<EscuelaPublica[]>('/public/escuelas'), api<Avatar[]>('/public/avatares')])
      .then(([e, a]) => {
        setEscuelas(e);
        setAvatares(a);
      })
      .catch((e) => setError(e.message));
  }, []);

  const escuela = escuelas.find((e) => e.id === f.escuelaId);

  const siguiente = () => {
    setError(null);
    if (paso === 1) {
      if (f.nombreCompleto.trim().length < 3) return setError('Ingresá tu nombre completo');
      if (!/^[a-zA-Z0-9_.]{3,40}$/.test(f.username)) return setError('El usuario debe tener 3+ caracteres (letras, números, punto o _)');
      if (f.password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres');
      if (f.password !== f.password2) return setError('Las contraseñas no coinciden');
    }
    if (paso === 2 && (!f.escuelaId || !f.cursoId)) return setError('Elegí tu escuela y tu curso');
    setPaso(paso + 1);
  };

  const finalizar = async () => {
    if (!f.avatarId) return setError('Elegí tu personaje');
    setCargando(true);
    setError(null);
    try {
      const { password2, ...datos } = f;
      await registrarse(datos);
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colores.gris }}>
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <View style={styles.cabecera}>
          <Text style={styles.titulo}>Registrarse</Text>
          <LoboMarino tamano={80} tapado={false} />
        </View>
        <Text style={styles.pasos}>Paso {paso} de 3</Text>

        {paso === 1 && (
          <>
            <Campo etiqueta="Nombre completo" value={f.nombreCompleto} onChangeText={(v) => setF({ ...f, nombreCompleto: v })} />
            <Campo etiqueta="Nombre de usuario" value={f.username} autoCapitalize="none" autoCorrect={false} onChangeText={(v) => setF({ ...f, username: v })} />
            <Campo etiqueta="Contraseña" value={f.password} secureTextEntry onChangeText={(v) => setF({ ...f, password: v })} />
            <Campo etiqueta="Repetir contraseña" value={f.password2} secureTextEntry onChangeText={(v) => setF({ ...f, password2: v })} />
          </>
        )}

        {paso === 2 && (
          <>
            <Text style={styles.subtitulo}>Escuela</Text>
            <View style={styles.chips}>
              {escuelas.map((e) => (
                <Chip key={e.id} texto={e.nombre} activo={f.escuelaId === e.id} onPress={() => setF({ ...f, escuelaId: e.id, cursoId: 0 })} />
              ))}
              {escuelas.length === 0 && <Text style={{ color: colores.textoSuave }}>No hay escuelas cargadas todavía.</Text>}
            </View>
            {escuela && (
              <>
                <Text style={styles.subtitulo}>Curso</Text>
                <View style={styles.chips}>
                  {escuela.cursos.map((c) => (
                    <Chip key={c.id} texto={c.nombre} activo={f.cursoId === c.id} onPress={() => setF({ ...f, cursoId: c.id })} />
                  ))}
                </View>
              </>
            )}
            <Text style={styles.subtitulo}>Turno</Text>
            <View style={styles.chips}>
              <Chip texto="Mañana" activo={f.turno === 'Manana'} onPress={() => setF({ ...f, turno: 'Manana' })} />
              <Chip texto="Tarde" activo={f.turno === 'Tarde'} onPress={() => setF({ ...f, turno: 'Tarde' })} />
            </View>
          </>
        )}

        {paso === 3 && (
          <>
            <Text style={styles.subtitulo}>Elegí tu personaje</Text>
            <Text style={styles.aviso}>⚠️ Esta elección es permanente: será tu avatar base.</Text>
            {avatares.map((a) => {
              const sel = f.avatarId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setF({ ...f, avatarId: a.id })}
                  style={[styles.avatar, { backgroundColor: sel ? colorAvatar(a.clave) : '#EDEDED' }]}
                >
                  <AvatarArt clave={a.clave} etapa={sel ? 4 : 1} tamano={70} fondo={false} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.avatarNombre}>{a.nombre.toUpperCase()}</Text>
                    <Text style={{ color: colores.textoSuave }}>Clase: {a.clase}</Text>
                    <Text style={{ fontSize: 12 }}>{a.descripcion}</Text>
                  </View>
                  {sel && <Text style={{ fontSize: 22 }}>✅</Text>}
                </Pressable>
              );
            })}
          </>
        )}

        <ErrorTexto texto={error} />
        <View style={styles.acciones}>
          {paso > 1 && <Boton titulo="Atrás" variante="secundario" onPress={() => setPaso(paso - 1)} estilo={{ flex: 1, minWidth: 0 }} />}
          {paso < 3 ? (
            <Boton titulo="Siguiente" onPress={siguiente} estilo={{ flex: 1, minWidth: 0 }} />
          ) : (
            <Boton titulo="Crear cuenta" onPress={finalizar} cargando={cargando} estilo={{ flex: 1, minWidth: 0 }} />
          )}
        </View>
        <Boton titulo="Ya tengo cuenta" variante="texto" onPress={() => router.replace('/login')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: 24, gap: 12 },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { fontSize: 36, color: colores.texto },
  pasos: { color: colores.textoSuave },
  subtitulo: { fontSize: 18, fontWeight: '600', marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  aviso: { color: colores.marronOscuro },
  avatar: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radio.medio },
  avatarNombre: { fontSize: 20, fontWeight: '800' },
  acciones: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
