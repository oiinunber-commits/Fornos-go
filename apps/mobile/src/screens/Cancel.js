import React, { useState } from 'react';
import { Image, Modal, ScrollView, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { ART, Bar, Btn, C, money } from '../ui';

const WHY = {
  waiting: ['Mudei de ideia', 'Está demorando', 'Pedi errado', 'Outro motivo'],
  passenger: ['Mudei de ideia', 'Motorista demorou', 'Pedi errado', 'O motorista pediu para cancelar', 'O veículo ou a placa é outro', 'Outro motivo'],
  driver: ['Problema no veículo', 'Longe demais', 'O passageiro pediu para cancelar', 'Não me senti seguro', 'Outro motivo'],
};
const FREE = /pediu para cancelar|placa é outro/; // a mesma regra do servidor

/** Tela de cancelar: escolhe o motivo, vê se tem taxa e só então confirma. */
export default function Cancel({ who, fee = 0, arrived, pack, busy, onConfirm, onClose }) {
  const { top, bottom } = useSafeAreaInsets(), [why, setWhy] = useState(null);
  const cost = why && FREE.test(why) ? 0 : fee, what = pack ? 'entrega' : 'corrida';
  const note = who === 'waiting' ? 'Ninguém aceitou ainda. Cancelar é grátis.'
    : who === 'driver' ? 'O passageiro é avisado na hora e precisa pedir outra.'
      : `${arrived ? 'O motorista já chegou e gastou combustível.' : 'O motorista já está vindo.'} Quem cancela 3 vezes assim em 2 horas fica um tempo sem poder pedir.`;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}><Bar />
        <Image source={ART.start} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <ScrollView contentContainerStyle={{ padding: 22, paddingTop: top + 12, paddingBottom: 12 }}>
          <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" fadeDuration={0} style={{ width: 118, height: 72, alignSelf: 'center' }} />
          <View style={{ alignSelf: 'center', marginTop: 22 }}><Text accessibilityRole="header" style={{ color: C.white, fontSize: 40, lineHeight: 45, fontWeight: '700', letterSpacing: -1, textAlign: 'center' }}>{`Cancelar\n${what}?`}</Text><Image source={ART.star} style={{ position: 'absolute', right: -22, top: 34, width: 34, height: 34 }} /></View>
          <Text style={{ color: C.white, fontSize: 18, textAlign: 'center', marginTop: 8 }}>Conta pra gente o motivo.</Text>
          <Text style={{ color: C.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 6, marginBottom: 18 }}>{note}</Text>
          <View accessibilityRole="radiogroup" style={{ gap: 10 }}>{WHY[who].map((t) => { const on = why === t; return (
            <TouchableOpacity key={t} accessibilityRole="radio" accessibilityLabel={t} accessibilityState={{ checked: on }} onPress={() => setWhy(t)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: on ? C.tint : C.panel, borderWidth: on ? 2 : 1, borderColor: on ? C.white : C.secondLine, margin: on ? 0 : 1, borderRadius: 24, minHeight: 60, paddingVertical: 12, paddingHorizontal: 18 }}>
              <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#cfd9f2', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 8px #b9c8ee88' }}>{on && <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: C.white }} />}</View><Text style={{ flex: 1, color: C.white, fontSize: 17, fontWeight: '600' }}>{t}</Text>
            </TouchableOpacity>); })}</View>
        </ScrollView>
        <View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: bottom + 14 }}>
          {who !== 'driver' && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 4 }}>
            <Text style={{ color: C.muted, fontSize: 15, flex: 1 }}>{cost > 0 ? 'Taxa, cobrada na próxima corrida. Vai para o motorista.' : 'Taxa de cancelamento'}</Text><Text style={{ color: C.white, fontSize: 18, fontWeight: '800', marginLeft: 12 }}>{cost > 0 ? money(cost) : 'Grátis'}</Text></View>}
          <View style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1 }}><Btn big title="Voltar" secondary onPress={onClose} /></View><View style={{ flex: 1 }}><Btn big title={busy ? 'Aguarde…' : 'Cancelar'} glow={!!why} disabled={busy || !why} onPress={() => onConfirm(why)} /></View></View>
        </View>
      </View>
    </Modal>
  );
}
