import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { CalendarDays, Shuffle, Sparkles, Trophy } from 'lucide-react-native';
import Encabezado from '../../src/components/Encabezado';
import { Aparecer, Boton, Chip, Tarjeta, Texto } from '../../src/components/ui';
import { hoy } from '../../src/juegos/comun/azar';
import { guardarProgreso, leerProgreso } from '../../src/juegos/comun/progreso';
import {
  ESTADISTICAS_INICIALES, LARGO, MAX_INTENTOS, estadoTeclado, evaluar, palabraAlAzar, palabraDelDia, registrarPartida,
  resultado, validarIntento, type Estadisticas, type Intento,
} from '../../src/juegos/palabra-secreta/logica';
import Tablero, { coloresPista } from '../../src/juegos/palabra-secreta/Tablero';
import Teclado from '../../src/juegos/palabra-secreta/Teclado';
import { useMovimientoReducido } from '../../src/hooks/useMovimientoReducido';
import { crearEstilos, espacio, radio, useColores } from '../../src/theme';

const ID = 'palabra-secreta';
type Modo = 'diaria' | 'practica';
const FRASES_GANO = ['¡Increíble!', '¡Genial!', '¡Muy bien!', '¡Bien ahí!', '¡Lo lograste!', '¡Por poco!'];

function Reglas() {
  const colores = useColores();
  const styles = useStyles();
  const p = coloresPista(colores);
  const Ejemplo = ({ letra, fondo, texto }: { letra: string; fondo: string; texto: string }) => (
    <View style={[styles.ejemplo, { backgroundColor: fondo }]}>
      <Texto variante="cuerpoFuerte" color={texto}>{letra}</Texto>
    </View>
  );
  return (
    <Tarjeta estilo={{ gap: espacio.sm }}>
      <Texto variante="h3">¿Cómo se juega?</Texto>
      <Texto variante="chico" color={colores.textoSuave}>
        Adiviná la palabra secreta de {LARGO} letras en {MAX_INTENTOS} intentos. Cada intento tiene que ser una palabra
        del diccionario. Las tildes no cuentan y la Ñ es una letra más.
      </Texto>
      <View style={styles.leyenda}><Ejemplo letra="A" {...p.correcta} /><Texto variante="chico" style={{ flex: 1 }}>Verde con ✓: la letra está en su lugar.</Texto></View>
      <View style={styles.leyenda}><Ejemplo letra="R" {...p.presente} /><Texto variante="chico" style={{ flex: 1 }}>Turquesa con punto: está en la palabra, pero en otro lugar.</Texto></View>
      <View style={styles.leyenda}><Ejemplo letra="T" {...p.ausente} /><Texto variante="chico" style={{ flex: 1 }}>Apagada: la letra no está en la palabra.</Texto></View>
      <Texto variante="mini" color={colores.textoSuave}>
        El desafío del día es igual para toda la escuela y cambia a medianoche. En práctica podés jugar todas las veces que quieras.
      </Texto>
    </Tarjeta>
  );
}

