import { prefs } from '../theme';

let ctx;
export function click() {
  if (!prefs.sound) return;
  try {
    ctx = ctx || new window.AudioContext(); ctx.resume?.();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(1050, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.05); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.06);
  } catch { /* som bloqueado pelo navegador */ }
}
