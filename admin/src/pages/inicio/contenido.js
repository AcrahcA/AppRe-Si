/**
 * Textos de la página de inicio. Están todos juntos para poder corregirlos sin tocar el diseño.
 * Fuentes: el pitch "Re Sí" presentado en el concurso y la convocatoria oficial
 * "Jóvenes por la Acción Climática" (Ministerio de Educación de la Ciudad de Buenos Aires).
 */

export const CONVOCATORIA_URL =
  'https://buenosaires.gob.ar/gcaba_historico/noticias/jovenes-por-la-accion-climatica-una-convocatoria-para-transformar-ideas-en';

/** APK de Android (la misma app web, empaquetada con android-pwa/). Se sirve desde el propio sitio. */
export const APK_URL = '/descargas/ReSi.apk';

export const PILARES = [
  {
    icono: 'qr',
    titulo: 'Acceso',
    texto: 'Sólo necesitás tu celu: la app y un código QR o NFC pegado en el tacho verde.',
  },
  {
    icono: 'equipo',
    titulo: 'Cooperación',
    texto: 'Se juega en grupos y sólo en los recreos. Colaborar sí, competir no.',
  },
  {
    icono: 'hoja',
    titulo: 'Impacto',
    texto: 'Cada residuo bien separado en origen llega limpio a quienes lo recuperan.',
  },
  {
    icono: 'escuela',
    titulo: 'De y para estudiantes',
    texto: 'La pensamos, la diseñamos y la programamos nosotros, para nuestras escuelas.',
  },
];

export const PASOS = [
  {
    icono: 'camara',
    titulo: 'Sacale una foto',
    texto: 'Con la cámara de la app fotografiás el residuo. La inteligencia artificial te dice en qué tacho va.',
  },
  {
    icono: 'reloj',
    titulo: 'Sumás puntos pendientes',
    texto: 'Si lo separaste bien, los puntos quedan guardados hasta que lo dejes en el tacho.',
  },
  {
    icono: 'escanear',
    titulo: 'Escaneás el tacho',
    texto: 'En el recreo, acercás el celu al QR o NFC del tacho verde. Tarda 2 o 3 segundos: sin filas.',
  },
  {
    icono: 'brote',
    titulo: 'Tu avatar evoluciona',
    texto: 'De semilla a tomate, de huevo a mariposa o a hornero. Y tu grupo suma rachas juntos.',
  },
];

/** La historia que se cuenta con las fotos (cada paso cambia la foto de fondo). */
export const HISTORIA = [
  {
    foto: 'jornada',
    alt: 'El equipo de ReSí! junto a sus mentores en la jornada de la Escuela de Líderes Climáticos.',
    etiqueta: 'El comienzo',
    titulo: 'Todo empezó en las Prácticas Profesionalizantes',
    texto:
      'La primera versión fue un prototipo con blockchain, pensado junto a asesores del INET. La idea ya estaba: premiar a quienes separan bien los residuos.',
  },
  {
    foto: 'lideres',
    alt: 'Integrantes del equipo frente al banner de la Escuela de Líderes Climáticos.',
    etiqueta: 'Comité Ambiental',
    titulo: 'Lo llevamos al Comité Ambiental de la ET 20',
    texto:
      'Pensamos cómo usarla de verdad en la escuela: tenía que ser rápida, barata y entrar en un recreo. Los tachos con sensores de peso tardaban 8 a 10 segundos por estudiante y eran caros.',
  },
  {
    foto: 'equipo-mentores',
    alt: 'El equipo abrazado con los mentores del programa, debajo de banderines de colores.',
    etiqueta: 'Escuela de Líderes Climáticos',
    titulo: 'Aprendimos a liderar un proyecto climático',
    texto:
      'En el taller de liderazgo climático rediseñamos todo: un sticker con QR o NFC y la inteligencia artificial del celular reemplazaron a los sensores. De 10 segundos pasamos a 2 o 3.',
  },
  {
    foto: 'equipo',
    alt: 'Cuatro integrantes del equipo sonriendo junto al banner del programa.',
    etiqueta: 'El concurso',
    titulo: 'Presentamos ReSí! en Jóvenes por la Acción Climática',
    texto:
      'Defendimos el proyecto con nuestro pitch: una app de y para estudiantes, para jugar a separar bien los residuos de la escuela.',
  },
  {
    foto: 'premio',
    alt: 'El equipo con el certificado de proyecto ganador y las bolsas del premio.',
    etiqueta: '¡Ganamos!',
    titulo: 'ReSí! fue elegido proyecto ganador',
    texto:
      'Ahora tenemos una micro-subvención y mentoría para llevar la app a las escuelas. Y esto recién empieza.',
  },
];

export const ESCUELAS = [
  {
    sigla: 'ET 20',
    nombre: 'Escuela Técnica N.º 20 “Carolina Muzilli”',
    integrantes: [
      { nombre: 'Tomás Delfino', area: 'TICs' },
      { nombre: 'Amelí Rios', area: 'TICs' },
      { nombre: 'Sofía Gonzalez', area: 'Multimedia' },
      { nombre: 'Tiziano Fernández', area: 'Multimedia' },
    ],
  },
  {
    sigla: 'ET 37',
    nombre: 'Escuela Técnica N.º 37 D.E. 11 “Hogar Naval Stella Maris”',
    integrantes: [{ nombre: 'Ariel Charca', area: 'Computación' }],
  },
];

export const ETAPAS = [
  { cuando: 'Hasta dic. 2026', titulo: 'Versión de prueba', texto: 'Rediseño y prueba de la app con IA en la ET 20 y la ET 37.' },
  { cuando: 'Feb. 2027', titulo: 'Tachos con QR y NFC', texto: 'Instalación de los stickers en los tachos verdes de las escuelas.' },
  { cuando: 'Feb. 2027', titulo: 'Inauguración', texto: 'ReSí! empieza a usarse en los recreos.' },
  { cuando: 'Nuestro sueño', titulo: 'Todas las escuelas de CABA', texto: 'Que cualquier escuela pueda sumarse sin gastar en infraestructura.' },
];

/** Capturas de la app para la sección de descarga. */
export const PANTALLAS = [
  { id: 'inicio', titulo: 'Inicio', texto: 'Tu avatar, tus puntos y el próximo recreo, todo de un vistazo.' },
  { id: 'escanear', titulo: 'Escanear', texto: 'Sacale una foto al residuo y la IA te dice si va al tacho verde.' },
  { id: 'historial', titulo: 'Historial', texto: 'Tus entregas. Validalas escaneando el QR o NFC del tacho.' },
  { id: 'avatares', titulo: 'Avatares', texto: 'Elegí tu línea: flora, biodiversidad o fauna autóctona, y miralo crecer en 3D.' },
  { id: 'grupos', titulo: 'Grupos', texto: 'Jugá con tu curso y sostengan la racha entre todos.' },
  { id: 'perfil', titulo: 'Perfil', texto: 'Tu cuenta, el tema claro u oscuro y la opción de instalar la app.' },
];
