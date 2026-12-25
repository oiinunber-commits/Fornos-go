import React from 'react';
import { Alert, Image } from 'react-native';
import { Text } from './Texto';
import * as Clipboard from 'expo-clipboard';
import { Btn, s } from './ui';

export default function PixBox({ pix }) {
  const copy = async () => { await Clipboard.setStringAsync(pix.qr_code); Alert.alert('Código copiado', 'Cole no app do seu banco, em Pix copia e cola.'); };
  return (
    <>
      {!!pix.qr_code_base64 && <Image accessibilityLabel="QR Code Pix" style={{ width: 220, height: 220, alignSelf: 'center', marginVertical: 10, backgroundColor: '#fff' }}
        source={{ uri: 'data:image/png;base64,' + pix.qr_code_base64 }} />}
      <Btn title="Copiar código Pix" onPress={copy} />
      <Text style={s.note}>A confirmação aparece aqui automaticamente.</Text>
    </>
  );
}
