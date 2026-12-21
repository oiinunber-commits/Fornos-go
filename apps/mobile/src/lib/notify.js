import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => {
    const hidden = AppState.currentState !== 'active'; // com o app aberto, só toca
    return { shouldShowBanner: hidden, shouldShowList: hidden, shouldPlaySound: true, shouldSetBadge: false };
  },
});

// O Android não deixa mudar o som de um canal já criado: se trocar o som, troque o nome.
const CALL = 'chamada-v1', INFO = 'aviso-v1';

export async function setupNotifications() {
  if (Platform.OS !== 'android') return;
  const base = { importance: Notifications.AndroidImportance.MAX, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC };
  await Notifications.setNotificationChannelAsync(CALL, { ...base, name: 'Chamada de corrida', sound: 'corrida.wav', vibrationPattern: [0, 600, 250, 600, 250, 600, 250, 900] });
  await Notifications.setNotificationChannelAsync(INFO, { ...base, name: 'Avisos da corrida', sound: 'aviso.wav', vibrationPattern: [0, 350, 150, 350] });
  await Notifications.requestPermissionsAsync();
}
const send = (channelId, sound, identifier, title, body) => Notifications.scheduleNotificationAsync({
  identifier, content: { title, body, sound, priority: Notifications.AndroidNotificationPriority.MAX }, trigger: { channelId } }).catch(() => {});

export const notify = (title, body) => send(INFO, 'aviso.wav', 'aviso', title, body);
/** Mesmo identificador: toca de novo sem empilhar notificações. */
export const ring = (title, body) => send(CALL, 'corrida.wav', 'chamada', title, body);
export const stopRing = () => Notifications.dismissNotificationAsync('chamada').catch(() => {});
