import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../Texto';
import { TouchableOpacity } from '../Toque';
import { supabase } from '../lib/supabase';
import { Title } from '../Space';
import { C, Icon, money } from '../ui';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], DAY = 86400000;
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
/** Ganhos dos últimos 7 dias. Tocar em uma barra mostra o valor do dia. */
export default function Week() {
  const [rides, setRides] = useState(null), [pick, setPick] = useState(6), [wide, setWide] = useState(0);
  useEffect(() => { (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const { data } = await supabase.from('rides').select('driver_net,completed_at').eq('driver_id', session.user.id).eq('status', 'completed').gte('completed_at', midnight(Date.now() - 13 * DAY).toISOString()).limit(1000);
    if (data) setRides(data);
  })().catch(() => {}); }, []);
  if (!rides) return null;
  const today = midnight(Date.now()), ago = (r) => Math.round((today - midnight(r.completed_at)) / DAY), sum = (l) => l.reduce((a, r) => a + Number(r.driver_net || 0), 0);
  const bars = Array.from({ length: 7 }, (_, i) => { const l = rides.filter((r) => ago(r) === 6 - i), d = new Date(today); d.setDate(d.getDate() - 6 + i); return { name: i === 6 ? 'Hoje' : DAYS[d.getDay()], total: sum(l), n: l.length }; });
  const week = rides.filter((r) => ago(r) < 7), total = sum(week), before = sum(rides.filter((r) => ago(r) >= 7)), max = Math.max(...bars.map((b) => b.total), 1);
  const change = before > 0 ? Math.round((total / before - 1) * 100) : null, day = bars[pick], spot = (i) => ({ x: (wide / 7) * (i + 0.5), y: 134 - ((bars[i].total - low) / Math.max(max - low, 1)) * 108 }), low = Math.min(...bars.map((b) => b.total)) * 0.7;
  return (
    <View style={{ marginBottom: 8 }}>
      <Title size={30}>{'Sua constelação\nde ganhos.'}</Title>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 44, fontWeight: '800', textAlign: 'center', marginTop: 10 }}>{money(total)}</Text>
      <Text style={{ color: C.muted, textAlign: 'center' }}>Ganhos dos últimos 7 dias</Text>
      {change !== null && <Text style={{ color: change >= 0 ? C.green : C.muted, fontWeight: '700', textAlign: 'center' }}>{change >= 0 ? '+' : ''}{change}% em relação aos 7 dias antes</Text>}
      <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ height: 176, marginTop: 6 }}>
        {wide > 0 && bars.map((b, i) => { const p = spot(i), q = i < 6 && spot(i + 1); if (!q) return null; const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
          return <View key={'l' + i} style={{ position: 'absolute', left: (p.x + q.x - len) / 2, top: (p.y + q.y) / 2 - 0.75, width: len, height: 1.5, backgroundColor: '#c9d3ec', opacity: 0.75, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }} />; })}
        {wide > 0 && bars.map((b, i) => { const p = spot(i), on = i === pick, best = b.total > 0 && b.total === Math.max(...bars.map((x) => x.total)), size = on ? 34 : 24; return (
          <TouchableOpacity key={i} accessibilityRole="button" accessibilityLabel={`${b.name}: ${money(b.total)}`} onPress={() => setPick(i)} style={{ position: 'absolute', left: p.x - wide / 14, top: 0, width: wide / 7, height: 176 }}>
            <View style={{ position: 'absolute', alignSelf: 'center', top: p.y - size / 2, borderRadius: size, boxShadow: best || on ? `0 0 16px ${best ? '#ffc92899' : '#dfe8ff88'}` : undefined }}><Icon name="star-four-points" size={size} color={best ? C.gold : b.total ? C.white : '#5b5e66'} /></View>
            <Text numberOfLines={1} style={{ position: 'absolute', bottom: 0, alignSelf: 'center', color: on ? C.white : C.muted, fontSize: 12, fontWeight: on ? '800' : '500' }}>{b.name}</Text></TouchableOpacity>); })}</View>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: C.edge, marginTop: 14, paddingTop: 12 }}>
        {[[money(day.total), pick === 6 ? 'hoje' : day.name], [String(week.length), week.length === 1 ? 'corrida' : 'corridas'], [week.length ? money(total / week.length) : '—', 'por corrida']].map(([v, l], i) => (
          <View key={l} style={[{ flex: 1, alignItems: 'center' }, i > 0 && { borderLeftWidth: 1, borderColor: C.edge }]}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 17, fontWeight: '800' }}>{v}</Text><Text style={{ color: C.muted, fontSize: 13 }}>{l}</Text></View>))}
      </View>
    </View>
  );
}
