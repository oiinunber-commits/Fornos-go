import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { minutesFor } from '../lib/places';
import { nomeCerto, startOf } from '../lib/pontos';
import { Logo, Orbit, Sky, StarButton, Title } from '../Space';
import { Bar, C, Icon, money } from '../ui';

const VALID = 60; // o pedido do cliente dura 60 segundos

/** Corrida nova em tela cheia: onde buscar, para onde vai, quanto paga e quanto tempo falta. */
export default function Offer({ ride: r, more, today, busy, onAccept, onIgnore }) {
  const { top, bottom } = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = Math.min(VALID, Math.max(0, VALID - Math.floor((Date.now() - new Date(r.created_at || Date.now())) / 1000))), pack = r.category === 'delivery';
  const km = (n) => `${Number(n).toFixed(1).replace('.', ',')} km`, small = height < 760, w = Math.min(width, 480) * (small ? 0.56 : height < 850 ? 0.86 : 1), big = small ? 96 : 126;
  const stop = (icon, color, label, text, side) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={color} size={24} />
      <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text><Text numberOfLines={2} style={{ color: C.white, fontSize: 18, fontWeight: '700' }}>{nomeCerto(text, startOf(r))}</Text></View>
      <Text style={{ color: C.white, fontSize: 15, fontWeight: '700' }}>{side}</Text></View>);
  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: '#000' }}><Bar /><Sky />
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'space-between', paddingTop: top + 8, paddingBottom: bottom + 10 }}>
          <Logo /><Title size={small ? 25 : 33} note={`${pack ? 'Nova entrega' : 'Nova corrida'}${more > 0 ? `, e mais ${more} esperando` : ''}`}>{'Uma estrela\nchamou você.'}</Title>
          <View style={{ marginTop: 2, marginBottom: -12 }}><Orbit art="planet" w={w} /></View>
          <View style={{ width: '100%', maxWidth: 480, paddingHorizontal: 18 }}>
            <View style={{ backgroundColor: '#0c0d0e', borderWidth: 1, borderColor: '#8d93a3', borderRadius: 26, padding: 15, gap: 11, boxShadow: '0 0 14px #b9c8ee33' }}>
              {stop('circle-slice-8', C.white, 'Buscar em', r.origin_text, r.km_to_pickup != null ? `${minutesFor(Number(r.km_to_pickup))} min, ${km(r.km_to_pickup)}` : '')}
              {stop('star-four-points', C.gold, 'Levar até', r.destination_text, km(r.distance_km))}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderColor: C.edge, paddingTop: 10 }}>
                <Text style={{ color: C.white, fontSize: 28, fontWeight: '800' }}>{money(r.estimated_fare)}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Icon name={r.payment_method === 'pix' ? 'qrcode' : 'cash'} size={20} /><Text style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{r.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}</Text></View></View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: C.chip, overflow: 'hidden' }}><View style={{ width: `${(left / VALID) * 100}%`, height: 6, borderRadius: 3, backgroundColor: left <= 15 ? C.danger : C.white }} /></View>
                <Text accessibilityLabel={`Faltam ${left} segundos`} style={{ color: C.white, fontWeight: '800', fontSize: 15, minWidth: 34, textAlign: 'right' }}>{left} s</Text></View>
            </View></View>
          <View style={{ marginTop: 12 }}><StarButton title={busy ? 'Um instante' : 'Aceitar'} label={pack ? 'Aceitar entrega' : 'Aceitar corrida'} size={big} disabled={busy} onPress={onAccept} /></View>
          <Text accessibilityRole="button" accessibilityLabel="Ignorar" onPress={busy ? undefined : onIgnore} style={{ color: '#cfd9f2', fontSize: 18, textDecorationLine: 'underline', paddingVertical: 10, paddingHorizontal: 30 }}>Ignorar</Text>
          <Text style={{ color: C.muted, fontSize: 14 }}>Ganhos de hoje  <Text style={{ color: C.white, fontWeight: '700' }}>{money(today)}</Text></Text>
        </ScrollView>
      </View>
    </Modal>
  );
}
