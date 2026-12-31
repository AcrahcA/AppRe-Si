import { useEffect, useRef } from 'react';
import { Animated, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { abrir } from '../../src/lib/navegacion';
import {
  CalendarCheck, Check, ChevronRight, Clock, Flame, Gamepad2, Heart, Hourglass, Recycle, ScanLine, Target, type LucideIcon,
} from 'lucide-react-native';
import { yoApi } from '../../src/api/servicios';
import AvatarArt from '../../src/components/AvatarArt';
import AvisoSinActualizar from '../../src/components/AvisoSinActualizar';
import Encabezado, { PildoraXp } from '../../src/components/Encabezado';
import SegmentosNivel from '../../src/components/SegmentosNivel';
import SelectorForma from '../../src/components/SelectorForma';
import { usePreferencias } from '../../src/context/PreferenciasContext';
import {
  Aparecer, BarraProgreso, Boton, ContadorAnimado, EsqueletoPantalla, MensajeError, Presionable, Tarjeta, Texto, TituloSeccion,
} from '../../src/components/ui';
import { useCarga } from '../../src/hooks/useCarga';
import { useMovimientoReducido } from '../../src/hooks/useMovimientoReducido';
import { crearEstilos, espacio, fuentes, radio, sombras, useColores } from '../../src/theme';

const DIAS = ['L', 'Ma', 'Mi', 'J', 'V'];

function Estadistica({ icono: Icono, titulo, valor, sufijo, color, fondo, extra }: {
  icono: LucideIcon; titulo: string; valor: number; sufijo?: string; color: string; fondo: string; extra?: React.ReactNode;
}) {
  const colores = useColores();
  const styles = useStyles();
  return (
    <Tarjeta estilo={styles.estadistica}>
      <View style={[styles.estadisticaIcono, { backgroundColor: fondo }]}>
        <Icono size={22} color={color} />
      </View>
      <Texto variante="chico" color={colores.textoSuave}>{titulo}</Texto>
      <ContadorAnimado valor={valor} sufijo={sufijo} variante="h1" color={colores.primario} />
      {extra}
    </Tarjeta>
  );
}

/** Círculo de un día de la racha semanal: aparece en cascada y "salta" si ese día se escaneó. */
function DiaRacha({ dia, hecho, indice }: { dia: string; hecho: boolean; indice: number }) {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const anim = useRef(new Animated.Value(reducido ? 1 : 0)).current;
  useEffect(() => {
    if (reducido) return;
    Animated.sequence([
      Animated.delay(250 + indice * 80),
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 14 }),
    ]).start();
  }, [anim, indice, reducido]);

  return (
    <View style={styles.diaCol} accessibilityLabel={`${dia}: ${hecho ? 'escaneó' : 'sin escanear'}`}>
      <Animated.View style={[styles.dia, hecho && styles.diaHecho, { transform: [{ scale: anim }] }]}>
        {hecho ? <Check size={20} color={colores.textoSobreAcento} strokeWidth={3} /> : null}
      </Animated.View>
      <Texto variante="mini" color={hecho ? colores.primario : colores.textoSuave}>{dia}</Texto>
    </View>
  );
}

