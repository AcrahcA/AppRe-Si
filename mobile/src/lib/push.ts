import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { api } from '../api/client';

export const esExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Registra el token de notificaciones push en el backend.
 * En Expo Go (Android) las notificaciones remotas no están disponibles: hace falta un build (APK).
 */
export async function registrarPush() {
  try {
    if (Platform.OS === 'web' || !Device.isDevice || esExpoGo) return;
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Mensajes',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    if (!projectId) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api('/me/push-token', { method: 'PUT', body: { token: data } });
  } catch (e) {
    console.warn('No se pudo registrar push', e);
  }
}
