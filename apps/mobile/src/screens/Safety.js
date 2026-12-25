import React from 'react';
import { Linking, Modal, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Back, Logo, Orbit, Row, Sky, Title } from '../Space';
import { Bar, Btn, C } from '../ui';

/** Segurança durante a corrida: compartilhar, 190 e ajuda. */
export default function Safety({ pack, busy, onShare, onHelp, onClose }) {
  const { top, bottom } = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}><Bar /><Sky />
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 10, paddingBottom: 6, justifyContent: 'space-between' }}>
          <Logo /><View style={{ marginTop: 8 }}><Title>{'Sua órbita\nprotegida.'}</Title></View>
          <View style={{ alignItems: 'center' }}><Orbit art="shield" w={Math.min(width, 480) * (height < 760 ? 0.7 : 0.94)} /></View>
          <View style={{ paddingHorizontal: 18 }}>
            <Row icon="share-variant-outline" title={pack ? 'Avisar quem recebe' : 'Compartilhar minha corrida'} detail="Manda o motorista, a placa e o mapa ao vivo" onPress={busy ? undefined : onShare} />
            <Row icon="phone-alert" color={C.danger} danger title="Ligar para emergência 190" detail="Fale com a polícia em um toque" onPress={() => Linking.openURL('tel:190')} />
            <Row icon="headset" title="Ajuda" detail="Seu contato de emergência ou o suporte" onPress={busy ? undefined : onHelp} /></View>
        </ScrollView>
        <View style={{ paddingHorizontal: 24, paddingBottom: bottom + 8 }}><Btn big glow title="Compartilhar agora" disabled={busy} onPress={onShare} /><Text style={{ color: C.muted, textAlign: 'center', fontSize: 13, marginTop: 6 }}>Sua segurança em primeiro lugar</Text></View>
        <Back top={top} onPress={onClose} />
      </View>
    </Modal>
  );
}
