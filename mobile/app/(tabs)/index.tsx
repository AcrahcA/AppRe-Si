import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  CalendarCheck, Check, Clock, Flame, Heart, Hourglass, Recycle, ScanLine, Target, TriangleAlert, type LucideIcon,
} from 'lucide-react-native';
import { yoApi } from '../../src/api/servicios';
import AvatarArt, { tintaAvatar } from '../../src/components/AvatarArt';
import Encabezado, { PildoraXp } from '../../src/components/Encabezado';
import {
  Aparecer, BarraProgreso, Boton, Cargando, MensajeError, Presionable, Tarjeta, Texto, TituloSeccion,
} from '../../src/components/ui';
import { useCarga } from '../../src/hooks/useCarga';
import { colores, espacio, radio } from '../../src/theme';

const DIAS = ['L', 'Ma', 'Mi', 'J', 'V'];
const NIVELES = 8;

function Estadistica({ icono: Icono, titulo, valor, color, fondo, extra }: {
  icono: LucideIcon; titulo: string; valor: string | number; color: string; fondo: string; extra?: React.ReactNode;
}) {
  return (
    <Tarjeta estilo={styles.estadistica}>
      <View style={[styles.estadisticaIcono, { backgroundColor: fondo }]}>
        <Icono size={22} color={color} />
      </View>
      <Texto variante="chico" color={colores.textoSuave}>{titulo}</Texto>
      <Texto variante="h1" color={color}>{valor}</Texto>
      {extra}
    </Tarjeta>
  );
}

