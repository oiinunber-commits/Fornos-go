import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rpc, supabase } from '../lib/supabase';
import { nomeCerto } from '../lib/pontos';
import { notify } from '../lib/notify';
import { Btn, C, Chips, Icon, Input, keep, money, Page, PlaceRow, rideCode, s, STATUS, useAction, usePolling, when } from '../ui';


export function Activity({ rides, driver, onRepeat }) {
  const { top } = useSafeAreaInsets();
  const report = async (r) => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    if (data?.support_whatsapp) Linking.openURL(`https://wa.me/${data.support_whatsapp}?text=${encodeURIComponent(`Problema na corrida ${rideCode(r.id)} de ${when(r.created_at)}, ${nomeCerto(r.origin_text).split(',')[0]} para ${nomeCerto(r.destination_text).split(',')[0]}, ${money(r.final_fare ?? r.estimated_fare)}. O que aconteceu: `)}`);
  };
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
          <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="circle-outline" color={C.green} size={18} /><Text style={[s.bold, { flex: 1 }]}>{nomeCerto(r.origin_text).split(',').slice(0, 2).join(',')}</Text></View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="flag-checkered" color={C.red} size={18} /><Text style={[s.bold, { flex: 1 }]}>{nomeCerto(r.destination_text).split(',').slice(0, 2).join(',')}</Text></View>
          <Text style={[s.muted, { marginBottom: 0 }]}>{when(r.created_at)} · {STATUS[r.status]} · {money(r.final_fare ?? r.estimated_fare)}{driver && r.driver_net != null ? ` · sua parte ${money(r.driver_net)}` : ''}</Text>
          {onRepeat && r.destination_lat != null && <Btn title="Ir de novo" secondary onPress={() => onRepeat({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
          {['completed', 'cancelled'].includes(r.status) && <Text accessibilityRole="button" onPress={() => report(r)} style={{ color: C.muted, textDecorationLine: 'underline', paddingVertical: 10 }}>Reportar problema</Text>}
        </View>
      ))}
    </Page>
  );
}

/** Modo atual: 'passenger' (cliente) ou 'driver' (motorista). A conta é a mesma. */
export const Mode = createContext(null);

export function Menu({ profile, onProfile, onSignOut }) {
  const { top } = useSafeAreaInsets();
  const mode = useContext(Mode);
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
        {!!mode && <PlaceRow icon={mode.now === 'driver' ? 'seat-passenger' : 'steering'} color={C.red} title={mode.now === 'driver' ? 'Mudar para modo cliente' : profile.role === 'driver' ? 'Mudar para modo motorista' : 'Quero trabalhar como motorista'}
          detail={mode.now === 'driver' ? 'Você fica offline e pede corridas' : profile.role === 'driver' ? 'Receber corridas' : 'Envie os documentos do veículo e a CNH'} onPress={() => run(() => mode.change(mode.now === 'driver' ? 'passenger' : 'driver'))} />}
        {!!support && <PlaceRow icon="whatsapp" color={C.green} title="Suporte" detail="Falar no WhatsApp" onPress={() => Linking.openURL('https://wa.me/' + support)} />}
        <PlaceRow icon="cog" title="Permissões do aplicativo" detail="Localização e notificações" onPress={() => Linking.openSettings()} />
        <PlaceRow icon="logout" color={C.red} title="Sair" onPress={() => run(onSignOut)} />
      </View>
      <Text style={s.note}>FORNOS GO. Mapa: OpenFreeMap © OpenMapTiles © OpenStreetMap. Lugares: Overture Maps Foundation.</Text>
    </Page>
  );
}

