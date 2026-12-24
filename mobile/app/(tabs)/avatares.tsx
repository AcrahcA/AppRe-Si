import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ChevronRight, Lock, Sparkles, Star, Unlock, Zap } from 'lucide-react-native';
import { avataresApi, type Coleccion } from '../../src/api/servicios';
import type { Avatar, AvatarColeccion } from '../../src/api/types';
import AvatarArt, { colorAvatar, tintaAvatar } from '../../src/components/AvatarArt';
import Celebracion from '../../src/components/Celebracion';
import Encabezado, { PildoraXp } from '../../src/components/Encabezado';
import {
  Aparecer, BarraProgreso, Boton, EsqueletoPantalla, Insignia, MensajeError, Presionable, Tarjeta, Texto, TituloSeccion,
} from '../../src/components/ui';
import { useCarga } from '../../src/hooks/useCarga';
import { crearEstilos, espacio, fuentes, radio, useColores, useTema } from '../../src/theme';

type Fiesta = { titulo: string; sub: string; clave: string; etapa: number };

function TarjetaAbierta({ av, xpBanco, ocupado, onInvertir, onActivar }: {
  av: AvatarColeccion; xpBanco: number; ocupado: boolean;
  onInvertir: (xp: number) => void; onActivar: () => void;
}) {
  const colores = useColores();
  const styles = useStyles();
  const tinta = tintaAvatar(av.avatar.clave);
  const { oscuro } = useTema();
  // en modo oscuro el nombre usa el tono claro del avatar (el oscuro no se lee sobre fondo oscuro)
  const tituloColor = oscuro ? colorAvatar(av.avatar.clave) : tinta;
  const progreso = av.completo ? 1 : (av.etapa - 1 + ((av.nivel - 1) % 2 + av.xpEnNivel / Math.max(1, av.xpParaSiguiente)) / 2) / 4;
  return (
    <Tarjeta estilo={[styles.abierta, { borderColor: tinta }]}>
      <View style={[styles.franja, { backgroundColor: colorAvatar(av.avatar.clave) }]} />
      <View style={styles.cabeceraAbierta}>
        <View style={{ flex: 1, gap: espacio.xs }}>
          <Insignia texto={`Clase: ${av.avatar.clase}`} color={colores.marcaTexto} fondo={tinta} />
          <Texto variante="h1" color={tituloColor}>{av.avatar.nombre}</Texto>
          {av.esActivo && <Insignia texto="En tu inicio" icono={Star} color={colores.acentoOscuro} fondo={colores.acentoSuave} />}
        </View>
        <AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={130} />
      </View>

      <View style={styles.filaNivel}>
        <View style={[styles.nivel, { backgroundColor: tinta }]}>
          <Texto variante="h2" color={colores.marcaTexto}>Nivel {av.nivel}</Texto>
        </View>
        <Texto variante="chico" color={colores.textoSuave}>
          Etapa {av.etapa}/4 · <Texto variante="chico" style={{ fontFamily: fuentes.cuerpoFuerte }}>{av.nombreEtapa}</Texto>
        </Texto>
      </View>

      <Texto variante="chico">
        {av.completo ? '¡Evolución completa!' : `Próxima etapa: ${av.proximaEtapa}`}
      </Texto>
      <BarraProgreso valor={progreso} alto={12} color={av.completo ? colores.primario : colores.acento}
        fondo={colores.acentoSuave} etiqueta="Progreso de evolución" />

      {!av.completo && (
        <>
          <Texto variante="mini" color={colores.textoSuave}>
            Nivel {av.nivel} → {av.nivel + 1}: {av.xpEnNivel} / {av.xpParaSiguiente} XP
          </Texto>
          <View style={styles.acciones}>
            {[50, 100].map((x) => (
              <Boton key={x} titulo={`+${x}`} icono={Zap} variante="acento" tamano="chico" estilo={{ flex: 1 }}
                cargando={ocupado} deshabilitado={xpBanco < x} onPress={() => onInvertir(x)}
                etiquetaAccesible={`Invertir ${x} XP`} />
            ))}
            <Boton titulo="Todo" icono={Sparkles} variante="acento" tamano="chico" estilo={{ flex: 1 }}
              cargando={ocupado} deshabilitado={xpBanco <= 0} onPress={() => onInvertir(xpBanco)}
              etiquetaAccesible="Invertir todo mi XP" />
          </View>
        </>
      )}
      {!av.esActivo && <Boton titulo="Mostrar en inicio" icono={Star} variante="suave" onPress={onActivar} anchoCompleto />}
      {av.esBase && <Texto variante="mini" color={colores.textoSuave}>Avatar base (elegido al registrarte)</Texto>}
    </Tarjeta>
  );
}

