export type Turno = 'Manana' | 'Tarde';
export type EstadoEntrega = 'EnAnalisis' | 'Pendiente' | 'Canjeado' | 'Rechazado';
export type MetodoValidacion = 'NFC' | 'QR';
export type RolGrupo = 'Creador' | 'Administrador' | 'Miembro';

export interface Curso { id: number; nombre: string }
export interface EscuelaPublica { id: number; nombre: string; direccion: string; cursos: Curso[] }

export interface Avatar {
  id: number;
  nombre: string;
  clase: string;
  clave: string;
  descripcion: string;
  nombresEtapas: string[];
  costoDesbloqueo: number;
}

export interface Estudiante {
  id: number;
  nombreCompleto: string;
  username: string;
  escuelaId: number;
  escuela: string;
  cursoId: number;
  curso: string;
  turno: Turno;
  xpBanco: number;
  totalReciclajes: number;
  rachaActual: number;
  rachaMaxima: number;
  vidasRacha: number;
  avatarBaseId: number;
  avatarActivoId: number | null;
  temaPreferido?: string | null;
}

export interface AvatarColeccion {
  id: number;
  avatar: Avatar;
  nivel: number;
  etapa: number;
  nombreEtapa: string;
  proximaEtapa: string | null;
  xpEnNivel: number;
  xpParaSiguiente: number;
  xpTotalInvertida: number;
  completo: boolean;
  esBase: boolean;
  esActivo: boolean;
}

export interface RecreoInfo { id: number; nombre: string; turno: Turno; modalidad: string; horaInicio: string; horaFin: string }

export interface EstadoRecreo {
  activo: boolean;
  recreoActual: RecreoInfo | null;
  proximo: RecreoInfo | null;
  minutosParaProximo: number | null;
  minutosRestantes: number | null;
  recreosHoy: number;
  recreosTranscurridosHoy: number;
  horaServidor: string;
}

export interface Dashboard {
  estudiante: Estudiante;
  avatarActivo: AvatarColeccion | null;
  // `null`: datos guardados en el celular, donde lo del momento no se conserva
  hoy: { recreosTranscurridos: number; recreosHoy: number; residuosHoy: number; metaDiaria: number } | null;
  semanaActual: boolean[] | null;
  pendientesDeCanje: number;
  recreo: EstadoRecreo | null;
}

export interface Entrega {
  id: number;
  fechaHora: string;
  estado: EstadoEntrega;
  materialDetectado: string | null;
  confianzaIA: number | null;
  motivoRechazo: string | null;
  fotoUrl: string | null;
  tacho: string | null;
  metodoValidacion: MetodoValidacion | null;
  fechaCanje: string | null;
  expiraEn: string | null;
  xpOtorgada: number;
}

/** Qué ve la cámara en vivo (vista previa del escaneo): el recuadro del residuo y qué hacer para que se lea bien. */
export type EstadoPrevia = 'listo' | 'acercar' | 'alejar' | 'pocoClaro' | 'noReciclable' | 'sinResiduo' | 'error';

/** Recuadro en fracciones (0 a 1) del ancho y el alto de la imagen. */
export interface Caja { x: number; y: number; ancho: number; alto: number }

export interface Previa {
  estado: EstadoPrevia;
  material: string | null;
  confianza: number;
  caja: Caja | null;
  mensaje: string;
}

export interface Miembro { estudianteId: number; nombreCompleto: string; username: string; rol: RolGrupo; unidoEn: string }

export interface GrupoResumen {
  id: number;
  nombre: string;
  descripcion: string;
  imagen: string | null;
  cantidadMiembros: number;
  miRol: RolGrupo;
  ultimoMensaje: string | null;
  ultimoMensajeEn: string | null;
}

export interface GrupoDetalle {
  id: number;
  nombre: string;
  descripcion: string;
  imagen: string | null;
  creadorId: number;
  miembrosPuedenEditar: boolean;
  miRol: RolGrupo;
  miembros: Miembro[];
}

export interface Mensaje { id: number; autorId: number; autor: string; texto: string; enviadoEn: string }

export interface AuthResponse { token: string; rol: string; usuario: Estudiante }
