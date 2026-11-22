import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { api } from '../../src/api/client';
import type { MetodoValidacion } from '../../src/api/types';
import Celebracion from '../../src/components/Celebracion';
import Header from '../../src/components/Header';
import { Boton, ErrorTexto } from '../../src/components/Ui';
import { cancelarNfc, leerTokenNfc, nfcDisponible } from '../../src/lib/nfc';
import { colores } from '../../src/theme';

/** Canje presencial en el tacho: acercar al sticker NFC o escanear el QR (regla 4). */
export default function Canje() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [modo, setModo] = useState<'elegir' | 'qr' | 'nfc' | 'enviando'>('elegir');
  const [hayNfc, setHayNfc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<{ xp: number; racha: number } | null>(null);
  const procesando = useRef(false);

  useEffect(() => {
    nfcDisponible().then(setHayNfc);
    return () => cancelarNfc();
  }, []);

  const canjear = async (metodo: MetodoValidacion, codigo: string) => {
    if (procesando.current) return;
    procesando.current = true;
    setModo('enviando');
    setError(null);
    try {
      const r = await api(`/entregas/${id}/canje`, { method: 'POST', body: { metodo, codigo } });
      setExito({ xp: r.entrega.xpOtorgada, racha: r.rachaActual });
    } catch (e: any) {
      setError(e.message);
      setModo('elegir');
    } finally {
      procesando.current = false;
    }
  };

  const usarQr = async () => {
    setError(null);
    const p = permiso?.granted ? permiso : await pedirPermiso();
    if (!p.granted) return setError('Necesitamos la cámara para leer el QR del tacho');
    setModo('qr');
  };

  const usarNfc = async () => {
    setError(null);
    setModo('nfc');
    try {
      const token = await leerTokenNfc();
      await canjear('NFC', token);
    } catch (e: any) {
      setError(e.message ?? 'No se pudo leer el sticker');
      setModo('elegir');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header titulo="Validar en el tacho" atras />
      <View style={styles.contenido}>
        {modo === 'elegir' && (
          <>
            <Text style={{ fontSize: 60 }}>🗑️</Text>
            <Text style={styles.medio}>Tirá el residuo en el tacho y validá tu reciclaje</Text>
            <Boton titulo="📶 Acercar al sticker NFC" onPress={usarNfc} deshabilitado={!hayNfc} estilo={styles.ancho} />
            {!hayNfc && <Text style={styles.chico}>NFC no disponible (Expo Go, celular sin NFC o NFC apagado). Usá el QR.</Text>}
            <Boton titulo="🔳 Escanear código QR" onPress={usarQr} estilo={styles.ancho} />
          </>
        )}

        {modo === 'nfc' && (
          <>
            <Text style={{ fontSize: 80 }}>📱</Text>
            <Text style={styles.medio}>Acercá la parte de atrás del celular al sticker NFC del tacho…</Text>
            <Boton titulo="Cancelar" variante="secundario" onPress={() => { cancelarNfc(); setModo('elegir'); }} />
          </>
        )}

        {modo === 'qr' && (
          <>
            <View style={styles.marco}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => canjear('QR', data)}
              />
            </View>
            <Text style={styles.medio}>Apuntá al código QR pegado en el tacho</Text>
            <Boton titulo="Cancelar" variante="secundario" onPress={() => setModo('elegir')} />
          </>
        )}

        {modo === 'enviando' && <Text style={styles.medio}>Validando…</Text>}

        <ErrorTexto texto={error} />
      </View>
      <Celebracion
        visible={!!exito}
        titulo={`+${exito?.xp ?? 50} XP`}
        subtitulo={`¡Reciclaje validado! Racha: ${exito?.racha ?? 0} 🔥\nInvertí tu XP en tus avatares.`}
        onCerrar={() => {
          setExito(null);
          router.replace('/(tabs)');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  medio: { fontSize: 18, textAlign: 'center' },
  chico: { fontSize: 12, color: colores.textoSuave, textAlign: 'center' },
  ancho: { alignSelf: 'stretch' },
  marco: { width: '80%', aspectRatio: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000' },
});