/** "Elegí tu personaje" (diseño 3): colección, inversión de XP y desbloqueo. */
export default function Avatares() {
  const colores = useColores();
  const styles = useStyles();
  const { datos, error, cargando, refrescando, recargar } = useCarga<Coleccion>('coleccion', avataresApi.coleccion);
  const [sel, setSel] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fiesta, setFiesta] = useState<Fiesta | null>(null);

  const seleccionado = sel ?? datos?.coleccion.find((c) => c.esActivo)?.id ?? datos?.coleccion[0]?.id ?? null;

  const invertir = async (av: AvatarColeccion, xp: number) => {
    setOcupado(true);
    try {
      const r = await avataresApi.invertir(av.id, xp);
      await recargar();
      if (r.resultado.subioNivel) {
        const n = r.avatar;
        setFiesta({
          titulo: r.resultado.cambioEtapa ? `¡Nueva etapa: ${n.nombreEtapa}!` : `¡Nivel ${n.nivel}!`,
          sub: `${n.avatar.nombre} ${r.resultado.cambioEtapa ? 'evolucionó' : 'subió de nivel'} gracias a tus escaneos`,
          clave: n.avatar.clave,
          etapa: n.etapa,
        });
      }
    } catch (e: any) {
      Alert.alert('No se pudo invertir', e.message);
    } finally {
      setOcupado(false);
    }
  };

  const activar = async (av: AvatarColeccion) => {
    try {
      await avataresApi.activar(av.id);
      await recargar();
    } catch (e: any) {
      Alert.alert('Ups', e.message);
    }
  };

  const desbloquear = (a: Avatar) =>
    Alert.alert('Desbloquear avatar', `¿Usar ${a.costoDesbloqueo} XP para desbloquear a ${a.nombre}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desbloquear',
        onPress: async () => {
          try {
            await avataresApi.desbloquear(a.id);
            await recargar();
            setFiesta({ titulo: `¡${a.nombre} se unió!`, sub: 'Nuevo avatar en tu colección', clave: a.clave, etapa: 1 });
          } catch (e: any) {
            Alert.alert('No se pudo desbloquear', e.message);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1 }}>
      <Encabezado conBarra titulo="Elegí tu personaje" subtitulo="Invertí tu XP para hacerlos evolucionar"
        derecha={<PildoraXp xp={datos?.xpBanco ?? '–'} />} />
      {!datos ? (
        cargando ? <EsqueletoPantalla tarjetas={3} /> : <View style={{ padding: espacio.lg }}><MensajeError texto={error} onReintentar={recargar} /></View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.contenido}
          refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.primario]} />}
        >
          {datos.coleccion.map((av, i) => (
            <Aparecer key={av.id} indice={i}>
              {seleccionado === av.id ? (
                <TarjetaAbierta av={av} xpBanco={datos.xpBanco} ocupado={ocupado}
                  onInvertir={(xp) => invertir(av, xp)} onActivar={() => activar(av)} />
              ) : (
                <Presionable onPress={() => setSel(av.id)} style={styles.cerrada}
                  accessibilityRole="button" accessibilityLabel={`Ver ${av.avatar.nombre}, nivel ${av.nivel}`}>
                  <AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={76} onPressModelo={() => setSel(av.id)} />
                  <View style={{ flex: 1 }}>
                    <Texto variante="h3">{av.avatar.nombre}</Texto>
                    <Texto variante="mini" color={colores.textoSuave}>{av.avatar.clase} · {av.nombreEtapa}</Texto>
                  </View>
                  <Insignia texto={`Nv. ${av.nivel}`} color={tintaAvatar(av.avatar.clave)} fondo={colorAvatar(av.avatar.clave) + '55'} />
                  <ChevronRight size={20} color={colores.textoSuave} />
                </Presionable>
              )}
            </Aparecer>
          ))}

          {datos.bloqueados.length > 0 && <TituloSeccion titulo="Por desbloquear" icono={Lock} color={colores.textoSuave} />}
          {datos.bloqueados.map((a, i) => {
            const alcanza = datos.xpBanco >= a.costoDesbloqueo;
            return (
              <Aparecer key={a.id} indice={datos.coleccion.length + i}>
                <View style={[styles.cerrada, styles.bloqueada]}>
                  <View style={{ opacity: 0.55 }}>
                    <AvatarArt clave={a.clave} etapa={4} tamano={64} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Texto variante="h3" color={colores.textoSuave} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{a.nombre}</Texto>
                    <Texto variante="mini" color={colores.textoSuave}>{a.costoDesbloqueo} XP para desbloquear</Texto>
                  </View>
                  <Boton titulo={alcanza ? 'Desbloquear' : 'Bloqueado'} icono={alcanza ? Unlock : undefined} tamano="chico"
                    variante={alcanza ? 'acento' : 'contorno'} deshabilitado={!alcanza} onPress={() => desbloquear(a)} />
                </View>
              </Aparecer>
            );
          })}
        </ScrollView>
      )}
      <Celebracion visible={!!fiesta} titulo={fiesta?.titulo ?? ''} subtitulo={fiesta?.sub} clave={fiesta?.clave}
        etapa={fiesta?.etapa} onCerrar={() => setFiesta(null)} />
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl },
  abierta: { gap: espacio.sm, borderWidth: 2, overflow: 'hidden' },
  franja: { position: 'absolute', top: 0, right: 0, width: 180, height: 180, borderBottomLeftRadius: 180, opacity: 0.35 },
  cabeceraAbierta: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm },
  filaNivel: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  nivel: { paddingHorizontal: espacio.lg, paddingVertical: espacio.xs, borderRadius: radio.md },
  acciones: { flexDirection: 'row', gap: espacio.sm },
  cerrada: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.md, minHeight: 72,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
  },
  bloqueada: { backgroundColor: colores.superficieAlt, borderStyle: 'dashed' },
}));
