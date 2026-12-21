import * as Location from 'expo-location';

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

/** Nome do ponto escolhido no mapa ou no GPS. */
export async function describe({ lat, lng }) {
  const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  return join(a?.street || a?.name, a?.streetNumber, a?.district, a?.city || a?.subregion) || 'Ponto no mapa';
}

/** Sugestões enquanto a pessoa digita, com os lugares mais perto primeiro. */
export async function searchPlaces(text, near, signal) {
  const q = text.trim();
  const bias = near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lng.toFixed(3)}&zoom=12&location_bias_scale=0.1` : '';
  let found = [];
  try {
    const res = await fetch(`${PLACES}/api/?limit=15&q=${encodeURIComponent(q)}${bias}`, { signal, headers: { 'User-Agent': 'FornosGO/1.0' } });
    if (res.ok) found = (await res.json()).features
      .filter((f) => f.properties.countrycode === 'BR')
      .map(({ properties: p, geometry: { coordinates: [lng, lat] } }) => {
        const street = join(p.street || (p.type === 'street' ? p.name : ''), p.housenumber);
        const title = p.name || street;
        return { title, detail: join(street !== title && street, p.district, p.city, p.state), lat, lng };
      }).filter((p) => p.title);
  } catch (e) { if (signal?.aborted) throw e; } // serviço fora do ar: tenta o do aparelho
  if (!found.length) {
    const [c] = near ? await Location.reverseGeocodeAsync({ latitude: near.lat, longitude: near.lng }).catch(() => []) : [];
    const [hit] = await Location.geocodeAsync(join(q, c?.city || c?.subregion, c?.region, 'Brasil')).catch(() => []);
    if (hit) { const p = { lat: hit.latitude, lng: hit.longitude }; found = [{ ...p, title: q, detail: await describe(p) }]; }
  }
  const seen = new Set();
  return found
    .map((p) => ({ ...p, km: near ? kmBetween(near, p) : null }))
    .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
    .filter((p) => { const k = p.title + p.detail; return !seen.has(k) && seen.add(k); })
    .slice(0, 6);
}
