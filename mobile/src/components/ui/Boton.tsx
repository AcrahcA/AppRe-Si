import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { LucideIcon } from 'lucide-react-native';
import { colores, degradados, espacio, iconos, radio, sombras, TOQUE_MINIMO } from '../../theme';
import { Presionable } from './Presionable';
import { Texto } from './Texto';

type Variante = 'primario' | 'secundario' | 'acento' | 'suave' | 'peligro' | 'fantasma' | 'enlace';

const ESTILOS: Record<Variante, { fondo?: string; texto: string; borde?: string }> = {
  primario: { texto: colores.textoInverso },
  secundario: { fondo: colores.secundario, texto: colores.textoInverso },
  acento: { fondo: colores.acento, texto: colores.textoSobreAcento },
  suave: { fondo: colores.primarioSuave, texto: colores.primarioOscuro },
  peligro: { fondo: colores.peligroSuave, texto: colores.peligro },
  fantasma: { fondo: colores.superficie, texto: colores.primarioOscuro, borde: colores.bordeFuerte },
  enlace: { texto: colores.primarioOscuro },
};

/** Botón principal de la app: degradado verde, ícono opcional, estado de carga y feedback táctil. */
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
  const e = ESTILOS[variante];
  const chico = tamano === 'chico';
  const contenido = (
    <View style={[styles.fila, chico && styles.filaChica]}>
      {cargando ? (
        <ActivityIndicator color={e.texto} />
      ) : (
        <>
          {Icono && <Icono size={chico ? iconos.sm : iconos.md} color={e.texto} strokeWidth={2.2} />}
          <Texto
            variante={chico ? 'chico' : 'boton'}
            color={e.texto}
            style={[variante === 'enlace' && styles.subrayado, chico && { fontFamily: 'Nunito_800ExtraBold' }]}
          >
            {titulo}
          </Texto>
        </>
      )}
    </View>
  );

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
        variante !== 'enlace' && variante !== 'fantasma' && sombras.suave,
        { backgroundColor: e.fondo ?? 'transparent', borderColor: e.borde ?? 'transparent' },
        estilo,
      ]}
    >
      {variante === 'primario' ? (
        <LinearGradient colors={degradados.boton} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.degradado}>
          {contenido}
        </LinearGradient>
      ) : (
        contenido
      )}
    </Presionable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radio.md, minHeight: TOQUE_MINIMO, borderWidth: 1.5, overflow: 'hidden', justifyContent: 'center' },
  baseChica: { minHeight: 40, borderRadius: radio.sm },
  degradado: { flex: 1, justifyContent: 'center', borderRadius: radio.md },
  fila: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm,
    paddingVertical: espacio.md, paddingHorizontal: espacio.xl,
  },
  filaChica: { paddingVertical: espacio.sm, paddingHorizontal: espacio.md, gap: espacio.xs },
  subrayado: { textDecorationLine: 'underline' },
});
