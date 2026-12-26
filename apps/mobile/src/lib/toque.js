import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { prefs } from '../theme';

// toca junto com a música da pessoa, sem parar nada
setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }).catch(() => {});
let player;
/** Som curto dos botões. Dá para desligar em Configurações. */
export function click() {
  if (!prefs.sound) return;
  try {
    if (!player) { player = createAudioPlayer(require('../../assets/sons/toque.wav')); player.volume = 0.15; } else player.seekTo(0).catch(() => {});
    player.play();
  } catch { /* sem som não atrapalha o toque */ }
}
