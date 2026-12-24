import React from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { ART, Icon, Wide } from '../ui';

const CARDS = [['passenger', 'person', 'map-marker', 'Quero pedir corrida', 'Veja o preço antes, acompanhe no mapa e pague no Pix ou em dinheiro.'],
  ['driver', 'rider', 'motorbike', 'Quero ser motorista', 'Cadastre sua moto ou carro e receba direto do cliente.']];
/** Primeira tela: a pessoa diz o que quer e cai no cadastro certo. Sempre escura, como a abertura. */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets(), { height } = useWindowDimensions(), tall = Math.max(158, Math.min(210, height * 0.235));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#050506' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16, paddingTop: top + 18, paddingBottom: bottom + 16 }}>
      <StatusBar style="light" />
      <Wide source={ART.logoDark} ratio={4.63} margin={70} accessibilityLabel="FORNOS GO" />
      <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', textAlign: 'center', marginTop: 20 }}>Bem-vindo!</Text>
      <Text style={{ color: '#b9b9be', fontSize: 16, textAlign: 'center', marginTop: 4, marginBottom: 20 }}>Moto, carro e entrega na sua cidade</Text>
      {CARDS.map(([id, art, icon, title, text]) => (
        <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={title} onPress={() => onChoose(id)} style={{ height: tall, flexDirection: 'row', backgroundColor: '#131315', borderRadius: 24, borderWidth: 1, borderColor: '#3b3b40', overflow: 'hidden', marginBottom: 14 }}>
          <Image source={ART[art]} resizeMode="cover" style={{ width: '40%', height: tall }} />
          <View style={{ flex: 1, justifyContent: 'center', paddingLeft: 10, paddingRight: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ borderWidth: 1, borderColor: '#ea1b2f', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 }}><Icon name={icon} color="#fff" /></View>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#ea1b2f', alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-right" size={28} color="#fff" /></View>
            </View>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{title}</Text>
            <Text style={{ color: '#b9b9be', marginTop: 4, lineHeight: 19 }}>{text}</Text>
          </View>
        </TouchableOpacity>))}
      <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: '#fff', fontSize: 16, textAlign: 'center', paddingVertical: 14 }}>Já tem conta? <Text style={{ color: '#ff3546', fontWeight: '800' }}>Entrar</Text></Text>
    </ScrollView>
  );
}
