import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Info, Nfc, QrCode, Settings, Smartphone, Trash2, X } from 'lucide-react-native';
import { entregasApi } from '../../src/api/servicios';
import type { MetodoValidacion } from '../../src/api/types';
import Celebracion from '../../src/components/Celebracion';
import Encabezado from '../../src/components/Encabezado';
import MarcoCamara from '../../src/components/MarcoCamara';
import { Aparecer, Boton, Cargando, MensajeError, Tarjeta, Texto } from '../../src/components/ui';
import { useMovimientoReducido } from '../../src/hooks/useMovimientoReducido';
import {
  abrirAjustesNfc, cancelarNfc, ErrorNfc, escucharCambiosNfc, estadoNfc, leerTokenNfc, type EstadoNfc,
} from '../../src/lib/nfc';
import { crearEstilos, espacio, radio, useColores } from '../../src/theme';

const AYUDA_NFC: Record<Exclude<EstadoNfc, 'listo'>, string> = {
  apagado: 'El NFC del celular está apagado. Activalo para validar acercando el celular.',
  'no-soportado': 'Este celular no tiene NFC. Usá el código QR del tacho.',
  'expo-go': 'En Expo Go el NFC no funciona (necesita el APK). Usá el código QR.',
  web: 'Este navegador no puede leer NFC (sólo Chrome en Android lo permite). Usá el código QR del tacho.',
};

/** Ondas animadas que invitan a acercar el celular al sticker. */
function OndasNfc() {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const ondas = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (reducido) return;
    const anims = ondas.map((o, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 500),
          Animated.timing(o, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [ondas, reducido]);

  return (
    <View style={styles.ondas}>
      {ondas.map((o, i) => (
        <Animated.View
          key={i}
          style={[
            styles.onda,
            {
              opacity: o.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
              transform: [{ scale: o.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.6] }) }],
            },
          ]}
        />
      ))}
      <View style={styles.ondaCentro}>
        <Smartphone size={48} color={colores.textoInverso} />
      </View>
    </View>
  );
}

