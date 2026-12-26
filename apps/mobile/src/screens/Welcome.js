import React from 'react';
import { Image, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { HOME_CARRO, HOME_MOTO } from '../homeCards';
import { FONT, Icon, Logo } from '../ui';

const ESCURO = '#2f3d1c', MUSGO = '#556B2F', BEGE = '#f7f3e8', CLARO = '#e6e9da', SUAVE = '#6b7258';

/** Bem-vindo aprovado: carro e moto, Google e Ser motorista. Sem celular nem código. */
export default function Welcome({ onChoose, onGoogle }) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: BEGE, paddingTop: top + 18, paddingBottom: bottom + 18, paddingHorizontal: 22 }}>
      <StatusBar style="dark" />
      <Logo size={34} color={ESCURO} style={{ alignItems: 'flex-start', paddingHorizontal: 0, marginLeft: -6 }} />
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 26 }}>
          <View style={{ flex: 1.25, height: 150, borderRadius: 26, backgroundColor: '#fffdf6', overflow: 'hidden', elevation: 2 }}>
            <Image source={{ uri: HOME_CARRO }} resizeMode="contain" accessibilityLabel="Carro verde musgo" style={{ width: '100%', height: '100%' }} />
          </View>
          <View style={{ flex: 1, height: 150, borderRadius: 26, backgroundColor: '#fffdf6', overflow: 'hidden', elevation: 2 }}>
            <Image source={{ uri: HOME_MOTO }} resizeMode="contain" accessibilityLabel="Moto verde musgo" style={{ width: '100%', height: '100%' }} />
          </View>
        </View>
        <Text style={{ color: ESCURO, fontFamily: FONT, fontSize: 36, lineHeight: 42, fontWeight: '900' }}>Bem-vindo ao AEL</Text>
        <Text style={{ color: SUAVE, fontFamily: FONT, fontSize: 16, lineHeight: 23, marginTop: 8 }}>Moto, carro e entrega em Paragominas, com preço fechado e sem surpresa.</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continuar com Google" onPress={onGoogle}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#fffdf6', borderWidth: 1.5, borderColor: '#e8e6d8', borderRadius: 999, paddingVertical: 16, elevation: 2 }}>
        <Icon name="google" size={23} color="#4285f4" />
        <Text style={{ color: ESCURO, fontFamily: FONT, fontSize: 16, fontWeight: '900' }}>Continuar com Google</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ser motorista" onPress={() => onChoose('driver')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: ESCURO, borderRadius: 999, paddingVertical: 17, marginTop: 12 }}>
        <Icon name="steering" size={23} color={BEGE} />
        <Text style={{ color: BEGE, fontFamily: FONT, fontSize: 16, fontWeight: '900' }}>Ser motorista</Text>
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 22, marginTop: 16 }}>
        <Text accessibilityRole="button" onPress={() => onChoose('passenger')} style={{ color: MUSGO, fontFamily: FONT, fontSize: 14, fontWeight: '800' }}>Criar conta</Text>
        <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: MUSGO, fontFamily: FONT, fontSize: 14, fontWeight: '800' }}>Já tenho conta</Text>
      </View>
      <Text style={{ color: SUAVE, fontFamily: FONT, fontSize: 11.5, textAlign: 'center', marginTop: 12 }}>Termos de uso • Privacidade</Text>
    </View>
  );
}
