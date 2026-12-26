import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { C, Icon, money } from '../ui';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], DAY = 86400000;
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
/** Ganhos dos últimos 7 dias. Tocar em uma barra mostra o valor do dia. */
export default function Week() {
  const { top } = useSafeAreaInsets();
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
  const start = new Date(today); start.setDate(start.getDate() - 6);
  const fmt = (d) => `${d.getDate()} ${['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][d.getMonth()]}`;
  const shades = ['#c9d6a8', '#a9bf7d', '#8fa866', '#556B2F', '#101c0d', '#7d8f57', '#e8edd9'];
  return (
    <View>
      <View style={{ backgroundColor: '#101c0d', marginHorizontal: -18, marginTop: -14, paddingTop: top + 14, paddingHorizontal: 20, paddingBottom: 34, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: -80, right: -60, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(246,245,239,0.07)' }} />
        <View style={{ position: 'absolute', bottom: -110, right: 30, width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: 'rgba(246,245,239,0.14)' }} />
        <Text style={{ color: '#f6f5ef', fontSize: 34, fontWeight: '900', letterSpacing: 2 }}>AEL</Text>
        <Text style={{ color: '#c9d6a8', fontSize: 12, fontWeight: '800', letterSpacing: 3, marginTop: 1 }}>CORRIDAS</Text>
        <View style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, backgroundColor: 'rgba(246,245,239,0.14)', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 11, marginTop: 12 }}>
          <Icon name="steering" size={16} color="#e8edd9" /><Text style={{ color: '#e8edd9', fontSize: 13, fontWeight: '700' }}>Motorista parceiro</Text>
        </View>
        <Text style={{ color: '#d8dcc6', fontSize: 16, fontWeight: '600', marginTop: 22 }}>Ganhos dos últimos 7 dias</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#f6f5ef', fontSize: 50, fontWeight: '900', marginTop: 4 }}>{money(total)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          {change !== null ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(246,245,239,0.13)', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 11 }}>
            <Icon name={change >= 0 ? 'trending-up' : 'trending-down'} size={16} color="#c9d6a8" />
            <Text style={{ color: '#e8edd9', fontWeight: '700', fontSize: 13 }}>{change >= 0 ? '+' : ''}{change}% vs. semana anterior</Text>
          </View> : <View />}
          <View style={{ alignItems: 'flex-end' }}>
            <View style={{ backgroundColor: 'rgba(246,245,239,0.16)', borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 }}><Text style={{ color: '#f6f5ef', fontWeight: '800', fontSize: 13 }}>7 dias</Text></View>
            <Text style={{ color: '#c9d6a8', fontSize: 12, marginTop: 5 }}>{fmt(start)} — {fmt(today)}</Text>
          </View>
        </View>
      </View>
      <View style={{ backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 26, padding: 18, marginTop: -18, elevation: 3, shadowColor: '#101c0d', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        <Text style={{ color: C.white, fontSize: 20, fontWeight: '900' }}>Seu desempenho</Text>
        <View style={{ flexDirection: 'row', gap: 7, marginTop: 14 }}>{bars.map((b, i) => (
          <TouchableOpacity key={i} accessibilityRole="button" accessibilityLabel={`${b.name}: ${money(b.total)}`} onPress={() => setPick(i)} style={{ flex: 1, alignItems: 'center' }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: i === pick ? (C.light ? '#101c0d' : '#c9d6a8') : C.muted, fontSize: 11, fontWeight: '800', marginBottom: 5 }}>{b.total ? 'R$ ' + Math.round(b.total) : ''}</Text>
            <View style={{ height: 118, width: '100%', justifyContent: 'flex-end' }}><View style={{ height: Math.max(6, (b.total / max) * 118), borderRadius: 10, backgroundColor: !b.total ? C.chip : i === pick ? '#101c0d' : shades[i], borderWidth: i === pick ? 2 : 0, borderColor: '#c9d6a8' }} /></View>
            <Text numberOfLines={1} style={{ color: i === pick ? (C.light ? '#101c0d' : '#c9d6a8') : C.muted, fontSize: 12, fontWeight: i === pick ? '900' : '600', marginTop: 7 }}>{b.name}</Text>
          </TouchableOpacity>))}</View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {[['wallet', pick === 6 ? 'Hoje' : day.name, money(day.total), null], ['steering', 'Corridas', String(week.length), 'últimos 7 dias'], ['chart-bar', 'Média por corrida', week.length ? money(total / week.length) : '—', 'por viagem']].map(([icon, label, v, sub]) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 4, elevation: 2, shadowColor: '#101c0d', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={C.ink} /></View>
            <Text numberOfLines={1} style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginTop: 8, textAlign: 'center' }}>{label}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.light ? '#101c0d' : '#c9d6a8', fontSize: 19, fontWeight: '900', marginTop: 2 }}>{v}</Text>
            {!!sub && <Text style={{ color: C.muted, fontSize: 11, marginTop: 1 }}>{sub}</Text>}
          </View>))}
      </View>
    </View>
  );
}
