import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { RotateCcw, Shuffle, Trophy } from 'lucide-react-native';
import Encabezado from '../../src/components/Encabezado';
import { Aparecer, Boton, Chip, Tarjeta, Texto } from '../../src/components/ui';
import { semillaAleatoria } from '../../src/juegos/comun/azar';
import BotonPista from '../../src/juegos/comun/BotonPista';
import { guardarProgreso, leerProgreso } from '../../src/juegos/comun/progreso';
import {
  TAMANOS, conflictos, darPista, generarTablero, resuelto, siguiente, tableroVacio, type Casilla, type Tamano,
} from '../../src/juegos/lobos-en-la-costa/logica';
import Tablero from '../../src/juegos/lobos-en-la-costa/Tablero';
import IconoLobo from '../../src/juegos/lobos-en-la-costa/IconoLobo';
import { crearEstilos, espacio, useColores } from '../../src/theme';

const ID = 'lobos-en-la-costa';
const NIVEL: Record<Tamano, string> = { 5: 'Fácil', 6: 'Medio', 7: 'Difícil', 8: 'Experto' };

/** Lo que se guarda en el celular: tableros resueltos por tamaño y la partida en curso. */
interface Progreso {
  resueltos: Record<string, number>;
  partida: { n: number; semilla: number; casillas: string; pistas: number } | null;
}
const INICIAL: Progreso = { resueltos: {}, partida: null };

// Las casillas se guardan como texto corto: "." libre, "x" marca, "L" lobo
const aTexto = (c: Casilla[][]) => c.flat().map((v) => (v === 'lobo' ? 'L' : v === 'marca' ? 'x' : '.')).join('');
const deTexto = (t: string, n: number): Casilla[][] =>
  Array.from({ length: n }, (_, f) =>
    Array.from({ length: n }, (_, c) => {
      const v = t[f * n + c];
      return v === 'L' ? 'lobo' : v === 'x' ? 'marca' : 'vacia';
    }),
  );

