/**
 * Sistema de diseño de ReSí! — basado en el MANUAL DE MARCA.
 *
 * Paleta oficial:
 *   Dark Turquoise #0A2F22 · Cyan #1F9188 · Green #81CB7A · Blanco #FFFFFF
 * Tipografías: Buenard (principal, títulos y botones) y Arial (secundaria, textos).
 *   Arial se usa a través de Arimo, su equivalente métrico libre, para que se vea igual en Android e iOS.
 * Botones: píldora, texto en MAYÚSCULAS con Buenard; relleno turquesa oscuro o contorno.
 *
 * Reglas de contraste (WCAG AA):
 *   - Green #81CB7A NUNCA como texto sobre blanco (1.9:1): sólo como fondo, con texto turquesa oscuro (7.5:1).
 *   - Cyan #1F9188 sobre blanco (3.8:1): sólo íconos y textos grandes; para textos chicos usar cyanTexto (5.2:1).
 *   - Texto principal: Dark Turquoise sobre fondo claro (13:1).
 * Usá SIEMPRE estos tokens en las pantallas: nada de colores sueltos.
 */
export const marca = {
  turquesaOscuro: '#0A2F22',
  cyan: '#1F9188',
  verde: '#81CB7A',
  blanco: '#FFFFFF',
} as const;

/** Paleta CLARA (por defecto). */
export const paletaClara = {
  // Marca (roles)
  primario: marca.turquesaOscuro, // botones principales, encabezado, títulos
  primarioOscuro: '#061F17',
  primarioMedio: '#12443A', // degradado sutil del encabezado (como la portada del manual)
  primarioClaro: marca.verde, // destacados sobre fondo oscuro
  primarioSuave: '#E3EFEA',
  secundario: marca.cyan, // íconos, acentos, estados informativos
  secundarioTexto: '#177A72', // cyan accesible para textos chicos
  secundarioClaro: '#5FC0B6',
  secundarioSuave: '#DDF0EE',
  acento: marca.verde, // XP, progreso, logros
  acentoOscuro: '#2F7A29', // verde accesible para textos e íconos sobre blanco
  acentoSuave: '#E7F5E5',
  marron: '#8B5A2B', // sólo para el lobo marino (mascota)
  marronOscuro: '#6B4423',
  marronClaro: '#C69C6D',
  marronSuave: '#F5EBDD',

  // Superficies (el manual usa un blanco cálido de fondo)
  fondo: '#F8F5F2',
  superficie: marca.blanco,
  superficieAlt: '#F2F6F4',
  borde: '#DCE5E1',
  bordeFuerte: marca.turquesaOscuro,

  // Texto
  texto: marca.turquesaOscuro,
  textoSuave: '#4A6560',
  textoInverso: marca.blanco,
  textoSobreAcento: marca.turquesaOscuro,

  // Estados (funcionales)
  peligro: '#B42318',
  peligroSuave: '#FBE9E7',
  exito: '#2F7A29',
  exitoSuave: '#E7F5E5',
  aviso: '#177A72',
  avisoSuave: '#DDF0EE',
  info: '#177A72',
  infoSuave: '#DDF0EE',

  // Superficies de marca: siempre turquesa oscuro con texto claro (tarjeta del avatar, barras, botón central)
  marcaFondo: marca.turquesaOscuro,
  marcaFondo2: '#12443A',
  marcaTexto: marca.blanco,
  marcaTextoSuave: '#B8D9D5',
  marcaAcento: marca.verde,

  // Utilidades
  sombra: '#0A2F22',
  velo: 'rgba(10, 47, 34, 0.62)',
  transparente: 'transparent',
};

export type Paleta = { [K in keyof typeof paletaClara]: string };

/**
 * Paleta OSCURA: mismo manual de marca, invertido. El fondo es un turquesa casi negro,
 * las acciones principales pasan a verde de marca (con texto turquesa oscuro, 7.5:1)
 * y los textos son blanco verdoso. Contrastes verificados ≥ 4.5:1.
 */
