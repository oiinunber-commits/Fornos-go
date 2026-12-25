import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const WEB = Platform.OS === 'web';
if (!WEB) Notifications.setNotificationHandler({
  handleNotification: async () => {
    const hidden = AppState.currentState !== 'active'; // com o app aberto, só toca
    return { shouldShowBanner: hidden, shouldShowList: hidden, shouldPlaySound: true, shouldSetBadge: false };
  },
});

// O Android não deixa mudar o som de um canal já criado: se trocar o som, troque o nome.
const CALL = 'chamada-v4', INFO = 'aviso-v3';

export async function setupNotifications() {
  if (Platform.OS !== 'android') return;
  const base = { importance: Notifications.AndroidImportance.MAX, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC };
  // toques antigos
  for (const old of ['chamada-v1', 'chamada-v2', 'chamada-v3', 'aviso-v1', 'aviso-v2']) await Notifications.deleteNotificationChannelAsync(old).catch(() => {});
  await Notifications.setNotificationChannelAsync(CALL, { ...base, name: 'Chamada de corrida', sound: 'corrida4.wav', vibrationPattern: [0, 600, 250, 600, 250, 600, 250, 900] });
  await Notifications.setNotificationChannelAsync(INFO, { ...base, name: 'Avisos da corrida', sound: 'aviso3.wav', vibrationPattern: [0, 350, 150, 350] });
  await Notifications.requestPermissionsAsync();
}
const send = (channelId, sound, identifier, title, body) => Notifications.scheduleNotificationAsync({
  identifier, content: { title, body, sound, priority: Notifications.AndroidNotificationPriority.MAX }, trigger: { channelId } }).catch(() => {});

/** No navegador não há notificação do sistema: toca um aviso com o app aberto. */
function beep() {
  try {
    const ctx = new window.AudioContext(), t = ctx.currentTime;
    [880, 1175].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.25, t + i * 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.2 + 0.3); o.connect(g).connect(ctx.destination); o.start(t + i * 0.2); o.stop(t + i * 0.2 + 0.3); });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* som bloqueado pelo navegador */ }
}
export const notify = (title, body, id = 'aviso') => WEB ? beep() : send(INFO, 'aviso3.wav', id, title, body);
/** Mesmo identificador: toca de novo sem empilhar notificações. */
export const ring = (title, body) => send(CALL, 'corrida4.wav', 'chamada', title, body);
export const stopRing = () => Notifications.dismissNotificationAsync('chamada').catch(() => {});
/** Lembrete da corrida marcada: fica no celular e toca mesmo com o app fechado. */
export const remindAt = (id, date, title, body) => { if (!WEB) Notifications.scheduleNotificationAsync({ identifier: 'agenda-' + id, content: { title, body, sound: 'aviso3.wav' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: INFO } }).catch(() => {}); };
export const forgetReminder = (id) => { if (!WEB) Notifications.cancelScheduledNotificationAsync('agenda-' + id).catch(() => {}); };