export default function LobosEnLaCosta() {
  const colores = useColores();
  const styles = useStyles();
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  const [n, setN] = useState<Tamano>(5);
  const [semilla, setSemilla] = useState(semillaAleatoria);
  const [casillas, setCasillas] = useState<Casilla[][]>(() => tableroVacio(5));
  const [pistas, setPistas] = useState(0);
  const [verReglas, setVerReglas] = useState(false);

  const tablero = useMemo(() => generarTablero(n, semilla), [n, semilla]);
  const malos = useMemo(() => conflictos(tablero, casillas), [tablero, casillas]);
  const gano = useMemo(() => resuelto(tablero, casillas), [tablero, casillas]);
  const puestos = casillas.flat().filter((c) => c === 'lobo').length;

  // Retomar la partida guardada
  useEffect(() => {
    leerProgreso(ID, INICIAL).then((p) => {
      setProgreso(p);
      const g = p.partida;
      if (g && (TAMANOS as readonly number[]).includes(g.n) && g.casillas.length === g.n * g.n) {
        setN(g.n as Tamano);
        setSemilla(g.semilla);
        setCasillas(deTexto(g.casillas, g.n));
        setPistas(g.pistas);
      } else if (!g) {
        setVerReglas(true); // primera vez: mostrar cómo se juega
      }
    });
  }, []);

  const guardar = useCallback((p: Progreso) => {
    setProgreso(p);
    guardarProgreso(ID, p);
  }, []);

  // Guardar cada jugada (y sumar el tablero resuelto una sola vez)
  const actualizar = useCallback((nuevas: Casilla[][], pistasUsadas: number) => {
    setCasillas(nuevas);
    setPistas(pistasUsadas);
    if (!progreso) return;
    const termina = resuelto(tablero, nuevas);
    const resueltos = termina
      ? { ...progreso.resueltos, [n]: (progreso.resueltos[n] ?? 0) + 1 }
      : progreso.resueltos;
    if (termina) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    guardar({ resueltos, partida: termina ? null : { n, semilla, casillas: aTexto(nuevas), pistas: pistasUsadas } });
  }, [progreso, tablero, n, semilla, guardar]);

  const onToque = useCallback((f: number, c: number) => {
    if (gano) return;
    const nuevas = casillas.map((fila) => [...fila]);
    nuevas[f][c] = siguiente(nuevas[f][c]);
    Haptics.selectionAsync().catch(() => {});
    actualizar(nuevas, pistas);
  }, [casillas, pistas, gano, actualizar]);

  const nuevoTablero = (tamano: Tamano = n) => {
    const s = semillaAleatoria();
    setN(tamano);
    setSemilla(s);
    setCasillas(tableroVacio(tamano));
    setPistas(0);
    if (progreso) guardar({ ...progreso, partida: { n: tamano, semilla: s, casillas: aTexto(tableroVacio(tamano)), pistas: 0 } });
  };

  const pedirPista = () => {
    const nuevas = darPista(tablero, casillas);
    if (nuevas) actualizar(nuevas, pistas + 1);
  };

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Lobos en la Costa" atras />
      <ScrollView contentContainerStyle={styles.contenido}>
        <View style={styles.tamanos} accessibilityRole="radiogroup" accessibilityLabel="Tamaño del tablero">
          {TAMANOS.map((t) => (
            <Chip key={t} texto={`${t}×${t} · ${NIVEL[t]}`} activo={n === t} onPress={() => t !== n && nuevoTablero(t)} />
          ))}
        </View>

        <View style={styles.contador} accessibilityLiveRegion="polite">
          <IconoLobo tamano={26} />
          <Texto variante="cuerpoFuerte">{puestos} de {n} lobos</Texto>
          {malos.size > 0 && <Texto variante="chico" color={colores.peligro}>· Hay lobos en conflicto</Texto>}
        </View>

        <Tablero tablero={tablero} casillas={casillas} malos={malos} onToque={onToque} terminado={gano} />

        {gano ? (
          <Aparecer estilo={{ alignSelf: 'stretch' }}>
            <Tarjeta tono={colores.acentoSuave} estilo={{ gap: espacio.md }}>
              <View style={styles.finalTitulo}>
                <Trophy size={26} color={colores.acentoOscuro} />
                <Texto variante="h2">¡Costa ordenada!</Texto>
              </View>
              <Texto centrado>
                {pistas === 0 ? 'Lo resolviste sin pistas.' : `Lo resolviste con ${pistas} pista${pistas > 1 ? 's' : ''}.`}
                {` Llevás ${progreso?.resueltos[n] ?? 1} tablero${(progreso?.resueltos[n] ?? 1) > 1 ? 's' : ''} de ${n}×${n}.`}
              </Texto>
              <Boton titulo="Nuevo tablero" icono={Shuffle} onPress={() => nuevoTablero()} anchoCompleto />
            </Tarjeta>
          </Aparecer>
        ) : (
          <View style={styles.acciones}>
            <BotonPista onUsar={pedirPista} deshabilitado={gano} />
            <Boton titulo="Reiniciar" icono={RotateCcw} variante="contorno" tamano="chico"
              onPress={() => actualizar(tableroVacio(n), pistas)} />
            <Boton titulo="Otro" icono={Shuffle} variante="contorno" tamano="chico" onPress={() => nuevoTablero()}
              etiquetaAccesible="Otro tablero" />
          </View>
        )}

        <Boton titulo={verReglas ? 'Ocultar reglas' : '¿Cómo se juega?'} variante="enlace" onPress={() => setVerReglas((v) => !v)} />
        {verReglas && (
          <Tarjeta estilo={{ gap: espacio.sm, alignSelf: 'stretch' }}>
            <Texto variante="h3">¿Cómo se juega?</Texto>
            <Texto variante="chico" color={colores.textoSuave}>
              La costa está dividida en {n} playas de colores. Ubicá {n} lobos marinos de forma que haya exactamente uno:
            </Texto>
            <Texto variante="chico">• en cada fila,</Texto>
            <Texto variante="chico">• en cada columna,</Texto>
            <Texto variante="chico">• en cada playa (las playas están separadas por bordes gruesos).</Texto>
            <Texto variante="chico">Además, dos lobos nunca se pueden tocar, ni siquiera en diagonal.</Texto>
            <Texto variante="chico" color={colores.textoSuave}>
              Tocá una casilla una vez para marcarla con ✕ (ahí no va un lobo) y otra vez para poner un lobo.
              Un tercer toque la deja libre. Cada tablero tiene una sola solución.
            </Texto>
          </Tarjeta>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = crearEstilos(() => ({
  contenido: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl, alignItems: 'center' },
  tamanos: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio.sm, justifyContent: 'center' },
  contador: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm, flexWrap: 'wrap', justifyContent: 'center', minHeight: 32 },
  acciones: { flexDirection: 'row', gap: espacio.sm, flexWrap: 'wrap', justifyContent: 'center' },
  finalTitulo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm },
}));
