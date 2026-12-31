import { useMemo, useState } from 'react';
import { FlatList, Image, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { abrir } from '../../src/lib/navegacion';
import {
  ChevronRight, CircleCheck, CircleX, Hourglass, ListFilter, MapPin, Recycle, Sparkles, type LucideIcon,
} from 'lucide-react-native';
import { urlArchivo } from '../../src/api/client';
import { entregasApi } from '../../src/api/servicios';
import type { Entrega, EstadoEntrega } from '../../src/api/types';
import Encabezado from '../../src/components/Encabezado';
import { Aparecer, EsqueletoPantalla, MenuDesplegable, EstadoVacio, Insignia, MensajeError, Presionable, Texto } from '../../src/components/ui';
import AvisoSinActualizar from '../../src/components/AvisoSinActualizar';
import { useCarga } from '../../src/hooks/useCarga';
import { crearEstilos, espacio, type Paleta, radio, useColores } from '../../src/theme';

const estadoDe = (colores: Paleta): Record<EstadoEntrega, { texto: string; color: string; fondo: string; icono: LucideIcon }> => ({
  EnAnalisis: { texto: 'En análisis', color: colores.info, fondo: colores.infoSuave, icono: Sparkles },
  Pendiente: { texto: 'Por validar', color: colores.aviso, fondo: colores.avisoSuave, icono: Hourglass },
  Canjeado: { texto: 'Canjeado', color: colores.exito, fondo: colores.exitoSuave, icono: CircleCheck },
  Rechazado: { texto: 'Rechazado', color: colores.peligro, fondo: colores.peligroSuave, icono: CircleX },
});

type Filtro = EstadoEntrega | 'Todos';
const FILTROS: { valor: Filtro; texto: string; icono: LucideIcon }[] = [
  { valor: 'Todos', texto: 'Todos', icono: ListFilter },
  { valor: 'Pendiente', texto: 'Por validar', icono: Hourglass },
  { valor: 'Canjeado', texto: 'Canjeados', icono: CircleCheck },
  { valor: 'Rechazado', texto: 'Rechazados', icono: CircleX },
];

/** Historial cronológico de entregas (regla 9). Las pendientes se pueden validar desde acá. */
export default function Historial() {
  const colores = useColores();
  const styles = useStyles();
  const { datos, error, cargando, refrescando, sinActualizar, recargar } = useCarga('historial', entregasApi.historial);
  const [filtro, setFiltro] = useState<Filtro>('Todos');
  const items = useMemo(() => (datos ?? []).filter((e) => filtro === 'Todos' || e.estado === filtro), [datos, filtro]);
  const xpTotal = useMemo(() => (datos ?? []).reduce((s, e) => s + e.xpOtorgada, 0), [datos]);

  const renderItem = ({ item, index }: { item: Entrega; index: number }) => {
    const est = estadoDe(colores)[item.estado];
    const pendiente = item.estado === 'Pendiente';
    return (
      <Aparecer indice={index}>
        <Presionable
          disabled={!pendiente}
          atenuar={false}
          vibrar={pendiente}
          onPress={() => abrir(`/canje/${item.id}`)}
          style={[styles.fila, pendiente && styles.filaPendiente]}
          accessibilityRole={pendiente ? 'button' : undefined}
          accessibilityLabel={`${item.materialDetectado ?? 'Residuo'}, ${est.texto}`}
        >
          {item.fotoUrl ? (
            <Image source={{ uri: urlArchivo(item.fotoUrl) }} style={styles.foto} />
          ) : (
            <View style={[styles.foto, styles.sinFoto]}><Recycle size={24} color={colores.primario} /></View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Texto variante="cuerpoFuerte" numberOfLines={1}>{item.materialDetectado ?? 'Residuo'}</Texto>
            <Texto variante="mini" color={colores.textoSuave}>
              {new Date(item.fechaHora).toLocaleDateString()} · {new Date(item.fechaHora).toLocaleTimeString().slice(0, 5)}
            </Texto>
            {item.tacho && (
              <View style={styles.tacho}>
                <MapPin size={12} color={colores.textoSuave} />
                <Texto variante="mini" color={colores.textoSuave}>{item.tacho} · {item.metodoValidacion}</Texto>
              </View>
            )}
            {item.motivoRechazo && <Texto variante="mini" color={colores.peligro}>{item.motivoRechazo}</Texto>}
            {pendiente && <Texto variante="mini" color={colores.aviso}>Tocá para validar en el tacho</Texto>}
          </View>
          <View style={{ alignItems: 'flex-end', gap: espacio.xs }}>
            <Insignia texto={est.texto} icono={est.icono} color={est.color} fondo={est.fondo} />
            {item.xpOtorgada > 0 && <Texto variante="cuerpoFuerte" color={colores.acentoOscuro}>+{item.xpOtorgada} XP</Texto>}
            {pendiente && <ChevronRight size={18} color={colores.aviso} />}
          </View>
        </Presionable>
      </Aparecer>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Mis entregas" subtitulo={datos ? `${datos.length} entregas · ${xpTotal} XP ganada` : undefined} />
      <AvisoSinActualizar desde={sinActualizar} />
      <View style={styles.filtros}>
        <MenuDesplegable
          etiqueta="Mostrar"
          valor={filtro}
          onCambiar={setFiltro}
          opciones={FILTROS.map((f) => ({
            ...f,
            cantidad: (datos ?? []).filter((e) => f.valor === 'Todos' || e.estado === f.valor).length,
          }))}
        />
      </View>
      {cargando && !datos ? (
        <EsqueletoPantalla tarjetas={5} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(e) => String(e.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.lista}
          refreshControl={<RefreshControl refreshing={refrescando} onRefresh={recargar} colors={[colores.primario]} />}
          ListHeaderComponent={<MensajeError texto={error} onReintentar={recargar} />}
          ListEmptyComponent={
            <EstadoVacio
              icono={Recycle}
              titulo={filtro === 'Todos' ? 'Todavía no escaneaste' : 'Nada por acá'}
              texto="Esperá el recreo y tocá el botón Escanear para empezar."
              accion="Ir a escanear"
              onAccion={() => router.navigate('/(tabs)/escanear')}
            />
          }
        />
      )}
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  filtros: { paddingHorizontal: espacio.lg, paddingTop: espacio.md, zIndex: 10 },
  lista: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl, flexGrow: 1 },
  fila: {
    flexDirection: 'row', gap: espacio.md, alignItems: 'center', padding: espacio.md,
    backgroundColor: colores.superficie, borderRadius: radio.lg, borderWidth: 1, borderColor: colores.borde,
  },
  filaPendiente: { borderColor: colores.secundarioClaro, backgroundColor: colores.infoSuave },
  foto: { width: 60, height: 60, borderRadius: radio.md },
  sinFoto: { backgroundColor: colores.primarioSuave, alignItems: 'center', justifyContent: 'center' },
  tacho: { flexDirection: 'row', alignItems: 'center', gap: 4 },
}));

