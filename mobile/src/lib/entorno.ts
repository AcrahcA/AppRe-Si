import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

/** true cuando la app corre dentro de Expo Go (sin módulos nativos propios como NFC). */
export const esExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const esWeb = Platform.OS === 'web';
