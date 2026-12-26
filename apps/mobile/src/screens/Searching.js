import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, Text, useWindowDimensions, View } from 'react-native';
import { FONT, Icon, money } from '../ui';
import { WELCOME_CARRO, WELCOME_ENTREGA, WELCOME_MOTO } from '../welcomeCards';

const TOTAL = 60;
const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f7f5ec', CLARO = '#e6e9da', CLARO2 = '#eef0e2';
const LINHA = '#dde1cf', TEXTO = '#2c331f', SUAVE = '#6b7258', BRANCO = '#ffffff';

/** Procurando motorista igual à imagem aprovada: painel claro bege, círculos musgo
 *  pulsando e o veículo da categoria pedida no meio — motoboy na moto, carro
 *  moderno com motorista ou motoboy entregando o pacote. Nada de ícone genérico. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const pulse = useRef(new Animated.Value(0)).current, pack = ride.ride_deliveries;
  const { height } = useWindowDimensions();
  // u encolhe tudo junto em celular baixo, pra caber sem cortar nem quebrar texto
  const u = Math.max(0.8, Math.min(1, height / 840));
  useEffect(() => {
    const a = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2000, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    a.start(); return () => a.stop();
  }, []);
  const left = Math.max(0, TOTAL - waited), n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto';
  const art = pack ? WELCOME_ENTREGA : ride.category === 'car' ? WELCOME_CARRO : WELCOME_MOTO;
  const artLabel = pack ? 'Motoboy entregando o pacote' : ride.category === 'car' ? 'Carro verde musgo com motorista' : 'Motoboy de capacete na moto verde musgo';
  const ring = (delay) => <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: 150 * u, height: 150 * u, borderRadius: 75 * u, borderWidth: 2, borderColor: MUSGO,
      opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.42, 0.14, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.72 + delay, 1.28 + delay] }) }],
    }} />;
  const stop = (label, icon, color, text, last) => (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ alignItems: 'center', width: 28 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: CLARO, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={16} color={color} />
        </View>
        {!last && <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: '#cfd4bd', marginVertical: 3, borderRadius: 1 }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 10 * u }}>
        <Text allowFontScaling={false} style={{ color: SUAVE, fontFamily: FONT, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2 }}>{label}</Text>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ color: TEXTO, fontFamily: FONT, fontSize: 16, lineHeight: 20, fontWeight: '800', marginTop: 1 }}>{String(text || '').split(',')[0]}</Text>
      </View>
    </View>
  );
  const waitText = near == null ? 'Segura aí, estamos chamando pra você'
    : n ? `Chamando ${n} ${one}${n > 1 ? 's' : ''} perto de você. Chega em ~${arrive} min.`
    : waited > 25 ? `Ainda procurando. Se um ${one} entrar agora, recebe o seu pedido na hora.`
    : `${one === 'moto' ? 'Nenhuma moto online' : 'Nenhum carro online'} agora. Se alguém entrar, recebe o seu pedido na hora.`;
  return (
    <View style={{ marginHorizontal: -16, marginTop: -16, marginBottom: -14, paddingHorizontal: 18, paddingTop: 12 * u, paddingBottom: 16, backgroundColor: BEGE, borderTopLeftRadius: 34, borderTopRightRadius: 34 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center', height: 156 * u }}>
        {ring(0)}{ring(0.22)}{ring(0.44)}
        <View style={{ width: 118 * u, height: 118 * u, borderRadius: 59 * u, backgroundColor: '#f3efe3', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: MUSGO, overflow: 'hidden', elevation: 3 }}>
          <Image source={{ uri: art }} resizeMode="contain" accessibilityIgnoresInvertColors accessibilityLabel={artLabel}
            style={{ width: '118%', height: '118%' }} />
        </View>
      </View>
      <View style={{ alignSelf: 'center', marginTop: 8 * u, backgroundColor: ESCURO, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="shield-check" size={13} color={BEGE} />
        <Text allowFontScaling={false} style={{ color: BEGE, fontFamily: FONT, fontSize: 11.5, fontWeight: '800' }}>Preço fechado, sem surpresa</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={{ color: ESCURO, fontFamily: FONT, fontSize: 26 * u, lineHeight: 32 * u, fontWeight: '900', textAlign: 'center', marginTop: 12 * u }}>
        {pack ? 'Procurando seu entregador' : 'Procurando seu motorista'}</Text>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.15} style={{ color: SUAVE, fontFamily: FONT, fontSize: 14.5, lineHeight: 20, textAlign: 'center', marginTop: 5, paddingHorizontal: 8 }}>{waitText}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 * u }}>
        <View style={{ flex: 1, height: 9, borderRadius: 5, backgroundColor: CLARO, overflow: 'hidden' }}>
          <View style={{ width: `${(left / TOTAL) * 100}%`, height: 9, borderRadius: 5, backgroundColor: MUSGO }} /></View>
        <Text accessibilityLabel={`Faltam ${left} segundos`} allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontWeight: '900', fontSize: 15, minWidth: 48, textAlign: 'right' }}>00:{String(left).padStart(2, '0')}</Text>
      </View>
      <View style={{ backgroundColor: BRANCO, borderRadius: 26, borderWidth: 1, borderColor: LINHA, padding: 16, marginTop: 14 * u, shadowColor: ESCURO, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}>
        {stop(pack ? 'COLETA' : 'PARTIDA', 'circle-slice-8', MUSGO, ride.origin_text)}
        {stop(pack ? 'ENTREGAR PARA' : 'DESTINO', 'map-marker', ESCURO, ride.destination_text, true)}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, backgroundColor: CLARO2, borderRadius: 18, paddingVertical: 11, paddingHorizontal: 14, marginTop: 13 * u }}>
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontSize: 25, lineHeight: 29, fontWeight: '900' }}>{money(ride.estimated_fare)}</Text>
            <Text allowFontScaling={false} style={{ color: MUSGO, fontFamily: FONT, fontWeight: '800', fontSize: 11.5 }}>Preço fechado, sem surpresa</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: BRANCO, borderWidth: 1, borderColor: LINHA, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12 }}>
            <Icon name={ride.payment_method === 'pix' ? 'qrcode' : 'cash'} size={18} color={MUSGO} />
            <Text allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontWeight: '800' }}>{ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}</Text>
          </View>
        </View>
        {!!pack && <Text maxFontSizeMultiplier={1.15} style={{ color: SUAVE, fontFamily: FONT, marginTop: 10, textAlign: 'center' }}>{pack.item}, para {pack.receiver_name}</Text>}
      </View>
      {onCancel}
    </View>
  );
}
