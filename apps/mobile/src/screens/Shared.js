import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rpc, supabase } from '../lib/supabase';
import { nomeCerto, startOf } from '../lib/pontos';
import { notify } from '../lib/notify';
import { Btn, C, Chips, Icon, Input, keep, money, Page, PlaceRow, rideCode, s, Sheet, STATUS, useAction, usePolling, when } from '../ui';


const PROBLEMS = {
  passenger: ['O motorista não veio', 'Cobraram valor diferente', 'Problema no pagamento', 'Esqueci algo no veículo', 'Dirigiu com perigo', 'Fui maltratado', 'O carro ou a moto era outro'],
  driver: ['O passageiro não apareceu', 'O passageiro não pagou', 'Problema no Pix', 'Endereço errado', 'Fui maltratado', 'Sujou ou danificou o veículo'],
};
const place = (t, ride) => nomeCerto(t, startOf(ride)).split(',').slice(0, 2).join(',');

function Report({ ride, by, onClose }) {
  const [what, setWhat] = useState(null), [more, setMore] = useState(''), [busy, run] = useAction();
  const send = () => run(async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    if (!data?.support_whatsapp) throw new Error('Sem conexão com o suporte. Tente de novo');
    const text = `Problema na corrida ${rideCode(ride.id)} de ${when(ride.created_at)}, ${place(ride.origin_text, ride)} para ${place(ride.destination_text, ride)}, ${money(ride.final_fare ?? ride.estimated_fare)}.\n${[what, more.trim()].filter(Boolean).join('. ')}`;
    await Linking.openURL(`https://wa.me/${data.support_whatsapp}?text=${encodeURIComponent(text)}`); onClose();
  });
  return (
    <Sheet title="Reportar problema" onClose={onClose}>
      <Text style={s.muted}>{place(ride.destination_text, ride)} · {when(ride.created_at)} · código {rideCode(ride.id)}</Text>
      {PROBLEMS[by].map((t) => (
        <TouchableOpacity key={t} accessibilityRole="radio" accessibilityState={{ checked: what === t }} onPress={() => setWhat(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
          <Icon name={what === t ? 'radiobox-marked' : 'radiobox-blank'} color={what === t ? C.red : C.muted} /><Text style={{ color: C.white, fontSize: 16, flex: 1 }}>{t}</Text>
        </TouchableOpacity>))}
      <Input placeholder="Conte o que aconteceu (opcional)" multiline maxLength={500} value={more} onChangeText={setMore} />
      <Btn title={busy ? 'Abrindo…' : 'Enviar pelo WhatsApp'} disabled={busy || (!what && !more.trim())} onPress={send} />
    </Sheet>
  );
}

const Act = ({ icon, color = C.muted, label, onPress }) => (
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 2 }}>
    <Icon name={icon} color={color} size={24} /><Text style={{ color: C.muted, fontSize: 12, marginTop: 3, textAlign: 'center' }}>{label}</Text>
  </TouchableOpacity>
);

/** Histórico. `favorites`, `onStar` e `onHide` só no modo cliente. */
export function Activity({ rides, driver, onRepeat, favorites = [], onStar, onHide }) {
  const { top } = useSafeAreaInsets(), [report, setReport] = useState(null);
  const done = (rides || []).filter((r) => r.status === 'completed');
  const hide = (r) => Alert.alert('Excluir do histórico?', 'A corrida some da sua lista neste celular.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => onHide(r) }]);
  return (
    <>
      <Page title={driver ? 'Suas corridas' : 'Atividade'} top={top}>
        {driver && <View style={s.card}>
          <Text style={s.muted}>Sua parte nas últimas {done.length} corridas concluídas</Text>
          <Text style={s.price}>{money(done.reduce((a, r) => a + Number(r.driver_net), 0))}</Text>
        </View>}
        {rides && !rides.length && <Text style={s.muted}>Nenhuma corrida ainda.</Text>}
        {(rides || []).map((r) => {
          const over = ['completed', 'cancelled'].includes(r.status), star = favorites.some((f) => f.text === r.destination_text);
          return (
            <View style={s.card} key={r.id}>
              <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="circle-outline" color={C.green} size={18} /><Text style={[s.bold, { flex: 1 }]}>{place(r.origin_text, r)}</Text></View>
              <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="flag-checkered" color={C.red} size={18} /><Text style={[s.bold, { flex: 1 }]}>{place(r.destination_text, r)}</Text></View>
              <Text style={[s.muted, { marginBottom: 0 }]}>{when(r.created_at)} · {STATUS[r.status]} · {money(r.final_fare ?? r.estimated_fare)}{driver && r.driver_net != null ? ` · sua parte ${money(r.driver_net)}` : ''}</Text>
              {/* o motorista só vê o código depois: antes ele precisa ouvir do passageiro */}
              {(over || !driver) && <Text style={[s.muted, { marginTop: 4, marginBottom: 4 }]}>{over ? 'Código da corrida' : 'Fale ao motorista o código'} <Text style={{ color: C.white, fontWeight: '900', letterSpacing: 1.5 }}>{rideCode(r.id)}</Text></Text>}
              {onRepeat && over && r.destination_lat != null && <Btn title="Ir de novo" secondary onPress={() => onRepeat({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
              {over && <View style={{ flexDirection: 'row' }}>
                {!!onStar && r.destination_lat != null && <Act icon={star ? 'star' : 'star-outline'} color={star ? '#ffc928' : C.muted} label={star ? 'Favorito' : 'Favoritar'} onPress={() => onStar({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
                {!!onHide && <Act icon="trash-can-outline" label="Excluir" onPress={() => hide(r)} />}
                <Act icon="alert-circle-outline" label="Reportar problema" onPress={() => setReport(r)} />
              </View>}
            </View>);
        })}
      </Page>
      {!!report && <Report ride={report} by={driver ? 'driver' : 'passenger'} onClose={() => setReport(null)} />}
    </>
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
