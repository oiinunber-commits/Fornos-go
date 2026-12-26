import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { C, CategoryIcon, Icon, money } from '../ui';

const TOTAL = 60;
/** Procurando motorista, com a cara da AEL: círculos musgo pulsando, rota clara e preço fechado em destaque. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const pulse = useRef(new Animated.Value(0)).current, pack = ride.ride_deliveries;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2000, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    a.start(); return () => a.stop();
  }, []);
  const left = Math.max(0, TOTAL - waited), n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto';
  const ring = (delay) => <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: 118, height: 118, borderRadius: 59, borderWidth: 2, borderColor: '#556B2F',
      opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.5, 0.16, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55 + delay, 1.45 + delay] }) }],
    }} />;
  const stop = (label, icon, color, text, last) => (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ alignItems: 'center', width: 26 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={15} color={color} />
        </View>
        {!last && <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: '#cfd4bd', marginVertical: 3, borderRadius: 1 }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 12 }}>
        <Text style={{ color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1 }}>{label}</Text>
        <Text numberOfLines={2} style={{ color: C.white, fontSize: 16, fontWeight: '700', marginTop: 1 }}>{String(text || '').split(',')[0]}</Text>
      </View>
    </View>
  );
  const waitText = near == null ? 'Chamando quem está perto de você…'
    : n ? `Chamando ${n} ${one}${n > 1 ? 's' : ''} perto de você. Chega em ~${arrive} min.`
    : waited > 25 ? `Ainda procurando. Se um ${one} entrar agora, recebe o seu pedido na hora.`
    : `${one === 'moto' ? 'Nenhuma moto online' : 'Nenhum carro online'} agora. Se alguém entrar, recebe o seu pedido na hora.`;
  return (
    <View>
      <View style={{ alignItems: 'center', justifyContent: 'center', height: 168, marginTop: 2 }}>
        {ring(0)}{ring(0.3)}{ring(0.6)}
        <View style={{ width: 94, height: 94, borderRadius: 47, backgroundColor: '#2f3d1c', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#e6e9da' }}>
          <CategoryIcon kind={pack ? 'delivery' : ride.category === 'car' ? 'car' : 'moto'} size={76} />
        </View>
        <View style={{ position: 'absolute', bottom: 2, backgroundColor: '#556B2F', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon name="shield-check" size={12} color="#f6f5ef" />
          <Text style={{ color: '#f6f5ef', fontSize: 11, fontWeight: '800' }}>Preço fechado, sem surpresa</Text>
        </View>
      </View>
      <View style={{ backgroundColor: C.panel, borderRadius: 28, borderWidth: 1, borderColor: C.line, padding: 18 }}>
        <Text style={{ color: C.white, fontSize: 24, fontWeight: '900', textAlign: 'center' }}>
          {pack ? 'Procurando seu entregador' : 'Procurando seu motorista'}</Text>
        <Text accessibilityLiveRegion="polite" style={{ color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 5 }}>{waitText}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 4 }}>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.chip, overflow: 'hidden' }}>
            <View style={{ width: `${(left / TOTAL) * 100}%`, height: 8, borderRadius: 4, backgroundColor: '#556B2F' }} /></View>
          <Text accessibilityLabel={`Faltam ${left} segundos`} style={{ color: C.white, fontWeight: '800', minWidth: 46, textAlign: 'right' }}>00:{String(left).padStart(2, '0')}</Text>
        </View>
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>Segura aí, estamos chamando pra você</Text>
        <View style={{ borderTopWidth: 1, borderColor: C.edge, marginTop: 14, paddingTop: 14 }}>
          {stop(pack ? 'COLETA' : 'PARTIDA', 'circle-slice-8', '#556B2F', ride.origin_text)}
          {stop(pack ? 'ENTREGAR PARA' : 'DESTINO', 'map-marker', '#2f3d1c', ride.destination_text, true)}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#eef0e2', borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, marginTop: 14 }}>
            <View>
              <Text style={{ color: '#2f3d1c', fontSize: 24, fontWeight: '900' }}>{money(ride.estimated_fare)}</Text>
              <Text style={{ color: '#556B2F', fontWeight: '800', fontSize: 12 }}>Preço fechado, sem surpresa</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#ffffff', borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12 }}>
              <Icon name={ride.payment_method === 'pix' ? 'qrcode' : 'cash'} size={18} color="#556B2F" />
              <Text style={{ color: '#2f3d1c', fontWeight: '700' }}>{ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}</Text>
            </View>
          </View>
        </View>
        {!!pack && <Text style={{ color: C.muted, marginTop: 10, textAlign: 'center' }}>{pack.item}, para {pack.receiver_name}</Text>}
      </View>
      {onCancel}
    </View>
  );
}
