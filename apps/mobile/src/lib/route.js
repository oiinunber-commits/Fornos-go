import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { kmBetween } from './places';

// Caminho pelas ruas (OSRM sobre o OpenStreetMap). Os servidores públicos são para pouco uso; quando o
// movimento crescer, aponte EXPO_PUBLIC_ROUTES_URL para um servidor próprio ou contratado.
const SERVERS = process.env.EXPO_PUBLIC_ROUTES_URL ? [process.env.EXPO_PUBLIC_ROUTES_URL]
  : ['https://router.project-osrm.org/route/v1/driving', 'https://routing.openstreetmap.de/routed-car/route/v1/driving'];
const CACHE = 'rotas-recentes', at = ([lat, lng]) => ({ lat, lng });
const keyOf = (a, b) => [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join();
let saved = null; const running = new Map();

async function ask(server, a, b) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch(`${server}/${a.lng.toFixed(5)},${a.lat.toFixed(5)};${b.lng.toFixed(5)},${b.lat.toFixed(5)}?overview=full&geometries=geojson`,
      { signal: ctl.signal, headers: { 'User-Agent': 'FornosGO/1.0' } });
    const r = (await res.json()).routes?.[0];
    if (!r) throw new Error('sem rota');
    return { distanciaKm: Math.round(r.distance / 10) / 100, duracaoMin: Math.max(1, Math.round(r.duration / 60)), polyline: r.geometry.coordinates };
  } finally { clearTimeout(t); }
}

/**
 * Rota real entre dois pontos { lat, lng }: { distanciaKm, duracaoMin, polyline: [[lng, lat], …] }.
 * Tenta dois servidores e depois a última rota guardada. Sem nenhum, devolve `estimada: true` e
 * polyline vazia: o servidor calcula o preço pelo ajuste e o mapa não desenha caminho inventado.
 */
export function calcularRota(partida, destino) {
  const key = keyOf(partida, destino);
  if (running.has(key)) return running.get(key);
  const job = (async () => {
    saved ||= JSON.parse(await AsyncStorage.getItem(CACHE).catch(() => null) || '[]');
    const old = saved.find((r) => r.key === key);
    if (old && Date.now() - old.at < 6 * 3600000) return old.rota;
    for (const server of SERVERS) {
      try {
        const rota = await ask(server, partida, destino);
        saved = [{ key, at: Date.now(), rota }, ...saved.filter((r) => r.key !== key)].slice(0, 12);
        AsyncStorage.setItem(CACHE, JSON.stringify(saved)).catch(() => {});
        return rota;
      } catch { /* tenta o próximo */ }
    }
    if (old) return old.rota;
    const km = kmBetween(partida, destino) * 1.3;
    return { distanciaKm: Math.round(km * 100) / 100, duracaoMin: Math.max(1, Math.round((km / 27) * 60)), polyline: [], estimada: true };
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

/** Rota viva para o mapa: refeita quando quem dirige anda ou sai do caminho. */
export function useRoute(from, to) {
  const [route, setRoute] = useState(null), last = useRef({ time: 0 });
  const key = from && to ? keyOf(at(from), at(to)) : '';
  useEffect(() => {
    if (!key) { setRoute(null); last.current = { time: 0 }; return; }
    const l = last.current, sameEnd = l.to && kmBetween(at(l.to), at(to)) < 0.02;
    if (!sameEnd) setRoute(null);
    if (sameEnd && kmBetween(at(l.from), at(from)) < 0.06) return;
    let alive = true;
    const t = setTimeout(async () => {
      const r = await calcularRota(at(from), at(to));
      if (!alive) return;
      last.current = { from, to, time: Date.now() };
      // sem internet no meio da corrida: mantém o caminho que já estava desenhado
      setRoute((old) => (r.estimada && old ? old : { line: r.polyline.length ? r.polyline : undefined, km: r.distanciaKm, min: r.duracaoMin }));
    }, sameEnd ? Math.max(0, 12000 - (Date.now() - l.time)) : 250);
    return () => { alive = false; clearTimeout(t); };
  }, [key]);
  return key ? route : null;
}
