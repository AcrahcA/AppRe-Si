import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '../../src/api/client';
import type { Avatar, AvatarColeccion } from '../../src/api/types';
import AvatarArt, { colorAvatar } from '../../src/components/AvatarArt';
import Celebracion from '../../src/components/Celebracion';
import Header from '../../src/components/Header';
import { BarraProgreso, Boton, Cargando, ErrorTexto } from '../../src/components/Ui';
import { useAuth } from '../../src/context/AuthContext';
import { colores } from '../../src/theme';

interface Coleccion { xpBanco: number; coleccion: AvatarColeccion[]; bloqueados: Avatar[] }

/** "Elegí tu personaje" (diseño 3): colección, inversión de XP y desbloqueo. */
export default function Avatares() {
  const { usuario } = useAuth();
  const [datos, setDatos] = useState<Coleccion | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fiesta, setFiesta] = useState<{ titulo: string; sub: string; clave: string; etapa: number } | null>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await api<Coleccion>('/avatares');
      setDatos(d);
      setSel((s) => s ?? d.coleccion.find((c) => c.esActivo)?.id ?? d.coleccion[0]?.id ?? null);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(useCallback(() => { cargar(); }, [cargar]));

  const invertir = async (av: AvatarColeccion, xp: number) => {
    if (xp <= 0) return;
    setOcupado(true);
    try {
      const r = await api(`/avatares/${av.id}/invertir`, { method: 'POST', body: { xp } });
      await cargar();
      if (r.resultado.subioNivel) {
        const n = r.avatar as AvatarColeccion;
        setFiesta({
          titulo: r.resultado.cambioEtapa ? `¡Nueva etapa: ${n.nombreEtapa}!` : `¡Nivel ${n.nivel}!`,
          sub: `${n.avatar.nombre} ${r.resultado.cambioEtapa ? 'evolucionó' : 'subió de nivel'} gracias a tu reciclaje`,
          clave: n.avatar.clave,
          etapa: n.etapa,
        });
      }
    } catch (e: any) {
      Alert.alert('Ups', e.message);
    } finally {
      setOcupado(false);
    }
  };

  const activar = async (av: AvatarColeccion) => {
    try {
      await api(`/avatares/${av.id}/activar`, { method: 'POST' });
      await cargar();
    } catch (e: any) {
      Alert.alert('Ups', e.message);
    }
  };

  const desbloquear = (a: Avatar) =>
    Alert.alert('Desbloquear', `¿Usar ${a.costoDesbloqueo} XP para desbloquear a ${a.nombre}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desbloquear',
        onPress: async () => {
          try {
            await api(`/avatares/desbloquear/${a.id}`, { method: 'POST' });
            await cargar();
            setFiesta({ titulo: `¡${a.nombre} se unió!`, sub: 'Nuevo avatar en tu colección', clave: a.clave, etapa: 1 });
          } catch (e: any) {
            Alert.alert('Ups', e.message);
          }
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header />
      <View style={styles.titulo}>
        <View style={styles.circulo}><Text style={{ fontWeight: '800' }}>{datos?.xpBanco ?? '-'}</Text><Text style={{ fontSize: 9 }}>XP</Text></View>
        <Text style={{ fontSize: 22 }}>Elegí tu personaje</Text>
      </View>
      {!datos ? (
        error ? <ErrorTexto texto={error} /> : <Cargando />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
          {datos.coleccion.map((av) => {
            const abierto = sel === av.id;
            const color = colorAvatar(av.avatar.clave);
            if (!abierto)
              return (
                <Pressable key={av.id} onPress={() => setSel(av.id)} style={[styles.card, styles.cardCerrada]}>
                  <View style={styles.claseBar}><Text style={styles.claseTxt}>{av.avatar.clase}</Text></View>
                  <Text style={styles.nombreCerrado}>{av.avatar.nombre.toUpperCase()}</Text>
                  <View style={styles.arteCerrado}><AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={80} fondo={false} /></View>
                </Pressable>
              );
            const progreso = av.completo ? 1 : (av.etapa - 1 + ((av.nivel - 1) % 2 + av.xpEnNivel / Math.max(1, av.xpParaSiguiente)) / 2) / 4;
            return (
              <View key={av.id} style={[styles.card, { backgroundColor: color }]}>
                <Text style={styles.seleccionado}>{av.esActivo ? '(seleccionado)' : ''}</Text>
                <Text style={styles.nombreAbierto}>{av.avatar.nombre.toUpperCase()}</Text>
                <View style={styles.claseBarOsc}><Text style={{ color: '#fff' }}>Clase: {av.avatar.clase}</Text></View>
                <View style={styles.arteAbierto}><AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={120} fondo={false} /></View>
                <View style={styles.nivelPill}><Text style={{ fontSize: 22, color: '#fff' }}>Nivel {av.nivel}</Text></View>
                <Text style={{ fontSize: 12 }}>Etapa: <Text style={{ fontWeight: '700' }}>{av.nombreEtapa.toUpperCase()}</Text></Text>
                <Text style={{ fontSize: 13 }}>
                  {av.etapa} / 4 etapas - {av.completo ? '¡Completo!' : <>Próxima etapa: <Text style={{ fontWeight: '800' }}>{av.proximaEtapa?.toUpperCase()}</Text></>}
                </Text>
                <BarraProgreso valor={progreso} alto={10} color={av.completo ? colores.verdeFuerte : colores.texto} />
                {!av.completo && (
                  <Text style={{ fontSize: 12 }}>
                    Nivel {av.nivel} → {av.nivel + 1}: {av.xpEnNivel} / {av.xpParaSiguiente} XP
                  </Text>
                )}
                {!av.completo && (
                  <View style={styles.acciones}>
                    {[50, 100].map((x) => (
                      <Boton key={x} titulo={`+${x} XP`} variante="secundario" estilo={styles.mini} cargando={ocupado}
                        deshabilitado={datos.xpBanco < x} onPress={() => invertir(av, x)} />
                    ))}
                    <Boton titulo="Todo" variante="secundario" estilo={styles.mini} cargando={ocupado}
                      deshabilitado={datos.xpBanco <= 0} onPress={() => invertir(av, datos.xpBanco)} />
                  </View>
                )}
                {!av.esActivo && <Boton titulo="Mostrar en inicio" onPress={() => activar(av)} estilo={{ marginTop: 6 }} />}
                {av.esBase && <Text style={{ fontSize: 11, color: colores.texto }}>⭐ Avatar base de {usuario?.username}</Text>}
              </View>
            );
          })}

          {datos.bloqueados.map((a) => (
            <Pressable key={a.id} onPress={() => desbloquear(a)} style={[styles.card, styles.cardCerrada, { opacity: 0.75 }]}>
              <View style={styles.claseBar}><Text style={styles.claseTxt}>{a.clase}</Text></View>
              <Text style={styles.nombreCerrado}>🔒 {a.nombre.toUpperCase()}</Text>
              <Text style={{ fontSize: 12, color: colores.textoSuave }}>Desbloquear por {a.costoDesbloqueo} XP</Text>
              <View style={styles.arteCerrado}><AvatarArt clave={a.clave} etapa={4} tamano={80} fondo={false} /></View>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <Celebracion
        visible={!!fiesta}
        titulo={fiesta?.titulo ?? ''}
        subtitulo={fiesta?.sub}
        clave={fiesta?.clave}
        etapa={fiesta?.etapa}
        onCerrar={() => setFiesta(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, borderBottomWidth: 1, borderColor: colores.grisMedio, marginHorizontal: 8 },
  circulo: { width: 46, height: 46, borderRadius: 23, backgroundColor: colores.gris, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 22, padding: 16, gap: 6, overflow: 'hidden', transform: [{ rotate: '-3deg' }] },
  cardCerrada: { backgroundColor: '#E4E4E4', minHeight: 110, justifyContent: 'flex-end' },
  claseBar: { position: 'absolute', top: 12, left: 0, backgroundColor: '#BDBDBD', paddingHorizontal: 16, paddingVertical: 3, width: '55%' },
  claseTxt: { color: '#fff' },
  nombreCerrado: { color: '#7A7A7A', fontSize: 16 },
  arteCerrado: { position: 'absolute', right: 10, top: 10 },
  seleccionado: { alignSelf: 'flex-end', marginRight: 110, color: colores.texto, fontSize: 12 },
  nombreAbierto: { position: 'absolute', right: 14, top: 6, fontSize: 28, fontWeight: '900', color: colores.texto },
  claseBarOsc: { backgroundColor: '#3A3A3A', alignSelf: 'flex-start', paddingHorizontal: 18, paddingVertical: 4, marginLeft: -16, marginTop: 14 },
  arteAbierto: { position: 'absolute', right: 6, top: 40 },
  nivelPill: { backgroundColor: '#6E6E6E', alignSelf: 'flex-start', paddingHorizontal: 26, paddingVertical: 6, borderRadius: 14, marginTop: 14 },
  acciones: { flexDirection: 'row', gap: 8, marginTop: 6 },
  mini: { minWidth: 0, flex: 1, paddingHorizontal: 6, paddingVertical: 8 },
});
