import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

/** Cores do app. Os objetos são sempre os mesmos: trocar o tema muda o conteúdo deles e a tela redesenha. */
export const C = {};
/** Fonte limpa do app: Roboto direto, sem seguir a fonte manuscrita do celular. */
export const FONT = 'Roboto';
export const s = {};
/** Escolhas da pessoa neste celular. `city` vazia: usa o GPS. */
export const prefs = { mode: 'light', city: null, sound: true };
/** Cor da AEL: verde musgo, diferente dos outros apps de corrida. */
const MUSGO = '#556B2F';

const DARK = { bg: '#0c0e09', panel: '#171a13', white: '#fff', muted: '#b3b8a6', green: '#25c982', danger: '#ea1b2f', circle: '#262a20', chip: '#2a2e24', second: '#1e2219', secondLine: '#3d4334', edge: '#262a20', idle: '#9aa18c', hint: '#8b917c', amber: '#ffbf73', gold: '#ffc928', pale: '#c9d6a8', off: '#4a5040' };
const LIGHT = { bg: '#ffffff', panel: '#ffffff', white: '#1a1d15', muted: '#5f6656', green: '#0b7a49', danger: '#d3142a', circle: '#eceee2', chip: '#e6e9da', second: '#eceee2', secondLine: '#cfd4bd', edge: '#dde1cf', idle: '#6d7461', hint: '#7c8370', amber: '#8f4d00', gold: '#a86a00', pale: '#7d8f57', off: '#b9bda9' };
const LAST = 'aparencia-ael-musgo'; // chave nova: todo mundo recebe o visual bege/musgo

const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');

function paint() {
  const light = prefs.mode === 'light', accent = MUSGO;
  // `white` é a cor do texto; `on` é o texto em cima do verde musgo, sempre branco
  Object.assign(C, light ? LIGHT : DARK, { light, red: accent, on: '#fff' },
    light ? { line: mix(accent, '#e2e2e8', 0.12), tint: mix(accent, '#ffffff', 0.08), mine: mix(accent, '#ffffff', 0.16) }
      : { line: mix(accent, '#151517', 0.18), tint: mix(accent, '#0c0c0e', 0.09), mine: mix(accent, '#151517', 0.18) });
  C.ink = light ? accent : '#a9bf7d'; // musgo claro para ícones no fundo escuro
  Object.assign(s, {
    container: { flex: 1, backgroundColor: C.bg },
    body: { padding: 18, paddingTop: 20, paddingBottom: 45 },
    logo: { fontFamily: FONT, fontSize: 32, fontWeight: '900', color: C.white, marginBottom: 8 },
    heading: { fontFamily: FONT, fontSize: 25, fontWeight: '800', color: C.white, marginTop: 24, marginBottom: 12 },
    muted: { fontFamily: FONT, color: C.muted, marginBottom: 10 },
    input: { fontFamily: FONT, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 20, padding: 15, color: C.white, marginVertical: 7 },
    btn: { backgroundColor: '#101c0d', padding: 17, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
    secondary: { backgroundColor: C.second, borderWidth: 1, borderColor: C.secondLine },
    btnText: { fontFamily: FONT, color: C.on, fontWeight: '800' },
    row: { flexDirection: 'row', gap: 8 },
    card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 24, padding: 16, marginVertical: 6 },
    bold: { fontFamily: FONT, color: C.white, fontWeight: '700', marginBottom: 5 },
    price: { fontFamily: FONT, fontSize: 24, fontWeight: '900', color: C.white, marginVertical: 12 },
    note: { fontFamily: FONT, fontSize: 12, color: C.muted, lineHeight: 18, marginTop: 10 },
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
  if (old) { delete old.accent; Object.assign(prefs, old); prefs.mode = 'light'; // mapa e telas claros, escolha do dono
    paint(); listeners.forEach((fn) => fn()); }
}

export const HOME_CITY = { name: 'Paragominas', lat: -2.9967, lng: -47.3528 };
