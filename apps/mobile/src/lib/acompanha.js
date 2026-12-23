import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { rpc, supabase } from './supabase';
import { notify } from './notify';
import { tellMessages } from './mensagens';
import { kmBetween } from './places';

// Mantém o app vivo enquanto o passageiro espera ou viaja, para avisar com a tela apagada.
// A posição do passageiro não é enviada a ninguém: só serve para o Android não fechar o app.
const TASK = 'fornos-passageiro', SEEN = 'corrida-avisada', OPEN = ['requested', 'accepted', 'arrived', 'in_progress'];
const NEWS = {
  accepted: (c) => ['Motorista a caminho!', c ? `${c.name.split(' ')[0]} vem de ${c.vehicle_model}, placa ${c.plate}.` : 'Abra o app para ver a placa e o código.'],
  arrived: (c) => ['Seu motorista chegou', `${c ? `${c.vehicle_model}, placa ${c.plate}.` : 'Confira a placa.'} Fale o código do app para ele.`],
  in_progress: () => ['Viagem começou', 'Boa viagem!'],
};
const contactOf = (id) => rpc('ride_contact', { p_ride: id }).then((x) => (x[0]?.plate ? x[0] : null), () => null);
let chain = Promise.resolve();
/** Avisa cada mudança uma vez só, venha ela da tela aberta ou do serviço. */
export const tellNews = (ride, mine) => (chain = chain.then(async () => {
  const now = `${ride.id}:${ride.status}`, before = await AsyncStorage.getItem(SEEN);
  if (before === now) return;
  await AsyncStorage.setItem(SEEN, now);
  if (before?.split(':')[0] !== ride.id) return; // primeira vez que vemos esta corrida
  if (ride.status === 'cancelled') { if (!mine) notify('Corrida cancelada', ride.cancel_reason || 'Peça outra quando quiser.'); return; }
  if (NEWS[ride.status]) notify(...NEWS[ride.status](ride.status === 'in_progress' ? null : await contactOf(ride.id)));
}).catch(() => {}));

const NEAR = 'chegando-avisado';
/** Distância até a partida, em km, se o motorista já está quase chegando. Posição velha não conta. */
export function almostThere(ride, live) {
  if (ride.status !== 'accepted' || !live || Date.now() - new Date(live.recorded_at) > 90000) return null;
  const km = kmBetween(live, { lat: ride.pickup_lat, lng: ride.pickup_lng });
  return km <= 0.5 ? km : null;
}
export const metersText = (km) => `${Math.max(50, Math.round(km * 20) * 50)} m`;
/** "Está chegando", uma vez por corrida. Espera um pouco depois do aceite, para os dois avisos não saírem juntos. */
export const tellNear = (ride, live) => (chain = chain.then(async () => {
  const km = almostThere(ride, live);
  if (km === null || Date.now() - new Date(ride.accepted_at) < 15000 || await AsyncStorage.getItem(NEAR) === ride.id) return;
  await AsyncStorage.setItem(NEAR, ride.id);
  const c = await contactOf(ride.id);
  notify('Seu motorista está chegando', `A cerca de ${metersText(km)}. ${c ? `${c.vehicle_model}, placa ${c.plate}.` : 'Confira a placa no app.'} Vá para o local de partida.`);
}).catch(() => {}));

let last = 0;
async function look() {
  if (AppState.currentState === 'active' || Date.now() - last < 6000) return;
  last = Date.now();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return stopFollowing();
  const { data, error } = await supabase.from('rides').select('id,status,cancelled_by,cancel_reason,accepted_at,pickup_lat,pickup_lng').eq('passenger_id', session.user.id).order('created_at', { ascending: false }).limit(1);
  if (error) return;
  if (data[0]) await tellNews(data[0], data[0].cancelled_by === session.user.id);
  if (data[0]?.status === 'accepted') {
    const { data: live } = await supabase.from('ride_live_location').select('lat,lng,recorded_at').eq('ride_id', data[0].id).maybeSingle();
    await tellNear(data[0], live);
  }
  if (['accepted', 'arrived', 'in_progress'].includes(data[0]?.status)) await tellMessages(session.user.id, 'Mensagem do motorista');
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