/** Pantalla de inicio (diseño 2): avatar, nivel, recreo, progreso diario, racha y totales. */
export default function Inicio() {
  const colores = useColores();
  const styles = useStyles();
  const { datos: d, error, cargando, refrescando, sinActualizar, recargar } = useCarga('dashboard', yoApi.dashboard);
  const { formaAvatar } = usePreferencias();

  if (!d)
    return (
      <View style={{ flex: 1 }}>
        <Encabezado />
        {cargando ? <EsqueletoPantalla tarjetas={4} /> : <View style={{ padding: espacio.lg }}><MensajeError texto={error} onReintentar={recargar} /></View>}
      </View>
    );

  const av = d.avatarActivo;
  const progresoEtapa = av
    ? ((av.nivel - 1) % 2 + (av.xpParaSiguiente ? av.xpEnNivel / av.xpParaSiguiente : 1)) / 2
    : 0;

  return (
    <View style={{ flex: 1 }}>
      <Encabezado
        derecha={<PildoraXp xp={d.estudiante.xpBanco} onPress={() => router.navigate('/(tabs)/avatares')} />}
      />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.secundario]} />}
      >
        <AvisoSinActualizar desde={sinActualizar} />
        {av && (
          <Aparecer>
            <View style={styles.heroe}>
              <View style={styles.heroeCabecera}>
                <SelectorForma sobreOscuro />
              </View>
              {/* El modelo 3D NO va dentro de un botón: así se puede arrastrar y tocar */}
              <View style={[styles.marco, formaAvatar === 'circulo' ? styles.marcoCirculo : styles.marcoRect,
                formaAvatar === 'rectangulo' && { alignSelf: 'stretch' }]}>
                <AvatarArt
                  clave={av.avatar.clave}
                  etapa={av.etapa}
                  forma={formaAvatar}
                  tamano={formaAvatar === 'circulo' ? 220 : formaAvatar === 'cuadrado' ? 250 : 270}
                />
              </View>
              <Presionable onPress={() => router.navigate('/(tabs)/avatares')} style={styles.heroeTitulo}
                accessibilityRole="button" accessibilityLabel={`${av.avatar.nombre}, nivel ${av.nivel}. Ver mis avatares`}>
                <View style={styles.fila}>
                  <Texto variante="h1" color={colores.marcaAcento}>{av.avatar.nombre}</Texto>
                  <ChevronRight size={22} color={colores.marcaAcento} />
                </View>
              </Presionable>
              <View style={styles.filaNivel}>
                <Texto variante="h3" color={colores.marcaTexto}>Nivel {av.nivel}</Texto>
                <SegmentosNivel nivel={av.nivel} sobreOscuro />
              </View>
              <View style={{ alignSelf: 'stretch', gap: espacio.xs }}>
                <Texto variante="mini" color={colores.marcaTextoSuave}>
                  Etapa {av.etapa} · {av.nombreEtapa}{av.proximaEtapa ? ` → ${av.proximaEtapa}` : ' · ¡Completo!'}
                </Texto>
                <BarraProgreso valor={av.completo ? 1 : progresoEtapa} alto={10} fondo="rgba(255,255,255,0.14)"
                  etiqueta="Progreso de la etapa" />
              </View>
            </View>
          </Aparecer>
        )}

        {d.recreo && (
        <Aparecer indice={1}>
          {/* Toda la tarjeta es un botón que lleva al escáner */}
          <Presionable
            onPress={() => router.navigate('/(tabs)/escanear')}
            escala={0.97}
            style={[styles.recreo, d.recreo.activo ? styles.recreoActivo : styles.recreoInactivo]}
            accessibilityRole="button"
            accessibilityLabel={d.recreo.activo
              ? `Recreo en curso, quedan ${d.recreo.minutosRestantes} minutos. Abrir el escáner`
              : 'Fuera de recreo. Abrir el escáner'}
          >
            <View style={[styles.recreoIcono, { backgroundColor: d.recreo.activo ? colores.marcaFondo : colores.secundarioSuave }]}>
              {d.recreo.activo
                ? <ScanLine size={22} color={colores.marcaAcento} />
                : <Clock size={22} color={colores.secundario} />}
            </View>
            <View style={{ flex: 1 }}>
              {d.recreo.activo ? (
                <>
                  <Texto variante="h3" color={colores.textoSobreAcento}>¡Recreo en curso!</Texto>
                  <Texto variante="chico" color={colores.textoSobreAcento}>Quedan {d.recreo.minutosRestantes} min para escanear</Texto>
                </>
              ) : (
                <>
                  <Texto variante="h3">Fuera de recreo</Texto>
                  <Texto variante="chico" color={colores.secundarioTexto}>
                    {d.recreo.minutosParaProximo != null ? `Próximo recreo en ${d.recreo.minutosParaProximo} min` : 'Sin recreos configurados'}
                  </Texto>
                </>
              )}
            </View>
            <View style={[styles.recreoAccion, { backgroundColor: d.recreo.activo ? colores.marcaFondo : colores.primarioSuave }]}>
              <Texto variante="botonChico" color={d.recreo.activo ? colores.marcaTexto : colores.texto}>Escanear</Texto>
              <ChevronRight size={16} color={d.recreo.activo ? colores.marcaTexto : colores.texto} />
            </View>
          </Presionable>
        </Aparecer>
        )}

        {d.pendientesDeCanje > 0 && (
          <Aparecer indice={2}>
            <Presionable onPress={() => router.navigate('/(tabs)/historial')} style={styles.pendiente}
              accessibilityRole="button" accessibilityLabel="Ver entregas pendientes de validar">
              <View style={[styles.recreoIcono, { backgroundColor: colores.secundario }]}>
                <Hourglass size={22} color={colores.textoInverso} />
              </View>
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpoFuerte">
                  {d.pendientesDeCanje} residuo{d.pendientesDeCanje > 1 ? 's' : ''} esperando validación
                </Texto>
                <Texto variante="chico" color={colores.secundarioTexto}>Acercate a un tacho y validá con NFC o QR</Texto>
              </View>
              <ChevronRight size={20} color={colores.secundario} />
            </Presionable>
          </Aparecer>
        )}

        {d.hoy && (
        <Aparecer indice={3}>
          <TituloSeccion titulo="Progreso de hoy" icono={Target} color={colores.secundario} />
          <Tarjeta estilo={{ gap: espacio.sm, marginTop: espacio.sm }}>
            <Texto variante="chico" color={colores.textoSuave}>
              {d.hoy.recreosTranscurridos} de {d.hoy.recreosHoy} recreos
            </Texto>
            <View style={styles.meta}>
              <ContadorAnimado valor={d.hoy.residuosHoy} variante="display" color={colores.secundario} style={{ fontSize: 40, lineHeight: 44 }} />
              <Texto variante="h2"> de {d.hoy.metaDiaria} residuos</Texto>
            </View>
            <BarraProgreso valor={d.hoy.residuosHoy / Math.max(1, d.hoy.metaDiaria)} color={colores.secundario}
              fondo={colores.secundarioSuave} etiqueta="Meta diaria" />
          </Tarjeta>
        </Aparecer>
        )}

        {d.semanaActual && (
        <Aparecer indice={4}>
          <TituloSeccion titulo="Racha semanal" icono={CalendarCheck} color={colores.secundario} />
          <Tarjeta estilo={[styles.semana, { marginTop: espacio.sm }]}>
            {DIAS.map((dia, i) => <DiaRacha key={dia} dia={dia} hecho={!!d.semanaActual?.[i]} indice={i} />)}
          </Tarjeta>
        </Aparecer>
        )}

        <Aparecer indice={5}>
          <Presionable onPress={() => abrir('/juegos')} style={[styles.recreo, styles.recreoInactivo]}
            accessibilityRole="button" accessibilityLabel="Abrir los minijuegos">
            <View style={[styles.recreoIcono, { backgroundColor: colores.marcaFondo }]}>
              <Gamepad2 size={22} color={colores.marcaAcento} />
            </View>
            <View style={{ flex: 1 }}>
              <Texto variante="cuerpoFuerte">Minijuegos</Texto>
              <Texto variante="chico" color={colores.secundarioTexto}>Palabra Secreta y Lobos en la Costa</Texto>
            </View>
            <ChevronRight size={20} color={colores.secundario} />
          </Presionable>
        </Aparecer>

        <Aparecer indice={6}>
          <Texto variante="mini" color={colores.textoSuave} centrado style={styles.totalesTitulo}>TOTALES</Texto>
          <View style={styles.totales}>
            <Estadistica icono={Recycle} titulo="Validados" valor={d.estudiante.totalReciclajes}
              color={colores.secundario} fondo={colores.secundarioSuave} />
            <Estadistica
              icono={Flame}
              titulo="Racha"
              valor={d.estudiante.rachaActual}
              sufijo=" días"
              color={colores.acentoOscuro}
              fondo={colores.acentoSuave}
              extra={
                <View style={styles.vidas} accessibilityLabel={`${d.estudiante.vidasRacha} vidas de racha`}>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Heart key={i} size={16} color={colores.peligro}
                      fill={i < d.estudiante.vidasRacha ? colores.peligro : 'transparent'} />
                  ))}
                </View>
              }
            />
          </View>
        </Aparecer>
        <MensajeError texto={error} onReintentar={recargar} />
      </ScrollView>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.lg, paddingBottom: espacio.xxxl },
  heroe: {
    alignItems: 'center', gap: espacio.sm, padding: espacio.xl, borderRadius: radio.xl,
    backgroundColor: colores.marcaFondo, ...sombras.media,
  },
  heroeCabecera: { flexDirection: 'row', justifyContent: 'flex-end', alignSelf: 'stretch' },
  marco: { backgroundColor: colores.fondo, borderWidth: 4, borderColor: colores.acento, overflow: 'hidden', alignItems: 'center' },
  marcoCirculo: { borderRadius: 999 },
  marcoRect: { borderRadius: radio.lg + 4 },
  heroeTitulo: { minHeight: 48, justifyContent: 'center' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  filaNivel: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, alignSelf: 'stretch' },
  recreo: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.lg, borderRadius: radio.lg, minHeight: 76,
  },
  recreoActivo: { backgroundColor: colores.acento, ...sombras.suave },
  recreoInactivo: { backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, ...sombras.suave },
  recreoAccion: {
    flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: espacio.md, paddingVertical: espacio.sm,
    borderRadius: radio.pill,
  },
  recreoIcono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pendiente: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.lg,
    backgroundColor: colores.infoSuave, borderRadius: radio.lg, borderWidth: 1.5, borderColor: colores.secundarioClaro,
  },
  meta: { flexDirection: 'row', alignItems: 'baseline' },
  semana: { flexDirection: 'row', justifyContent: 'space-around' },
  diaCol: { alignItems: 'center', gap: espacio.xs },
  dia: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colores.superficieAlt,
    borderWidth: 2, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center',
  },
  diaHecho: { backgroundColor: colores.acento, borderColor: colores.acento },
  totalesTitulo: { letterSpacing: 2, marginBottom: espacio.sm, fontFamily: fuentes.cuerpoExtra },
  totales: { flexDirection: 'row', gap: espacio.md },
  estadistica: { flex: 1, gap: 2 },
  estadisticaIcono: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: espacio.xs },
  vidas: { flexDirection: 'row', gap: 4, marginTop: 2 },
}));