export default function PalabraSecreta() {
  const colores = useColores();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reducido = useMovimientoReducido();
  const fecha = useMemo(() => hoy(), []);

  const [modo, setModo] = useState<Modo>('diaria');
  const [secreta, setSecreta] = useState(() => palabraDelDia(fecha));
  const [intentos, setIntentos] = useState<Intento[]>([]);
  const [actual, setActual] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [stats, setStats] = useState<Estadisticas | null>(null);
  const [verReglas, setVerReglas] = useState(false);
  const sacudir = useRef(new Animated.Value(0)).current;
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  const estado = resultado(intentos);
  const terminado = estado !== 'jugando';

  // Cargar estadísticas y retomar el desafío del día si ya se empezó
  useEffect(() => {
    leerProgreso(ID, ESTADISTICAS_INICIALES).then((e) => {
      setStats(e);
      if (e.diaria?.fecha === fecha) {
        const s = palabraDelDia(fecha);
        setIntentos(e.diaria.intentos.map((palabra) => ({ palabra, pistas: evaluar(palabra, s) })));
      } else if (e.ultimaDiaria == null) {
        setVerReglas(true); // primera vez: mostrar cómo se juega
      }
    });
    return () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, [fecha]);

  const mostrarAviso = useCallback((texto: string) => {
    setAviso(texto);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setAviso(null), 2200);
  }, []);

  const cambiarModo = (m: Modo) => {
    if (m === modo) return;
    setModo(m);
    setActual('');
    setAviso(null);
    if (m === 'diaria') {
      const s = palabraDelDia(fecha);
      setSecreta(s);
      setIntentos(stats?.diaria?.fecha === fecha ? stats.diaria.intentos.map((palabra) => ({ palabra, pistas: evaluar(palabra, s) })) : []);
    } else {
      nuevaPractica();
    }
  };

  const nuevaPractica = () => {
    let s = palabraAlAzar();
    if (s === palabraDelDia(fecha)) s = palabraAlAzar(); // que no sea la del día
    setSecreta(s);
    setIntentos([]);
    setActual('');
  };

  const onLetra = useCallback((l: string) => {
    if (terminado) return;
    setActual((a) => ([...a].length < LARGO ? a + l : a));
  }, [terminado]);

  const onBorrar = useCallback(() => setActual((a) => [...a].slice(0, -1).join('')), []);

  const onEnviar = useCallback(() => {
    if (terminado || !stats) return;
    const v = validarIntento(actual);
    if (!v.ok) {
      mostrarAviso(v.motivo);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      if (!reducido)
        Animated.sequence(
          [10, -10, 7, -7, 0].map((x) => Animated.timing(sacudir, { toValue: x, duration: 55, useNativeDriver: true })),
        ).start();
      return;
    }
    const nuevos = [...intentos, { palabra: v.palabra, pistas: evaluar(v.palabra, secreta) }];
    setIntentos(nuevos);
    setActual('');

    const fin = resultado(nuevos);
    let e = stats;
    if (modo === 'diaria') e = { ...e, diaria: { fecha, intentos: nuevos.map((i) => i.palabra) } };
    if (fin !== 'jugando') {
      e = registrarPartida(e, fin === 'ganada', nuevos.length, modo === 'diaria' ? fecha : null);
      Haptics.notificationAsync(
        fin === 'ganada' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
    }
    if (e !== stats) {
      setStats(e);
      guardarProgreso(ID, e);
    }
  }, [actual, intentos, secreta, stats, modo, fecha, terminado, reducido, sacudir, mostrarAviso]);

  // El teclado recibe siempre las mismas funciones (así no se redibuja entero con cada letra)
  const enviarActual = useRef(onEnviar);
  enviarActual.current = onEnviar;
  const enviarEstable = useCallback(() => enviarActual.current(), []);
  const estados = useMemo(() => estadoTeclado(intentos), [intentos]);

  const ganadas = stats ? Math.round((stats.ganadas / Math.max(1, stats.jugadas)) * 100) : 0;

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Palabra Secreta" atras />
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <View style={styles.modos} accessibilityRole="radiogroup" accessibilityLabel="Modo de juego">
          <Chip texto="Desafío del día" icono={CalendarDays} activo={modo === 'diaria'} onPress={() => cambiarModo('diaria')} />
          <Chip texto="Práctica" icono={Shuffle} activo={modo === 'practica'} onPress={() => cambiarModo('practica')} />
        </View>

        <View style={styles.avisoCaja} accessibilityLiveRegion="polite">
          {aviso && (
            <View style={styles.aviso}>
              <Texto variante="chico" color={colores.marcaTexto}>{aviso}</Texto>
            </View>
          )}
        </View>

        <Tablero intentos={intentos} actual={actual} sacudir={sacudir} terminado={terminado} />

        {terminado && stats && (
          <Aparecer estilo={{ alignSelf: 'stretch' }}>
            <Tarjeta estilo={styles.final} tono={estado === 'ganada' ? colores.acentoSuave : colores.superficie}>
              <View style={styles.finalTitulo}>
                {estado === 'ganada' ? <Trophy size={26} color={colores.acentoOscuro} /> : <Sparkles size={26} color={colores.secundario} />}
                <Texto variante="h2">{estado === 'ganada' ? FRASES_GANO[intentos.length - 1] : '¡Casi!'}</Texto>
              </View>
              <Texto variante="cuerpo" centrado>
                La palabra era <Texto variante="cuerpoFuerte">{secreta}</Texto>
              </Texto>
              <View style={styles.numeros}>
                <Numero valor={stats.jugadas} texto="Jugadas" />
                <Numero valor={ganadas} texto="% ganadas" />
                <Numero valor={stats.rachaActual} texto="Racha" />
                <Numero valor={stats.rachaMaxima} texto="Mejor racha" />
              </View>
              {modo === 'diaria' ? (
                <>
                  <Texto variante="mini" color={colores.textoSuave} centrado>Mañana hay una palabra nueva.</Texto>
                  <Boton titulo="Jugar en práctica" icono={Shuffle} onPress={() => cambiarModo('practica')} anchoCompleto />
                </>
              ) : (
                <Boton titulo="Otra palabra" icono={Shuffle} onPress={nuevaPractica} anchoCompleto />
              )}
            </Tarjeta>
          </Aparecer>
        )}

        <Boton titulo={verReglas ? 'Ocultar reglas' : '¿Cómo se juega?'} variante="enlace" onPress={() => setVerReglas((v) => !v)} />
        {verReglas && <Reglas />}
      </ScrollView>

      {!terminado && (
        <View style={[styles.tecladoCaja, { paddingBottom: insets.bottom + espacio.sm }]}>
          <Teclado estados={estados} onLetra={onLetra} onBorrar={onBorrar} onEnviar={enviarEstable} deshabilitado={!stats} />
        </View>
      )}
    </View>
  );
}

function Numero({ valor, texto }: { valor: number; texto: string }) {
  const colores = useColores();
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Texto variante="h2" color={colores.primario}>{valor}</Texto>
      <Texto variante="mini" color={colores.textoSuave} centrado>{texto}</Texto>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.lg, paddingBottom: espacio.xl, alignItems: 'center' },
  modos: { flexDirection: 'row', gap: espacio.sm, justifyContent: 'center', flexWrap: 'wrap' },
  avisoCaja: { minHeight: 32, justifyContent: 'center' },
  aviso: { backgroundColor: colores.marcaFondo, paddingHorizontal: espacio.lg, paddingVertical: espacio.xs + 2, borderRadius: radio.pill },
  final: { gap: espacio.md, alignItems: 'stretch' },
  finalTitulo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm },
  numeros: { flexDirection: 'row', justifyContent: 'space-between' },
  tecladoCaja: { paddingTop: espacio.md,backgroundColor: colores.fondo, borderTopWidth: 1, borderTopColor: colores.borde },
  leyenda: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  ejemplo: { width: 36, height: 36, borderRadius: radio.sm, alignItems: 'center', justifyContent: 'center' },
}));