const PRAISE = {
  passenger: [['Bom condutor', 'Educado', 'Veículo limpo', 'Chegou rápido', 'Boa conversa', 'Ajudou com a bagagem', 'Capacete em bom estado'], ['Dirigiu mal', 'Foi mal educado', 'Veículo sujo', 'Demorou', 'Caminho errado', 'Cobrou diferente']],
  driver: [['Educado', 'Pontual', 'Pagou certinho', 'Boa conversa', 'Deu boas indicações'], ['Atrasou', 'Foi mal educado', 'Problema no pagamento', 'Endereço errado']],
};
const WORDS = ['', 'Péssima', 'Ruim', 'Regular', 'Boa', 'Excelente'];
/** Estrelas e, depois, elogios ou problemas de um toque. `by`: quem está avaliando. */
export function Rate({ ride, by, onDone }) {
  const [stars, setStars] = useState(0), [tags, setTags] = useState([]), [busy, run] = useAction();
  const pick = (n) => { if ((n > 3) !== (stars > 3)) setTags([]); setStars(n); };
  return (
    <View style={[s.card, { marginTop: 0, marginBottom: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={[s.bold, { flex: 1 }]}>{stars ? `Corrida ${WORDS[stars].toLowerCase()}` : `Como foi a corrida com ${(ride.name || (by === 'driver' ? 'o passageiro' : 'o motorista')).split(' ')[0]}?`}</Text>
        <TouchableOpacity accessibilityLabel="Não avaliar agora" onPress={onDone} style={{ padding: 4 }}><Icon name="close" color={C.muted} /></TouchableOpacity></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>{[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} accessibilityRole="button" accessibilityLabel={`${n} estrelas`} disabled={busy} style={{ padding: 6 }} onPress={() => pick(n)}><Icon name={n <= stars ? 'star' : 'star-outline'} size={34} color="#ffc928" /></TouchableOpacity>))}</View>
      {!!stars && <>
        <Text style={[s.muted, { marginTop: 6 }]}>{stars > 3 ? 'O que foi bom?' : 'O que deu errado?'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{PRAISE[by][stars > 3 ? 0 : 1].map((t) => { const on = tags.includes(t); return (
          <TouchableOpacity key={t} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])} style={{ backgroundColor: on ? C.red : '#292929', borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14 }}><Text style={{ color: C.white, fontWeight: '700' }}>{t}</Text></TouchableOpacity>); })}</View>
        {stars === 1 && <Text style={[s.muted, { marginTop: 8, marginBottom: 0 }]}>Com 1 estrela, vocês dois não se encontram mais no app.</Text>}
        <Btn title={busy ? 'Enviando…' : 'Enviar avaliação'} disabled={busy} onPress={() => run(async () => { await rpc('rate_ride', { p_ride: ride.id, p_stars: stars, p_tags: tags }); onDone(); })} />
      </>}
    </View>
  );
}

/** Mensagens de um toque durante a corrida. Avisa com som quando chega uma. */
export function QuickChat({ ride, options }) {
  const [list, setList] = useState([]), [me, setMe] = useState(null), seen = useRef(null), [busy, run] = useAction();
  const load = async () => {
    const { data, error } = await supabase.from('ride_messages').select('id,sender_id,body').eq('ride_id', ride.id).order('id', { ascending: false }).limit(4);
    if (error) return;
    const id = me || (await supabase.auth.getSession()).data.session?.user.id; setMe(id);
    if (seen.current != null && data[0]?.id > seen.current && data[0].sender_id !== id) notify('Mensagem da corrida', data[0].body);
    seen.current = data[0]?.id || 0; setList(keep(data));
  };
  usePolling(load, 4000);
  if (!options.length && !list.length) return null;
  return (
    <View style={{ marginVertical: 6 }}>
      {[...list].reverse().map((m) => <Text key={m.id} style={{ color: C.white, backgroundColor: m.sender_id === me ? '#3a1a1e' : '#262626', alignSelf: m.sender_id === me ? 'flex-end' : 'flex-start', borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12, marginBottom: 5, overflow: 'hidden' }}>{m.body}</Text>)}
      {!!options.length && <Chips value={null} onChange={(body) => !busy && run(async () => { await rpc('send_quick_message', { p_ride: ride.id, p_body: body }); await load(); })} options={options.map((t) => [t, t])} />}
    </View>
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
