import { useEffect, useRef, useState } from 'react';
import { kmBetween } from './places';

// Caminho pelas ruas (OpenStreetMap). O servidor público é para pouco uso; quando o
// movimento crescer, aponte EXPO_PUBLIC_ROUTES_URL para um servidor próprio ou contratado.
const ROUTES = process.env.EXPO_PUBLIC_ROUTES_URL || 'https://router.project-osrm.org';
const at = ([lat, lng]) => ({ lat, lng });

/** Caminho de `from` até `to`, refeito quando quem dirige anda ou sai da rota. */
export function useRoute(from, to) {
  const [route, setRoute] = useState(null), last = useRef({ time: 0 });
  const key = from && to ? `${from.map((n) => n.toFixed(4))}|${to.map((n) => n.toFixed(4))}` : '';
  useEffect(() => {
    if (!key) { setRoute(null); last.current = { time: 0 }; return; }
    const l = last.current, sameEnd = l.to && kmBetween(at(l.to), at(to)) < 0.02;
    if (!sameEnd) setRoute(null);
    if (sameEnd && kmBetween(at(l.from), at(from)) < 0.06) return;
    const ctl = new AbortController();
    const wait = sameEnd ? Math.max(0, 12000 - (Date.now() - l.time)) : 250;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${ROUTES}/route/v1/driving/${from[1].toFixed(5)},${from[0].toFixed(5)};${to[1].toFixed(5)},${to[0].toFixed(5)}?overview=full&geometries=geojson`,
          { signal: ctl.signal, headers: { 'User-Agent': 'FornosGO/1.0' } });
        const r = (await res.json()).routes?.[0];
        if (!r || ctl.signal.aborted) return;
        last.current = { from, to, time: Date.now() };
        setRoute({ line: r.geometry.coordinates, km: r.distance / 1000, min: Math.max(1, Math.round(r.duration / 60)) });
      } catch { /* sem caminho: o mapa continua com os pontos */ }
    }, wait);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [key]);
  return key ? route : null;
}
