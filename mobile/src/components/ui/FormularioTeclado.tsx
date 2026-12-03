import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard, KeyboardEvent, Platform, ScrollView, ScrollViewInstance, ScrollViewProps, StyleProp, TextInput, View, ViewStyle,
} from 'react-native';

/**
 * Formulario con scroll que convive bien con el teclado, sin "saltos".
 *
 * Por qué existe: en Android (edge-to-edge, RN 0.88) la ventana ya no se achica con el teclado.
 * Con softwareKeyboardLayoutMode "pan" Android corría TODA la ventana en cada campo enfocado y la volvía a su lugar
 * al pasar al siguiente: la pantalla "se volvía loca". En iOS, KeyboardAvoidingView + automaticallyAdjustKeyboardInsets
 * corregían dos veces.
 *
 * Cómo funciona:
 * - iOS: lo resuelve el sistema (automaticallyAdjustKeyboardInsets), sin nada más.
 * - Android: la ventana queda quieta ("resize" en app.json). Al abrirse el teclado se agrega abajo un espacio del
 *   alto del teclado (para poder llegar a los últimos campos) y, SOLO si el campo enfocado queda tapado,
 *   se desplaza lo justo para dejarlo visible. Si el campo ya se ve, no se mueve nada.
 */
const MARGEN = 24;

type Ctx = { campoEnfocado: () => void };
const ContextoFormulario = createContext<Ctx | null>(null);

/** Lo usa Campo para avisar que se enfocó (fuera de un FormularioTeclado no hace nada). */
export const useFormularioTeclado = () => useContext(ContextoFormulario);

export function FormularioTeclado({
  children,
  contentContainerStyle,
  ...props
}: ScrollViewProps & { children: ReactNode; contentContainerStyle?: StyleProp<ViewStyle> }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const desplazamiento = useRef(0);
  const topeTeclado = useRef<number | null>(null); // Y (en pantalla) del borde superior del teclado
  const [altoTeclado, setAltoTeclado] = useState(0);
  const esAndroid = Platform.OS === 'android';

  const asegurarVisible = useCallback(() => {
    const tope = topeTeclado.current;
    const campo = TextInput.State.currentlyFocusedInput?.() as any;
    if (tope == null || !campo?.measureInWindow) return;
    campo.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      const abajo = y + h + MARGEN;
      if (abajo > tope) {
        scroll.current?.scrollTo({ y: desplazamiento.current + (abajo - tope), animated: true });
      }
    });
  }, []);

  useEffect(() => {
    if (!esAndroid) return;
    const mostrar = Keyboard.addListener('keyboardDidShow', (e: KeyboardEvent) => {
      topeTeclado.current = e.endCoordinates.screenY;
      setAltoTeclado(e.endCoordinates.height);
      // se espera a que se dibuje el espacio extra antes de medir
      requestAnimationFrame(asegurarVisible);
    });
    const ocultar = Keyboard.addListener('keyboardDidHide', () => {
      topeTeclado.current = null;
      setAltoTeclado(0);
    });
    return () => {
      mostrar.remove();
      ocultar.remove();
    };
  }, [esAndroid, asegurarVisible]);

  // cambiar de campo con el teclado ya abierto: sólo se mueve si el nuevo campo queda tapado
  const campoEnfocado = useCallback(() => {
    if (esAndroid && topeTeclado.current != null) setTimeout(asegurarVisible, 50);
  }, [esAndroid, asegurarVisible]);

  const contexto = useMemo(() => ({ campoEnfocado }), [campoEnfocado]);

  return (
    <ContextoFormulario.Provider value={contexto}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        automaticallyAdjustKeyboardInsets={!esAndroid}
        onScroll={(e) => {
          desplazamiento.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
        contentContainerStyle={contentContainerStyle}
        {...props}
      >
        {children}
        {esAndroid && altoTeclado > 0 && <View style={{ height: altoTeclado }} />}
      </ScrollView>
    </ContextoFormulario.Provider>
  );
}
