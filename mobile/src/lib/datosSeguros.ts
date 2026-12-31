/**
 * Qué se puede guardar en el celular. Es una lista de PERMITIDOS: un campo nuevo del servidor no se guarda
 * hasta que alguien lo agregue acá. Nunca entran contraseñas, el token, el nombre de usuario, direcciones de fotos
 * (`/uploads/...` se abre sin iniciar sesión) ni mensajes de otros alumnos.
 */
type Obj = Record<string, any>;

function solo(o: any, campos: string[]): Obj | null {
  if (!o || typeof o !== 'object') return null;
  return Object.fromEntries(campos.filter((c) => c in o).map((c) => [c, o[c]]));
}
const lista = (v: any, f: (x: any) => Obj | null) => (Array.isArray(v) ? v.map(f).filter(Boolean) : []);

const avatar = (a: any) =>
  solo(a, ['id', 'nombre', 'clase', 'clave', 'descripcion', 'nombresEtapas', 'costoDesbloqueo']);

const propio = (c: any) => {
  const r = solo(c, ['id', 'nivel', 'etapa', 'nombreEtapa', 'proximaEtapa', 'xpEnNivel', 'xpParaSiguiente',
    'xpTotalInvertida', 'completo', 'esBase', 'esActivo']);
  return r && { ...r, avatar: avatar(c.avatar) };
};

export function filtrarPerfil(p: any): Obj | null {
  const r = solo(p, ['id', 'nombreCompleto', 'escuelaId', 'escuela', 'cursoId', 'curso', 'turno', 'xpBanco',
    'totalReciclajes', 'rachaActual', 'rachaMaxima', 'vidasRacha', 'avatarBaseId', 'avatarActivoId', 'temaPreferido']);
  return r && { ...r, username: '' };
}

export const CLAVES = ['dashboard', 'coleccion', 'historial', 'grupos'] as const;
export type ClaveGuardada = (typeof CLAVES)[number];

/** Máximo de escaneos del historial que se guardan (vienen del más nuevo al más viejo). */
export const MAXIMO_HISTORIAL = 100;

const FILTROS: Record<ClaveGuardada, (d: any) => unknown> = {
  dashboard: (d) => ({
    estudiante: solo(d?.estudiante, ['xpBanco', 'totalReciclajes', 'rachaActual', 'vidasRacha']),
    avatarActivo: d?.avatarActivo ? propio(d.avatarActivo) : null,
    hoy: solo(d?.hoy, ['recreosTranscurridos', 'recreosHoy', 'residuosHoy', 'metaDiaria']),
    semanaActual: Array.isArray(d?.semanaActual) ? d.semanaActual.map(Boolean) : null,
    pendientesDeCanje: d?.pendientesDeCanje ?? 0,
    recreo: null, // depende de la hora: guardado mostraría un recreo que ya terminó
  }),
  coleccion: (d) => ({ xpBanco: d?.xpBanco ?? 0, coleccion: lista(d?.coleccion, propio), bloqueados: lista(d?.bloqueados, avatar) }),
  historial: (d) => lista(d, (e) => {
    const r = solo(e, ['id', 'fechaHora', 'estado', 'materialDetectado', 'confianzaIA', 'motivoRechazo', 'tacho',
      'metodoValidacion', 'fechaCanje', 'expiraEn', 'xpOtorgada']);
    return r && { ...r, fotoUrl: null };
  }).slice(0, MAXIMO_HISTORIAL),
  grupos: (d) => lista(d, (g) => {
    const r = solo(g, ['id', 'nombre', 'descripcion', 'cantidadMiembros', 'miRol']);
    return r && {
      ...r,
      imagen: typeof g.imagen === 'string' && g.imagen.startsWith('catalogo:') ? g.imagen : null,
      ultimoMensaje: null,
      ultimoMensajeEn: null,
    };
  }),
};

export const filtrar = (clave: ClaveGuardada, datos: unknown): unknown => FILTROS[clave](datos);

/** Lo del día ("hoy", la semana) no se muestra si se guardó otro día. */
export function alRestaurar(clave: ClaveGuardada, datos: any, hora: number, ahora: number): unknown {
  if (clave === 'dashboard' && new Date(hora).toDateString() !== new Date(ahora).toDateString())
    return { ...datos, hoy: null, semanaActual: null };
  return datos;
}
