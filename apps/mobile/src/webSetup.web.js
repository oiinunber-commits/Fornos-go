import { Linking } from 'react-native';

// Abrir em outra aba depois de uma espera é barrado pelo Safari; ir direto funciona.
Linking.openURL = async (url) => { window.location.href = url; };
