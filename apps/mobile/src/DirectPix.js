import React from 'react';
import { Alert, View } from 'react-native';
import { Text } from './Texto';
import * as Clipboard from 'expo-clipboard';
import { pixCode } from './lib/pix';
import QrCode from './QrCode';
import { Btn, money, s } from './ui';

export default function DirectPix({ pix, amount }) {
  const copy = async (text, title, hint) => { await Clipboard.setStringAsync(text); Alert.alert(title, hint); };
  const code = pixCode({ key: pix.pix_key, name: pix.name, amount });
  return (
    <View style={s.card}>
      <Text style={s.bold}>No destino, pague {money(amount)} para {pix.name || 'o motorista'}</Text>
      <Text style={s.muted}>Chave Pix: {pix.pix_key}</Text>
      <Btn title="Copiar Pix com o valor" onPress={() => copy(code, 'Código copiado', 'No app do seu banco, abra Pix copia e cola. Confira o nome do motorista antes de pagar.')} />
      <QrCode text={code} />
      <Text style={[s.muted, { textAlign: 'center' }]}>Outra pessoa vai pagar? É só apontar a câmera.</Text>
      <Btn title="Copiar só a chave" secondary onPress={() => copy(pix.pix_key, 'Chave copiada', `Faça um Pix de ${money(amount)} e confira o nome do motorista.`)} />
      <Text style={s.muted}>Pague na hora, sem agendar. O motorista confere no banco dele e encerra a corrida. Sem taxa para você.</Text>
    </View>
  );
}