/** Canje presencial en el tacho: acercar al sticker NFC o escanear el QR (regla 4). */
export default function Canje() {
  const colores = useColores();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [modo, setModo] = useState<'elegir' | 'qr' | 'nfc' | 'enviando'>('elegir');
  const [nfc, setNfc] = useState<EstadoNfc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codigoLeido, setCodigoLeido] = useState<string | null>(null);
  const [exito, setExito] = useState<{ xp: number; racha: number } | null>(null);
  const procesando = useRef(false);

  const revisarNfc = useCallback(() => {
    estadoNfc().then(setNfc);
  }, []);

  // Revisa el NFC al entrar, cuando se enciende/apaga y al volver de los ajustes del sistema
  useEffect(() => {
    revisarNfc();
    const quitar = escucharCambiosNfc(revisarNfc);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && revisarNfc());
    return () => {
      quitar();
      sub.remove();
      cancelarNfc();
    };
  }, [revisarNfc]);

  const canjear = async (metodo: MetodoValidacion, codigo: string) => {
    if (procesando.current) return;
    procesando.current = true;
    setModo('enviando');
    setError(null);
    setCodigoLeido(codigo);
    try {
      const r = await entregasApi.canjear(id, metodo, codigo);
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
    setCodigoLeido(null);
    setModo('nfc');
    try {
      const token = await leerTokenNfc();
      await canjear('NFC', token);
    } catch (e: any) {
      if (!(e instanceof ErrorNfc && e.cancelado)) setError(e.message ?? 'No se pudo leer el sticker');
      setModo('elegir');
      revisarNfc();
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Validar en el tacho" subtitulo="Último paso para sumar XP" atras />
      <ScrollView contentContainerStyle={styles.contenido}>
        {modo === 'elegir' && (
          <Aparecer estilo={styles.columna}>
            <View style={styles.tacho}>
              <Trash2 size={56} color={colores.primario} />
            </View>
            <Texto variante="h2" centrado>Tirá el residuo en el tacho y validá tu escaneo</Texto>

            {nfc === null ? (
              <Cargando />
            ) : (
              <Tarjeta estilo={styles.opcion}>
                <View style={styles.opcionCabecera}>
                  <View style={[styles.opcionIcono, { backgroundColor: colores.secundarioSuave }]}>
                    <Nfc size={26} color={colores.secundario} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Texto variante="h3">Sticker NFC</Texto>
                    <Texto variante="chico" color={colores.textoSuave}>Acercá el celular al sticker del tacho</Texto>
                  </View>
                </View>
                {nfc === 'listo' ? (
                  <Boton titulo="Acercar al sticker" icono={Nfc} variante="secundario" onPress={usarNfc} anchoCompleto />
                ) : (
                  <>
                    <View style={styles.ayuda}>
                      <Info size={16} color={colores.info} />
                      <Texto variante="mini" color={colores.info} style={{ flex: 1 }}>{AYUDA_NFC[nfc]}</Texto>
                    </View>
                    {nfc === 'apagado' && (
                      <Boton titulo="Activar NFC" icono={Settings} variante="contorno" onPress={abrirAjustesNfc} anchoCompleto />
                    )}
                  </>
                )}
              </Tarjeta>
            )}

            <Tarjeta estilo={styles.opcion}>
              <View style={styles.opcionCabecera}>
                <View style={[styles.opcionIcono, { backgroundColor: colores.primarioSuave }]}>
                  <QrCode size={26} color={colores.primario} />
                </View>
                <View style={{ flex: 1 }}>
                  <Texto variante="h3">Código QR</Texto>
                  <Texto variante="chico" color={colores.textoSuave}>Escaneá el QR pegado en el tacho</Texto>
                </View>
              </View>
              <Boton titulo="Escanear QR" icono={QrCode} onPress={usarQr} anchoCompleto />
            </Tarjeta>
          </Aparecer>
        )}

        {modo === 'nfc' && (
          <Aparecer estilo={styles.columna}>
            <OndasNfc />
            <Texto variante="h2" centrado>Acercá la parte de atrás del celular al sticker NFC</Texto>
            <Texto variante="chico" color={colores.textoSuave} centrado>Mantenelo quieto un segundo hasta que vibre.</Texto>
            <Boton titulo="Cancelar" icono={X} variante="contorno" onPress={() => { cancelarNfc(); setModo('elegir'); }} />
          </Aparecer>
        )}

        {modo === 'qr' && (
          <View style={styles.columna}>
            <MarcoCamara proporcion={1}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => canjear('QR', data)}
              />
            </MarcoCamara>
            <Texto variante="h3" centrado>Apuntá al código QR del tacho</Texto>
            <Boton titulo="Cancelar" icono={X} variante="contorno" onPress={() => setModo('elegir')} />
          </View>
        )}

        {modo === 'enviando' && <Cargando texto="Validando…" />}

        <View style={{ gap: espacio.sm, marginTop: espacio.md }}>
          <MensajeError texto={error} />
          {error && codigoLeido && (
            <Texto variante="mini" color={colores.textoSuave} centrado selectable>
              Código leído: {codigoLeido} (pasáselo al administrador si el tacho es correcto)
            </Texto>
          )}
        </View>
      </ScrollView>
      <Celebracion
        visible={!!exito}
        titulo={`+${exito?.xp ?? 50} XP`}
        subtitulo={`¡Escaneo validado! Racha: ${exito?.racha ?? 0} días.\nInvertí tu XP en tus avatares.`}
        onCerrar={() => {
          setExito(null);
          router.replace('/(tabs)');
        }}
      />
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { flexGrow: 1, padding: espacio.xl, paddingBottom: espacio.xxxl },
  columna: { alignItems: 'center', gap: espacio.lg },
  tacho: {
    width: 104, height: 104, borderRadius: 52, backgroundColor: colores.primarioSuave,
    alignItems: 'center', justifyContent: 'center',
  },
  opcion: { alignSelf: 'stretch', gap: espacio.md },
  opcionCabecera: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
  opcionIcono: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  ayuda: {
    flexDirection: 'row', gap: espacio.sm, alignItems: 'flex-start', padding: espacio.sm,
    backgroundColor: colores.infoSuave, borderRadius: radio.sm,
  },
  ondas: { width: 200, height: 200, alignItems: 'center', justifyContent: 'center' },
  onda: { position: 'absolute', width: 160, height: 160, borderRadius: 80, backgroundColor: colores.secundarioClaro },
  ondaCentro: {
    width: 100, height: 100, borderRadius: 50, backgroundColor: colores.secundario,
    alignItems: 'center', justifyContent: 'center',
  },
}));
