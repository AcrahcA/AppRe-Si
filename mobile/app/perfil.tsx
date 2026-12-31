import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  AtSign, Box, Flame, Moon, Smartphone, Sun as Sol, Palette, GraduationCap, Heart, LogOut, Recycle, School, Sun, Trophy, Zap, type LucideIcon,
} from 'lucide-react-native';
import Encabezado from '../src/components/Encabezado';
import LoboMarino from '../src/components/LoboMarino';
import InstalarApp from '../src/components/InstalarApp';
import { Aparecer, Boton, Chip, Tarjeta, Texto, TituloSeccion } from '../src/components/ui';
import { CREDITOS_3D, LICENCIA_3D } from '../src/constantes/creditos';
import { useAuth } from '../src/context/AuthContext';
import { crearEstilos, espacio, type PreferenciaTema, useColores, useTema } from '../src/theme';

const TEMAS: { valor: PreferenciaTema; texto: string; icono: typeof Moon }[] = [
  { valor: 'claro', texto: 'Claro', icono: Sol },
  { valor: 'oscuro', texto: 'Oscuro', icono: Moon },
  { valor: 'sistema', texto: 'Automático', icono: Smartphone },
];

export default function Perfil() {
  const colores = useColores();
  const styles = useStyles();
  const { usuario, cerrarSesion } = useAuth();
  const { preferencia, setPreferencia } = useTema();
  if (!usuario) return null;
  const filas: [LucideIcon, string, string | number, string][] = [
    [AtSign, 'Usuario', usuario.username ? `@${usuario.username}` : '…', colores.secundario],
    [School, 'Escuela', usuario.escuela, colores.primario],
    [GraduationCap, 'Curso', usuario.curso, colores.primario],
    [Sun, 'Turno', usuario.turno === 'Manana' ? 'Mañana' : 'Tarde', colores.acentoOscuro],
    [Zap, 'Banco de XP', usuario.xpBanco, colores.acentoOscuro],
    [Recycle, 'Residuos validados', usuario.totalReciclajes, colores.secundario],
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
        <View style={{ alignSelf: 'stretch' }}>
          <InstalarApp />
        </View>
        <Aparecer indice={1} estilo={{ alignSelf: 'stretch', gap: espacio.sm }}>
          <TituloSeccion titulo="Apariencia" icono={Palette} color={colores.secundario} />
          <Tarjeta estilo={{ gap: espacio.sm }}>
            <View style={styles.temas} accessibilityRole="radiogroup" accessibilityLabel="Tema de la app">
              {TEMAS.map((t) => (
                <Chip key={t.valor} texto={t.texto} icono={t.icono} activo={preferencia === t.valor} onPress={() => setPreferencia(t.valor)} />
              ))}
            </View>
            <Texto variante="mini" color={colores.textoSuave}>
              "Automático" sigue el modo claro u oscuro del celular.
            </Texto>
          </Tarjeta>
        </Aparecer>
        <Aparecer indice={2} estilo={{ alignSelf: 'stretch', gap: espacio.sm }}>
          <TituloSeccion titulo="Créditos de los modelos 3D" icono={Box} color={colores.secundario} />
          <Tarjeta estilo={{ gap: espacio.sm }}>
            {CREDITOS_3D.map((c) => (
              <Texto key={c.obra} variante="chico" color={colores.textoSuave}>
                <Texto variante="chico" style={styles.enlace} onPress={() => Linking.openURL(c.url)} accessibilityRole="link">
                  “{c.obra}”
                </Texto>
                {` de ${c.autor}, `}
                <Texto variante="chico" style={styles.enlace} onPress={() => Linking.openURL(LICENCIA_3D.url)} accessibilityRole="link">
                  {LICENCIA_3D.nombre}
                </Texto>
                {'. Modificado para ReSí!.'}
              </Texto>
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

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.md, alignItems: 'center', paddingBottom: espacio.xxxl },
  fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, minHeight: 44 },
  separador: { borderBottomWidth: 1, borderColor: colores.borde },
  temas: { flexDirection: 'row', flexWrap: 'wrap', gap: espacio.sm },
  enlace: { color: colores.secundarioTexto, textDecorationLine: 'underline' },
}));
