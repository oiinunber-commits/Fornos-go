import React, { useEffect, useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { Text } from '../Texto';
import { supabase } from '../lib/supabase';
import MapScreen from '../MapScreen';
import { ART, Btn, C, Icon, keep, s, usePolling } from '../ui';

const SAY = { accepted: 'Motorista indo buscar', arrived: 'Motorista no local de embarque', in_progress: 'Em viagem', completed: 'Corrida concluída', cancelled: 'Corrida cancelada' };
/** Página que a família abre pelo link: só acompanha, não precisa de conta. */
export default function Follow({ token }) {
  const [r, setR] = useState(undefined), [, tick] = useState(0);
  usePolling(async () => { const { data, error } = await supabase.rpc('shared_ride', { p_token: token }); if (!error) setR(keep(data[0] || null)); }, 5000);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 10000); return () => clearInterval(t); }, []);
  const live = r?.lat != null, over = r && ['completed', 'cancelled'].includes(r.status);
  const age = live ? Math.round((Date.now() - new Date(r.recorded_at)) / 60000) : 0;
  return (
    <MapScreen toPickup="até o embarque" map={{ driver: live ? [r.lat, r.lng] : null, vehicle: r?.category, dest: r?.destination_lat != null ? [r.destination_lat, r.destination_lng] : null, focus: r?.status === 'in_progress' ? 'b' : null }}>
      <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" style={{ width: 170, height: 38, marginBottom: 10 }} />
      {r === undefined ? <Text style={s.muted}>Abrindo…</Text> : r === null ? <>
        <Text style={[s.price, { marginVertical: 4 }]}>Este link não vale mais</Text><Text style={s.muted}>A corrida terminou ou o link está incompleto.</Text></> : <>
        <Text style={[s.price, { marginVertical: 2 }]}>{SAY[r.status]}</Text>
        {!!r.destination && <Text style={s.muted}>Destino: {r.destination}</Text>}
        {!over && <Text style={{ color: live && age < 2 ? C.green : C.muted, fontWeight: '700', marginBottom: 6 }}>{live ? (age < 2 ? 'Posição ao vivo' : `Última posição há ${age} min`) : 'Aguardando a posição do motorista…'}</Text>}
        <View style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}><Icon name={r.category === 'moto' ? 'motorbike' : 'car'} size={30} color={C.ink} />
          <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{r.driver}</Text><Text style={{ color: C.muted }}>{r.vehicle}</Text></View>
          <Text style={{ color: '#111', backgroundColor: '#fff', borderWidth: 1, borderColor: '#8a8a8a', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '900', fontSize: 18, letterSpacing: 1.5 }}>{r.plate}</Text></View>
        {!over && <Btn title="Emergência: ligar 190" secondary onPress={() => Linking.openURL('tel:190')} />}
      </>}
    </MapScreen>
  );
}
