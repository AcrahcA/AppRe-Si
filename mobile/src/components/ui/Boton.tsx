import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { crearEstilos, espacio, iconos, radio, sombras, tipografia, TOQUE_MINIMO, type Paleta, useColores } from '../../theme';
import { Presionable } from './Presionable';
import { Texto } from './Texto';

/**
 * Variantes según el manual de marca:
 * - primario: píldora rellena turquesa oscuro, texto blanco (la principal).
 * - contorno: píldora blanca con borde turquesa oscuro.
 * - secundario: cyan de marca; acento: verde de marca (texto oscuro).
 * - claro / contornoClaro: para usar sobre fondos oscuros.
 */
type Variante =
  | 'primario' | 'contorno' | 'secundario' | 'acento' | 'suave' | 'peligro' | 'claro' | 'contornoClaro' | 'enlace';

const estilosDe = (colores: Paleta): Record<Variante, { fondo: string; texto: string; borde: string }> => ({
  primario: { fondo: colores.primario, texto: colores.textoInverso, borde: colores.primario },
  contorno: { fondo: colores.superficie, texto: colores.primario, borde: colores.primario },
  secundario: { fondo: colores.secundario, texto: colores.textoInverso, borde: colores.secundario },
  acento: { fondo: colores.acento, texto: colores.textoSobreAcento, borde: colores.acento },
  suave: { fondo: colores.primarioSuave, texto: colores.primario, borde: colores.primarioSuave },
  peligro: { fondo: colores.peligroSuave, texto: colores.peligro, borde: colores.peligroSuave },
  claro: { fondo: colores.superficie, texto: colores.primario, borde: colores.superficie },
  // para fondos de marca (siempre oscuros), en cualquier tema
  contornoClaro: { fondo: 'transparent', texto: colores.marcaTexto, borde: 'rgba(255,255,255,0.75)' },
  enlace: { fondo: 'transparent', texto: colores.primario, borde: 'transparent' },
});

/** Botón píldora de la marca: texto en MAYÚSCULAS con Buenard, ícono opcional, carga y feedback táctil. */
export function Boton({
  titulo,
  onPress,
  variante = 'primario',
  icono: Icono,
  cargando,
  deshabilitado,
  tamano = 'normal',
  anchoCompleto,
  estilo,
  etiquetaAccesible,
}: {
  titulo: string;
  onPress?: () => void;
  variante?: Variante;
  icono?: LucideIcon;
  cargando?: boolean;
  deshabilitado?: boolean;
  tamano?: 'normal' | 'chico';
  anchoCompleto?: boolean;
  estilo?: StyleProp<ViewStyle>;
  etiquetaAccesible?: string;
}) {
  const styles = useStyles();
  const colores = useColores();
  const e = estilosDe(colores)[variante];
  const chico = tamano === 'chico';
  const enlace = variante === 'enlace';
  const relleno = !enlace && variante !== 'contorno' && variante !== 'contornoClaro';

  return (
    <Presionable
      onPress={onPress}
      disabled={deshabilitado || cargando}
      accessibilityRole="button"
      accessibilityLabel={etiquetaAccesible ?? titulo}
      accessibilityState={{ busy: !!cargando }}
      style={[
        styles.base,
        chico && styles.baseChica,
        anchoCompleto && { alignSelf: 'stretch' },
        relleno && variante === 'primario' && sombras.suave,
        { backgroundColor: e.fondo, borderColor: e.borde },
        estilo,
      ]}
    >
      <View style={[styles.fila, chico && styles.filaChica]}>
        {cargando ? (
          <ActivityIndicator color={e.texto} />
        ) : (
          <>
            {Icono && <Icono size={chico ? iconos.sm : iconos.md} color={e.texto} strokeWidth={2.2} />}
            <Texto
              color={e.texto}
              style={enlace ? styles.enlace : chico ? tipografia.botonChico : tipografia.boton}
            >
              {titulo}
            </Texto>
          </>
        )}
      </View>
    </Presionable>
  );
}

const useStyles = crearEstilos((colores) => ({
  base: { borderRadius: radio.pill, minHeight: TOQUE_MINIMO + 4, borderWidth: 1.5, justifyContent: 'center' },
  baseChica: { minHeight: 40 },
  fila: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm,
    paddingVertical: espacio.md, paddingHorizontal: espacio.xl,
  },
  filaChica: { paddingVertical: espacio.sm - 2, paddingHorizontal: espacio.lg, gap: espacio.xs },
  enlace: { ...tipografia.h3, textDecorationLine: 'underline' },
}));
