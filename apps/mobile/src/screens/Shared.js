import React, { createContext, useContext, useEffect, useState } from 'react';
import { Alert, Image, Linking, Modal, ScrollView, Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteAccount, photoUrl, rpc, supabase, uploadDocument } from '../lib/supabase';
import { getPhoto, SELFIE } from '../lib/foto';
import { nomeCerto, startOf } from '../lib/pontos';
import Chat from './Chat';
import { click } from '../lib/toque';
import { tellMessages } from '../lib/mensagens';
import Details, { myDetails } from './Details';
import Settings from './Settings';
import { Bar, Btn, C, CategoryIcon, Chips, Icon, Input, keep, Logo, money, Page, rideCode, s, scheduleText, Sheet, STATUS, waitingSchedule, useAction, usePolling, when } from '../ui';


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
          <Icon name={what === t ? 'radiobox-marked' : 'radiobox-blank'} color={what === t ? C.ink : C.muted} /><Text style={{ color: C.white, fontSize: 16, flex: 1 }}>{t}</Text>
        </TouchableOpacity>))}
      <Input placeholder="Conte o que aconteceu (opcional)" multiline maxLength={500} value={more} onChangeText={setMore} />
      <Btn title={busy ? 'Abrindo…' : 'Enviar pelo WhatsApp'} disabled={busy || (!what && !more.trim())} onPress={send} />
    </Sheet>
  );
}

const Act = ({ icon, color = C.ink, label, onPress }) => (
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flex: 1, alignItems: 'center', paddingVertical: 6 }}>
    <Icon name={icon} color={color} size={25} />
    <Text numberOfLines={2} style={{ color: C.white, fontSize: 12, fontWeight: '600', marginTop: 4, textAlign: 'center' }}>{label}</Text>
  </TouchableOpacity>
);

