import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft, ArrowRight, AtSign, CircleCheck, GraduationCap, KeyRound, Moon, School, Sparkles, Sun, TriangleAlert, UserRound,
} from 'lucide-react-native';
import { publicoApi } from '../src/api/servicios';
import type { Avatar, EscuelaPublica, Turno } from '../src/api/types';
import AvatarArt, { colorAvatar } from '../src/components/AvatarArt';
import Logo from '../src/components/marca/Logo';
import {
  Aparecer, BarraProgreso, Boton, Campo, Chip, MensajeError, Presionable, Tarjeta, Texto, TituloSeccion,
} from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { AVISO_SERVIDOR_LENTO, useServidorLento } from '../src/hooks/useServidorLento';
import { crearEstilos, degradados, espacio, radio, useColores } from '../src/theme';

const PASOS = ['Tus datos', 'Tu escuela', 'Tu personaje'];
type Errores = Partial<Record<'nombreCompleto' | 'username' | 'password' | 'password2', string>>;

/** Registro en 3 pasos: datos personales, escuela/curso/turno y avatar inicial (permanente). */
export default function Registro() {
  const colores = useColores();
  const styles = useStyles();
  const { registrarse } = useAuth();
  const [paso, setPaso] = useState(1);
  const [escuelas, setEscuelas] = useState<EscuelaPublica[]>([]);
  const [avatares, setAvatares] = useState<Avatar[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [cargando, setCargando] = useState(false);
  const lento = useServidorLento(cargando);
  const [f, setF] = useState({
    nombreCompleto: '', username: '', password: '', password2: '',
    escuelaId: 0, cursoId: 0, turno: 'Manana' as Turno, avatarId: 0,
  });

  useEffect(() => {
    Promise.all([publicoApi.escuelas(), publicoApi.avatares()])
      .then(([e, a]) => {
        setEscuelas(e);
        setAvatares(a);
      })
      .catch((e) => setError(e.message));
  }, []);

  const escuela = escuelas.find((e) => e.id === f.escuelaId);

  const validarPaso1 = () => {
    const e: Errores = {};
    if (f.nombreCompleto.trim().length < 3) e.nombreCompleto = 'Ingresá tu nombre completo';
    if (!/^[a-zA-Z0-9_.]{3,40}$/.test(f.username)) e.username = 'Mínimo 3 caracteres: letras, números, punto o _';
    if (f.password.length < 6) e.password = 'Al menos 6 caracteres';
    if (f.password2 !== f.password) e.password2 = 'Las contraseñas no coinciden';
    setErrores(e);
    return Object.keys(e).length === 0;
  };

  const siguiente = () => {
    setError(null);
    if (paso === 1 && !validarPaso1()) return;
    if (paso === 2 && (!f.escuelaId || !f.cursoId)) return setError('Elegí tu escuela y tu curso');
    setPaso(paso + 1);
  };

  const finalizar = async () => {
    if (cargando) return; // evita el doble envío
    if (!f.avatarId) return setError('Elegí tu personaje');
    setCargando(true);
    setError(null);
    try {
      const { password2, ...datos } = f;
      await registrarse({ ...datos, username: datos.username.trim() });
      router.replace('/(tabs)');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <LinearGradient colors={[colores.fondo, colores.superficieAlt]} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.contenido}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.cabecera}>
            <View style={{ flex: 1 }}>
              <Texto variante="h1" color={colores.primario} accessibilityRole="header">Crear cuenta</Texto>
              <Texto variante="chico" color={colores.textoSuave}>Paso {paso} de 3 · {PASOS[paso - 1]}</Texto>
            </View>
            <Logo tamano={72} />
          </View>
          <BarraProgreso valor={paso / 3} alto={8} etiqueta={`Paso ${paso} de 3`} />

          <Aparecer key={paso}>
            <Tarjeta estilo={styles.tarjeta}>
              {paso === 1 && (
                <>
                  <Campo etiqueta="Nombre completo" icono={UserRound} value={f.nombreCompleto} error={errores.nombreCompleto}
                    autoComplete="name" onChangeText={(v) => setF({ ...f, nombreCompleto: v })} />
                  <Campo etiqueta="Nombre de usuario" icono={AtSign} value={f.username} error={errores.username}
                    ayuda="Así te van a encontrar tus compañeros" autoCapitalize="none" autoCorrect={false}
                    onChangeText={(v) => setF({ ...f, username: v })} />
                  <Campo etiqueta="Contraseña" icono={KeyRound} value={f.password} error={errores.password} secureTextEntry
                    onChangeText={(v) => setF({ ...f, password: v })} />
                  <Campo etiqueta="Repetir contraseña" icono={KeyRound} value={f.password2} error={errores.password2} secureTextEntry
                    onChangeText={(v) => setF({ ...f, password2: v })} />
                </>
              )}

              {paso === 2 && (
                <>
                  <TituloSeccion titulo="Escuela" icono={School} />
                  <View style={styles.chips}>
                    {escuelas.map((e) => (
                      <Chip key={e.id} texto={e.nombre} activo={f.escuelaId === e.id} onPress={() => setF({ ...f, escuelaId: e.id, cursoId: 0 })} />
                    ))}
                    {escuelas.length === 0 && <Texto variante="chico" color={colores.textoSuave}>No hay escuelas cargadas todavía.</Texto>}
                  </View>
                  {escuela && (
                    <>
                      <TituloSeccion titulo="Curso" icono={GraduationCap} color={colores.secundario} />
                      <View style={styles.chips}>
                        {escuela.cursos.map((c) => (
                          <Chip key={c.id} texto={c.nombre} activo={f.cursoId === c.id} onPress={() => setF({ ...f, cursoId: c.id })} />
                        ))}
                      </View>
                    </>
                  )}
                  <TituloSeccion titulo="Turno" icono={Sun} color={colores.acentoOscuro} />
                  <View style={styles.chips}>
                    <Chip texto="Mañana" icono={Sun} activo={f.turno === 'Manana'} onPress={() => setF({ ...f, turno: 'Manana' })} />
                    <Chip texto="Tarde" icono={Moon} activo={f.turno === 'Tarde'} onPress={() => setF({ ...f, turno: 'Tarde' })} />
                  </View>
                </>
              )}

              {paso === 3 && (
                <>
                  <TituloSeccion titulo="Elegí tu personaje" icono={Sparkles} color={colores.acentoOscuro} />
                  <View style={styles.aviso}>
                    <TriangleAlert size={18} color={colores.aviso} />
                    <Texto variante="chico" color={colores.textoSobreAcento} style={{ flex: 1 }}>
                      Esta elección es permanente: será tu avatar base.
                    </Texto>
                  </View>
                  {avatares.map((a, i) => {
                    const sel = f.avatarId === a.id;
                    return (
                      <Aparecer key={a.id} indice={i}>
                        <Presionable
                          onPress={() => setF({ ...f, avatarId: a.id })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: sel }}
                          accessibilityLabel={`${a.nombre}, clase ${a.clase}`}
                          style={[styles.avatar, { borderColor: sel ? colores.primario : colores.borde },
                            sel && { backgroundColor: colorAvatar(a.clave) + '44' }]}
                        >
                          <View style={styles.avatarFila}>
                            <AvatarArt clave={a.clave} etapa={sel ? 4 : 1} tamano={84} onPressModelo={() => setF({ ...f, avatarId: a.id })} />
                            <View style={{ flex: 1 }}>
                              <Texto variante="h3">{a.nombre}</Texto>
                              <Texto variante="mini" color={colores.textoSuave}>Clase: {a.clase}</Texto>
                              <Texto variante="chico" color={colores.textoSuave}>{a.descripcion}</Texto>
                            </View>
                            {sel && <CircleCheck size={28} color={colores.primario} fill={colores.primarioSuave} />}
                          </View>
                        </Presionable>
                      </Aparecer>
                    );
                  })}
                </>
              )}
              <MensajeError texto={error} />
              {lento && (
                <Texto variante="chico" color={colores.textoSuave} centrado accessibilityLiveRegion="polite">
                  {AVISO_SERVIDOR_LENTO}
                </Texto>
              )}
            </Tarjeta>
          </Aparecer>

          <View style={styles.acciones}>
            {paso > 1 && (
              <Boton titulo="Atrás" icono={ArrowLeft} variante="contorno" onPress={() => setPaso(paso - 1)} deshabilitado={cargando} estilo={{ flex: 1 }} />
            )}
            {paso < 3 ? (
              <Boton titulo="Siguiente" icono={ArrowRight} onPress={siguiente} estilo={{ flex: 1 }} />
            ) : (
              <Boton titulo="Crear cuenta" icono={Sparkles} onPress={finalizar} cargando={cargando} estilo={{ flex: 1 }} />
            )}
          </View>
          <Boton titulo="Ya tengo cuenta" variante="enlace" onPress={() => router.replace('/login')} />
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.xl, gap: espacio.md },
  cabecera: { flexDirection: 'row', alignItems: 'center' },
  tarjeta: { gap: espacio.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio.sm },
  aviso: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.sm, padding: espacio.md,
    backgroundColor: colores.avisoSuave, borderRadius: radio.md,
  },
  avatar: { padding: espacio.md, borderRadius: radio.lg, borderWidth: 2, backgroundColor: colores.superficie },
  avatarFila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  acciones: { flexDirection: 'row', gap: espacio.md },
}));
