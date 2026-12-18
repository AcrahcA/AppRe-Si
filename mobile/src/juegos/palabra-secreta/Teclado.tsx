import { memo, useEffect } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CornerDownLeft, Delete } from 'lucide-react-native';
import { crearEstilos, espacio, fuentes, radio, useColores } from '../../theme';
import { type Pista } from './logica';
import { coloresPista, NOMBRE_PISTA } from './Tablero';

/** Teclado en español (con Ñ). */
const FILAS = ['QWERTYUIOP'.split(''), 'ASDFGHJKLÑ'.split(''), ['ENVIAR', ...'ZXCVBNM'.split(''), 'BORRAR']];

const vibrar = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
};

/** Una tecla: sólo se vuelve a dibujar si cambia su color de pista o el tema. */
const Tecla = memo(function Tecla({ tecla, estado, deshabilitado, onLetra, onBorrar, onEnviar }: {
  tecla: string;
  estado?: Pista;
  deshabilitado?: boolean;
  onLetra: (l: string) => void;
  onBorrar: () => void;
  onEnviar: () => void;
}) {
  const colores = useColores();
  const styles = useStyles();
  const especial = tecla.length > 1;
  const c = estado ? coloresPista(colores)[estado] : null;
  const Icono = tecla === 'BORRAR' ? Delete : tecla === 'ENVIAR' ? CornerDownLeft : null;
  return (
    <Pressable
      disabled={deshabilitado}
      onPressIn={vibrar}
      onPress={() => (tecla === 'BORRAR' ? onBorrar() : tecla === 'ENVIAR' ? onEnviar() : onLetra(tecla))}
      accessibilityRole="button"
      accessibilityLabel={
        tecla === 'BORRAR' ? 'Borrar letra' : tecla === 'ENVIAR' ? 'Enviar palabra' : `${tecla}${estado ? `, ${NOMBRE_PISTA[estado]}` : ''}`
      }
      style={({ pressed }) => [
        styles.tecla,
        especial && styles.especial,
        c && { backgroundColor: c.fondo, borderColor: c.fondo },
        pressed && styles.apretada,
      ]}
    >
      {Icono ? (
        <Icono size={22} color={colores.textoInverso} />
      ) : (
        <Text style={[styles.letra, { color: c?.texto ?? colores.texto }]}>{tecla}</Text>
      )}
    </Pressable>
  );
});

function Teclado({ estados, onLetra, onBorrar, onEnviar, deshabilitado }: {
  estados: Record<string, Pista>;
  onLetra: (l: string) => void;
  onBorrar: () => void;
  onEnviar: () => void;
  deshabilitado?: boolean;
}) {
  const styles = useStyles();

  // En la versión web también se puede jugar con el teclado de la compu
  useEffect(() => {
    if (Platform.OS !== 'web' || deshabilitado) return;
    const alPresionar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') onEnviar();
      else if (e.key === 'Backspace') onBorrar();
      else if (/^[a-zñA-ZÑ]$/.test(e.key)) onLetra(e.key.toUpperCase());
      else return;
      e.preventDefault();
    };
    globalThis.addEventListener?.('keydown', alPresionar);
    return () => globalThis.removeEventListener?.('keydown', alPresionar);
  }, [onLetra, onBorrar, onEnviar, deshabilitado]);

  return (
    <View style={styles.teclado} accessibilityLabel="Teclado">
      {FILAS.map((fila, i) => (
        <View key={i} style={styles.fila}>
          {fila.map((tecla) => (
            <Tecla
              key={tecla}
              tecla={tecla}
              estado={estados[tecla]}
              deshabilitado={deshabilitado}
              onLetra={onLetra}
              onBorrar={onBorrar}
              onEnviar={onEnviar}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export default memo(Teclado);

const useStyles = crearEstilos((colores) => ({
  teclado: { gap: espacio.sm, paddingHorizontal: espacio.sm, alignSelf: 'stretch', maxWidth: 520, width: '100%', marginHorizontal: 'auto' },
  fila: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  tecla: {
    flex: 1, height: 54, borderRadius: radio.sm, backgroundColor: colores.superficieAlt,
    borderWidth: 1, borderColor: colores.borde, alignItems: 'center', justifyContent: 'center',
  },
  especial: { flex: 1.6, backgroundColor: colores.primario, borderColor: colores.primario },
  apretada: { opacity: 0.6, transform: [{ scale: 0.94 }] },
  letra: { fontFamily: fuentes.cuerpoExtra, fontSize: 18, lineHeight: 24, includeFontPadding: false },
}));
