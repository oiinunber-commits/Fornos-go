import * as Location from 'expo-location';
import { rpc } from './supabase';

// Busca de lugares do OpenStreetMap. O servidor público serve para testes e pouco uso;
// para crescer, aponte EXPO_PUBLIC_PLACES_URL para um servidor próprio ou contratado.
const PLACES = process.env.EXPO_PUBLIC_PLACES_URL || 'https://photon.komoot.io';

const join = (...parts) => [...new Set(parts.filter(Boolean))].join(', ');

export function kmBetween(a, b) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export async function askLocation() {
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.status !== 'granted') throw new Error('Autorize a localização para usar o GPS.');
}
export async function currentPosition() {
  await askLocation();
  const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: l.coords.latitude, lng: l.coords.longitude };
}

const plain = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const RADIUS = 40; // km: além disso já é outra cidade

async function photon(path, signal) {
  const res = await fetch(PLACES + path, { signal, headers: { 'User-Agent': 'FornosGO/1.0' } });
  return res.ok ? (await res.json()).features : [];
}
const streetOf = (p) => join(p.street || (p.type === 'street' ? p.name : ''), p.housenumber);

/** Nome do ponto escolhido no mapa ou no GPS. */
export async function describe({ lat, lng }) {
  const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  const text = join(a?.street || a?.name, a?.streetNumber, a?.district, a?.city || a?.subregion);
  if (text) return text;
  // o serviço do aparelho falha em alguns celulares: usa o do mapa
  const [f] = await photon(`/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&radius=0.3`).catch(() => []);
  const p = f?.properties;
  return (p && join(streetOf(p) || p.name, p.district, p.city)) || 'Ponto no mapa';
}

const cities = new Map();
/** Cidade e estado de onde a pessoa está, com o centro da cidade. */
async function cityAt({ lat, lng }) {
  const id = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  if (cities.has(id)) return cities.get(id);
  const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  let name = a?.city || a?.subregion, state = a?.region;
  if (!name) { const [f] = await photon(`/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`).catch(() => []); name = f?.properties.city; state = f?.properties.state; }
  if (!name) return null;
  const [c] = await Location.geocodeAsync(join(name, state, 'Brasil')).catch(() => []);
  const city = { name, state, center: c && { lat: c.latitude, lng: c.longitude } };
  cities.set(id, city);
  return city;
}

/** Procura só na cidade da pessoa: base de lugares, mapa público e serviço do aparelho. */
export async function searchPlaces(text, near, signal) {
  const q = text.trim(), city = near && await cityAt(near);
  if (signal?.aborted) return [];
  const box = near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lng.toFixed(3)}&zoom=12&location_bias_scale=0.1&bbox=${[near.lng - 0.36, near.lat - 0.36, near.lng + 0.36, near.lat + 0.36].map((n) => n.toFixed(3)).join(',')}` : '';
  const [ours, map, device] = await Promise.all([
    near ? rpc('search_city', { p_q: q, p_lat: near.lat, p_lng: near.lng, p_city: city?.name ?? null }).catch(() => []) : [],
    photon(`/api/?limit=20&q=${encodeURIComponent(q)}${box}`, signal).catch(() => []),
    Location.geocodeAsync(join(q, city?.name, city?.state, 'Brasil')).catch(() => []),
  ]);
  const found = map.filter((f) => f.properties.countrycode === 'BR'
    && (!city || !f.properties.city || plain(f.properties.city) === plain(city.name)))
    .map(({ properties: p, geometry: { coordinates: [lng, lat] } }) => {
      const street = streetOf(p), title = p.name || street;
      return { title, detail: join(street !== title && street, p.district, p.city), lat, lng };
    }).filter((p) => p.title);
  // quando não conhece o nome, o aparelho devolve o centro da cidade: isso não é resultado
  const hit = device[0] && { lat: device[0].latitude, lng: device[0].longitude };
  if (hit && !ours.length && !found.length && city?.center && kmBetween(hit, city.center) > 0.3 && kmBetween(hit, near) <= RADIUS) {
    const [title, ...rest] = (await describe(hit)).split(', ');
    if (title !== 'Ponto no mapa') found.push({ ...hit, title, detail: rest.join(', ') });
  }
  const dist = (p) => ({ ...p, km: near ? kmBetween(near, p) : null });
  const rest = found.map(dist).filter((p) => p.km == null || p.km <= RADIUS).sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
  const list = [];
  for (const p of [...ours.map((x) => dist({ ...x, title: x.name, detail: join(x.detail, x.city) })), ...rest]) {
    // o mesmo lugar costuma vir das duas fontes
    if (!list.some((x) => plain(x.title) === plain(p.title) && kmBetween(x, p) < 0.3)) list.push(p);
  }
  return list.slice(0, 12);
}
