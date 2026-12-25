import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, Text, View } from 'react-native';
import { ART, C, Icon, money } from '../ui';

const TOTAL = 60;
/** Procurando motorista: o veículo corre na pista e a barra mostra quanto falta. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const go = useRef(new Animated.Value(0)).current, pack = ride.ride_deliveries;
  useEffect(() => { const a = Animated.loop(Animated.timing(go, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' })); a.start(); return () => a.stop(); }, []);
  const left = Math.max(0, TOTAL - waited), n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto';
  const stop = (icon, color, text) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={color} /><Text numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 16, fontWeight: '700' }}>{text.split(',')[0]}</Text></View>;
  return (
    <View>
      <View style={{ height: 92, overflow: 'hidden', marginHorizontal: -16, marginTop: -4, justifyContent: 'flex-end' }}>
        <View style={{ height: 3, backgroundColor: C.secondLine, marginHorizontal: 16, borderRadius: 2 }} />
        <Animated.View style={{ position: 'absolute', bottom: 1, left: '50%', marginLeft: -70, transform: [{ translateX: go.interpolate({ inputRange: [0, 1], outputRange: ride.category === 'car' ? [260, -260] : [-260, 260] }) }] }}>
          {/* na imagem, a moto olha para a direita e o carro para a esquerda: cada um anda para o seu lado */}
          <Image source={ART[ride.category === 'car' ? 'car' : 'moto']} resizeMode="contain" style={{ width: 140, height: 80 }} />
        </Animated.View>
      </View>
      <Text style={{ color: C.white, fontSize: 24, fontWeight: '900', textAlign: 'center', marginTop: 14 }}>{pack ? 'Procurando entregador' : 'Procurando motorista'}</Text>
      <Text style={{ color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 4 }}>{near == null ? ' ' : n ? `Chamando ${n} ${one}${n > 1 ? 's' : ''} perto de você. Chega em ~${arrive} min.` : `${one === 'moto' ? 'Nenhuma moto online' : 'Nenhum carro online'} agora. Se alguém entrar, recebe o seu pedido na hora.`}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 14 }}>
        <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.chip, overflow: 'hidden' }}><View style={{ width: `${(left / TOTAL) * 100}%`, height: 8, borderRadius: 4, backgroundColor: C.red }} /></View>
        <Text accessibilityLabel={`Faltam ${left} segundos`} style={{ color: C.white, fontWeight: '800', minWidth: 46, textAlign: 'right' }}>00:{String(left).padStart(2, '0')}</Text>
      </View>
      <View style={{ backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16, gap: 12 }}>
        {stop('circle-slice-8', C.green, ride.origin_text)}{stop('map-marker', C.ink, ride.destination_text)}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderColor: C.edge, paddingTop: 12 }}>
          <Text style={{ color: C.white, fontSize: 24, fontWeight: '900' }}>{money(ride.estimated_fare)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.chip, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12 }}><Icon name={ride.payment_method === 'pix' ? 'qrcode' : 'cash'} size={18} color={C.green} /><Text style={{ color: C.white, fontWeight: '700' }}>{ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}</Text></View>
        </View>
      </View>
      {!!pack && <Text style={{ color: C.muted, marginTop: 10, textAlign: 'center' }}>{pack.item}, para {pack.receiver_name}</Text>}
      {onCancel}
    </View>
  );
}
