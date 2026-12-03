import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, TextInputInstance, TextInputProps, View } from 'react-native';
import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { crearEstilos, espacio, fuentes, iconos, radio, TOQUE_MINIMO, useColores } from '../../theme';
import { Texto } from './Texto';
import { useFormularioTeclado } from './FormularioTeclado';

/** Campo de texto con etiqueta visible, ícono, borde de foco y mensaje de error junto al campo. */
export const Campo = forwardRef<TextInputInstance, TextInputProps & { etiqueta: string; icono?: LucideIcon; error?: string | null; ayuda?: string }>(
  function Campo({ etiqueta, icono: Icono, error, ayuda, secureTextEntry, onFocus, onBlur, style, ...props }, ref) {
  const colores = useColores();
  const styles = useStyles();
    const formulario = useFormularioTeclado();
    const [foco, setFoco] = useState(false);
    const [oculto, setOculto] = useState(true);
    const borde = error ? colores.peligro : foco ? colores.secundario : colores.borde;

    return (
      <View style={styles.contenedor}>
        <Texto variante="chico" color={colores.textoSuave}>{etiqueta}</Texto>
        <View style={[styles.caja, { borderColor: borde }, foco && styles.cajaFoco]}>
          {Icono && <Icono size={iconos.sm} color={foco ? colores.secundario : colores.textoSuave} />}
          <TextInput
            ref={ref}
            placeholderTextColor="#7E918C"
            accessibilityLabel={etiqueta}
            secureTextEntry={secureTextEntry && oculto}
            onFocus={(e) => {
              setFoco(true);
              formulario?.campoEnfocado();
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFoco(false);
              onBlur?.(e);
            }}
            style={[styles.input, style]}
            {...props}
          />
          {secureTextEntry && (
            <Pressable
              onPress={() => setOculto(!oculto)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={oculto ? 'Mostrar contraseña' : 'Ocultar contraseña'}
            >
              {oculto ? <Eye size={iconos.sm} color={colores.textoSuave} /> : <EyeOff size={iconos.sm} color={colores.textoSuave} />}
            </Pressable>
          )}
        </View>
        {error ? (
          <Texto variante="mini" color={colores.peligro}>{error}</Texto>
        ) : ayuda ? (
          <Texto variante="mini" color={colores.textoSuave}>{ayuda}</Texto>
        ) : null}
      </View>
    );
  },
);

const useStyles = crearEstilos((colores) => ({
  contenedor: { gap: espacio.xs, width: '100%' },
  caja: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.sm, minHeight: TOQUE_MINIMO,
    backgroundColor: colores.superficie, borderRadius: radio.md, borderWidth: 1.5, paddingHorizontal: espacio.md,
  },
  cajaFoco: { backgroundColor: colores.superficie, shadowColor: colores.secundario, shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 2 },
  input: { flex: 1, fontFamily: fuentes.cuerpo, fontSize: 16, color: colores.texto, paddingVertical: espacio.sm },
}));
