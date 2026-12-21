import { PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { rpc } from './supabase';

const TASK = 'fornos-gps', QUEUE = 'fornos-gps-fila', CONSENT = 'fornos-gps-aceite';
const MAX_QUEUE = 2000, BATCH = 200;

// Uma operação por vez: lotes chegam enquanto o anterior ainda está sendo enviado.
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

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
  if (Platform.Version >= 33) await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
  if (await isTracking()) return;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000,
    distanceInterval: 10,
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
}
