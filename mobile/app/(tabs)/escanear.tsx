import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { abrir } from '../../src/lib/navegacion';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  Camera, CameraOff, CircleCheck, CircleX, Clock, House, Nfc, RefreshCw, Search, Sparkles, Sun, ZoomIn, ZoomOut,
} from 'lucide-react-native';
import { ApiError } from '../../src/api/client';
import { entregasApi, recreosApi } from '../../src/api/servicios';
import { prepararFotoParaIA } from '../../src/lib/foto';
import type { Entrega, EstadoPrevia, EstadoRecreo } from '../../src/api/types';
import { usePrevisualizacion } from '../../src/hooks/usePrevisualizacion';
import Encabezado from '../../src/components/Encabezado';
import LoboMarino from '../../src/components/LoboMarino';
import MarcoCamara from '../../src/components/MarcoCamara';
import RecuadroDeteccion from '../../src/components/RecuadroDeteccion';
import { Aparecer, Boton, Insignia, Presionable, Tarjeta, Texto } from '../../src/components/ui';
import { crearEstilos, espacio, sombras, useColores } from '../../src/theme';

type Paso = 'verificando' | 'cerrado' | 'permiso' | 'camara' | 'error' | 'analizando' | 'resultado';

/** Colores e ícono del aviso de la vista previa según lo que ve la cámara. */
function avisoDe(estado: EstadoPrevia | undefined, c: ReturnType<typeof useColores>) {
  switch (estado) {
    case 'listo':
      return { icono: CircleCheck, borde: c.primarioClaro, texto: c.primarioOscuro, fondo: c.primarioSuave };
    case 'acercar':
      return { icono: ZoomIn, borde: c.secundario, texto: c.secundario, fondo: c.secundarioSuave };
    case 'alejar':
      return { icono: ZoomOut, borde: c.secundario, texto: c.secundario, fondo: c.secundarioSuave };
    case 'pocoClaro':
      return { icono: Sun, borde: c.secundario, texto: c.secundario, fondo: c.secundarioSuave };
    case 'noReciclable':
    case 'sinResiduo':
      return { icono: CircleX, borde: c.peligro, texto: c.peligro, fondo: c.peligroSuave };
    default:
      return { icono: Search, borde: c.primarioClaro, texto: c.secundario, fondo: c.secundarioSuave };
  }
}

function IconoEstado({ icono: Icono, color, fondo }: { icono: typeof Camera; color: string; fondo: string }) {
  const styles = useStyles();
  return (
    <View style={[styles.iconoEstado, { backgroundColor: fondo }]}>
      <Icono size={44} color={color} />
    </View>
  );
}

/**
 * Captura de residuos (diseño 4).
 * - Sólo se habilita durante un recreo activo según la hora del servidor (regla 2).
 * - Sólo usa la cámara en vivo: no hay acceso a la galería (regla 3).
 */
