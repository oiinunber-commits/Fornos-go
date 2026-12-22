import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/** Cores do app. Os objetos são sempre os mesmos: trocar o tema muda o conteúdo deles e a tela redesenha. */
export const C = {};
export const s = {};
/** Escolhas da pessoa neste celular. `city` vazia: usa o GPS. */
export const prefs = { mode: 'dark', accent: 'red', city: null };
export const ACCENTS = [['red', 'Vermelho', '#ea1b2f'], ['blue', 'Azul', '#1f6feb'], ['green', 'Verde', '#12833f'], ['orange', 'Laranja', '#c84a08'], ['purple', 'Roxo', '#7c3aed'], ['pink', 'Rosa', '#d01f78']];

const DARK = { bg: '#09090a', panel: '#151517', white: '#fff', muted: '#a9a9ae', green: '#25c982', danger: '#ea1b2f', circle: '#262626', chip: '#292929', second: '#1d1d20', secondLine: '#3b3b40', edge: '#232326', idle: '#8a8a8a', hint: '#888', amber: '#ffbf73', gold: '#ffc928', pale: '#ff7480', off: '#444' };
const LIGHT = { bg: '#f3f3f6', panel: '#ffffff', white: '#141417', muted: '#5c5c64', green: '#0b7a49', danger: '#d3142a', circle: '#e9e9ee', chip: '#e4e4ea', second: '#e9e9ee', secondLine: '#cfcfd6', edge: '#dcdce2', idle: '#6b6b73', hint: '#74747c', amber: '#8f4d00', gold: '#a86a00', pale: '#c4162a', off: '#b9b9c0' };
const LAST = 'aparencia';

const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');

function paint() {
  const light = prefs.mode === 'light', accent = (ACCENTS.find((a) => a[0] === prefs.accent) || ACCENTS[0])[2];
  // `white` é a cor do texto; `on` é o texto em cima da cor escolhida, sempre branco
  Object.assign(C, light ? LIGHT : DARK, { light, red: accent, on: '#fff' },
    light ? { line: mix(accent, '#e2e2e8', 0.12), tint: mix(accent, '#ffffff', 0.08), mine: mix(accent, '#ffffff', 0.16) }
      : { line: mix(accent, '#151517', 0.18), tint: mix(accent, '#0c0c0e', 0.09), mine: mix(accent, '#151517', 0.18) });
  // na cor escura, o azul e o roxo escuros somem no fundo: ícones usam um tom mais claro
  C.ink = light ? accent : { blue: '#5b9bff', green: '#3fc777', orange: '#ff7a33', purple: '#a783ff', pink: '#ff6bb0' }[prefs.accent] || accent;
  Object.assign(s, {
    container: { flex: 1, backgroundColor: C.bg },
    body: { padding: 18, paddingTop: 20, paddingBottom: 45 },
    logo: { fontSize: 32, fontWeight: '900', color: C.white, marginBottom: 8 },
    heading: { fontSize: 22, fontWeight: '800', color: C.white, marginTop: 24, marginBottom: 12 },
    muted: { color: C.muted, marginBottom: 10 },
    input: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14, color: C.white, marginVertical: 7 },
    btn: { backgroundColor: C.red, padding: 15, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
    secondary: { backgroundColor: C.second, borderWidth: 1, borderColor: C.secondLine },
    btnText: { color: C.on, fontWeight: '800' },
    row: { flexDirection: 'row', gap: 8 },
    card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 18, padding: 14, marginVertical: 6 },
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
  if (old) { Object.assign(prefs, old); paint(); listeners.forEach((fn) => fn()); }
}

export const HOME_CITY = { name: 'Paragominas', lat: -2.9967, lng: -47.3528 };
