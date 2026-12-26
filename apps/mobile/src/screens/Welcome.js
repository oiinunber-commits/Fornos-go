import React from 'react';
import { Image, ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { ART, Icon, Wide } from '../ui';

const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f6f5ef', TEXTO = '#2c331f', SUAVE = '#6b7258';
const VANTAGENS = [['tag-outline', 'Preço na tela'], ['qrcode', 'Pix rápido'], ['shield-check-outline', 'Seguro de verdade']];
/** Primeira tela de quem não entrou: explica o que é a AEL antes de pedir login e a pessoa escolhe o caminho. */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: BEGE }}>
      <StatusBar style="dark" />
      <View style={{ position: 'absolute', top: -90, right: -70, width: 230, height: 230, borderRadius: 115, backgroundColor: '#e4e8d2' }} />
      <View style={{ position: 'absolute', bottom: -120, left: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: '#e9ecd9' }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 22, paddingTop: top + 22, paddingBottom: bottom + 18 }}>
        <Wide source={ART.logo} ratio={4.63} margin={70} accessibilityLabel="AEL Carros e Motos" />
        <Text style={{ color: ESCURO, fontSize: 32, fontWeight: '800', textAlign: 'center', marginTop: 22 }}>Seja bem-vindo à AEL</Text>
        <View style={{ alignSelf: 'center', width: 72, height: 4, borderRadius: 2, backgroundColor: MUSGO, marginTop: 10 }} />
        <Text style={{ color: TEXTO, fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 14, paddingHorizontal: 8 }}>
          Corridas de moto e carro em Paragominas, com preço na tela antes de pedir e pagamento no Pix ou dinheiro.
        </Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quero pedir corrida" onPress={() => onChoose('passenger')}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: MUSGO, borderRadius: 999, paddingVertical: 17, marginTop: 26 }}>
          <Icon name="map-marker" color="#fff" />
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>Quero pedir corrida</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quero ser motorista" onPress={() => onChoose('driver')}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1.5, borderColor: MUSGO, borderRadius: 999, paddingVertical: 16, marginTop: 12 }}>
          <Icon name="steering" color={MUSGO} />
          <Text style={{ color: ESCURO, fontSize: 17, fontWeight: '800' }}>Quero ser motorista</Text>
        </TouchableOpacity>
        <Text style={{ color: SUAVE, fontSize: 13, textAlign: 'center', marginTop: 10 }}>Motorista: cadastre sua moto ou carro e receba direto do cliente.</Text>
        <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: TEXTO, fontSize: 16, textAlign: 'center', paddingVertical: 16 }}>
          Já tenho conta. <Text style={{ color: MUSGO, fontWeight: '800', textDecorationLine: 'underline' }}>Entrar</Text>
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 6 }}>
          {VANTAGENS.map(([icon, label]) => (
            <View key={label} style={{ alignItems: 'center', width: '31%' }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#e4e8d2', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={MUSGO} /></View>
              <Text style={{ color: SUAVE, fontSize: 12, textAlign: 'center', marginTop: 6 }}>{label}</Text>
            </View>))}
        </View>
        <Text style={{ color: SUAVE, fontSize: 13, textAlign: 'center', marginTop: 22 }}>Feito para Paragominas</Text>
      </ScrollView>
    </View>
  );
}