export const paletaOscura: Paleta = {
  primario: marca.verde,
  primarioOscuro: '#A9E0A3',
  primarioMedio: '#12443A',
  primarioClaro: marca.verde,
  primarioSuave: '#173F35',
  secundario: '#3FB5AA',
  secundarioTexto: '#7FD4CB',
  secundarioClaro: '#5FC0B6',
  secundarioSuave: '#123F3B',
  acento: marca.verde,
  acentoOscuro: '#9BDA94',
  acentoSuave: '#1B4430',
  marron: '#8B5A2B',
  marronOscuro: '#6B4423',
  marronClaro: '#C69C6D',
  marronSuave: '#3A2E22',

  fondo: '#06201A',
  superficie: '#0D3329',
  superficieAlt: '#113B30',
  borde: '#1E4F42',
  bordeFuerte: marca.verde,

  texto: '#EAF4EF',
  textoSuave: '#A3C2BA',
  textoInverso: marca.turquesaOscuro,
  textoSobreAcento: marca.turquesaOscuro,

  peligro: '#FF8A7A',
  peligroSuave: '#4A1E1A',
  exito: '#9BDA94',
  exitoSuave: '#1B4430',
  aviso: '#7FD4CB',
  avisoSuave: '#123F3B',
  info: '#7FD4CB',
  infoSuave: '#123F3B',

  marcaFondo: '#0F3A2E',
  marcaFondo2: '#164A3C',
  marcaTexto: '#FFFFFF',
  marcaTextoSuave: '#B8D9D5',
  marcaAcento: marca.verde,

  sombra: '#000000',
  velo: 'rgba(0, 0, 0, 0.7)',
  transparente: 'transparent',
};

/**
 * Paleta clara como valor estático. Sólo para código que no es un componente.
 * En componentes usá SIEMPRE useColores() / crearEstilos() para respetar el modo oscuro.
 */
export const colores = paletaClara;

/** Degradados sutiles inspirados en la portada del manual (turquesa oscuro). */
export const degradados = {
  marca: ['#12443A', '#0A2F22'] as const,
  fondoClaro: ['#F8F5F2', '#EEF6EC'] as const,
  fondoOscuro: ['#12443A', '#0A2F22'] as const,
};

/** Espaciado en ritmo de 4/8 dp. */
export const espacio = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radio = { sm: 10, md: 16, lg: 20, xl: 28, pill: 999 } as const;

/** Nunito: redondeada, con números claros y muy legible en pantallas chicas. */
export const fuentes = {
  titulo: 'Nunito_700Bold',
  tituloFuerte: 'Nunito_800ExtraBold',
  tituloRegular: 'Nunito_600SemiBold',
  cuerpo: 'Nunito_400Regular',
  cuerpoMedio: 'Nunito_600SemiBold',
  cuerpoFuerte: 'Nunito_700Bold',
  cuerpoExtra: 'Nunito_800ExtraBold',
} as const;

/** Escala tipográfica (cuerpo base 16). Todo en Nunito. */
export const tipografia = {
  display: { fontFamily: fuentes.tituloFuerte, fontSize: 44, lineHeight: 50 },
  h1: { fontFamily: fuentes.tituloFuerte, fontSize: 28, lineHeight: 34 },
  h2: { fontFamily: fuentes.tituloFuerte, fontSize: 22, lineHeight: 28 },
  h3: { fontFamily: fuentes.titulo, fontSize: 19, lineHeight: 24 },
  cuerpo: { fontFamily: fuentes.cuerpo, fontSize: 16, lineHeight: 24 },
  cuerpoFuerte: { fontFamily: fuentes.cuerpoFuerte, fontSize: 16, lineHeight: 24 },
  chico: { fontFamily: fuentes.cuerpoMedio, fontSize: 14, lineHeight: 20 },
  mini: { fontFamily: fuentes.cuerpoFuerte, fontSize: 12, lineHeight: 16 },
  /** Botones: Nunito en mayúsculas. */
  boton: { fontFamily: fuentes.tituloFuerte, fontSize: 18, lineHeight: 22, letterSpacing: 1, textTransform: 'uppercase' as const },
  botonChico: { fontFamily: fuentes.tituloFuerte, fontSize: 15, lineHeight: 18, letterSpacing: 0.8, textTransform: 'uppercase' as const },
} as const;

export const iconos = { sm: 18, md: 22, lg: 28, xl: 36 } as const;

/** Duraciones de animación (micro-interacciones 150–300 ms). */
export const duracion = { rapida: 150, normal: 220, lenta: 320 } as const;

export const sombras = {
  suave: {
    shadowColor: colores.sombra,
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  media: {
    shadowColor: colores.sombra,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
} as const;

/** Mínimo táctil recomendado (iOS 44pt / Android 48dp). */
export const TOQUE_MINIMO = 48;
