import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import { supabase } from '../lib/supabase';
import { C, Icon, money } from '../ui';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], DAY = 86400000;
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
/** Ganhos dos últimos 7 dias. Tocar em uma barra mostra o valor do dia. */
export default function Week() {
  const [rides, setRides] = useState(null), [pick, setPick] = useState(6);
  useEffect(() => { (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const { data } = await supabase.from('rides').select('driver_net,completed_at').eq('driver_id', session.user.id).eq('status', 'completed').gte('completed_at', midnight(Date.now() - 13 * DAY).toISOString()).limit(1000);
    if (data) setRides(data);
  })().catch(() => {}); }, []);
  if (!rides) return null;
  const today = midnight(Date.now()), ago = (r) => Math.round((today - midnight(r.completed_at)) / DAY), sum = (l) => l.reduce((a, r) => a + Number(r.driver_net || 0), 0);
  const bars = Array.from({ length: 7 }, (_, i) => { const l = rides.filter((r) => ago(r) === 6 - i), d = new Date(today); d.setDate(d.getDate() - 6 + i); return { name: i === 6 ? 'Hoje' : DAYS[d.getDay()], total: sum(l), n: l.length }; });
  const week = rides.filter((r) => ago(r) < 7), total = sum(week), before = sum(rides.filter((r) => ago(r) >= 7)), max = Math.max(...bars.map((b) => b.total), 1);
  const change = before > 0 ? Math.round((total / before - 1) * 100) : null, day = bars[pick];
  return (
    <View style={{ backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.line, padding: 18, marginBottom: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.mine, alignItems: 'center', justifyContent: 'center' }}><Icon name="chart-bar" color={C.ink} /></View><Text style={{ color: C.muted, fontSize: 15 }}>Ganhos dos últimos 7 dias</Text></View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 40, fontWeight: '900', marginTop: 8 }}>{money(total)}</Text>
      {change !== null && <Text style={{ color: change >= 0 ? C.green : C.muted, fontWeight: '700' }}>{change >= 0 ? '+' : ''}{change}% em relação aos 7 dias antes</Text>}
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>{bars.map((b, i) => (
        <TouchableOpacity key={i} accessibilityRole="button" accessibilityLabel={`${b.name}: ${money(b.total)}`} onPress={() => setPick(i)} style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ height: 120, width: '100%', justifyContent: 'flex-end' }}><View style={{ height: Math.max(5, (b.total / max) * 120), borderRadius: 8, backgroundColor: b.total ? C.red : C.chip, opacity: i === pick || !b.total ? 1 : 0.45 }} /></View>
          <Text numberOfLines={1} style={{ color: i === pick ? C.white : C.muted, fontSize: 12, fontWeight: i === pick ? '800' : '500', marginTop: 6 }}>{b.name}</Text>
        </TouchableOpacity>))}</View>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: C.edge, marginTop: 14, paddingTop: 12 }}>
        {[[money(day.total), pick === 6 ? 'hoje' : day.name], [String(week.length), week.length === 1 ? 'corrida' : 'corridas'], [week.length ? money(total / week.length) : '—', 'por corrida']].map(([v, l], i) => (
          <View key={l} style={[{ flex: 1, alignItems: 'center' }, i > 0 && { borderLeftWidth: 1, borderColor: C.edge }]}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 17, fontWeight: '800' }}>{v}</Text><Text style={{ color: C.muted, fontSize: 13 }}>{l}</Text></View>))}
      </View>
    </View>
  );
}
