import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { colores, radio } from '../theme';

export function Boton({
  titulo,
  onPress,
  variante = 'primario',
  cargando,
  deshabilitado,
  estilo,
}: {
  titulo: string;
  onPress?: () => void;
  variante?: 'primario' | 'secundario' | 'texto' | 'peligro';
  cargando?: boolean;
  deshabilitado?: boolean;
  estilo?: StyleProp<ViewStyle>;
}) {
  const fondo = { primario: colores.verde, secundario: colores.gris, texto: 'transparent', peligro: '#F6D4CF' }[variante];
  return (
    <Pressable
      onPress={onPress}
      disabled={deshabilitado || cargando}
      style={({ pressed }) => [
        styles.boton,
        { backgroundColor: fondo, opacity: deshabilitado ? 0.5 : pressed ? 0.8 : 1 },
        variante === 'texto' && { paddingVertical: 6 },
        estilo,
      ]}
    >
      {cargando ? (
        <ActivityIndicator color={colores.texto} />
      ) : (
        <Text
          style={[
            styles.botonTexto,
            variante === 'texto' && { textDecorationLine: 'underline', fontSize: 15 },
            variante === 'peligro' && { color: colores.rojo },
          ]}
        >
          {titulo}
        </Text>
      )}
    </Pressable>
  );
}

export function Campo({ etiqueta, ...props }: TextInputProps & { etiqueta: string }) {
  return (
    <View style={{ gap: 4, width: '100%' }}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <TextInput placeholderTextColor={colores.grisOscuro} style={styles.input} {...props} />
    </View>
  );
}

export function Tarjeta({ children, estilo }: { children: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tarjeta, estilo]}>{children}</View>;
}

export function BarraProgreso({ valor, alto = 12, color = colores.texto }: { valor: number; alto?: number; color?: string }) {
  return (
    <View style={[styles.barra, { height: alto, borderRadius: alto / 2 }]}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, valor)) * 100)}%`, height: '100%', backgroundColor: color, borderRadius: alto / 2 }} />
    </View>
  );
}

export function Separador({ texto }: { texto: string }) {
  return (
    <View style={styles.separador}>
      <Text style={{ color: colores.textoSuave }}>{texto}</Text>
    </View>
  );
}

export function Cargando() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
      <ActivityIndicator size="large" color={colores.marron} />
    </View>
  );
}

export function ErrorTexto({ texto }: { texto?: string | null }) {
  if (!texto) return null;
  return <Text style={{ color: colores.rojo, textAlign: 'center' }}>{texto}</Text>;
}

const styles = StyleSheet.create({
  boton: { paddingVertical: 12, paddingHorizontal: 24, borderRadius: radio.chico, alignItems: 'center', justifyContent: 'center', minWidth: 160 },
  botonTexto: { fontSize: 20, color: colores.texto },
  etiqueta: { fontSize: 14, color: colores.textoSuave },
  input: { backgroundColor: colores.fondoSuave, borderRadius: radio.chico, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colores.texto },
  tarjeta: { backgroundColor: colores.gris, borderRadius: radio.medio, padding: 14 },
  barra: { width: '100%', backgroundColor: '#fff', overflow: 'hidden', borderWidth: 1, borderColor: colores.grisMedio },
  separador: { borderTopWidth: 1, borderColor: colores.grisMedio, alignItems: 'center', paddingTop: 6, marginVertical: 8 },
});
