import type { ReactNode } from 'react';

/**
 * Contrato de la escena 3D. El resto de la app sólo conoce `PropsEscena3D`: nada de WebView, iframe ni Three.js.
 * Para cambiar de motor 3D alcanza con reemplazar VisorEscena.tsx (celular) y VisorEscena.web.tsx (web)
 * respetando `PropsVisor`.
 */

/** Modelos disponibles. 'tomate' y 'mariposa' son archivos .glb; 'hornero' se construye por código en la escena. */
export type ClaveModelo = 'tomate' | 'mariposa' | 'hornero';

export interface PropsEscena3D {
  modelo: ClaveModelo;
  /** Etapa de evolución del avatar (1 a 4): cambia el tamaño del modelo. */
  etapa: number;
  ancho: number;
  alto: number;
  /** Aire alrededor del modelo (1 = justo). En marcos circulares conviene más, porque se recortan las esquinas. */
  margen?: number;
  /** Mostrar la barra de zoom y el botón de reinicio (sólo en vistas grandes). */
  controles?: boolean;
  /** El marco es circular: los controles se ubican más adentro para que no queden recortados. */
  circulo?: boolean;
  /** `false` la deja en pausa. Igual se pausa sola cuando su pantalla no está a la vista. */
  activa?: boolean;
  /** Lo que se ve hasta que el modelo aparece (por defecto, un indicador de carga). */
  espera?: ReactNode;
  /** Milisegundos antes de encender el visor, para no trabar la animación con la que aparece. */
  demora?: number;
  onTocar?: () => void;
}

/** Lo que la escena necesita saber para dibujarse (además del modelo). */
export interface ConfigEscena {
  escala: number;
  margen: number;
  controles: boolean;
  circulo: boolean;
  /** El usuario pidió reducir el movimiento. */
  reducido: boolean;
  /** `false` = en pausa: queda la última imagen y no se dibujan más cuadros. */
  activa: boolean;
}

/** Lo que recibe cada motor (celular / web). Ocupa todo el espacio de su contenedor. */
export interface PropsVisor {
  modelo: ClaveModelo;
  /** El .glb en base64, o `null` si el modelo se construye por código. */
  gltf: string | null;
  /** Puede cambiar en cualquier momento: el motor la aplica sin volver a crear la escena. */
  config: ConfigEscena;
  onTocar?: () => void;
  /** El modelo ya está dibujado. */
  onCargada: () => void;
  onError: (mensaje: string) => void;
}
