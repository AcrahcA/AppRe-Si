import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../../src/api/client';
import type { Dashboard } from '../../src/api/types';
import AvatarArt from '../../src/components/AvatarArt';
import Header from '../../src/components/Header';
import { BarraProgreso, Cargando, ErrorTexto, Separador, Tarjeta } from '../../src/components/Ui';
import { colores } from '../../src/theme';

const DIAS = ['L', 'Ma', 'Mi', 'J', 'V'];
const NIVELES = 8;

/** Pantalla de inicio (diseño 2): avatar, nivel, progreso diario, racha y totales. */
export default function Inicio() {
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setD(await api<Dashboard>('/me/dashboard'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar]),
  );

  if (!d) return <View style={{ flex: 1 }}><Header />{error ? <ErrorTexto texto={error} /> : <Cargando />}</View>;

  const av = d.avatarActivo;
  const progresoEtapa = av ? ((av.nivel - 1) % 2 + (av.xpParaSiguiente ? av.xpEnNivel / av.xpParaSiguiente : 1)) / 2 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={async () => { setRefrescando(true); await cargar(); setRefrescando(false); }} />}
      >
        <View style={styles.avatarZona}>
          {av && <AvatarArt clave={av.avatar.clave} etapa={av.etapa} tamano={190} fondo={false} />}
          <Pressable style={styles.xp} onPress={() => router.push('/(tabs)/avatares')}>
            <Text style={styles.xpNum}>{d.estudiante.xpBanco}</Text>
            <Text style={styles.xpTxt}>XP</Text>
          </Pressable>
        </View>

        {av && (
          <View style={{ gap: 6 }}>
            <View style={styles.filaNivel}>
              <Text style={styles.nivel}>Nivel {av.nivel}</Text>
              <View style={styles.botellas}>
                {Array.from({ length: NIVELES }).map((_, i) => (
                  <View key={i} style={[styles.botella, i < av.nivel && { backgroundColor: colores.verde, borderColor: colores.verdeFuerte }]} />
                ))}
              </View>
            </View>
            <View style={styles.filaNivel}>
              <Text style={styles.etapa}>Etapa {av.etapa}</Text>
              <View style={{ flex: 1 }}>
                <BarraProgreso valor={av.completo ? 1 : progresoEtapa} alto={10} />
              </View>
            </View>
          </View>
        )}

        {d.pendientesDeCanje > 0 && (
          <Pressable style={styles.pendiente} onPress={() => router.push('/(tabs)/historial')}>
            <Text style={{ fontWeight: '700' }}>♻️ Tenés {d.pendientesDeCanje} residuo(s) esperando validación</Text>
            <Text>Acercate a un tacho y validá con NFC o QR para sumar XP →</Text>
          </Pressable>
        )}

        <Separador texto="Progreso de hoy" />
        <Tarjeta>
          <Text style={{ fontSize: 13 }}>
            <Text style={{ fontWeight: '700' }}>{d.hoy.recreosTranscurridos}</Text> de {d.hoy.recreosHoy} recreos
            {d.recreo.activo ? '  ·  🟢 recreo en curso' : d.recreo.minutosParaProximo != null ? `  ·  próximo en ${d.recreo.minutosParaProximo} min` : ''}
          </Text>
          <Text style={styles.grande}>
            {d.hoy.residuosHoy} residuos de {d.hoy.metaDiaria}
          </Text>
          <BarraProgreso valor={d.hoy.residuosHoy / Math.max(1, d.hoy.metaDiaria)} />
        </Tarjeta>

        <Tarjeta>
          <Text>Racha semanal</Text>
          <View style={styles.semana}>
            {DIAS.map((dia, i) => (
              <View key={dia} style={[styles.dia, d.semanaActual[i] && { backgroundColor: colores.verde }]}>
                <Text style={{ fontSize: 12 }}>{dia}</Text>
              </View>
            ))}
          </View>
        </Tarjeta>

        <Text style={styles.totales}>totales</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Tarjeta estilo={styles.total}>
            <Text>Reciclajes</Text>
            <Text style={styles.totalNum}>{d.estudiante.totalReciclajes}</Text>
          </Tarjeta>
          <Tarjeta estilo={styles.total}>
            <Text>Racha</Text>
            <Text style={styles.totalNum}>{d.estudiante.rachaActual} 🔥</Text>
            <Text style={{ fontSize: 12, color: colores.textoSuave }}>{'❤️'.repeat(d.estudiante.vidasRacha) || 'sin vidas'}</Text>
          </Tarjeta>
        </View>
        <ErrorTexto texto={error} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: 16, gap: 10, paddingBottom: 40 },
  avatarZona: { alignItems: 'center', justifyContent: 'center', minHeight: 200 },
  xp: { position: 'absolute', top: 0, right: 0, width: 58, height: 58, borderRadius: 29, backgroundColor: colores.gris, alignItems: 'center', justifyContent: 'center' },
  xpNum: { fontWeight: '800', fontSize: 15 },
  xpTxt: { fontSize: 10, color: colores.textoSuave },
  filaNivel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nivel: { fontSize: 24, width: 90 },
  etapa: { fontSize: 13, width: 90 },
  botellas: { flexDirection: 'row', gap: 4, flex: 1 },
  botella: { flex: 1, height: 22, borderRadius: 5, backgroundColor: '#EEE', borderWidth: 1, borderColor: colores.grisMedio },
  pendiente: { backgroundColor: '#FFF4D6', padding: 12, borderRadius: 14, gap: 2 },
  grande: { fontSize: 22, marginVertical: 8 },
  semana: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 10 },
  dia: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F4F4F4', alignItems: 'center', justifyContent: 'center' },
  totales: { textAlign: 'center', color: colores.textoSuave },
  total: { flex: 1, minHeight: 90 },
  totalNum: { fontSize: 28, fontWeight: '700', marginTop: 6 },
});
