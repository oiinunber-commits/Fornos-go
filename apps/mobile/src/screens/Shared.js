import React, { createContext, useContext, useEffect, useState } from 'react';
import { Alert, Image, Linking, Modal, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../Texto';
import { TouchableOpacity } from '../Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteAccount, photoUrl, rpc, supabase, uploadDocument } from '../lib/supabase';
import { nomeCerto, startOf } from '../lib/pontos';
import Chat from './Chat';
import { click } from '../lib/toque';
import { tellMessages } from '../lib/mensagens';
import Details, { myDetails } from './Details';
import Settings from './Settings';
import { getPhoto, SELFIE } from '../lib/foto';
import { Logo, Orbit, Row, Sky, Title } from '../Space';
import { ART, Bar, Btn, C, Chips, Icon, Input, keep, money, Page, rideCode, s, Sheet, STATUS, useAction, usePolling, when } from '../ui';

const PROBLEMS = {
  passenger: ['O motorista não veio', 'Cobraram valor diferente', 'Problema no pagamento', 'Esqueci algo no veículo', 'Dirigiu com perigo', 'Fui maltratado', 'O carro ou a moto era outro'],
  driver: ['O passageiro não veio', 'O passageiro não pagou', 'Problema no Pix', 'Endereço errado', 'Fui maltratado', 'Sujou ou danificou o veículo'],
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
          <Icon name={what === t ? 'radiobox-marked' : 'radiobox-blank'} color={what === t ? C.ink : C.muted} /><Text style={{ color: C.white, fontSize: 16, flex: 1 }}>{t}</Text>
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
  const { top } = useSafeAreaInsets(), [report, setReport] = useState(null), [only, setOnly] = useState('all'), [open, setOpen] = useState(null);
  const day = (d) => { const t = new Date(d), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000), [a, b] = when(d).split(', '); return `${n === 0 ? 'Hoje' : n === 1 ? 'Ontem' : a}, ${b}`; };
  const done = (rides || []).filter((r) => r.status === 'completed');
  const hide = (r) => Alert.alert('Excluir do histórico?', 'A corrida some da sua lista neste celular.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => onHide(r) }]);
  return (
    <>
      <Page title={<View style={{ marginBottom: 16 }}><Logo /><Title size={30} note={driver ? 'Suas corridas' : 'Seu histórico de corridas'}>{'Suas viagens\npelas estrelas.'}</Title></View>} top={top}>
        {driver && <View style={s.card}>
          <Text style={s.muted}>{done.length === 1 ? 'Sua parte na última corrida concluída' : `Sua parte nas últimas ${done.length} corridas concluídas`}</Text>
          <Text style={s.price}>{money(done.reduce((a, r) => a + Number(r.driver_net), 0))}</Text>
        </View>}
        {!!rides?.length && <Chips value={only} onChange={setOnly} options={[['all', 'Todas'], ['completed', 'Concluídas'], ['cancelled', 'Canceladas']]} />}
        {rides && !rides.length && <Text style={s.muted}>Nenhuma corrida ainda.</Text>}
        {!!rides?.length && !rides.some((r) => only === 'all' || r.status === only) && <Text style={[s.muted, { marginTop: 12 }]}>Nenhuma corrida aqui.</Text>}
        {(rides || []).filter((r) => only === 'all' || r.status === only).map((r) => {
          const over = ['completed', 'cancelled'].includes(r.status), star = favorites.some((f) => f.text === r.destination_text);
          return (
            <View style={[s.card, { borderColor: '#747a89', marginVertical: 0, marginBottom: 18, backgroundColor: '#0a0b0dee' }]} key={r.id}>
              <View style={{ position: 'absolute', left: 38, bottom: -20, height: 20, borderLeftWidth: 2, borderStyle: 'dotted', borderColor: '#c9d3ec' }} />
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Ver detalhes, ${money(r.final_fare ?? r.estimated_fare)}`} onPress={() => setOpen(open === r.id ? null : r.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: '#8d93a3', alignItems: 'center', justifyContent: 'center' }}><Icon name={r.status === 'cancelled' ? 'close' : 'star'} color={r.status === 'completed' ? C.gold : C.muted} size={24} /></View>
                <Icon name={r.ride_deliveries ? 'package-variant-closed' : r.category === 'car' ? 'car-side' : 'motorbike'} size={30} />
                <View style={{ flex: 1 }}><Text style={{ color: C.white, fontSize: 18, fontWeight: '700' }}>{r.ride_deliveries ? 'Entrega' : r.category === 'car' ? 'Carro' : 'Moto'}</Text><Text style={{ color: C.muted, fontSize: 13 }}>{day(r.created_at)}</Text>
                  {r.status !== 'completed' && <Text style={{ color: r.status === 'cancelled' ? C.pale : C.gold, fontSize: 13, fontWeight: '700' }}>{STATUS[r.status]}</Text>}</View>
                <Text style={{ color: C.white, fontSize: 19, fontWeight: '800' }}>{money(r.final_fare ?? r.estimated_fare)}</Text><Icon name={open === r.id ? 'chevron-up' : 'chevron-down'} color={C.muted} size={20} />
              </TouchableOpacity>
              {(open === r.id || !over) && <View style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="circle-slice-8" color={C.white} size={18} /><Text style={[s.bold, { flex: 1 }]}>{place(r.origin_text, r)}</Text></View>
              <View style={{ flexDirection: 'row', gap: 10 }}><Icon name="star-four-points" color={C.gold} size={18} /><Text style={[s.bold, { flex: 1 }]}>{place(r.destination_text, r)}</Text></View>
              {driver && r.driver_net != null && <Text style={[s.muted, { marginBottom: 0 }]}>Sua parte {money(r.driver_net)}</Text>}
              {(over || !driver) && <Text style={[s.muted, { marginTop: 4, marginBottom: 4 }]}>{over ? 'Código da corrida' : 'Fale ao motorista o código'} <Text style={{ color: C.white, fontWeight: '900', letterSpacing: 1.5 }}>{rideCode(r.id)}</Text></Text>}
              {onRepeat && over && r.destination_lat != null && <Btn title="Ir de novo" secondary onPress={() => onRepeat({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
              {over && <View style={{ flexDirection: 'row' }}>
                {!!onStar && r.destination_lat != null && <Act icon={star ? 'star' : 'star-outline'} color={star ? C.gold : C.muted} label={star ? 'Favorito' : 'Favoritar'} onPress={() => onStar({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
                {!!onHide && <Act icon="trash-can-outline" label="Excluir" onPress={() => hide(r)} />}
                <Act icon="alert-circle-outline" label="Reportar problema" onPress={() => setReport(r)} />
              </View>}
              </View>}
            </View>);
        })}
        {!driver && done.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, borderTopWidth: 1, borderColor: C.edge, paddingTop: 14, marginTop: 4 }}><Text style={{ color: C.muted, fontSize: 15 }}>Total das últimas viagens</Text><Text style={{ color: C.white, fontSize: 20, fontWeight: '800' }}>{money(done.reduce((a, r) => a + Number(r.final_fare ?? r.estimated_fare), 0))}</Text></View>}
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
  const [support, setSupport] = useState(null), [busy, run] = useAction(), [settings, setSettings] = useState(false), [details, setDetails] = useState(false), [photo, setPhoto] = useState(null);
  const client = mode?.now === 'passenger', { width } = useWindowDimensions();
  const pickPhoto = () => run(async () => {
    const file = await getPhoto(SELFIE); if (!file) return;
    const prev = photo;
    setPhoto(file.base64 ? `data:${file.mimeType};base64,${file.base64}` : file.uri);
    try {
      const path = await uploadDocument(profile.id, client ? 'cliente' : 'foto', file);
      await rpc(client ? 'set_client_photo' : 'set_driver_photo', { p_path: path });
      setPhoto(await photoUrl(path));
    } catch (e) {
      setPhoto(prev);
      throw e;
    }
  });
  const canPhoto = client || (mode?.now === 'driver' && profile.role === 'driver');
  useEffect(() => { if (mode?.now === 'driver') supabase.from('drivers').select('photo_path').eq('user_id', profile.id).maybeSingle().then(({ data }) => data?.photo_path && photoUrl(data.photo_path).then(setPhoto), () => {}); }, []);
  useEffect(() => { if (client && !details) myDetails(profile.id).then((x) => x.photo_path && photoUrl(x.photo_path).then(setPhoto)).catch(() => {}); }, [details]);
  useEffect(() => { supabase.from('platform_settings').select('support_whatsapp').single().then(({ data }) => setSupport(data?.support_whatsapp)); }, []);
  const erase = () => Alert.alert('Excluir sua conta?', 'Apagamos seu nome, telefone, e-mail, favoritos, mensagens e documentos. As corridas feitas ficam guardadas sem o seu nome. Não dá para desfazer.', [{ text: 'Voltar', style: 'cancel' },
    { text: 'Continuar', style: 'destructive', onPress: () => Alert.alert('Tem certeza?', 'A conta será excluída agora.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Excluir minha conta', style: 'destructive', onPress: () => run(deleteAccount) }]) }]);
  const save = () => run(async () => {
    if (f.full_name.trim().length < 2) throw new Error('Informe seu nome');
    if (f.phone.replace(/\D/g, '').length < 10) throw new Error('Informe o telefone com DDD');
    const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone: f.phone.replace(/[^\d+]/g, '') }).eq('id', profile.id);
    if (error) throw new Error('Não foi possível salvar'); setEdit(false); onProfile();
  });
  return (
    <Page title={<View style={{ marginHorizontal: -18, alignItems: 'center' }}><Logo /><View style={{ marginTop: -6 }}><Orbit art="galaxy" w={Math.min(width, 480) * 0.92} /></View></View>} top={top}>
      <View style={{ alignItems: 'center', marginTop: -26, marginBottom: 14 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={photo ? 'Trocar sua foto' : 'Colocar sua foto'} disabled={busy || !canPhoto} onPress={pickPhoto}>
          <View style={{ width: 104, height: 104, borderRadius: 52, borderWidth: 3, borderColor: '#e6ebf7', boxShadow: '0 0 24px 2px #b9c8ee77', backgroundColor: '#08090a', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {photo ? <Image source={{ uri: photo }} onError={() => setPhoto(null)} accessibilityLabel="Sua foto" style={{ width: 104, height: 104 }} /> : <Icon name="account-outline" size={58} />}
          </View>
          {canPhoto && <View style={{ position: 'absolute', right: -2, bottom: -2, width: 36, height: 36, borderRadius: 18, backgroundColor: C.gold, borderWidth: 3, borderColor: '#000', alignItems: 'center', justifyContent: 'center' }}><Icon name={busy ? 'timer-sand' : 'camera'} size={17} color="#000" /></View>}
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Editar nome e telefone" onPress={() => setEdit(!edit)} style={{ alignItems: 'center', marginTop: 10 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 32, fontWeight: '700', letterSpacing: -0.6 }}>{profile.full_name || 'Seu nome'}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Text style={{ color: C.muted, fontSize: 15 }}>{profile.phone || profile.email}</Text><Icon name={edit ? 'close' : 'pencil'} size={15} color={C.muted} /></View>
        </TouchableOpacity>
      </View>
      {edit && <View style={s.card}>
          <Input placeholder="Nome completo" value={f.full_name} onChangeText={(v) => setF({ ...f, full_name: v })} />
          <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} />
          <Btn title={busy ? 'Salvando…' : 'Salvar'} disabled={busy} onPress={save} />
      </View>}
      {!!mode && mode.now !== 'driver' && profile.role !== 'driver' && <View style={[s.card, { flexDirection: 'row', alignItems: 'center', borderColor: C.ink, backgroundColor: C.tint }]}>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontSize: 17, fontWeight: '800' }}>Tem moto ou carro?</Text><Text style={{ color: C.muted, marginTop: 2 }}>Rode com o AEL e receba direto do cliente.</Text></View>
        <Image source={ART.car} resizeMode="contain" style={{ width: 112, height: 58 }} />
      </View>}
      {!!mode && <Row icon={mode.now === 'driver' ? 'seat-passenger' : 'steering'} color={C.ink} title={mode.now === 'driver' ? 'Mudar para modo cliente' : profile.role === 'driver' ? 'Mudar para modo motorista' : 'Quero trabalhar como motorista'}
        detail={mode.now === 'driver' ? 'Você fica offline e pede corridas' : profile.role === 'driver' ? 'Receber corridas' : 'Envie os documentos do veículo e a CNH'} onPress={() => run(() => mode.change(mode.now === 'driver' ? 'passenger' : 'driver'))} />}
      {!!support && <Row icon="whatsapp" color={C.green} title="Suporte" detail="Falar no WhatsApp" onPress={() => Linking.openURL('https://wa.me/' + support)} />}
      {client && <Row icon="map-marker" title="Meus dados" detail="Endereço e contato de emergência" onPress={() => setDetails(true)} />}
      <Row icon="tune-variant" title="Configurações" detail={client ? 'Cidade e som dos botões' : 'Som dos botões'} onPress={() => setSettings(true)} />
      <Row icon="cog" title="Permissões do aplicativo" detail="Localização e notificações" onPress={() => Linking.openSettings()} />
      <View style={{ alignSelf: 'center', minWidth: 150 }}><Btn title="Sair" secondary disabled={busy} onPress={() => run(onSignOut)} /></View>
      {profile.role !== 'admin' && <Text accessibilityRole="button" onPress={erase} style={{ color: C.muted, textDecorationLine: 'underline', textAlign: 'center', paddingVertical: 14 }}>{busy ? 'Aguarde…' : 'Excluir minha conta'}</Text>}
      {settings && <Settings city={client} onClose={() => setSettings(false)} />}
      {details && <Details userId={profile.id} onClose={() => setDetails(false)} />}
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
        <TouchableOpacity key={n} accessibilityRole="button" accessibilityLabel={`${n} estrelas`} disabled={busy} style={{ padding: 6 }} onPress={() => pick(n)}><Icon name={n <= stars ? 'star' : 'star-outline'} size={42} color={C.gold} /></TouchableOpacity>))}</View>
      {!!stars && <>
        <Text style={[s.muted, { marginTop: 6 }]}>{stars > 3 ? 'O que foi bom?' : 'O que deu errado?'}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{PRAISE[by][stars > 3 ? 0 : 1].map((t) => { const on = tags.includes(t); return (
          <TouchableOpacity key={t} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])} style={{ backgroundColor: on ? C.red : C.chip, borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14 }}><Text style={{ color: on ? C.on : C.white, fontWeight: '700' }}>{t}</Text></TouchableOpacity>); })}</View>
        {stars === 1 && <Text style={[s.muted, { marginTop: 8, marginBottom: 0 }]}>Com 1 estrela, vocês dois não se encontram mais no app.</Text>}
        <Btn title={busy ? 'Enviando…' : 'Enviar avaliação'} disabled={busy} onPress={() => run(async () => { await rpc('rate_ride', { p_ride: ride.id, p_stars: stars, p_tags: tags }); onDone(); })} />
      </>}
    </View>
  );
}

/** Fim da corrida: resumo e avaliação. */
export function Finished({ ride, onClose }) {
  const { top, bottom } = useSafeAreaInsets(), { width } = useWindowDimensions(), [rate, setRate] = useState(null);
  useEffect(() => { rpc('ride_to_rate').then((r) => setRate(r[0]?.id === ride.id ? r[0] : null), () => {}); }, []);
  const stop = (icon, color, label, text) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={color} />
      <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text><Text numberOfLines={1} style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{place(text, ride).split(',')[0]}</Text></View></View>);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Bar /><Sky />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingTop: top + 10, paddingBottom: bottom + 24 }}>
          <Logo /><View style={{ marginTop: 6 }}><Title note={ride.ride_deliveries ? 'Entrega concluída!' : 'Corrida concluída!'}>{'Vocês se\nencontraram.'}</Title></View>
          <View style={{ alignItems: 'center', marginHorizontal: -18, marginTop: 2, marginBottom: -6 }}><Orbit art="meet" w={Math.min(width, 480) * 0.86} /></View>
          <View style={[s.card, { padding: 18, gap: 12 }]}>
            <View style={{ alignItems: 'center', marginBottom: 4 }}><Text style={{ color: C.muted }}>Valor</Text><Text style={{ color: C.white, fontSize: 44, fontWeight: '900' }}>{money(ride.final_fare ?? ride.estimated_fare)}</Text>
              <Text style={{ color: C.muted }}>{ride.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}{ride.distance_km != null ? `, ${Number(ride.distance_km).toFixed(1).replace('.', ',')} km` : ''}</Text></View>
            {stop('circle-slice-8', C.white, 'Origem', ride.origin_text)}{stop('star-four-points', C.gold, 'Destino', ride.destination_text)}
          </View>
          {!!rate && <Rate by="passenger" ride={rate} onDone={onClose} />}
          <Btn title="Fechar" secondary onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Mensagens de um toque durante a corrida. Avisa com som quando chega uma. */
export function QuickChat({ ride, options, title, from, onLast, contact, photo, driving, compact }) {
  const [open, setOpen] = useState(false), [read, setRead] = useState(0);
  const [list, setList] = useState([]), [me, setMe] = useState(null), [busy, run] = useAction();
  const load = async () => {
    const { data, error } = await supabase.from('ride_messages').select('id,sender_id,body').eq('ride_id', ride.id).order('id', { ascending: false }).limit(4);
    if (error) return;
    const id = me || (await supabase.auth.getSession()).data.session?.user.id; setMe(id);
    if (data[0] && data[0].sender_id !== id) tellMessages(id, from);
    onLast?.(data.find((m) => m.sender_id !== id)?.body || null); setList(keep(data));
  };
  usePolling(load, 4000);
  const news = !!list[0] && list[0].sender_id !== me && list[0].id > read;
  useEffect(() => { if (open && list[0]) setRead(list[0].id); }, [open, list]);
  const name = (contact.name || (driving ? 'Passageiro' : 'Motorista')).split(' ')[0];
  return (
    <View style={{ marginVertical: 6 }}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Conversar com ${name}`} onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderWidth: 1.5, borderColor: news ? C.red : C.secondLine, borderRadius: 16, padding: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}><Icon name="message-text" color={C.on} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>Conversar com {name}</Text><Text numberOfLines={1} style={{ color: news ? C.white : C.muted, marginTop: 1 }}>{list[0] ? `${list[0].sender_id === me ? 'Você: ' : ''}${list[0].body}` : 'Mande um oi ou escreva onde você está'}</Text></View>
        {news ? <Text style={{ color: C.on, backgroundColor: C.red, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '800', overflow: 'hidden' }}>Nova</Text> : <Icon name="chevron-right" color={C.muted} />}
      </TouchableOpacity>
      {open && <Chat {...{ ride, me, photo, driving }} name={name} phone={contact.phone} detail={driving ? null : `${contact.vehicle_model}, ${contact.plate}`} quick={options} onClose={() => setOpen(false)} />}
      {!compact && !!title && !!options.length && <Text style={[s.bold, { marginTop: 6 }]}>{title}</Text>}
      {!compact && !!options.length && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 }}>{options.map((t) => (
        <TouchableOpacity key={t} accessibilityRole="button" accessibilityLabel={t} disabled={busy} onPress={() => run(async () => { await rpc('send_quick_message', { p_ride: ride.id, p_body: t }); await load(); })}
          style={{ backgroundColor: C.circle, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, opacity: busy ? 0.5 : 1 }}><Text style={{ color: C.white, fontWeight: '600' }}>{t}</Text></TouchableOpacity>))}</View>}
    </View>
  );
}

export function Tabs({ items, tab, onTab }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.panel, paddingBottom: bottom, borderTopWidth: 1, borderColor: C.line }}>
      {items.map(([id, icon, label]) => (
        <Text key={id} accessibilityRole="tab" onPress={() => { click(); onTab(id); }} style={{ flex: 1, textAlign: 'center', paddingVertical: 9, borderTopWidth: 3, borderColor: tab === id ? C.ink : 'transparent', color: tab === id ? C.ink : C.idle, fontSize: 12, fontWeight: tab === id ? '700' : '400' }}>
          <Icon name={icon} size={25} color={tab === id ? C.ink : C.idle} />{'\n'}{label}
        </Text>
      ))}
    </View>
  );
}
