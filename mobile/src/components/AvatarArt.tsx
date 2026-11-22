import { Text, View } from 'react-native';

/**
 * Ilustración del avatar según su etapa (1 a 4).
 * Por ahora usa emojis; para usar arte propio agregá imágenes en assets/avatares/<clave>/etapa<N>.png
 * y reemplazá el <Text> por un <Image source={...}>.
 */
const ARTE: Record<string, { emojis: string[]; color: string }> = {
  tomate: { emojis: ['🌱', '🌿', '🌼', '🍅'], color: '#A6E08C' },
  mariposa: { emojis: ['🥚', '🐛', '🫛', '🦋'], color: '#7FD3CF' },
  hornero: { emojis: ['🥚', '🐣', '🐥', '🐦'], color: '#E8C99B' },
};

export const colorAvatar = (clave: string) => ARTE[clave]?.color ?? '#D9D9D9';

export default function AvatarArt({ clave, etapa, tamano = 160, fondo = true }: { clave: string; etapa: number; tamano?: number; fondo?: boolean }) {
  const arte = ARTE[clave] ?? { emojis: ['🌱', '🌿', '🌳', '🌍'], color: '#D9D9D9' };
  const emoji = arte.emojis[Math.max(0, Math.min(3, etapa - 1))];
  return (
    <View
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano / 2,
        backgroundColor: fondo ? arte.color + '55' : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: tamano * 0.55 }}>{emoji}</Text>
    </View>
  );
}
