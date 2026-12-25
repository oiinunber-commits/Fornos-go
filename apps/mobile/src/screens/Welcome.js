import React from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { ART, Icon, Wide } from '../ui';

const CARDS = [['passenger', 'person', 'map-marker', 'Quero pedir corrida', 'Veja o preço antes, acompanhe no mapa e pague no Pix ou dinheiro'],
  ['driver', 'rider', 'motorbike', 'Quero ser motorista', 'Cadastre sua moto ou carro e receba direto do cliente']];
const Line = () => <View style={{ flex: 1, maxWidth: 34, height: 1, backgroundColor: '#ea1b2f' }} />;
/** Primeira tela de quem não entrou: a pessoa diz o que quer e cai no lugar certo. Sempre escura, como a abertura. */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets(), { height } = useWindowDimensions(), tall = Math.max(158, Math.min(210, height * 0.225));
  return (
    <View style={{ flex: 1, backgroundColor: '#050506' }}>
      <StatusBar style="light" />
      <Image source={ART.start} resizeMode="stretch" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16, paddingTop: top + 18, paddingBottom: bottom + 16 }}>
        <Wide source={ART.logoDark} ratio={4.63} margin={86} accessibilityLabel="FORNOS GO" />
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '600', textAlign: 'center', marginTop: 16 }}>Bem-vindo ao</Text>
        <Wide source={ART.sign} ratio={795 / 120} margin={44} accessible={false} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 6, marginBottom: 18 }}>
          <Line /><Text style={{ color: '#d0d0d4', fontSize: 15, textAlign: 'center' }}>Moto, carro e entrega na sua cidade</Text><Line /></View>
        {CARDS.map(([id, art, icon, title, text]) => (
          <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={title} onPress={() => onChoose(id)} style={{ minHeight: tall, flexDirection: 'row', alignItems: 'center', backgroundColor: '#111113', borderRadius: 24, borderWidth: 1, borderColor: '#5a2a30', overflow: 'hidden', marginBottom: 14 }}>
            <Image source={ART[art]} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '40%', height: '100%' }} />
            <View style={{ flex: 1, marginLeft: '40%', paddingLeft: 10, paddingVertical: 10 }}>
              <View style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: '#ea1b2f', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8 }}><Icon name={icon} color="#fff" /></View>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{title}</Text>
              <Text style={{ color: '#b9b9be', fontSize: 13, marginTop: 4, lineHeight: 18 }}>{text}</Text>
            </View>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#ea1b2f', borderWidth: 1, borderColor: '#ff5a64', alignItems: 'center', justifyContent: 'center', marginHorizontal: 12 }}><Icon name="chevron-right" size={28} color="#fff" /></View>
          </TouchableOpacity>))}
        <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: '#fff', fontSize: 16, textAlign: 'center', paddingVertical: 14 }}>Já tem conta? <Text style={{ color: '#ff3546', fontWeight: '800', textDecorationLine: 'underline' }}>Entrar</Text></Text>
      </ScrollView>
    </View>
  );
}