/** Histórico. `favorites`, `onStar` e `onHide` só no modo cliente. */
export function Activity({ rides, driver, onRepeat, favorites = [], onStar, onHide }) {
  const { top } = useSafeAreaInsets(), [report, setReport] = useState(null), [only, setOnly] = useState('all');
  const done = (rides || []).filter((r) => r.status === 'completed');
  const hide = (r) => Alert.alert('Excluir do histórico?', 'A corrida some da sua lista neste celular.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => onHide(r) }]);
  const part = (txt, ride) => { const x = place(txt, ride), i = x.indexOf(','); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 2)]; };
  const stop = (label, txt, ride, dest) => { const [name, rest] = part(txt, ride); return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: 15, height: 15, borderRadius: 8, backgroundColor: dest ? C.panel : '#3f4d24', borderWidth: dest ? 4 : 0, borderColor: '#556B2F' }} />
          <Text style={{ color: C.idle, fontSize: 10, lineHeight: 11, marginTop: 2 }}>•••</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{label}</Text>
          <Text numberOfLines={2} style={{ color: C.white, fontSize: 16, fontWeight: '800', marginTop: 3 }}>{name}</Text>
          {!!rest && <Text numberOfLines={2} style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>{rest}</Text>}
        </View>
      </View>
    </View>); };
  return (
    <>
      <Page title={<View style={{ marginBottom: 6 }}>
        <Text style={{ color: C.light ? '#3f4d24' : '#c9d6a8', fontSize: 42, fontWeight: '900' }}>{driver ? 'Suas corridas' : 'Atividade'}</Text>
        <Text style={{ color: C.muted, fontSize: 16, marginTop: 2 }}>{driver ? 'Suas corridas como motorista' : 'Suas corridas e entregas'}</Text>
      </View>} top={top}>
        {driver && <View style={[s.card, { borderRadius: 26, padding: 18 }]}>
          <Text style={[s.muted, { marginBottom: 0 }]}>{done.length === 1 ? 'Sua parte na última corrida concluída' : `Sua parte nas últimas ${done.length} corridas concluídas`}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 38, fontWeight: '900', marginTop: 6 }}>{money(done.reduce((a, r) => a + Number(r.driver_net), 0))}</Text>
        </View>}
        {!!rides?.length && <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
          {[['all', 'Todas'], ['completed', 'Concluídas'], ['cancelled', 'Canceladas']].map(([v, label]) => (
            <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: only === v }} onPress={() => setOnly(v)}
              style={{ flex: 1, alignItems: 'center', backgroundColor: only === v ? '#3f4d24' : C.panel, borderWidth: 1, borderColor: only === v ? '#3f4d24' : C.line, borderRadius: 999, paddingVertical: 13 }}>
              <Text numberOfLines={1} style={{ color: only === v ? '#f6f5ef' : C.white, fontSize: 15, fontWeight: '800' }}>{label}</Text>
            </TouchableOpacity>))}
        </View>}
        {rides && !rides.length && <Text style={s.muted}>Nenhuma corrida ainda.</Text>}
        {!!rides?.length && !rides.some((r) => only === 'all' || r.status === only) && <Text style={[s.muted, { marginTop: 12 }]}>Nenhuma corrida aqui.</Text>}
        {(rides || []).filter((r) => only === 'all' || r.status === only).map((r) => {
          const over = ['completed', 'cancelled'].includes(r.status), star = favorites.some((f) => f.text === r.destination_text);
          const pill = r.status === 'completed' ? { bg: '#e3ecd2', fg: '#3f4d24', icon: 'check' }
            : r.status === 'cancelled' ? { bg: '#f9e3e0', fg: C.danger, icon: 'close' } : { bg: C.chip, fg: C.gold, icon: null };
          return (
            <View style={[s.card, { borderRadius: 26, padding: 18, elevation: 2, shadowColor: '#33401d', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }]} key={r.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 16 }}>
                <CategoryIcon kind={r.ride_deliveries ? 'delivery' : r.category === 'car' ? 'car' : 'moto'} size={58} />
                <View style={{ flex: 1 }}><Text style={{ color: C.light ? '#3f4d24' : '#c9d6a8', fontSize: 27, fontWeight: '900' }}>{money(r.final_fare ?? r.estimated_fare)}</Text>
                  <Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>{r.ride_deliveries ? 'Entrega · ' : ''}{when(r.created_at)}</Text></View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: pill.bg, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
                  {!!pill.icon && <Icon name={pill.icon} size={16} color={pill.fg} />}
                  <Text style={{ color: pill.fg, fontWeight: '800', fontSize: 13 }}>{waitingSchedule(r) ? `Agendada ${scheduleText(r.scheduled_for)}` : STATUS[r.status]}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 14 }}>
                {stop('ORIGEM', r.origin_text, r, false)}
                {stop('DESTINO', r.destination_text, r, true)}
              </View>
              {driver && r.driver_net != null && <Text style={[s.muted, { marginTop: 12, marginBottom: 0 }]}>Sua parte {money(r.driver_net)}</Text>}
              {(over || !driver) && <Text style={[s.muted, { marginTop: 6, marginBottom: 0 }]}>{over ? 'Código da corrida' : 'Fale ao motorista o código'} <Text style={{ color: C.white, fontWeight: '900', letterSpacing: 1.5 }}>{rideCode(r.id)}</Text></Text>}
              {over && <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: C.edge, marginTop: 14, paddingTop: 12, gap: 4 }}>
                {!!onRepeat && r.destination_lat != null && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ir de novo" onPress={() => onRepeat({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })}
                  style={{ flex: 1.7, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#3f4d24', borderRadius: 16, paddingVertical: 15, paddingHorizontal: 10 }}>
                  <Icon name="refresh" size={19} color="#f6f5ef" /><Text numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false} style={{ color: '#f6f5ef', fontSize: 15, fontWeight: '900' }}>Ir de novo</Text>
                </TouchableOpacity>}
                {!!onStar && r.destination_lat != null && <Act icon={star ? 'heart' : 'heart-outline'} color={star ? C.danger : C.ink} label={star ? 'Favorito' : 'Favoritar'} onPress={() => onStar({ lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text })} />}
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

/** Item do menu: cartão branco arredondado, ícone em círculo bege e setinha. */
function MenuRow({ icon, title, detail, onPress, color = C.ink, titleColor }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 22, paddingVertical: 13, paddingHorizontal: 14, marginVertical: 5, elevation: 2, shadowColor: '#33401d', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
      <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={28} color={color} /></View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: titleColor || C.white, fontWeight: '800', fontSize: 17 }}>{title}</Text>
        {!!detail && <Text numberOfLines={2} style={{ color: C.muted, marginTop: 2, fontSize: 13.5 }}>{detail}</Text>}
      </View>
      <Icon name="chevron-right" size={26} color={C.muted} />
    </TouchableOpacity>
  );
}

