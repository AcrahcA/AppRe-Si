import { ScrollView, View } from 'react-native';
import { abrir } from '../../src/lib/navegacion';
import { ChevronRight } from 'lucide-react-native';
import Encabezado from '../../src/components/Encabezado';
import { Aparecer, Presionable, Texto } from '../../src/components/ui';
import { JUEGOS } from '../../src/juegos/comun/catalogo';
import { crearEstilos, espacio, radio, sombras, useColores } from '../../src/theme';

/** Lista de minijuegos. Se juegan sin conexión y el progreso queda sólo en el celular. */
export default function Juegos() {
  const colores = useColores();
  const styles = useStyles();
  return (
    <View style={{ flex: 1 }}>
      <Encabezado titulo="Minijuegos" subtitulo="Para el rato libre (no suman ni restan XP)" atras />
      <ScrollView contentContainerStyle={styles.contenido}>
        {JUEGOS.map((j, i) => (
          <Aparecer key={j.id} indice={i}>
            <Presionable
              onPress={() => abrir(j.ruta)}
              style={styles.tarjeta}
              accessibilityRole="button"
              accessibilityLabel={`${j.nombre}. ${j.descripcion}`}
            >
              <View style={styles.icono}>
                <j.icono size={26} color={colores.marcaAcento} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Texto variante="h3">{j.nombre}</Texto>
                <Texto variante="chico" color={colores.textoSuave}>{j.descripcion}</Texto>
              </View>
              <ChevronRight size={22} color={colores.secundario} />
            </Presionable>
          </Aparecer>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = crearEstilos((colores) => ({
  contenido: { padding: espacio.lg, gap: espacio.md, paddingBottom: espacio.xxxl },
  tarjeta: {
    flexDirection: 'row', alignItems: 'center', gap: espacio.md, padding: espacio.lg, borderRadius: radio.lg,
    backgroundColor: colores.superficie, borderWidth: 1, borderColor: colores.borde, ...sombras.suave,
  },
  icono: { width: 52, height: 52, borderRadius: 26, backgroundColor: colores.marcaFondo, alignItems: 'center', justifyContent: 'center' },
}));
