import { Crown, Shield, type LucideIcon } from 'lucide-react-native';
import type { RolGrupo } from '../api/types';
import { colores } from '../theme';

/** Presentación de cada rol de grupo (texto, colores e ícono). */
export const ROLES: Record<RolGrupo, { texto: string; color: string; fondo: string; icono?: LucideIcon }> = {
  Creador: { texto: 'Creador', color: colores.acentoOscuro, fondo: colores.acentoSuave, icono: Crown },
  Administrador: { texto: 'Admin', color: colores.secundario, fondo: colores.secundarioSuave, icono: Shield },
  Miembro: { texto: 'Integrante', color: colores.textoSuave, fondo: colores.superficieAlt },
};
