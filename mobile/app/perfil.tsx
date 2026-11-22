import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Header from '../src/components/Header';
import LoboMarino from '../src/components/LoboMarino';
import { Boton, Tarjeta } from '../src/components/Ui';
import { useAuth } from '../src/context/AuthContext';
import { colores } from '../src/theme';

export default function Perfil() {
  const { usuario, cerrarSesion } = useAuth();
  if (!usuario) return null;
  const filas: [string, string | number][] = [
    ['Usuario', `@${usuario.username}`],
    ['Escuela', usuario.escuela],
    ['Curso', usuario.curso],
    ['Turno', usuario.turno === 'Manana' ? 'Mañana' : 'Tarde'],
    ['Banco de XP', usuario.xpBanco],
    ['Reciclajes', usuario.totalReciclajes],
    ['Racha máxima', `${usuario.rachaMaxima} días`],
    ['Vidas de racha', usuario.vidasRacha],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Header titulo="Mi perfil" atras />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, alignItems: 'center' }}>
        <LoboMarino tamano={120} />
        <Text style={{ fontSize: 24, fontWeight: '700' }}>{usuario.nombreCompleto}</Text>
        <Tarjeta estilo={{ alignSelf: 'stretch', gap: 8 }}>
          {filas.map(([k, v]) => (
            <View key={k} style={styles.fila}>
              <Text style={{ color: colores.textoSuave }}>{k}</Text>
              <Text style={{ fontWeight: '600' }}>{v}</Text>
            </View>
          ))}
        </Tarjeta>
        <Boton
          titulo="Cerrar sesión"
          variante="peligro"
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
  fila: { flexDirection: 'row', justifyContent: 'space-between' },
});
