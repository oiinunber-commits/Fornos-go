import React, { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { Btn, C, Icon, Input, money, Page, PlaceRow, s, STATUS, useAction } from '../ui';

const day = (d) => { const t = new Date(d), p = (n) => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()}, ${p(t.getHours())}:${p(t.getMinutes())}`; };

export function Activity({ rides, driver, onRepeat }) {
  const { top } = useSafeAreaInsets();
  const done = (rides || []).filter((r) => r.status === 'completed');
  return (
    <Page title={driver ? 'Suas corridas' : 'Atividade'} top={top}>
      {driver && <View style={s.card}>
        <Text style={s.muted}>Sua parte nas últimas {done.length} corridas concluídas</Text>
        <Text style={s.price}>{money(done.reduce((a, r) => a + Number(r.driver_net), 0))}</Text>
      </View>}
      {rides && !rides.length && <Text style={s.muted}>Nenhuma corrida ainda.</Text>}
      {(rides || []).map((r) => (
        <View style={s.card} key={r.id}>
          <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="circle-outline" color={C.green} size={18} /><Text style={[s.bold, { flex: 1 }]}>{r.origin_text.split(',').slice(0, 2).join(',')}</Text></View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="flag-checkered" color={C.red} size={18} /><Text style={[s.bold, { flex: 1 }]}>{r.destination_text.split(',').slice(0, 2).join(',')}</Text></View>
          <Text style={[s.muted, { marginBottom: 0 }]}>{day(r.created_at)} · {STATUS[r.status]} · {money(r.final_fare ?? r.estimated_fare)}{driver && r.driver_net != null ? ` · sua parte ${money(r.driver_net)}` : ''}</Text>
          {onRepeat && r.destination_lat != null && <Btn title="Ir de novo" secondary onPress={() => onRepeat({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
        </View>
      ))}
    </Page>
  );
}

export function Menu({ profile, onProfile, onSignOut }) {
  const { top } = useSafeAreaInsets();
  const [edit, setEdit] = useState(false), [f, setF] = useState({ full_name: profile.full_name, phone: profile.phone || '' });
  const [support, setSupport] = useState(null), [busy, run] = useAction();
  useEffect(() => { supabase.from('platform_settings').select('support_whatsapp').single().then(({ data }) => setSupport(data?.support_whatsapp)); }, []);
  const save = () => run(async () => {
    if (f.full_name.trim().length < 2) throw new Error('Informe seu nome');
    if (f.phone.replace(/\D/g, '').length < 10) throw new Error('Informe o telefone com DDD');
    const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone: f.phone.replace(/[^\d+]/g, '') }).eq('id', profile.id);
    if (error) throw new Error('Não foi possível salvar'); setEdit(false); onProfile();
  });
  return (
    <Page title="Menu" top={top}>
      <View style={s.card}>
        <PlaceRow icon="account" title={profile.full_name || 'Seu nome'} detail={profile.phone || profile.email} onPress={() => setEdit(!edit)} right={<Icon name={edit ? 'close' : 'pencil'} color={C.muted} />} />
        {edit && <>
          <Input placeholder="Nome completo" value={f.full_name} onChangeText={(v) => setF({ ...f, full_name: v })} />
          <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} />
          <Btn title={busy ? 'Salvando…' : 'Salvar'} disabled={busy} onPress={save} />
        </>}
      </View>
      <View style={s.card}>
        {!!support && <PlaceRow icon="whatsapp" color={C.green} title="Suporte" detail="Falar no WhatsApp" onPress={() => Linking.openURL('https://wa.me/' + support)} />}
        <PlaceRow icon="cog" title="Permissões do aplicativo" detail="Localização e notificações" onPress={() => Linking.openSettings()} />
        <PlaceRow icon="logout" color={C.red} title="Sair" onPress={() => run(onSignOut)} />
      </View>
      <Text style={s.note}>FORNOS GO · versão de teste. Mapa: OpenFreeMap © OpenMapTiles © OpenStreetMap.</Text>
    </Page>
  );
}

export function Tabs({ items, tab, onTab }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.panel, paddingBottom: bottom, borderTopWidth: 1, borderColor: C.line }}>
      {items.map(([id, icon, label]) => (
        <Text key={id} accessibilityRole="tab" onPress={() => onTab(id)} style={{ flex: 1, textAlign: 'center', paddingVertical: 9, color: tab === id ? C.white : '#8a8a8a', fontSize: 12, fontWeight: tab === id ? '700' : '400' }}>
          <Icon name={icon} size={25} color={tab === id ? C.red : '#8a8a8a'} />{'\n'}{label}
        </Text>
      ))}
    </View>
  );
}
