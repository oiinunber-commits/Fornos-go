import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { rpc, supabase } from './supabase';
import { tellMessages } from './mensagens';
import { ring, setupNotifications, stopRing } from './notify';
import { money } from '../ui';

const TASK = 'fornos-gps', QUEUE = 'fornos-gps-fila', CONSENT = 'fornos-gps-aceite';
const MAX_QUEUE = 2000, BATCH = 200;

// Uma operação por vez: lotes chegam enquanto o anterior ainda está sendo enviado.
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

// O serviço de GPS mantém o app vivo; aproveita cada posição para procurar corridas,
// inclusive com a tela apagada. Toca de novo a cada busca até aceitar, ignorar,
// a corrida sair da lista ou completar um minuto e meio.
const MAX_RINGS = 10;
let lastCheck = 0, ringing = false;
const rings = new Map();
export const ignoreRide = (id) => { rings.set(id, MAX_RINGS); return silence(); };
export async function silence() { if (ringing) { ringing = false; await stopRing(); } }

async function offerRides(l) {
  if (Date.now() - lastCheck < 8000) return;
  lastCheck = Date.now();
  // com o Waze aberto ou a tela apagada, a mensagem do passageiro também avisa
  const { data: { session } } = await supabase.auth.getSession();
  if (session) await tellMessages(session.user.id, 'Mensagem do passageiro');
  const rides = await rpc('available_rides', { p_lat: l.coords.latitude, p_lng: l.coords.longitude });
  const open = new Set(rides.map((r) => r.id));
  for (const id of rings.keys()) if (!open.has(id)) rings.delete(id);
  const waiting = rides.filter((r) => (rings.get(r.id) || 0) < MAX_RINGS);
  if (!waiting.length) return silence();
  const r = waiting[0];
  waiting.forEach((x) => rings.set(x.id, (rings.get(x.id) || 0) + 1));
  ringing = true;
  await ring(waiting.length > 1 ? `${waiting.length} corridas perto de você` : `${r.category === 'delivery' ? 'Nova entrega' : 'Nova corrida'}: ${money(r.estimated_fare)} em ${r.payment_method === 'pix' ? 'Pix' : 'dinheiro'}`,
    `A ${String(r.km_to_pickup).replace('.', ',')} km · ${r.origin_text.split(',')[0]} → ${r.destination_text.split(',')[0]}`);
}

async function handle(locations) {
  let queue = JSON.parse((await AsyncStorage.getItem(QUEUE)) || '[]');
  queue.push(...locations.map((l) => ({
    at: l.timestamp, lat: l.coords.latitude, lng: l.coords.longitude,
    acc: l.coords.accuracy, hdg: l.coords.heading, mock: !!l.mocked,
  })));
  queue = queue.slice(-MAX_QUEUE);
  await AsyncStorage.setItem(QUEUE, JSON.stringify(queue)); // sem internet, os pontos esperam aqui
  while (queue.length) {
    const active = await rpc('push_location', { p_points: queue.slice(0, BATCH) });
    queue = queue.slice(BATCH);
    await AsyncStorage.setItem(QUEUE, JSON.stringify(queue));
    if (active === false) return stopTracking(); // offline, bloqueado ou com aprovação revogada
  }
  await offerRides(locations[locations.length - 1]);
}

if (Platform.OS === 'android') {
  TaskManager.defineTask(TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    await serial(() => handle(data.locations)).catch(() => {}); // tenta de novo no próximo ponto
  });
}

export const hasConsent = async () => (await AsyncStorage.getItem(CONSENT)) === '1';
export const giveConsent = () => AsyncStorage.setItem(CONSENT, '1');

export async function isTracking() {
  return Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
}

/** Só pode ser chamado com o app aberto (regra do Android). */
export async function startTracking() {
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.status !== 'granted') throw new Error('Autorize a localização para ficar online.');
  if (p.android?.accuracy === 'coarse') throw new Error('Escolha a localização "Precisa" nas permissões do app.');
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Ligue o GPS do celular para ficar online.');
  await setupNotifications().catch(() => {});
  if (await isTracking()) return;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 6000,
    distanceInterval: 0, // parado também precisa procurar corridas
    foregroundService: {
      notificationTitle: 'FORNOS GO: você está online',
      notificationBody: 'Sua localização está sendo compartilhada para as corridas.',
      notificationColor: '#e52332',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking() {
  if (await isTracking()) await Location.stopLocationUpdatesAsync(TASK);
  await AsyncStorage.removeItem(QUEUE);
  await silence();
}
