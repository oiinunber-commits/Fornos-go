import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, Icon, Logo, money } from '../ui';
import { WELCOME_CARRO, WELCOME_ENTREGA, WELCOME_MOTO } from '../welcomeCards';

const TOTAL = 60;
const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f7f3e8', CLARO = '#e6e9da', CLARO2 = '#eef0e2';
const LINHA = '#e3e1d2', TEXTO = '#2c331f', SUAVE = '#6b7258', BRANCO = '#fffdf6';

const kmBetween = (a, b) => {
  const r = (x) => (x * Math.PI) / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

/** Procurando motorista igual à imagem aprovada: bege claro, logo AEL, selo Seguro,
 *  círculos verde musgo ao redor da pessoa da categoria pedida (motoboy, motorista
 *  no carro ou entregador), dados reais da corrida e Cancelar verde musgo escuro. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const pulse = useRef(new Animated.Value(0)).current, pack = ride.ride_deliveries;
  const { height } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets();
  // u encolhe tudo junto em celular baixo, pra caber sem cortar nem quebrar texto
  const u = Math.max(0.78, Math.min(1, height / 900));
  useEffect(() => {
    const a = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    a.start(); return () => a.stop();
  }, []);
  const left = Math.max(0, TOTAL - waited), n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto';
  const art = pack ? WELCOME_ENTREGA : ride.category === 'car' ? WELCOME_CARRO : WELCOME_MOTO;
  const artLabel = pack ? 'Entregador entregando o pacote' : ride.category === 'car' ? 'Motorista com carro verde musgo' : 'Motoboy de capacete na moto verde musgo';
  const nearestKm = n ? Math.min(...near.map((x) => kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, x))) : null;
  const ring = (delay, solid) => <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: 208 * u, height: 208 * u, borderRadius: 104 * u,
      borderWidth: solid ? 14 * u : 2, borderStyle: solid ? 'solid' : 'dashed',
      borderColor: solid ? 'rgba(85,107,47,0.20)' : 'rgba(85,107,47,0.45)',
      opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.95, 0.45, 0.15] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.78 + delay, 1.18 + delay] }) }],
    }} />;
  const parts = (text) => { const p = String(text || '').split(',').map((x) => x.trim()).filter(Boolean); return [p[0] || '', p.slice(1).join(', ')]; };
  const stop = (label, icon, color, text, last) => { const [main, sub] = parts(text); return (
    <View style={{ flexDirection: 'row', gap: 13 }}>
      <View style={{ alignItems: 'center', width: 30 }}>
        <View style={{ width: 30, height: 30, borderRadius: icon === 'map-marker' ? 9 : 15, backgroundColor: icon === 'map-marker' ? MUSGO : CLARO, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={17} color={icon === 'map-marker' ? BEGE : color} />
        </View>
        {!last && <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: '#cfd4bd', marginVertical: 3, borderRadius: 1 }} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 12 * u }}>
        <Text allowFontScaling={false} style={{ color: SUAVE, fontFamily: FONT, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }}>{label}</Text>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ color: TEXTO, fontFamily: FONT, fontSize: 17, lineHeight: 21, fontWeight: '800', marginTop: 1 }}>{main}</Text>
        {!!sub && <Text numberOfLines={1} style={{ color: SUAVE, fontFamily: FONT, fontSize: 13, marginTop: 1 }}>{sub}</Text>}
      </View>
    </View> ); };
  const waitText = near == null ? 'Segura aí, estamos chamando pra você'
    : n ? `Chamando ${n} ${one}${n > 1 ? 's' : ''} perto de você.`
    : waited > 25 ? `Ainda procurando. Se um ${one} entrar agora, recebe o seu pedido na hora.`
    : `${one === 'moto' ? 'Nenhuma moto online' : 'Nenhum carro online'} agora. Se alguém entrar, recebe o seu pedido na hora.`;
  const chip = (icon, text, style) => (
    <View style={[{ position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: BRANCO, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, elevation: 3, shadowColor: ESCURO, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }, style]}>
      <Icon name={icon} size={14} color={MUSGO} />
      <Text allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontSize: 11.5, fontWeight: '800' }}>{text}</Text>
    </View>);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: BEGE }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: top + 8, paddingBottom: bottom + 16 }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <Logo size={34} color={ESCURO} style={{ alignItems: 'flex-start', paddingHorizontal: 0, marginLeft: -6 }} />
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: BRANCO, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8, elevation: 2, marginTop: 4 }}>
          <Icon name="shield-check-outline" size={18} color={ESCURO} />
          <Text style={{ color: ESCURO, fontFamily: FONT, fontSize: 14, fontWeight: '700' }}>Seguro</Text>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: MUSGO }} />
        </View>
        <View style={{ padding: 8, marginTop: 2 }}><Icon name="dots-horizontal" size={22} color={ESCURO} /></View>
      </View>

      <View style={{ alignItems: 'center', justifyContent: 'center', height: 248 * u, marginTop: 6 * u }}>
        {ring(0.18)}{ring(0.06, true)}{ring(0)}
        <View style={{ width: 158 * u, height: 158 * u, borderRadius: 79 * u, backgroundColor: '#f3efe3', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: BRANCO, overflow: 'hidden', elevation: 4 }}>
          <Image source={{ uri: art }} resizeMode="contain" accessibilityIgnoresInvertColors accessibilityLabel={artLabel} style={{ width: '100%', height: '100%' }} />
        </View>
        {chip('radar', 'Buscando por perto...', { left: 0, top: 128 * u })}
        {!!arrive && chip('clock-outline', `chega em ${arrive} min`, { right: 0, top: 76 * u })}
        {nearestKm != null && chip('walk', nearestKm < 1 ? `${Math.max(50, Math.round(nearestKm * 1000 / 50) * 50)} m` : `${nearestKm.toFixed(1).replace('.', ',')} km`, { right: 18, bottom: 18 * u })}
      </View>

      <Text maxFontSizeMultiplier={1.1} style={{ color: ESCURO, fontFamily: FONT, fontSize: 37 * u, lineHeight: 42 * u, fontWeight: '900', textAlign: 'center' }}>
        {pack ? 'Procurando seu\nentregador ...' : 'Procurando seu\nmotorista ...'}</Text>
      <Text style={{ color: SUAVE, fontFamily: FONT, fontSize: 15, lineHeight: 20, textAlign: 'center', marginTop: 8 * u, paddingHorizontal: 6 }}>
        Estamos encontrando o melhor {pack ? 'entregador' : 'motorista'} para você</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: MUSGO, fontFamily: FONT, fontSize: 13.5, fontWeight: '700', textAlign: 'center', marginTop: 4, paddingHorizontal: 8 }}>{waitText}</Text>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginTop: 14 * u, paddingHorizontal: 2 }}>
        {[['shield-check-outline', 'Motoristas verificados'], ['star-outline', 'Avaliação no app'], ['lightning-bolt-outline', 'Resposta rápida']].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <Icon name={icon} size={16} color={MUSGO} />
            <Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={{ color: TEXTO, fontFamily: FONT, fontSize: 11.5, fontWeight: '700' }}>{text}</Text>
          </View>))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 * u }}>
        <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: CLARO, overflow: 'hidden' }}>
          <View style={{ width: `${(left / TOTAL) * 100}%`, height: 8, borderRadius: 4, backgroundColor: MUSGO }} /></View>
        <Text accessibilityLabel={`Faltam ${left} segundos`} allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontWeight: '900', fontSize: 14, minWidth: 44, textAlign: 'right' }}>00:{String(left).padStart(2, '0')}</Text>
      </View>

      <View style={{ backgroundColor: BRANCO, borderRadius: 28, borderWidth: 1, borderColor: LINHA, padding: 18, marginTop: 14 * u, shadowColor: ESCURO, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 3 }}>
        {stop(pack ? 'COLETA' : 'PARTIDA', 'circle-slice-8', MUSGO, ride.origin_text)}
        {stop(pack ? 'ENTREGAR PARA' : 'DESTINO', 'map-marker', ESCURO, ride.destination_text, true)}
        <View style={{ height: 1, backgroundColor: LINHA, marginVertical: 14 * u }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} style={{ color: SUAVE, fontFamily: FONT, fontSize: 11, fontWeight: '800', letterSpacing: 1.3 }}>{pack ? 'PREÇO DA ENTREGA' : 'PREÇO DA CORRIDA'}</Text>
            <Text allowFontScaling={false} style={{ color: ESCURO, fontFamily: FONT, fontSize: 31, lineHeight: 36, fontWeight: '900', marginTop: 2 }}>{money(ride.estimated_fare)}</Text>
            <Text style={{ color: SUAVE, fontFamily: FONT, fontSize: 12.5, marginTop: 1 }}>Preço fechado, sem surpresa</Text>
          </View>
          <View style={{ backgroundColor: CLARO2, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, minWidth: 118 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon name={ride.payment_method === 'pix' ? 'qrcode' : 'cash'} size={20} color={MUSGO} />
              <Text style={{ color: ESCURO, fontFamily: FONT, fontSize: 17, fontWeight: '900' }}>{ride.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}</Text>
            </View>
            <Text style={{ color: SUAVE, fontFamily: FONT, fontSize: 11.5, marginTop: 3 }}>{ride.payment_method === 'pix' ? 'Pague pelo app' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Pague ao motorista'}</Text>
          </View>
        </View>
        {!!pack && <Text maxFontSizeMultiplier={1.15} style={{ color: SUAVE, fontFamily: FONT, marginTop: 12, textAlign: 'center' }}>{pack.item}, para {pack.receiver_name}</Text>}
      </View>
      {onCancel}
    </ScrollView>
  );
}
