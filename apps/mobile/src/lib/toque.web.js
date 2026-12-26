import { prefs } from '../theme';

let ctx;
export function click() {
  if (!prefs.sound) return;
  try {
    ctx = ctx || new window.AudioContext(); ctx.resume?.();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(720, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.04); g.gain.setValueAtTime(0.03, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.05);
  } catch { /* som bloqueado pelo navegador */ }
}
