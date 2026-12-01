import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** true si el usuario activó "Reducir movimiento" en el sistema: las animaciones decorativas se desactivan. */
export function useMovimientoReducido() {
  const [reducido, setReducido] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReducido).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducido);
    return () => sub.remove();
  }, []);
  return reducido;
}