/** Modo atual: 'passenger' (cliente) ou 'driver' (motorista). A conta é a mesma. */
export const Mode = createContext(null);

export function Menu({ profile, onProfile, onSignOut }) {
  const { top } = useSafeAreaInsets();
  const mode = useContext(Mode);
  const [edit, setEdit] = useState(false), [f, setF] = useState({ full_name: profile.full_name, phone: profile.phone || '' });
  const [support, setSupport] = useState(null), [busy, run] = useAction(), [settings, setSettings] = useState(false), [details, setDetails] = useState(false), [photo, setPhoto] = useState(null);
  const [sendingPhoto, runPhoto] = useAction(), [driverPhoto, setDriverPhoto] = useState(false);
  const client = mode?.now === 'passenger';
  // a foto do menu é a do cliente; no modo motorista, a foto que o passageiro vê
  useEffect(() => {
    if (details) return; let alive = true;
    (async () => {
      if (mode?.now === 'driver') {
        const { data } = await supabase.from('drivers').select('photo_path').eq('user_id', profile.id).maybeSingle();
        if (data) { if (alive) { setDriverPhoto(true); setPhoto(data.photo_path ? await photoUrl(data.photo_path) : null); } return; }
      }
      if (alive) setDriverPhoto(false);
      const x = await myDetails(profile.id);
      if (alive) setPhoto(x.photo_path ? await photoUrl(x.photo_path) : null);
    })().catch(() => {});
    return () => { alive = false; };
  }, [details, mode?.now]);
  const pickPhoto = () => runPhoto(async () => {
    const file = await getPhoto(SELFIE); if (!file) return;
    const path = await uploadDocument(profile.id, driverPhoto ? 'foto' : 'cliente', file);
    await rpc(driverPhoto ? 'set_driver_photo' : 'set_client_photo', { p_path: path });
    setPhoto(await photoUrl(path));
  });
  useEffect(() => { supabase.from('platform_settings').select('support_whatsapp').single().then(({ data }) => setSupport(data?.support_whatsapp)); }, []);
  const erase = () => Alert.alert('Excluir sua conta?', 'Apagamos seu nome, telefone, e-mail, favoritos, mensagens e documentos. As corridas feitas ficam guardadas sem o seu nome. Não dá para desfazer.', [{ text: 'Voltar', style: 'cancel' },
    { text: 'Continuar', style: 'destructive', onPress: () => Alert.alert('Tem certeza?', 'A conta será excluída agora.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Excluir minha conta', style: 'destructive', onPress: () => run(deleteAccount) }]) }]);
  const save = () => run(async () => {
    if (f.full_name.trim().length < 2) throw new Error('Informe seu nome');
    if (f.phone.replace(/\D/g, '').length < 10) throw new Error('Informe o telefone com DDD');
    const { error } = await supabase.from('profiles').update({ full_name: f.full_name.trim(), phone: f.phone.replace(/[^\d+]/g, '') }).eq('id', profile.id);
    if (error) throw new Error('Não foi possível salvar'); setEdit(false); onProfile();
  });
  const badge = mode?.now === 'driver' ? 'Motorista' : profile.role === 'admin' ? 'Admin' : 'Passageiro';
  return (
    <Page title={<View style={{ alignItems: 'flex-start', marginBottom: 6 }}><Logo size={34} /></View>} top={top}>
      <View style={[s.card, { borderRadius: 26, padding: 16, elevation: 2, shadowColor: '#33401d', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Editar nome e telefone" onPress={() => setEdit(!edit)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={photo ? 'Trocar sua foto' : 'Colocar sua foto'} disabled={sendingPhoto} onPress={pickPhoto}>
            <View style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: C.ink, backgroundColor: C.tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{photo ? <Image source={{ uri: photo }} accessibilityLabel="Sua foto" style={{ width: 84, height: 84 }} /> : <Text style={{ color: C.ink, fontSize: 34, fontWeight: '900' }}>{(profile.full_name || '?').trim().charAt(0).toUpperCase()}</Text>}</View>
            <View style={{ position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: C.panel, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={16} color={C.on} /></View>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ color: C.white, fontSize: 22, fontWeight: '900' }}>{profile.full_name || 'Seu nome'}</Text>
            <View style={{ flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5, backgroundColor: C.chip, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10, marginTop: 5 }}>
              <Icon name="check-circle" size={15} color={C.ink} /><Text style={{ color: C.ink, fontSize: 13, fontWeight: '700' }}>{badge}</Text>
            </View>
            {!!(profile.phone || profile.email) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7 }}><Icon name="phone" size={17} color={C.ink} /><Text numberOfLines={1} style={{ color: C.muted, fontSize: 15, flex: 1 }}>{profile.phone || profile.email}</Text></View>}
            <Text style={{ color: C.muted, fontSize: 13, fontWeight: '700', marginTop: 5 }}>{sendingPhoto ? 'Enviando foto…' : 'Toque na foto para trocar'}</Text>
          </View>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={edit ? 'close' : 'pencil'} size={19} color={C.ink} /></View>
        </TouchableOpacity>
        {edit && <>
          <Input placeholder="Nome completo" value={f.full_name} onChangeText={(v) => setF({ ...f, full_name: v })} />
          <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} />
          <Btn title={busy ? 'Salvando…' : 'Salvar'} disabled={busy} onPress={save} />
        </>}
      </View>
      {!!mode && mode.now !== 'driver' && profile.role !== 'driver' && <View style={[s.card, { flexDirection: 'row', alignItems: 'center', borderColor: C.ink, backgroundColor: C.tint, borderRadius: 22 }]}>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontSize: 17, fontWeight: '800' }}>Tem moto ou carro?</Text><Text style={{ color: C.muted, marginTop: 2 }}>Rode com o AEL e receba direto do cliente.</Text></View>
        <CategoryIcon kind="car" size={72} />
      </View>}
      {!!mode && <MenuRow icon={mode.now === 'driver' ? 'seat-passenger' : 'steering'} title={mode.now === 'driver' ? 'Mudar para modo cliente' : profile.role === 'driver' ? 'Mudar para modo motorista' : 'Quero trabalhar como motorista'}
        detail={mode.now === 'driver' ? 'Você fica offline e pede corridas' : profile.role === 'driver' ? 'Alterne e comece a receber corridas' : 'Envie os documentos do veículo e a CNH'} onPress={() => run(() => mode.change(mode.now === 'driver' ? 'passenger' : 'driver'))} />}
      {!!support && <MenuRow icon="whatsapp" color={C.green} title="Suporte no WhatsApp" detail="Fale com a equipe da AEL" onPress={() => Linking.openURL('https://wa.me/' + support)} />}
      {client && <MenuRow icon="account" title="Meus dados" detail="Foto, endereço e contato de emergência" onPress={() => setDetails(true)} />}
      <MenuRow icon="cog" title="Configurações" detail={client ? 'Cidade e tema preto ou branco' : 'Tema preto ou branco'} onPress={() => setSettings(true)} />
      <MenuRow icon="shield-check-outline" title="Permissões do aplicativo" detail="Localização e notificações" onPress={() => Linking.openSettings()} />
      <MenuRow icon="logout" color={C.danger} titleColor={C.danger} title="Sair" detail="Encerrar sua sessão" onPress={() => run(onSignOut)} />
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
        <TouchableOpacity key={n} accessibilityRole="button" accessibilityLabel={`${n} estrelas`} disabled={busy} style={{ padding: 6 }} onPress={() => pick(n)}><Icon name={n <= stars ? 'star' : 'star-outline'} size={34} color={C.gold} /></TouchableOpacity>))}</View>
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
  const { top, bottom } = useSafeAreaInsets(), [rate, setRate] = useState(null);
  useEffect(() => { rpc('ride_to_rate').then((r) => setRate(r[0]?.id === ride.id ? r[0] : null), () => {}); }, []);
  const stop = (icon, color, label, text) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={color} />
      <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text><Text numberOfLines={1} style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{place(text, ride).split(',')[0]}</Text></View></View>);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Bar />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingTop: top + 26, paddingBottom: bottom + 24 }}>
          <View style={{ alignSelf: 'center', width: 112, height: 112, borderRadius: 56, backgroundColor: '#25c96230', alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: '#1fae55', alignItems: 'center', justifyContent: 'center' }}><Icon name="check-bold" size={48} color="#fff" /></View></View>
          <Text style={{ color: C.white, fontSize: 28, fontWeight: '900', textAlign: 'center', marginTop: 14 }}>{ride.ride_deliveries ? 'Entrega concluída!' : 'Corrida concluída!'}</Text>
          <Text style={{ color: C.muted, fontSize: 15, textAlign: 'center', marginTop: 4, marginBottom: 16 }}>Obrigado por usar o AEL</Text>
          <View style={[s.card, { padding: 18, gap: 12 }]}>
            <View style={{ alignItems: 'center', marginBottom: 4 }}><Text style={{ color: C.muted }}>Valor</Text><Text style={{ color: C.white, fontSize: 44, fontWeight: '900' }}>{money(ride.final_fare ?? ride.estimated_fare)}</Text>
              <Text style={{ color: C.muted }}>{ride.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}{ride.distance_km != null ? `, ${Number(ride.distance_km).toFixed(1).replace('.', ',')} km` : ''}</Text></View>
            {stop('circle-slice-8', C.green, 'Origem', ride.origin_text)}{stop('map-marker', C.ink, 'Destino', ride.destination_text)}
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
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}><Icon name="message-text" color="#fff" /></View>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>Conversar com {name}</Text><Text numberOfLines={1} style={{ color: news ? C.white : C.muted, marginTop: 1 }}>{list[0] ? `${list[0].sender_id === me ? 'Você: ' : ''}${list[0].body}` : 'Mande um oi ou escreva onde você está'}</Text></View>
        {news ? <Text style={{ color: '#fff', backgroundColor: C.red, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '800', overflow: 'hidden' }}>Nova</Text> : <Icon name="chevron-right" color={C.muted} />}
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
    <View style={{ backgroundColor: '#fffdf6', borderTopWidth: 1, borderColor: '#e8e6d8', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 14, paddingTop: 10, paddingBottom: bottom + 10, elevation: 8 }}>
      <View style={{ flexDirection: 'row', padding: 2 }}>
      {items.map(([id, icon, label]) => (
        <Text key={id} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} onPress={() => { click(); onTab(id); }} style={{ flex: 1, textAlign: 'center', paddingVertical: 8, borderRadius: 999, overflow: 'hidden', backgroundColor: tab === id ? '#556B2F' : 'transparent', color: tab === id ? '#f6f5ef' : '#33401d', fontFamily: 'Roboto', fontSize: 12, fontWeight: tab === id ? '800' : '600' }}>
          <Icon name={icon} size={24} color={tab === id ? '#f6f5ef' : '#556B2F'} />{'\n'}{label}
        </Text>
      ))}
      </View>
    </View>
  );
}
