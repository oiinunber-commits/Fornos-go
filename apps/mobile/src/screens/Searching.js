import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { Text } from '../Texto';
import { C, Icon, money } from '../ui';

const TOTAL = 60;
/** Procurando: a estrela pulsa no mapa e as frases acompanham a busca de verdade, que abre de 1,5 para 3 e 5 km. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const pack = ride.ride_deliveries, n = near?.length || 0, one = ride.category === 'car' ? 'carro' : 'moto', fade = useRef(new Animated.Value(1)).current;
  const title = waited < 4 ? 'Enviando seu sinal' : waited < 15 ? 'Procurando sua estrela' : waited < 35 ? 'Ampliando a órbita para 3 km' : 'Ampliando a órbita para 5 km';
  const tips = [pack ? 'Assim que aceitarem, você vê quem vai buscar o pacote.' : 'Assim que aceitarem, você vê a foto e a placa.', `O preço já está combinado: ${money(ride.estimated_fare)}.`, 'Quem acender a estrela agora recebe seu pedido na hora.'];
  const text = n ? (Math.floor(waited / 6) % 2 ? tips[Math.floor(waited / 12) % 2] : `Chamando ${n} ${one}${n > 1 ? 's' : ''}. ${one === 'carro' ? 'O' : 'A'} mais perto está a ~${arrive} min.`) : tips[Math.floor(waited / 6) % 3];
  useEffect(() => { fade.setValue(0); Animated.timing(fade, { toValue: 1, duration: 450, useNativeDriver: false }).start(); }, [title, text]);
  const stop = (icon, color, t) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Icon name={icon} color={color} size={18} /><Text numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 15, fontWeight: '600' }}>{t.split(',')[0]}</Text></View>;
  return (
    <View>
      <Animated.View accessibilityLiveRegion="polite" style={{ opacity: fade, minHeight: 74, justifyContent: 'center' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 21, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' }}>{title}</Text>
        <Text style={{ color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 4 }}>{text}</Text>
      </Animated.View>
      <View accessibilityLabel="Busca em andamento" style={{ height: 4, borderRadius: 2, backgroundColor: C.chip, overflow: 'hidden', marginTop: 10, marginBottom: 14 }}><View style={{ width: `${Math.min(100, (waited / TOTAL) * 100)}%`, height: 4, borderRadius: 2, backgroundColor: C.gold }} /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.secondLine, padding: 14, marginBottom: 6 }}>
        <View style={{ flex: 1, gap: 8 }}>{stop('circle-slice-8', C.white, ride.origin_text)}{stop('star-four-points', C.gold, ride.destination_text)}</View>
        <View style={{ borderLeftWidth: 1, borderColor: C.edge, paddingLeft: 14, alignItems: 'flex-end' }}><Text style={{ color: C.white, fontSize: 20, fontWeight: '800' }}>{money(ride.estimated_fare)}</Text><Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>{ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}</Text></View>
      </View>
      {onCancel}
    </View>
  );
}
