import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { api, ApiError, subirArchivo } from '../../src/api/client';
import type { Entrega, EstadoRecreo } from '../../src/api/types';
import Header from '../../src/components/Header';
import LoboMarino from '../../src/components/LoboMarino';
import { Boton } from '../../src/components/Ui';
import { colores } from '../../src/theme';

type Paso = 'verificando' | 'cerrado' | 'permiso' | 'camara' | 'error' | 'analizando' | 'resultado';

/**
 * Captura de residuos (diseño 4).
 * - Sólo se habilita durante un recreo activo según la hora del servidor (regla 2).
 * - Sólo usa la cámara en vivo: no hay acceso a la galería (regla 3).
 */
export default function Escanear() {
  const enFoco = useIsFocused();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [paso, setPaso] = useState<Paso>('verificando');
  const [recreo, setRecreo] = useState<EstadoRecreo | null>(null);
  const [error, setError] = useState('No se pudo conectar con la cámara');
  const [foto, setFoto] = useState<string | null>(null);
  const [entrega, setEntrega] = useState<Entrega | null>(null);
  const [lista, setLista] = useState(false);
  const camara = useRef<CameraView>(null);

  const iniciar = useCallback(async () => {
    setPaso('verificando');
    setFoto(null);
    setEntrega(null);
    setLista(false);
    try {
      const r = await api<EstadoRecreo>('/recreos/estado');
      setRecreo(r);
      if (!r.activo) return setPaso('cerrado');
      let p = permiso;
      if (!p?.granted) p = await pedirPermiso();
      if (!p.granted) return setPaso('permiso');
      setPaso('camara');
    } catch (e: any) {
      setError(e.message);
      setPaso('error');
    }
  }, [permiso, pedirPermiso]);

  useEffect(() => {
    if (enFoco) iniciar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enFoco]);

  const capturar = async () => {
    if (!camara.current || !lista) return;
    try {
      const f = await camara.current.takePictureAsync({ quality: 0.45, skipProcessing: true });
      if (!f?.uri) throw new Error('No se pudo tomar la foto');
      setFoto(f.uri);
      setPaso('analizando');
      const e = await subirArchivo<Entrega>('/entregas', 'foto', f.uri);
      setEntrega(e);
      setPaso('resultado');
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 422 && e.data) {
        setEntrega(e.data as Entrega);
        setPaso('resultado');
        return;
      }
      setError(e.message ?? 'Sucedió un error');
      setPaso('error');
    }
  };

  const volver = () => router.navigate('/(tabs)');

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header />
      <View style={styles.contenido}>
        {paso === 'verificando' && (
          <>
            <View style={styles.marco}><Text style={styles.puntos}>• • •</Text></View>
            <Text style={styles.chico}>conectando cámara</Text>
            <Text style={styles.medio}>Espere por favor</Text>
            <Boton titulo="Cancelar" variante="secundario" onPress={volver} />
          </>
        )}

        {paso === 'cerrado' && (
          <>
            <LoboMarino tamano={170} tapado />
            <Text style={styles.medio}>La cámara se habilita durante el recreo</Text>
            {recreo?.minutosParaProximo != null ? (
              <Text style={styles.grande}>
                Faltan <Text style={{ fontWeight: '800' }}>{recreo.minutosParaProximo}</Text> min para el próximo recreo
                {recreo.proximo ? `\n(${recreo.proximo.nombre}, ${recreo.proximo.horaInicio.slice(0, 5)} hs)` : ''}
              </Text>
            ) : (
              <Text style={styles.chico}>Tu escuela todavía no tiene recreos configurados para tu turno.</Text>
            )}
            <Boton titulo="Actualizar" onPress={iniciar} />
            <Boton titulo="Volver al inicio" variante="secundario" onPress={volver} />
          </>
        )}

        {paso === 'permiso' && (
          <>
            <View style={styles.marco}><Text style={styles.puntos}>📷</Text></View>
            <Text style={styles.medio}>Necesitamos permiso para usar la cámara</Text>
            <Boton titulo="Dar permiso" onPress={iniciar} />
            <Boton titulo="Volver al inicio" variante="secundario" onPress={volver} />
          </>
        )}

        {paso === 'error' && (
          <>
            <View style={styles.marco}><Text style={styles.triste}>:(</Text></View>
            <Text style={styles.chico}>Sucedió un error</Text>
            <Text style={styles.medio}>{error}</Text>
            <Boton titulo="Reintentar" onPress={iniciar} />
            <Boton titulo="Volver al inicio" variante="secundario" onPress={volver} />
          </>
        )}

        {paso === 'camara' && enFoco && (
          <>
            <View style={[styles.marco, styles.marcoCamara]}>
              <CameraView
                ref={camara}
                style={StyleSheet.absoluteFill}
                facing="back"
                onCameraReady={() => setLista(true)}
                onMountError={(e) => {
                  setError(e.message || 'No se pudo conectar con la cámara');
                  setPaso('error');
                }}
              />
            </View>
            <Text style={styles.chico}>
              {recreo?.recreoActual?.nombre} · quedan {recreo?.minutosRestantes} min
            </Text>
            <Text style={styles.medio}>Encuadrá el residuo seco (botella, lata, cartón…)</Text>
            <Boton titulo={lista ? 'Tomar foto' : 'Preparando…'} deshabilitado={!lista} onPress={capturar} />
          </>
        )}

        {paso === 'analizando' && (
          <>
            <View style={styles.marco}>{foto && <Image source={{ uri: foto }} style={StyleSheet.absoluteFill} />}</View>
            <Text style={styles.chico}>En análisis</Text>
            <Text style={styles.medio}>La inteligencia artificial está revisando tu residuo…</Text>
          </>
        )}

        {paso === 'resultado' && entrega && (
          <>
            {entrega.estado === 'Pendiente' ? (
              <>
                <LoboMarino tamano={150} mensaje="¡Muy bien!" />
                <Text style={styles.ok}>¡Residuo aprobado!</Text>
                <Text style={styles.medio}>Material: {entrega.materialDetectado}</Text>
                <Text style={styles.chico}>
                  Llevalo al tacho y validá con NFC o QR para sumar +50 XP.
                  {entrega.expiraEn ? ` Tenés hasta las ${new Date(entrega.expiraEn).toLocaleTimeString().slice(0, 5)}.` : ''}
                </Text>
                <Boton titulo="Validar en el tacho" onPress={() => router.push(`/canje/${entrega.id}`)} />
              </>
            ) : (
              <>
                <View style={styles.marco}><Text style={styles.triste}>:(</Text></View>
                <Text style={styles.medio}>Entrega rechazada</Text>
                <Text style={styles.chico}>{entrega.motivoRechazo}</Text>
                <Boton titulo="Intentar de nuevo" onPress={iniciar} />
              </>
            )}
            <Boton titulo="Volver al inicio" variante="secundario" onPress={volver} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  marco: {
    width: '78%', aspectRatio: 0.85, borderRadius: 18, borderWidth: 1.5, borderColor: colores.grisOscuro,
    backgroundColor: colores.fondoSuave, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  marcoCamara: { aspectRatio: 0.75, backgroundColor: '#000' },
  puntos: { fontSize: 36, letterSpacing: 6, color: colores.grisOscuro },
  triste: { fontSize: 56, color: colores.grisOscuro },
  chico: { fontSize: 12, color: colores.textoSuave, textAlign: 'center' },
  medio: { fontSize: 18, textAlign: 'center' },
  grande: { fontSize: 18, textAlign: 'center' },
  ok: { fontSize: 26, fontWeight: '800', color: colores.verdeFuerte },
});
