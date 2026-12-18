import { memo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { X } from 'lucide-react-native';
import { crearEstilos, radio } from '../../theme';
import IconoLobo from './IconoLobo';
import type { Casilla, Tablero as TableroJuego } from './logica';

/**
 * Colores de las playas: tonos suaves de costa, distintos entre sí y con buen contraste
 * para el lobo y la ✕ (turquesa oscuro). Se usan iguales en tema claro y oscuro.
 * Las playas también se separan con bordes gruesos, así no dependen sólo del color.
 */
export const COLORES_PLAYA = ['#BFE3B4', '#A8DCD5', '#F6D6A8', '#F4B9B2', '#C9C3EC', '#F9E79F', '#B9D3F0', '#E2C6A8'];
const NOMBRES_PLAYA = ['verde', 'turquesa', 'arena', 'coral', 'lila', 'amarilla', 'celeste', 'marrón'];
const TINTA = '#0A2F22';
const CONFLICTO = '#B42318';

const Celda = memo(function Celda({
  f, c, playa, estado, conflicto, lado, bordes, onToque, terminado,
}: {
  f: number; c: number; playa: number; estado: Casilla; conflicto: boolean; lado: number;
  bordes: { arriba: boolean; abajo: boolean; izq: boolean; der: boolean };
  onToque: (f: number, c: number) => void; terminado: boolean;
}) {
  const styles = useStyles();
  const grueso = 1.5;
  const fino = 0.5;
  return (
    <Pressable
      onPress={() => onToque(f, c)}
      disabled={terminado}
      accessibilityRole="button"
      accessibilityLabel={`Fila ${f + 1}, columna ${c + 1}, playa ${NOMBRES_PLAYA[playa]}: ${
        estado === 'lobo' ? 'lobo marino' : estado === 'marca' ? 'marcada vacía' : 'libre'
      }${conflicto ? ', en conflicto' : ''}`}
      style={[
        styles.celda,
        {
          width: lado, height: lado, backgroundColor: COLORES_PLAYA[playa],
          borderTopWidth: bordes.arriba ? grueso : fino,
          borderBottomWidth: bordes.abajo ? grueso : fino,
          borderLeftWidth: bordes.izq ? grueso : fino,
          borderRightWidth: bordes.der ? grueso : fino,
        },
      ]}
    >
      {conflicto && <View style={styles.conflicto} />}
      {estado === 'lobo' && <IconoLobo tamano={lado * 0.78} />}
      {estado === 'marca' && <X size={lado * 0.32} color={TINTA} strokeWidth={2.5} />}
    </Pressable>
  );
});

/** Tablero cuadrado N×N. Tocar una casilla: libre → ✕ → lobo → libre. */
export default function Tablero({ tablero, casillas, malos, onToque, terminado }: {
  tablero: TableroJuego;
  casillas: Casilla[][];
  malos: Set<string>;
  onToque: (f: number, c: number) => void;
  terminado: boolean;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { n, playas } = tablero;
  const lado = Math.floor((Math.min(width, 460) - 32 - 6) / n);
  return (
    <View style={[styles.tablero, { width: lado * n + 6 }]} accessibilityLabel={`Tablero de ${n} por ${n}`}>
      {playas.map((fila, f) => (
        <View key={f} style={styles.fila}>
          {fila.map((p, c) => (
            <Celda
              key={c}
              f={f}
              c={c}
              playa={p}
              estado={casillas[f][c]}
              conflicto={malos.has(`${f},${c}`)}
              lado={lado}
              bordes={{
                arriba: f > 0 && playas[f - 1][c] !== p,
                abajo: f < n - 1 && playas[f + 1][c] !== p,
                izq: c > 0 && playas[f][c - 1] !== p,
                der: c < n - 1 && playas[f][c + 1] !== p,
              }}
              onToque={onToque}
              terminado={terminado}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const useStyles = crearEstilos(() => ({
  tablero: { borderWidth: 3, borderColor: TINTA, borderRadius: radio.sm, overflow: 'hidden', alignSelf: 'center' },
  fila: { flexDirection: 'row' },
  celda: { borderColor: TINTA, alignItems: 'center', justifyContent: 'center' },
  conflicto: {
    position: 'absolute', top: 2, left: 2, right: 2, bottom: 2, borderRadius: 6,
    borderWidth: 2.5, borderColor: CONFLICTO, backgroundColor: 'rgba(180,35,24,0.18)',
  },
}));