export default function Escanear() {
  const colores = useColores();
  const styles = useStyles();
  const enFoco = useIsFocused();
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [paso, setPaso] = useState<Paso>('verificando');
  const [recreo, setRecreo] = useState<EstadoRecreo | null>(null);
  const [error, setError] = useState('No se pudo conectar con la cámara');
  const [foto, setFoto] = useState<string | null>(null);
  const [entrega, setEntrega] = useState<Entrega | null>(null);
  const [lista, setLista] = useState(false);
  const [capturando, setCapturando] = useState(false);
  const camara = useRef<CameraView>(null);
  // Detección en vivo: recuadro sobre el residuo y avisos (acercar, alejar, más luz…) mientras apunta
  const { previa, agotada, detener, seguir } = usePrevisualizacion(
    camara, paso === 'camara' && enFoco && lista && !capturando,
  );

  const iniciar = useCallback(async () => {
    setPaso('verificando');
    setFoto(null);
    setEntrega(null);
    setLista(false);
    setCapturando(false);
    try {
      const r = await recreosApi.estado();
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
    if (!camara.current || !lista || capturando) return;
    setCapturando(true);
    try {
      await detener(); // que no haya un cuadro de la vista previa en curso
      // Foto con buena calidad (la IA necesita nitidez) y procesada por la cámara para que la orientación sea correcta
      const f = await camara.current.takePictureAsync({ quality: 0.85, skipProcessing: false, shutterSound: false });
      if (!f?.uri) throw new Error('No se pudo tomar la foto');
      setFoto(f.uri);
      setPaso('analizando');
      // Se achica a 1280 px y se recomprime: sube ~10 veces más rápido y sin metadatos (GPS)
      const optimizada = await prepararFotoParaIA(f.uri, f.width, f.height);
      setEntrega(await entregasApi.crear(optimizada));
      setPaso('resultado');
    } catch (e: any) {
      // Fuera de recreo el backend responde 422 con la entrega rechazada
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
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Escanear" subtitulo="Fotografiá tu residuo seco" />
      <ScrollView contentContainerStyle={styles.contenido}>
        {paso === 'verificando' && (
          <Aparecer estilo={styles.centro}>
            <MarcoCamara>
              <ActivityIndicator size="large" color={colores.primarioClaro} />
            </MarcoCamara>
            <Texto variante="chico" color={colores.textoSuave}>Conectando cámara…</Texto>
            <Texto variante="h3" centrado>Esperá por favor</Texto>
            <Boton titulo="Cancelar" variante="contorno" onPress={volver} />
          </Aparecer>
        )}

        {paso === 'cerrado' && (
          <Aparecer estilo={styles.centro}>
            <LoboMarino tamano={160} tapado />
            <Texto variante="h2" centrado>La cámara se habilita en el recreo</Texto>
            <Tarjeta tono={colores.secundarioSuave} estilo={styles.reloj}>
              <Clock size={28} color={colores.secundario} />
              {recreo?.minutosParaProximo != null ? (
                <View style={{ flex: 1 }}>
                  <Texto variante="h2" color={colores.secundario}>Faltan {recreo.minutosParaProximo} min</Texto>
                  {recreo.proximo && (
                    <Texto variante="chico" color={colores.secundario}>
                      {recreo.proximo.nombre} · {recreo.proximo.horaInicio.slice(0, 5)} hs
                    </Texto>
                  )}
                </View>
              ) : (
                <Texto variante="chico" color={colores.secundario} style={{ flex: 1 }}>
                  Tu escuela todavía no tiene recreos configurados para tu turno.
                </Texto>
              )}
            </Tarjeta>
            <Boton titulo="Actualizar" icono={RefreshCw} onPress={iniciar} anchoCompleto />
            <Boton titulo="Volver al inicio" icono={House} variante="contorno" onPress={volver} anchoCompleto />
          </Aparecer>
        )}

        {paso === 'permiso' && (
          <Aparecer estilo={styles.centro}>
            <IconoEstado icono={CameraOff} color={colores.secundario} fondo={colores.secundarioSuave} />
            <Texto variante="h2" centrado>Necesitamos usar la cámara</Texto>
            <Texto variante="cuerpo" color={colores.textoSuave} centrado>
              La foto sólo se usa para verificar que el residuo sea válido.
            </Texto>
            <Boton titulo="Dar permiso" icono={Camera} onPress={iniciar} anchoCompleto />
            <Boton titulo="Volver al inicio" icono={House} variante="contorno" onPress={volver} anchoCompleto />
          </Aparecer>
        )}

        {paso === 'error' && (
          <Aparecer estilo={styles.centro}>
            <IconoEstado icono={CircleX} color={colores.peligro} fondo={colores.peligroSuave} />
            <Texto variante="chico" color={colores.textoSuave}>Sucedió un error</Texto>
            <Texto variante="h3" centrado>{error}</Texto>
            <Boton titulo="Reintentar" icono={RefreshCw} onPress={iniciar} anchoCompleto />
            <Boton titulo="Volver al inicio" icono={House} variante="contorno" onPress={volver} anchoCompleto />
          </Aparecer>
        )}

        {paso === 'camara' && enFoco && (
          <View style={styles.centro}>
            <MarcoCamara proporcion={0.75}>
              <CameraView
                ref={camara}
                style={StyleSheet.absoluteFill}
                facing="back"
                animateShutter={false}
                onCameraReady={() => setLista(true)}
                onMountError={(e) => {
                  setError(e.message || 'No se pudo conectar con la cámara');
                  setPaso('error');
                }}
              />
              <RecuadroDeteccion caja={previa?.caja ?? null} color={avisoDe(previa?.estado, colores).borde} />
            </MarcoCamara>
            <Insignia
              texto={`${recreo?.recreoActual?.nombre ?? 'Recreo'} · quedan ${recreo?.minutosRestantes ?? '?'} min`}
              icono={Clock}
              color={colores.primarioOscuro}
              fondo={colores.primarioSuave}
            />
            {previa ? (
              <View accessible accessibilityLiveRegion="polite" style={{ alignSelf: 'stretch', alignItems: 'center' }}>
                {(() => {
                  const a = avisoDe(previa.estado, colores);
                  return <Insignia texto={previa.mensaje} icono={a.icono} color={a.texto} fondo={a.fondo} />;
                })()}
                {previa.material && previa.estado !== 'noReciclable' && (
                  <Texto variante="mini" color={colores.textoSuave} centrado>Parece: {previa.material}</Texto>
                )}
              </View>
            ) : (
              <>
                <Texto variante="cuerpo" centrado>Encuadrá el residuo seco (botella, lata, cartón…)</Texto>
                <Texto variante="mini" color={colores.textoSuave} centrado>
                  Consejo: buena luz, el residuo solo y ocupando casi todo el marco.
                </Texto>
              </>
            )}
            {agotada && (
              <Boton titulo="Seguir detectando" icono={Search} variante="contorno" onPress={seguir} />
            )}
            <Presionable onPress={capturar} disabled={!lista || capturando} escala={0.9}
              style={[styles.disparador, previa?.estado === 'listo' && { borderColor: colores.primarioClaro }]}
              accessibilityRole="button" accessibilityLabel="Tomar foto">
              {lista ? <Camera size={34} color={colores.textoInverso} /> : <ActivityIndicator color={colores.textoInverso} />}
            </Presionable>
          </View>
        )}

        {paso === 'analizando' && (
          <View style={styles.centro}>
            <MarcoCamara escaneando>
              {foto && <Image source={{ uri: foto }} style={StyleSheet.absoluteFill} />}
            </MarcoCamara>
            <Insignia texto="En análisis" icono={Sparkles} color={colores.secundario} fondo={colores.secundarioSuave} />
            <Texto variante="h3" centrado>La inteligencia artificial está revisando tu residuo…</Texto>
          </View>
        )}

        {paso === 'resultado' && entrega && (
          <Aparecer estilo={styles.centro}>
            {entrega.estado === 'Pendiente' ? (
              <>
                <LoboMarino tamano={140} mensaje="¡Muy bien!" />
                <View style={styles.titulo}>
                  <CircleCheck size={30} color={colores.primario} />
                  <Texto variante="h1" color={colores.primario}>¡Residuo aprobado!</Texto>
                </View>
                <Insignia texto={entrega.materialDetectado ?? 'Residuo válido'} color={colores.primarioOscuro} fondo={colores.primarioSuave} />
                <Tarjeta tono={colores.secundarioSuave} estilo={{ alignSelf: 'stretch' }}>
                  <Texto variante="chico" color={colores.textoSobreAcento} centrado>
                    Llevalo al tacho y validá con NFC o QR para sumar +50 XP.
                    {entrega.expiraEn ? ` Tenés hasta las ${new Date(entrega.expiraEn).toLocaleTimeString().slice(0, 5)}.` : ''}
                  </Texto>
                </Tarjeta>
                <Boton titulo="Validar en el tacho" icono={Nfc} onPress={() => abrir(`/canje/${entrega.id}`)} anchoCompleto />
              </>
            ) : (
              <>
                <IconoEstado icono={CircleX} color={colores.peligro} fondo={colores.peligroSuave} />
                <Texto variante="h2" centrado>Entrega rechazada</Texto>
                <Texto variante="cuerpo" color={colores.textoSuave} centrado>{entrega.motivoRechazo}</Texto>
                <Boton titulo="Intentar de nuevo" icono={RefreshCw} onPress={iniciar} anchoCompleto />
              </>
            )}
            <Boton titulo="Volver al inicio" icono={House} variante="contorno" onPress={volver} anchoCompleto />
          </Aparecer>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { flexGrow: 1, padding: espacio.xl, paddingBottom: espacio.xxxl },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: espacio.md },
  iconoEstado: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  reloj: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, alignSelf: 'stretch' },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: espacio.sm },
  disparador: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: colores.primario, alignItems: 'center', justifyContent: 'center',
    borderWidth: 5, borderColor: colores.primarioSuave, ...sombras.media,
  },
}));
