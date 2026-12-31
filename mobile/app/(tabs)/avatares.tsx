import { useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Lock, Sparkles, Star, Unlock, Zap } from 'lucide-react-native';
import { avataresApi, type Coleccion } from '../../src/api/servicios';
import type { Avatar, AvatarColeccion } from '../../src/api/types';
import Celebracion from '../../src/components/Celebracion';
import Encabezado, { PildoraXp } from '../../src/components/Encabezado';
import { TarjetaAbierta, TarjetaCerrada } from '../../src/components/TarjetaPersonaje';
import {
  Aparecer, Boton, EsqueletoPantalla, MensajeError, Reubicar, Texto,
} from '../../src/components/ui';
import AvisoSinActualizar from '../../src/components/AvisoSinActualizar';
import { useCarga } from '../../src/hooks/useCarga';
import { crearEstilos, espacio, useColores } from '../../src/theme';

type Fiesta = { titulo: string; sub: string; clave: string; etapa: number };

function AccionesPropio({ av, xpBanco, ocupado, onInvertir, onActivar }: {
  av: AvatarColeccion; xpBanco: number; ocupado: boolean;
  onInvertir: (xp: number) => void; onActivar: () => void;
}) {
  const colores = useColores();
  const styles = useStyles();
  return (
    <>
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
    </>
  );
}

function AccionesBloqueado({ avatar, xpBanco, onDesbloquear }: { avatar: Avatar; xpBanco: number; onDesbloquear: () => void }) {
  const colores = useColores();
  const falta = avatar.costoDesbloqueo - xpBanco;
  return (
    <>
      <Texto variante="chico" color={colores.textoSuave}>
        {avatar.descripcion} Giralo y tocalo para conocerlo: para usarlo en Inicio tenés que desbloquearlo.
      </Texto>
      <Boton titulo={falta > 0 ? `Te faltan ${falta} XP` : `Desbloquear por ${avatar.costoDesbloqueo} XP`}
        icono={falta > 0 ? Lock : Unlock} variante={falta > 0 ? 'contorno' : 'acento'} deshabilitado={falta > 0}
        onPress={onDesbloquear} anchoCompleto />
    </>
  );
}

/**
 * "Elegí tu personaje": todos los avatares en una lista y uno abierto, en 3D. Los bloqueados también se pueden abrir
 * para verlos, pero sólo los propios se usan en Inicio.
 */
export default function Avatares() {
  const colores = useColores();
  const styles = useStyles();
  const { datos, error, cargando, refrescando, sinActualizar, recargar } = useCarga<Coleccion>('coleccion', avataresApi.coleccion);
  /** Id del avatar abierto (no el de la colección: los bloqueados todavía no están en ella). */
  const [sel, setSel] = useState<number | null>(null);
  const lista = useRef<ScrollViewInstance>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fiesta, setFiesta] = useState<Fiesta | null>(null);

  // primero el que se usa en Inicio; el resto en orden fijo
  const personajes = [
    ...(datos?.coleccion ?? []).map((propio) => ({ avatar: propio.avatar, propio })),
    ...(datos?.bloqueados ?? []).map((avatar) => ({ avatar, propio: undefined })),
  ].sort((a, b) => Number(!!b.propio?.esActivo) - Number(!!a.propio?.esActivo) || a.avatar.id - b.avatar.id);
  const abierto = sel ?? datos?.coleccion.find((c) => c.esActivo)?.avatar.id ?? personajes[0]?.avatar.id;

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
      lista.current?.scrollTo({ y: 0, animated: true }); // pasó al primer lugar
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
      <AvisoSinActualizar desde={sinActualizar} />
      {!datos ? (
        cargando ? <EsqueletoPantalla tarjetas={3} /> : <View style={{ padding: espacio.lg }}><MensajeError texto={error} onReintentar={recargar} /></View>
      ) : (
        <ScrollView
          ref={lista}
          contentContainerStyle={styles.contenido}
          refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.primario]} />}
        >
          {personajes.map(({ avatar, propio }, i) => (
            <Reubicar key={avatar.id}><Aparecer indice={i}>
              {avatar.id !== abierto ? (
                <TarjetaCerrada avatar={avatar} propio={propio} onAbrir={() => setSel(avatar.id)} />
              ) : (
                <TarjetaAbierta avatar={avatar} propio={propio}>
                  {propio
                    ? <AccionesPropio av={propio} xpBanco={datos.xpBanco} ocupado={ocupado}
                        onInvertir={(xp) => invertir(propio, xp)} onActivar={() => activar(propio)} />
                    : <AccionesBloqueado avatar={avatar} xpBanco={datos.xpBanco} onDesbloquear={() => desbloquear(avatar)} />}
                </TarjetaAbierta>
              )}
            </Aparecer></Reubicar>
          ))}
        </ScrollView>
      )}
      <Celebracion visible={!!fiesta} titulo={fiesta?.titulo ?? ''} subtitulo={fiesta?.sub} clave={fiesta?.clave}
        etapa={fiesta?.etapa} onCerrar={() => setFiesta(null)} />
    </View>
  );
}

const useStyles = crearEstilos(() => ({
  contenido: { padding: espacio.lg, gap: espacio.xs, paddingBottom: espacio.xxxl },
  acciones: { flexDirection: 'row', gap: espacio.sm },
}));
