import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, PanResponder, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../Texto';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { ART, Btn, C, Icon } from '../ui';

const GLOW = { borderColor: '#e6ebf7', borderWidth: 2, boxShadow: '0 0 22px 2px #b9c8ee88, inset 0 0 16px #b9c8ee33' };
/** Círculo com ícone de linha; `lit` acende o anel. */
const Ring = ({ icon, label, size = 104, lit }) => (
  <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: '#5b5e66', backgroundColor: '#08090a', alignItems: 'center', justifyContent: 'center' }, lit && GLOW]}>
    <Icon name={icon} size={size * 0.38} />{!!label && <Text style={{ color: C.white, fontSize: 15, fontWeight: '600', marginTop: 2 }}>{label}</Text>}
  </View>);
const card = { backgroundColor: '#0c0d0e', borderWidth: 1, borderColor: '#5b5e66', borderRadius: 24 };

function Where({ k }) {
  return <View style={{ alignItems: 'center' }}><Ring icon="motorbike" label="Moto" size={148 * k} lit />
    <View style={{ flexDirection: 'row', gap: 56, marginTop: 14 }}><Ring icon="car-side" label="Carro" size={118 * k} /><Ring icon="package-variant-closed" label="Entrega" size={118 * k} /></View></View>;
}
function Price({ w }) {
  return <View style={{ width: w, height: w * 0.79 }}><Image source={ART.route} fadeDuration={0} style={{ width: w, height: w * 0.79 }} />
    <View style={[card, { position: 'absolute', left: 22, top: '10%', paddingVertical: 12, paddingHorizontal: 18 }]}><Text style={{ color: C.muted, fontSize: 13 }}>Exemplo de corrida</Text><Text style={{ color: C.white, fontSize: 28, fontWeight: '700' }}>R$ 5,50</Text></View>
    <View style={[card, { position: 'absolute', right: 22, bottom: '12%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16 }]}><Icon name="motorbike" size={24} /><Text style={{ color: C.white, fontSize: 15, fontWeight: '600' }}>Chega em 4 min</Text></View></View>;
}
function Safe({ k }) {
  return <View style={{ width: '100%', paddingHorizontal: 26, gap: 12 * k }}>
    <View style={[card, { padding: 18 * k, alignItems: 'center' }]}><Text style={{ color: C.muted, fontSize: 14 }}>Código de embarque</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>{['4', '8', '2', '1'].map((n) => <View key={n} style={[{ width: 50, height: 60 * k, borderRadius: 16, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }, GLOW, { borderWidth: 1 }]}><Text style={{ color: C.white, fontSize: 28, fontWeight: '700' }}>{n}</Text></View>)}</View></View>
    {[['account-check-outline', 'Foto, nome e placa do motorista'], ['share-variant-outline', 'Compartilhe com a família'], ['phone-outline', '190 a um toque']].map(([i, t]) => (
      <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><Ring icon={i} size={46 * k} /><Text style={{ color: C.white, fontSize: 16, flex: 1 }}>{t}</Text></View>))}
  </View>;
}
const STEPS = [[Where, 'Para onde vamos?', 'Moto, carro e entrega na sua cidade.'], [Price, 'O preço você sabe antes.', 'Veja o valor, peça e acompanhe o motorista no mapa.'], [Safe, 'Viaje com segurança.', 'Confira tudo antes de sair.']];
const CARDS = [['passenger', 'map-marker-outline', 'Quero pedir corrida', 'Moto, carro ou entrega, no Pix ou em dinheiro'], ['driver', 'motorbike', 'Quero ser motorista', 'Taxa baixa, sem mensalidade. Receba direto do cliente']];

/** Apresentação de quem não entrou: três telas de passar com o dedo e a escolha de como usar. Depois vem o login. */
let last = 0; // voltando do login, reabre na escolha
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets(), { width, height } = useWindowDimensions(), k = height < 740 ? 0.8 : 1, [n, setN] = useState(last), now = useRef(n); now.current = n; last = n;
  const go = (to) => setN(Math.max(0, Math.min(STEPS.length, to)));
  useEffect(() => { const b = BackHandler.addEventListener('hardwareBackPress', () => { if (!now.current) return false; go(now.current - 1); return true; }); return () => b.remove(); }, []);
  const swipe = useRef(PanResponder.create({ onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5, onPanResponderRelease: (_e, g) => { if (Math.abs(g.dx) > 40) go(now.current + (g.dx < 0 ? 1 : -1)); } })).current;
  const end = n === STEPS.length, [Art, title, text] = STEPS[n] || [null, 'Como você quer usar?', 'É uma conta só. Dá para trocar depois.'];
  return (
    <View {...swipe.panHandlers} style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar style="light" />
      <Image source={ART.start} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 14, paddingBottom: 8 }}>
        <View style={{ height: 78, alignItems: 'center', justifyContent: 'center' }}>
          <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" fadeDuration={0} style={{ width: 128, height: 78 }} />
          {!end && <Text accessibilityRole="button" onPress={() => go(STEPS.length)} style={{ position: 'absolute', right: 12, color: C.muted, fontSize: 16, padding: 12 }}>Pular</Text>}
        </View>
        {!end && <View style={{ flex: 1, minHeight: 200, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 * k }}><Art w={Math.min(width, 480) * k} k={k} /></View>}
        <View style={{ paddingHorizontal: 24, marginTop: end ? 34 * k * k : 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}><Text accessibilityRole="header" style={{ flexShrink: 1, color: C.white, fontSize: 38 * (k < 1 ? 0.84 : 1), lineHeight: 43 * (k < 1 ? 0.84 : 1), fontWeight: '700', letterSpacing: -1 }}>{title}</Text><Image source={ART.star} fadeDuration={0} style={{ width: 30, height: 30, marginLeft: 4, marginTop: -4 }} /></View>
          <Text style={{ color: C.muted, fontSize: 17, lineHeight: 24, marginTop: 10 }}>{text}</Text>
          {end && <View style={{ marginTop: 26, gap: 16 }}>{CARDS.map(([id, icon, name, detail], i) => (
            <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={name} onPress={() => onChoose(id)} style={[card, { borderRadius: 30, padding: 20 * k, flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 142 * k }]}>
              <Ring icon={icon} size={76} lit={!i} />
              <View style={{ flex: 1 }}><Text style={{ color: C.white, fontSize: 21, fontWeight: '700' }}>{name}</Text><Text style={{ color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 4 }}>{detail}</Text></View>
              <Icon name="arrow-right" size={26} /></TouchableOpacity>))}</View>}
        </View>
      </ScrollView>
        <View style={{ paddingHorizontal: 24, paddingTop: 10, paddingBottom: bottom + 6 }}>
          <View accessibilityLabel={`Tela ${n + 1} de ${STEPS.length + 1}`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 10 }}>{[...STEPS, 0].map((_, i) => <View key={i} style={{ width: i === n ? 26 : 8, height: 8, borderRadius: 4, backgroundColor: i === n ? C.white : '#3a3c42' }} />)}</View>
          {!end && <Btn big arrow glow title="Continuar" onPress={() => go(n + 1)} />}
          <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: C.muted, fontSize: 16, textAlign: 'center', paddingVertical: 14 }}>Já tem conta? <Text style={{ color: C.white, fontWeight: '800', textDecorationLine: 'underline' }}>Entrar</Text></Text>
        </View>
    </View>
  );
}
