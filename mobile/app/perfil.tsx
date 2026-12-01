import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  AtSign, Flame, GraduationCap, Heart, LogOut, Recycle, School, Sun, Trophy, Zap, type LucideIcon,
} from 'lucide-react-native';
import Encabezado from '../src/components/Encabezado';
import LoboMarino from '../src/components/LoboMarino';
import { Aparecer, Boton, Tarjeta, Texto } from '../src/components/ui';
import { useAuth } from '../src/context/AuthContext';
import { colores, espacio } from '../src/theme';

export default function Perfil() {
  const { usuario, cerrarSesion } = useAuth();
  if (!usuario) return null;
  const filas: [LucideIcon, string, string | number, string][] = [
    [AtSign, 'Usuario', `@${usuario.username}`, colores.secundario],
    [School, 'Escuela', usuario.escuela, colores.primario],
    [GraduationCap, 'Curso', usuario.curso, colores.primario],
    [Sun, 'Turno', usuario.turno === 'Manana' ? 'Mañana' : 'Tarde', colores.acentoOscuro],
    [Zap, 'Banco de XP', usuario.xpBanco, colores.acentoOscuro],
    [Recycle, 'Reciclajes', usuario.totalReciclajes, colores.secundario],
    [Trophy, 'Racha máxima', `${usuario.rachaMaxima} días`, colores.acentoOscuro],
    [Flame, 'Racha actual', `${usuario.rachaActual} días`, colores.secundario],
    [Heart, 'Vidas de racha', usuario.vidasRacha, colores.peligro],
  ];
  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Mi perfil" atras />
      <ScrollView contentContainerStyle={styles.contenido}>
        <LoboMarino tamano={120} />
        <Texto variante="h1" centrado>{usuario.nombreCompleto}</Texto>
        <Aparecer estilo={{ alignSelf: 'stretch' }}>
          <Tarjeta estilo={{ gap: espacio.xs }}>
            {filas.map(([Icono, k, v, color], i) => (
              <View key={k} style={[styles.fila, i < filas.length - 1 && styles.separador]}>
                <Icono size={20} color={color} />
                <Texto variante="chico" color={colores.textoSuave} style={{ flex: 1 }}>{k}</Texto>
                <Texto variante="cuerpoFuerte">{v}</Texto>
              </View>
            ))}
          </Tarjeta>
        </Aparecer>
        <Boton
          titulo="Cerrar sesión"
          icono={LogOut}
          variante="peligro"
          anchoCompleto
          onPress={async () => {
            await cerrarSesion();
            router.replace('/bienvenida');
          }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: espacio.lg, gap: espacio.md, alignItems: 'center', paddingBottom: espacio.xxxl },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, minHeight: 44 },
  separador: { borderBottomWidth: 1, borderColor: colores.borde },
});