/** Pantalla de inicio (diseño 2): avatar, nivel, recreo, progreso diario, racha y totales. */
export default function Inicio() {
  const { datos: d, error, cargando, refrescando, recargar } = useCarga(yoApi.dashboard);

  if (!d)
    return (
      <View style={{ flex: 1 }}>
        <Encabezado />
        {cargando ? <Cargando /> : <View style={{ padding: espacio.lg }}><MensajeError texto={error} onReintentar={recargar} /></View>}
      </View>
    );

  const av = d.avatarActivo;
  const progresoEtapa = av
    ? ((av.nivel - 1) % 2 + (av.xpParaSiguiente ? av.xpEnNivel / av.xpParaSiguiente : 1)) / 2
    : 0;
  const nombre = d.estudiante.nombreCompleto.split(' ')[0];

  return (
    <View style={{ flex: 1 }}>
      <Encabezado
        titulo={`¡Hola, ${nombre}!`}
        subtitulo={`${d.estudiante.escuela} · ${d.estudiante.curso}`}
        derecha={<PildoraXp xp={d.estudiante.xpBanco} onPress={() => router.navigate('/(tabs)/avatares')} />}
      />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.primario]} />}
      >
        {av && (
          <Aparecer>
            <Tarjeta estilo={styles.heroe}>
              <AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={180} />
              <Texto variante="h2" color={tintaAvatar(av.avatar.clave)}>{av.avatar.nombre}</Texto>
              <View style={styles.filaNivel}>
                <Texto variante="h3">Nivel {av.nivel}</Texto>
                <View style={styles.segmentos} accessibilityLabel={`Nivel ${av.nivel} de ${NIVELES}`}>
                  {Array.from({ length: NIVELES }).map((_, i) => (
                    <View key={i} style={[styles.segmento, i < av.nivel && styles.segmentoLleno]} />
                  ))}
                </View>
              </View>
              <View style={{ alignSelf: 'stretch', gap: espacio.xs }}>
                <Texto variante="mini" color={colores.textoSuave}>
                  Etapa {av.etapa} · {av.nombreEtapa}{av.proximaEtapa ? ` → ${av.proximaEtapa}` : ' · ¡Completo!'}
                </Texto>
                <BarraProgreso valor={av.completo ? 1 : progresoEtapa} alto={10} color={colores.acento} fondo={colores.acentoSuave}
                  etiqueta="Progreso de la etapa" />
              </View>
            </Tarjeta>
          </Aparecer>
        )}

        <Aparecer indice={1}>
          {d.recreo.activo ? (
            <Tarjeta tono={colores.primarioSuave} estilo={styles.recreo}>
              <View style={[styles.recreoIcono, { backgroundColor: colores.primario }]}>
                <ScanLine size={22} color={colores.textoInverso} />
              </View>
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpoFuerte" color={colores.primarioOscuro}>¡Recreo en curso!</Texto>
                <Texto variante="chico" color={colores.primarioOscuro}>Quedan {d.recreo.minutosRestantes} min para reciclar</Texto>
              </View>
              <Boton titulo="Reciclar" tamano="chico" onPress={() => router.navigate('/(tabs)/escanear')} />
            </Tarjeta>
          ) : (
            <Tarjeta tono={colores.secundarioSuave} estilo={styles.recreo}>
              <View style={[styles.recreoIcono, { backgroundColor: colores.secundario }]}>
                <Clock size={22} color={colores.textoInverso} />
              </View>
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpoFuerte" color={colores.secundario}>Fuera de recreo</Texto>
                <Texto variante="chico" color={colores.secundario}>
                  {d.recreo.minutosParaProximo != null ? `Próximo recreo en ${d.recreo.minutosParaProximo} min` : 'Sin recreos configurados'}
                </Texto>
              </View>
            </Tarjeta>
          )}
        </Aparecer>

        {d.pendientesDeCanje > 0 && (
          <Aparecer indice={2}>
            <Presionable onPress={() => router.navigate('/(tabs)/historial')} style={styles.pendiente}
              accessibilityRole="button" accessibilityLabel="Ver entregas pendientes de validar">
              <Hourglass size={24} color={colores.acentoOscuro} />
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpoFuerte" color={colores.textoSobreAcento}>
                  {d.pendientesDeCanje} residuo{d.pendientesDeCanje > 1 ? 's' : ''} esperando validación
                </Texto>
                <Texto variante="chico" color={colores.textoSobreAcento}>Acercate a un tacho y validá con NFC o QR</Texto>
              </View>
              <TriangleAlert size={20} color={colores.acentoOscuro} />
            </Presionable>
          </Aparecer>
        )}

        <Aparecer indice={3}>
          <TituloSeccion titulo="Progreso de hoy" icono={Target} />
          <Tarjeta estilo={{ gap: espacio.sm, marginTop: espacio.sm }}>
            <Texto variante="chico" color={colores.textoSuave}>
              {d.hoy.recreosTranscurridos} de {d.hoy.recreosHoy} recreos
            </Texto>
            <Texto variante="h2">
              <Texto variante="h2" color={colores.primario}>{d.hoy.residuosHoy}</Texto> de {d.hoy.metaDiaria} residuos
            </Texto>
            <BarraProgreso valor={d.hoy.residuosHoy / Math.max(1, d.hoy.metaDiaria)} etiqueta="Meta diaria" />
          </Tarjeta>
        </Aparecer>

        <Aparecer indice={4}>
          <TituloSeccion titulo="Racha semanal" icono={CalendarCheck} color={colores.secundario} />
          <Tarjeta estilo={[styles.semana, { marginTop: espacio.sm }]}>
            {DIAS.map((dia, i) => {
              const hecho = d.semanaActual[i];
              return (
                <View key={dia} style={styles.diaCol} accessibilityLabel={`${dia}: ${hecho ? 'recicló' : 'sin reciclar'}`}>
                  <View style={[styles.dia, hecho && styles.diaHecho]}>
                    {hecho ? <Check size={20} color={colores.textoInverso} strokeWidth={3} /> : null}
                  </View>
                  <Texto variante="mini" color={hecho ? colores.primario : colores.textoSuave}>{dia}</Texto>
                </View>
              );
            })}
          </Tarjeta>
        </Aparecer>

        <Aparecer indice={5} estilo={styles.totales}>
          <Estadistica icono={Recycle} titulo="Reciclajes" valor={d.estudiante.totalReciclajes}
            color={colores.secundario} fondo={colores.secundarioSuave} />
          <Estadistica
            icono={Flame}
            titulo="Racha"
            valor={`${d.estudiante.rachaActual} días`}
            color={colores.acentoOscuro}
            fondo={colores.acentoSuave}
            extra={
              <View style={styles.vidas} accessibilityLabel={`${d.estudiante.vidasRacha} vidas de racha`}>
                {Array.from({ length: 3 }).map((_, i) => (
                  <Heart key={i} size={16} color="#E11D48" fill={i < d.estudiante.vidasRacha ? '#E11D48' : 'transparent'} />
                ))}
              </View>
            }
          />
        </Aparecer>
        <MensajeError texto={error} onReintentar={recargar} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: espacio.lg, gap: espacio.lg, paddingBottom: espacio.xxxl },
  heroe: { alignItems: 'center', gap: espacio.sm },
  filaNivel: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, alignSelf: 'stretch' },
  segmentos: { flexDirection: 'row', gap: 4, flex: 1 },
  segmento: { flex: 1, height: 18, borderRadius: 6, backgroundColor: colores.primarioSuave },
  segmentoLleno: { backgroundColor: colores.primarioClaro },
  recreo: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  recreoIcono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pendiente: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.lg,
    backgroundColor: colores.acentoSuave, borderRadius: radio.lg, borderWidth: 1.5, borderColor: '#FCD34D',
  },
  semana: { flexDirection: 'row', justifyContent: 'space-around' },
  diaCol: { alignItems: 'center', gap: espacio.xs },
  dia: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colores.superficieAlt,
    borderWidth: 2, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center',
  },
  diaHecho: { backgroundColor: colores.primario, borderColor: colores.primario },
  totales: { flexDirection: 'row', gap: espacio.md },
  estadistica: { flex: 1, gap: 2 },
  estadisticaIcono: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: espacio.xs },
  vidas: { flexDirection: 'row', gap: 4, marginTop: 2 },
});
