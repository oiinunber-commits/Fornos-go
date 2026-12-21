import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => {
    const hidden = AppState.currentState !== 'active'; // com o app aberto, só toca
    return { shouldShowBanner: hidden, shouldShowList: hidden, shouldPlaySound: true, shouldSetBadge: false };
  },
});

export async function setupNotifications() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('corridas', {
    name: 'Corridas', importance: Notifications.AndroidImportance.MAX, sound: 'default',
    vibrationPattern: [0, 400, 200, 400, 200, 600], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC });
  await Notifications.requestPermissionsAsync();
}
export const notify = (title, body) => Notifications.scheduleNotificationAsync({
  content: { title, body, sound: 'default', priority: Notifications.AndroidNotificationPriority.MAX }, trigger: { channelId: 'corridas' } }).catch(() => {});
