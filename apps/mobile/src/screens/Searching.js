import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { C, CategoryIcon, Icon, money } from '../ui';

const TOTAL = 60;
/** Procurando motorista: círculos musgo pulsando ao redor do veículo e cartão com preço fechado. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const pulse = useRef(new Animated.Value(0)).current, pack = ride.ride_deliveries;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    a.start(); return () => a.stop();
  }, []);
  const left = Math.max(0, TOTAL - waited), n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto';
  const ring = (delay) => <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: '#556B2F',
      opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.55, 0.18, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55 + delay, 1.5 + delay] }) }],
    }} />;
  const stop = (icon, color, text) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={color} /><Text numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 16, fontWeight: '700' }}>{text.split(',')[0]}</Text></View>;
  return (
    <View>
      <View style={{ alignItems: 'center', justifyContent: 'center', height: 150, marginTop: 2 }}>
        {ring(0)}{ring(0.35)}
        <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}>
          <CategoryIcon kind={pack ? 'delivery' : ride.category === 'car' ? 'car' : 'moto'} size={72} />
        </View>
      </View>
      <View style={{ backgroundColor: C.panel, borderRadius: 28, borderWidth: 1, borderColor: C.line, padding: 18 }}>
        <Text style={{ color: C.white, fontSize: 24, fontWeight: '900', textAlign: 'center' }}>
          {pack ? 'Procurando seu entregador' : 'Procurando seu motorista'}</Text>
        <Text style={{ color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 4 }}>
          {near == null ? ' ' : n ? `Chamando ${n} ${one}${n > 1 ? 's' : ''} perto de você. Chega em ~${arrive} min.` : `${one === 'moto' ? 'Nenhuma moto online' : 'Nenhum carro online'} agora. Se alguém entrar, recebe o seu pedido na hora.`}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 6 }}>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.chip, overflow: 'hidden' }}>
            <View style={{ width: `${(left / TOTAL) * 100}%`, height: 8, borderRadius: 4, backgroundColor: '#556B2F' }} /></View>
          <Text accessibilityLabel={`Faltam ${left} segundos`} style={{ color: C.white, fontWeight: '800', minWidth: 46, textAlign: 'right' }}>00:{String(left).padStart(2, '0')}</Text>
        </View>
        <View style={{ gap: 12, borderTopWidth: 1, borderColor: C.edge, marginTop: 10, paddingTop: 14 }}>
          {stop('circle-slice-8', C.green, ride.origin_text)}{stop('map-marker', C.ink, ride.destination_text)}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderColor: C.edge, paddingTop: 12 }}>
            <View>
              <Text style={{ color: C.white, fontSize: 24, fontWeight: '900' }}>{money(ride.estimated_fare)}</Text>
              <Text style={{ color: '#556B2F', fontWeight: '800', fontSize: 12 }}>Preço fechado, sem surpresa</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.chip, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12 }}>
              <Icon name={ride.payment_method === 'pix' ? 'qrcode' : 'cash'} size={18} color={C.green} />
              <Text style={{ color: C.white, fontWeight: '700' }}>{ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}</Text>
            </View>
          </View>
        </View>
        {!!pack && <Text style={{ color: C.muted, marginTop: 10, textAlign: 'center' }}>{pack.item}, para {pack.receiver_name}</Text>}
      </View>
      {onCancel}
    </View>
  );
}
