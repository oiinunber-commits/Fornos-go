import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/** Cores do app. Os objetos são sempre os mesmos: trocar o tema muda o conteúdo deles e a tela redesenha. */
export const C = {};
export const s = {};
/** Escolhas da pessoa neste celular. `city` vazia: usa o GPS. */
export const prefs = { mode: 'dark', city: null, sound: true };
const ACCENT = '#faf1e4'; // creme do AEL

const DARK = { bg: '#000000', panel: '#0c0d0e', white: '#faf1e4', muted: '#a8a7a5', green: '#25c982', danger: '#ea1b2f', circle: '#17181a', chip: '#1b1c1f', second: '#08090a', secondLine: '#5b5e66', edge: '#232428', idle: '#8a8a8a', hint: '#888', amber: '#ffbf73', gold: '#ffc928', pale: '#ff7480', off: '#444' };
const LIGHT = { bg: '#f3f3f6', panel: '#ffffff', white: '#141417', muted: '#5c5c64', green: '#0b7a49', danger: '#d3142a', circle: '#e9e9ee', chip: '#e4e4ea', second: '#e9e9ee', secondLine: '#cfcfd6', edge: '#dcdce2', idle: '#6b6b73', hint: '#74747c', amber: '#8f4d00', gold: '#a86a00', pale: '#c4162a', off: '#b9b9c0' };
const LAST = 'aparencia';

const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');

function paint() {
  const light = false, accent = ACCENT;
  // `white` é a cor do texto; `on` é o texto em cima do creme, sempre preto
  Object.assign(C, light ? LIGHT : DARK, { light, red: accent, on: '#0a0a0a' },
    light ? { line: mix(accent, '#e2e2e8', 0.12), tint: mix(accent, '#ffffff', 0.08), mine: mix(accent, '#ffffff', 0.16) }
      : { line: mix(accent, '#0c0d0e', 0.18), tint: mix(accent, '#0c0c0e', 0.07), mine: mix(accent, '#0c0d0e', 0.18) });
  C.ink = accent;
  Object.assign(s, {
    container: { flex: 1, backgroundColor: C.bg },
    body: { padding: 18, paddingTop: 20, paddingBottom: 45 },
    logo: { fontSize: 32, fontWeight: '900', color: C.white, marginBottom: 8 },
    heading: { fontSize: 22, fontWeight: '800', color: C.white, marginTop: 24, marginBottom: 12 },
    muted: { color: C.muted, marginBottom: 10 },
    input: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 22, padding: 16, color: C.white, marginVertical: 7 },
    btn: { backgroundColor: C.red, padding: 16, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
    secondary: { backgroundColor: C.second, borderWidth: 1, borderColor: C.secondLine },
    btnText: { color: C.on, fontWeight: '800' },
    row: { flexDirection: 'row', gap: 8 },
    card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 24, padding: 16, marginVertical: 6 },
    bold: { color: C.white, fontWeight: '700', marginBottom: 5 },
    price: { fontSize: 24, fontWeight: '900', color: C.white, marginVertical: 12 },
    note: { fontSize: 12, color: C.muted, lineHeight: 18, marginTop: 10 },
  });
  // avisos do sistema e teclado acompanham
  try { Appearance.setColorScheme?.(light ? 'light' : 'dark'); } catch { /* sem suporte */ }
}
paint();

const listeners = new Set();
export const onPrefs = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setPrefs(change) {
  Object.assign(prefs, change); paint(); listeners.forEach((fn) => fn());
  AsyncStorage.setItem(LAST, JSON.stringify(prefs)).catch(() => {});
}
export async function loadPrefs() {
  const old = JSON.parse(await AsyncStorage.getItem(LAST).catch(() => null) || 'null');
  if (old) { delete old.accent; Object.assign(prefs, old); // versões antigas guardavam uma cor
    paint(); listeners.forEach((fn) => fn()); }
}

export const HOME_CITY = { name: 'Paragominas', lat: -2.9967, lng: -47.3528 };
