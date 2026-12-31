import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { crearEstilos, useColores } from '../../theme';
import { useMovimientoReducido } from '../../hooks/useMovimientoReducido';
import { obtenerModelo } from './modelos';
import type { ConfigEscena, PropsEscena3D } from './tipos';
import VisorEscena from './VisorEscena';

/** Crece con la etapa, pero en la etapa 4 (escala 1) el modelo sigue entrando completo en el encuadre. */
export const escalaDe = (etapa: number) => 0.88 + (Math.max(1, Math.min(4, etapa)) - 1) * 0.04;

/**
 * Modelo 3D interactivo (se puede girar y tocar). Es la única puerta de entrada al 3D: carga el modelo,
 * muestra la espera o el error, y deja el dibujo en manos del motor de cada plataforma (VisorEscena).
 */
export default function Escena3D(props: PropsEscena3D) {
  // Otro modelo = otra escena
  return <Escena key={props.modelo} {...props} />;
}

function Escena({ modelo, etapa, ancho, alto, margen = 1.06, controles = false, circulo = false, activa = true, espera, demora = 0, onTocar }: PropsEscena3D) {
  const colores = useColores();
  const styles = useStyles();
  const reducido = useMovimientoReducido();
  const enFoco = useIsFocused(); // las pestañas ocultas siguen montadas: sin esto seguirían animando
  /** `undefined` = todavía se está leyendo. */
  const [gltf, setGltf] = useState<string | null | undefined>(undefined);
  const [cargada, setCargada] = useState(false);
  const [encendida, setEncendida] = useState(demora <= 0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerModelo(modelo).then(
      (g) => vigente && setGltf(g),
      (e) => {
        console.warn('[Escena3D]', modelo, e);
        if (vigente) setError(e?.message ?? 'Error preparando modelo 3D');
      },
    );
    return () => {
      vigente = false;
    };
  }, [modelo]);

  useEffect(() => {
    if (encendida) return;
    const t = setTimeout(() => setEncendida(true), demora);
    return () => clearTimeout(t);
  }, [encendida, demora]);

  const config = useMemo<ConfigEscena>(
    () => ({ escala: escalaDe(etapa), margen, controles, circulo, reducido, activa: activa && enFoco }),
    [etapa, margen, controles, circulo, reducido, activa, enFoco],
  );

  const tamano = { width: ancho, height: alto };
  if (error)
    return (
      <View style={[styles.caja, styles.centro, tamano]}>
        <Text style={styles.error} numberOfLines={3}>{error}</Text>
      </View>
    );
  return (
    <View style={[styles.caja, tamano]}>
      {!cargada && (
        <View style={[StyleSheet.absoluteFill, styles.centro]} pointerEvents="none">
          {espera ?? <ActivityIndicator color={colores.primario} />}
        </View>
      )}
      {encendida && gltf !== undefined && (
        <VisorEscena
          modelo={modelo}
          gltf={gltf}
          config={config}
          onTocar={onTocar}
          onCargada={() => setCargada(true)}
          onError={(mensaje) => {
            console.warn('[Escena3D]', modelo, mensaje);
            setError(mensaje);
          }}
        />
      )}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  caja: { overflow: 'hidden', backgroundColor: 'transparent' },
  centro: { alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 10, color: colores.textoSuave, textAlign: 'center', fontWeight: '600' },
}));
