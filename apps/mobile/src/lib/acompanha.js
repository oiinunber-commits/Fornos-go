import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { supabase } from './supabase';
import { notify } from './notify';

// Mantém o app vivo enquanto o passageiro espera ou viaja, para avisar com a tela apagada.
// A posição do passageiro não é enviada a ninguém: só serve para o Android não fechar o app.
const TASK = 'fornos-passageiro', SEEN = 'corrida-avisada', OPEN = ['requested', 'accepted', 'arrived', 'in_progress'];
const NEWS = {
  accepted: ['Motorista a caminho!', 'Abra o app para ver a placa e o código.'],
  arrived: ['Seu motorista chegou', 'Confira a placa e fale o código do app para ele.'],
  in_progress: ['Viagem começou', 'Boa viagem!'],
};
let chain = Promise.resolve();
/** Avisa cada mudança uma vez só, venha ela da tela aberta ou do serviço. */
export const tellNews = (ride, mine) => (chain = chain.then(async () => {
  const now = `${ride.id}:${ride.status}`, before = await AsyncStorage.getItem(SEEN);
  if (before === now) return;
  await AsyncStorage.setItem(SEEN, now);
  if (before?.split(':')[0] !== ride.id) return; // primeira vez que vemos esta corrida
  if (ride.status === 'cancelled') { if (!mine) notify('Corrida cancelada', ride.cancel_reason || 'Peça outra quando quiser.'); return; }
  if (NEWS[ride.status]) notify(...NEWS[ride.status]);
}).catch(() => {}));

let last = 0;
async function look() {
  if (AppState.currentState === 'active' || Date.now() - last < 6000) return;
  last = Date.now();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return stopFollowing();
  const { data, error } = await supabase.from('rides').select('id,status,cancelled_by,cancel_reason').eq('passenger_id', session.user.id).order('created_at', { ascending: false }).limit(1);
  if (error) return;
  if (data[0]) await tellNews(data[0], data[0].cancelled_by === session.user.id);
  if (!data[0] || !OPEN.includes(data[0].status)) await stopFollowing();
}
if (Platform.OS === 'android') TaskManager.defineTask(TASK, async () => { await look().catch(() => {}); });

const running = () => Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
/** Só funciona com o app aberto e com a localização autorizada; sem isso, os avisos vêm só com o app aberto. */
export async function followRide() {
  if (Platform.OS !== 'android' || await running()) return;
  if ((await Location.getForegroundPermissionsAsync()).status !== 'granted') return;
  await Location.startLocationUpdatesAsync(TASK, { accuracy: Location.Accuracy.Balanced, timeInterval: 8000, distanceInterval: 0,
    foregroundService: { notificationTitle: 'FORNOS GO: corrida em andamento', notificationBody: 'Vamos avisar quando o motorista aceitar e chegar.', notificationColor: '#ea1b2f', killServiceOnDestroy: false } });
}
export async function stopFollowing() { if (Platform.OS === 'android' && await running()) await Location.stopLocationUpdatesAsync(TASK); }
