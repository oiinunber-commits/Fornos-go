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
    <View style={{ backgroundColor: '#2f3d1c', borderRadius: 28, padding: 20, marginBottom: 8, overflow: 'hidden', elevation: 3, shadowColor: '#33401d', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
      <View style={{ position: 'absolute', top: -70, right: -50, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(246,245,239,0.07)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(246,245,239,0.14)', alignItems: 'center', justifyContent: 'center' }}><Icon name="chart-bar" color="#f6f5ef" /></View>
        <Text style={{ color: '#d8dcc6', fontSize: 15, fontWeight: '600' }}>Ganhos dos últimos 7 dias</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#f6f5ef', fontSize: 44, fontWeight: '900', marginTop: 10 }}>{money(total)}</Text>
      {change !== null && <Text style={{ color: '#c9d6a8', fontWeight: '700', marginTop: 2 }}>{change >= 0 ? '+' : ''}{change}% em relação aos 7 dias antes</Text>}
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>{bars.map((b, i) => (
        <TouchableOpacity key={i} accessibilityRole="button" accessibilityLabel={`${b.name}: ${money(b.total)}`} onPress={() => setPick(i)} style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ height: 120, width: '100%', justifyContent: 'flex-end' }}><View style={{ height: Math.max(5, (b.total / max) * 120), borderRadius: 9, backgroundColor: !b.total ? 'rgba(246,245,239,0.16)' : i === pick ? '#f6f5ef' : '#a9bf7d' }} /></View>
          <Text numberOfLines={1} style={{ color: i === pick ? '#f6f5ef' : '#b9c09e', fontSize: 12, fontWeight: i === pick ? '800' : '500', marginTop: 6 }}>{b.name}</Text>
        </TouchableOpacity>))}</View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        {[[money(day.total), pick === 6 ? 'hoje' : day.name], [String(week.length), week.length === 1 ? 'corrida' : 'corridas'], [week.length ? money(total / week.length) : '—', 'por corrida']].map(([v, l]) => (
          <View key={l} style={{ flex: 1, alignItems: 'center', backgroundColor: 'rgba(246,245,239,0.10)', borderRadius: 18, paddingVertical: 12, paddingHorizontal: 4 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#f6f5ef', fontSize: 17, fontWeight: '800' }}>{v}</Text>
            <Text style={{ color: '#c9d6a8', fontSize: 13, marginTop: 2 }}>{l}</Text>
          </View>))}
      </View>
    </View>
  );
}
