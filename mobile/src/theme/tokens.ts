/**
 * Sistema de diseño de Re Sí ("Bosque, sol y mar").
 * Paleta elegida con la skill ui-ux-pro-max (Nature green + sun yellow) y adaptada a la marca:
 * verde bosque = reciclaje, ámbar = XP/premios, turquesa = el mar del lobo marino, marrón = el lobo.
 * Usá SIEMPRE estos tokens en las pantallas: nada de colores sueltos.
 */
export const colores = {
  // Marca
  primario: '#15803D',
  primarioOscuro: '#166534',
  primarioClaro: '#22C55E',
  primarioSuave: '#DCFCE7',
  secundario: '#0E7490',
  secundarioClaro: '#06B6D4',
  secundarioSuave: '#CFFAFE',
  acento: '#F59E0B',
  acentoOscuro: '#B45309',
  acentoSuave: '#FEF3C7',
  marron: '#8B5A2B',
  marronOscuro: '#6B4423',
  marronClaro: '#C69C6D',
  marronSuave: '#F5EBDD',

  // Superficies
  fondo: '#F0FDF4',
  superficie: '#FFFFFF',
  superficieAlt: '#F6FBF7',
  borde: '#D1E7DA',
  bordeFuerte: '#A7CDB6',

  // Texto (contraste ≥ 4.5:1 sobre fondo y superficie)
  texto: '#0F172A',
  textoSuave: '#475569',
  textoInverso: '#FFFFFF',
  textoSobreAcento: '#78350F',

  // Estados
  peligro: '#DC2626',
  peligroSuave: '#FEE2E2',
  exito: '#15803D',
  exitoSuave: '#DCFCE7',
  aviso: '#B45309',
  avisoSuave: '#FEF3C7',
  info: '#0E7490',
  infoSuave: '#CFFAFE',

  // Utilidades
  sombra: '#0F3D24',
  velo: 'rgba(6, 30, 18, 0.55)',
  transparente: 'transparent',
} as const;

/** Degradados (expo-linear-gradient). */
export const degradados = {
  marca: ['#15803D', '#0E7490'] as const,
  sol: ['#FBBF24', '#F59E0B'] as const,
  amanecer: ['#DCFCE7', '#CFFAFE'] as const,
  boton: ['#16A34A', '#15803D'] as const,
};

/** Espaciado en ritmo de 4/8 dp. */
export const espacio = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radio = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 } as const;

export const fuentes = {
  titulo: 'Fredoka_600SemiBold',
  tituloFuerte: 'Fredoka_700Bold',
  cuerpo: 'Nunito_400Regular',
  cuerpoMedio: 'Nunito_600SemiBold',
  cuerpoFuerte: 'Nunito_700Bold',
  cuerpoExtra: 'Nunito_800ExtraBold',
} as const;

/** Escala tipográfica (cuerpo base 16). */
export const tipografia = {
  display: { fontFamily: fuentes.tituloFuerte, fontSize: 40, lineHeight: 46 },
  h1: { fontFamily: fuentes.titulo, fontSize: 28, lineHeight: 34 },
  h2: { fontFamily: fuentes.titulo, fontSize: 22, lineHeight: 28 },
  h3: { fontFamily: fuentes.titulo, fontSize: 18, lineHeight: 24 },
  cuerpo: { fontFamily: fuentes.cuerpo, fontSize: 16, lineHeight: 24 },
  cuerpoFuerte: { fontFamily: fuentes.cuerpoFuerte, fontSize: 16, lineHeight: 24 },
  chico: { fontFamily: fuentes.cuerpoMedio, fontSize: 14, lineHeight: 20 },
  mini: { fontFamily: fuentes.cuerpoFuerte, fontSize: 12, lineHeight: 16 },
  boton: { fontFamily: fuentes.cuerpoExtra, fontSize: 17, lineHeight: 22 },
} as const;

export const iconos = { sm: 18, md: 22, lg: 28, xl: 36 } as const;

/** Duraciones de animación (micro-interacciones 150–300 ms). */
export const duracion = { rapida: 150, normal: 220, lenta: 320 } as const;

export const sombras = {
  suave: {
    shadowColor: colores.sombra,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  media: {
    shadowColor: colores.sombra,
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

/** Mínimo táctil recomendado (iOS 44pt / Android 48dp). */
export const TOQUE_MINIMO = 48;
