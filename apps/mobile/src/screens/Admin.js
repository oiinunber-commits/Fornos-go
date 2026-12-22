import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Switch, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rpc, supabase } from '../lib/supabase';
import { describe } from '../lib/places';
import { useMyPosition } from '../RideMap';
import SearchScreen from '../SearchScreen';
import { Btn, C, Icon, Input, money, Page, PlaceRow, s, STATUS, useAction, usePolling, when } from '../ui';
import { Menu, Tabs } from './Shared';

const TABS = [['drivers', 'account-group', 'Motoristas'], ['money', 'cash-multiple', 'Financeiro'], ['rides', 'history', 'Corridas'], ['places', 'store-plus', 'Lugares'], ['rates', 'tune', 'Ajustes'], ['menu', 'menu', 'Menu']];
const q = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
const confirm = (title, text, fn) => Alert.alert(title, text, [{ text: 'Voltar' }, { text: 'Confirmar', onPress: fn }]);
const Line = ({ label, value, color }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 7 }}><Text style={{ color: C.muted, flex: 1 }}>{label}</Text><Text style={{ color: color || C.white, fontWeight: '800' }}>{value}</Text></View>;

export default function Admin({ profile, onProfile, onSignOut }) {
  const { top } = useSafeAreaInsets(), [tab, setTab] = useState('drivers'), [d, setD] = useState(null), [failed, setFailed] = useState(false);
  const load = async () => {
    try {
      const [drivers, balances, [finance], payouts, rides, settings] = await Promise.all([
        q(supabase.from('drivers').select('*,profile:profiles!drivers_user_id_fkey(full_name,email,phone,is_blocked)').order('submitted_at', { ascending: false }).limit(200)),
        rpc('admin_balances'), rpc('admin_finance'),
        q(supabase.from('payout_requests').select('*').order('created_at', { ascending: false }).limit(40)),
        q(supabase.from('rides').select('*').order('created_at', { ascending: false }).limit(50)),
        q(supabase.from('platform_settings').select('*').single())]);
      setD({ drivers, balances: Object.fromEntries(balances.map((b) => [b.driver_id, Number(b.balance)])), finance, payouts, rides, settings }); setFailed(false);
    } catch (e) { setFailed(true); throw e; }
  };
  usePolling(load, 15000);
  const body = !d ? <Page title="Administração" top={top}>{failed ? <Btn title="Sem conexão. Tentar de novo" onPress={() => load().catch(() => {})} /> : <ActivityIndicator color={C.white} />}</Page>
    : { drivers: <Drivers d={d} load={load} top={top} />, money: <Money d={d} load={load} top={top} />, rides: <Rides d={d} load={load} top={top} />,
      places: <Places top={top} />, rates: <Rates d={d} load={load} top={top} />, menu: <Menu {...{ profile, onProfile, onSignOut }} /> }[tab];
  return <View style={{ flex: 1 }}><View style={{ flex: 1 }}>{body}</View><Tabs items={TABS} tab={tab} onTab={setTab} /></View>;
}

function Drivers({ d, load, top }) {
  const waiting = d.drivers.filter((x) => x.application_status === 'pending').length;
  return (
    <Page title="Motoristas" top={top}>
      <Text style={s.muted}>{waiting ? `${waiting} aguardando sua análise` : 'Nenhum cadastro aguardando'}</Text>
      {[...d.drivers].sort((a, b) => (b.application_status === 'pending') - (a.application_status === 'pending')).map((x) => <DriverCard key={x.user_id} x={x} balance={d.balances[x.user_id] || 0} load={load} />)}
    </Page>
  );
}
function DriverCard({ x, balance, load }) {
  const [busy, run] = useAction(), [ask, setAsk] = useState(null), [text, setText] = useState('');
  const p = x.profile || {}, state = { pending: ['Aguardando análise', '#ffbf73'], approved: ['Aprovado', C.green], rejected: ['Reprovado', C.red] }[x.application_status];
  // link temporário: os documentos continuam privados
  const doc = (path) => run(async () => { const { data, error } = await supabase.storage.from('driver-documents').createSignedUrl(path, 120); if (error) throw new Error('Não foi possível abrir'); await Linking.openURL(data.signedUrl); });
  const call = (fn, args) => run(async () => { await rpc(fn, args); setAsk(null); setText(''); await load(); });
  const send = () => {
    if (ask === 'reject') return call('admin_review_driver', { p_driver: x.user_id, p_approve: false, p_submitted_at: x.submitted_at, p_reason: text });
    return call('admin_set_blocked', { p_user: x.user_id, p_blocked: !p.is_blocked, p_reason: text });
  };
  const half = (el) => <View style={{ flex: 1 }}>{el}</View>;
  return (
    <View style={s.card}>
      <Text style={{ color: p.is_blocked ? C.red : state[1], fontWeight: '700' }}>{p.is_blocked ? 'Bloqueado' : state[0]}{x.is_online ? ' · online agora' : ''}</Text>
      <Text style={[s.bold, { fontSize: 18, marginTop: 4 }]}>{p.full_name || p.email}</Text>
      <Text style={s.muted}>{x.vehicle_type === 'moto' ? 'Moto' : 'Carro'} · {x.vehicle_model} · {x.plate}{'\n'}{p.phone || 'sem telefone'} · enviado em {when(x.submitted_at)}{x.rejection_reason ? `\nMotivo: ${x.rejection_reason}` : ''}</Text>
      <View style={s.row}>
        {!!x.document_storage_path && half(<Btn title="Ver CNH" secondary disabled={busy} onPress={() => doc(x.document_storage_path)} />)}
        {!!x.photo_path && half(<Btn title="Ver foto" secondary disabled={busy} onPress={() => doc(x.photo_path)} />)}
        {!!x.vehicle_document_path && half(<Btn title="Ver CRLV" secondary disabled={busy} onPress={() => doc(x.vehicle_document_path)} />)}
      </View>
      {x.record_path ? <Btn title="Ver antecedentes" secondary disabled={busy} onPress={() => doc(x.record_path)} /> : 'record_path' in x && !x.approved && <Text style={{ color: '#ffbf73', marginVertical: 6 }}>Falta a certidão de antecedentes criminais.</Text>}
      <View style={s.row}>
        {!x.approved && half(<Btn title="Aprovar" disabled={busy} onPress={() => confirm('Aprovar motorista?', `${p.full_name} poderá receber corridas.`, () => call('admin_review_driver', { p_driver: x.user_id, p_approve: true, p_submitted_at: x.submitted_at }))} />)}
        {x.application_status !== 'rejected' && half(<Btn title="Reprovar" secondary disabled={busy} onPress={() => setAsk(ask === 'reject' ? null : 'reject')} />)}
      </View>
      {x.approved && <Line label="Saldo na carteira" value={money(balance)} color={balance < 0 ? C.red : C.white} />}
      <View style={s.row}>
        {half(<Btn title={p.is_blocked ? 'Desbloquear' : 'Bloquear'} secondary onPress={() => setAsk(ask === 'block' ? null : 'block')} />)}
      </View>
      {ask && <>
        <Input placeholder={ask === 'reject' ? 'Motivo (o motorista vai ver)' : 'Motivo'} value={text} onChangeText={setText} />
        <Btn title={busy ? 'Aguarde…' : 'Confirmar'} disabled={busy} onPress={send} />
      </>}
    </View>
  );
}

function Money({ d, load, top }) {
  const f = d.finance, name = (id) => d.drivers.find((x) => x.user_id === id)?.profile?.full_name || 'Motorista', open = d.payouts.filter((p) => p.status === 'requested');
  const owed = d.drivers.map((x) => [x.profile?.full_name, d.balances[x.user_id] || 0]).filter((x) => x[1]);
  return (
    <Page title="Financeiro" top={top}>
      <View style={s.card}>
        <Text style={s.muted}>Sua taxa neste mês</Text>
        <Text style={[s.price, { fontSize: 36, marginVertical: 0, color: C.green }]}>{money(f.fees_month)}</Text>
        <Line label="Corridas concluídas no mês" value={String(f.rides_month)} />
        <Line label="Sua taxa desde o início" value={money(f.fees_total)} />
        <Line label="Saldo dos motoristas (não é seu)" value={money(f.owed_to_drivers)} color="#ffbf73" />
        <Line label="Saques aguardando" value={money(f.pending_payouts)} />
      </View>
      <Text style={s.note}>O passageiro paga direto ao motorista. No seu Mercado Pago caem só as recargas, e a sua taxa sai desse crédito a cada corrida. As tarifas do Mercado Pago não estão descontadas aqui.</Text>
      <Text style={s.heading}>Saques para pagar</Text>
      {!open.length && <Text style={s.muted}>Nenhum saque aguardando.</Text>}
      {open.map((p) => <Payout key={p.id} p={p} name={name(p.driver_id)} load={load} />)}
      {!!owed.length && <Text style={s.heading}>Saldo por motorista</Text>}
      {owed.map(([n, b], i) => <Line key={i} label={n} value={money(b)} color={b < 0 ? C.red : C.white} />)}
      {d.payouts.length > open.length && <Text style={s.heading}>Saques resolvidos</Text>}
      {d.payouts.filter((p) => p.status !== 'requested').map((p) => <Line key={p.id} label={`${name(p.driver_id)} · ${when(p.resolved_at)} · ${p.status === 'paid' ? 'pago' : 'devolvido'}`} value={money(p.amount)} />)}
    </Page>
  );
}
function Payout({ p, name, load }) {
  const [busy, run] = useAction(), [no, setNo] = useState(false), [why, setWhy] = useState('');
  const done = (paid) => run(async () => { await rpc('admin_resolve_payout', { p_payout: p.id, p_paid: paid, p_note: paid ? null : why }); await load(); });
  return (
    <View style={s.card}>
      <Text style={s.bold}>{name} · {money(p.amount)}</Text>
      <Text style={s.muted}>Chave Pix: {p.pix_key}{'\n'}Pedido em {when(p.created_at)}</Text>
      <Btn title="Copiar chave Pix" secondary onPress={() => Clipboard.setStringAsync(p.pix_key).then(() => Alert.alert('Chave copiada', 'Faça o Pix no app do Mercado Pago, confira o nome e volte aqui.'))} />
      <Btn title="Já paguei" disabled={busy} onPress={() => confirm('Você já fez o Pix?', `${money(p.amount)} para ${name}. Isso só registra o pagamento; o app não envia dinheiro.`, () => done(true))} />
      <Btn title="Devolver ao saldo" secondary disabled={busy} onPress={() => setNo(!no)} />
      {no && <><Input placeholder="Motivo (o motorista vai ver)" value={why} onChangeText={setWhy} /><Btn title="Confirmar devolução" disabled={busy} onPress={() => done(false)} /></>}
    </View>
  );
}

function Stats() {
  const [x, setX] = useState(null);
  useEffect(() => { rpc('admin_stats').then(setX, () => {}); }, []);
  if (!x?.asked) return null;
  return (
    <View style={s.card}>
      <Text style={s.bold}>Últimos 30 dias</Text>
      {[['Pedidos', x.asked], ['Concluídas', `${x.done} (${Math.round((x.done / x.asked) * 100)}%)`], ['Sem motorista', x.no_driver], ['Passageiro cancelou', x.by_passenger], ['Motorista cancelou', x.by_driver],
        ['Passageiro não apareceu', x.no_show], ['Tempo até aceitarem', x.accept_seconds == null ? '-' : `${x.accept_seconds} s`], ['Pix / dinheiro', `${x.pix} / ${x.cash}`]].map(([l, v]) => <Line key={l} label={l} value={v} />)}
    </View>
  );
}

function Rides({ d, load, top }) {
  const [busy, run] = useAction();
  return (
    <Page title="Corridas" top={top}>
      <Stats />
      {!d.rides.length && <Text style={s.muted}>Nenhuma corrida ainda.</Text>}
      {d.rides.map((r) => (
        <View style={s.card} key={r.id}>
          <Text style={s.bold}>{r.origin_text.split(',')[0]} → {r.destination_text.split(',')[0]}</Text>
          <Text style={s.muted}>{when(r.created_at)} · {STATUS[r.status]}{'\n'}{money(r.final_fare ?? r.estimated_fare)} · {r.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}{r.platform_fee != null ? ` · sua taxa ${money(r.platform_fee)}` : ''}</Text>
          {!['completed', 'cancelled'].includes(r.status) && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={() => confirm('Cancelar esta corrida?', 'Se o passageiro já pagou, quem devolve é o motorista.', () => run(async () => { await rpc('cancel_ride', { p_ride: r.id, p_reason: 'Cancelada pelo suporte' }); await load(); }))} />}
        </View>
      ))}
    </Page>
  );
}

const FIELDS = [['moto_base', 'Preço inicial da moto (R$)'], ['per_km', 'Preço por km da moto (R$)'], ['car_base', 'Preço inicial do carro (R$)'], ['car_per_km', 'Preço por km do carro (R$)'], ['surge_percent', 'Acréscimo de chuva ou pico (%)'], ['commission_percent', 'Sua taxa (%)'],
  ['route_factor', 'Ajuste da distância (1,30 = +30%)'], ['max_ride_km', 'Distância máxima da corrida (km)'], ['driver_radius_km', 'Distância para chamar motorista (km)'],
  ['min_topup', 'Recarga mínima (R$)'], ['min_payout', 'Saque mínimo (R$)']];
const FLAGS = [['surge_on', 'Chuva ou horário de pico: cobrar o acréscimo agora'], ['cash_requires_credit', 'Exigir crédito do motorista para receber corridas'], ['pix_direct', 'Pix da corrida vai direto para o motorista']];
/** Lugares que faltam na busca. Entram na hora para todo mundo. */
function Places({ top }) {
  const me = useMyPosition(true), [name, setName] = useState(''), [at, setAt] = useState(null), [list, setList] = useState(null), [open, setOpen] = useState(false), [busy, run] = useAction();
  const load = async () => setList(await rpc('admin_places'));
  useEffect(() => { load().catch(() => setList([])); }, []);
  const near = me && { lat: me[0], lng: me[1] };
  const save = () => run(async () => {
    if (name.trim().length < 2) throw new Error('Escreva o nome do lugar');
    if (!at) throw new Error('Escolha a rua, ou toque em "Estou aqui agora"');
    const parts = at.text.split(/, | · /).filter((x) => !/^(perto do|número)/.test(x)), city = parts.length > 1 ? parts.pop() : '';
    await rpc('admin_add_place', { p_name: name.trim(), p_detail: parts.join(', ').replace(' nº ', ', '), p_lat: at.lat, p_lng: at.lng, p_city: city });
    setName(''); setAt(null); await load(); Alert.alert('Lugar salvo', 'Já aparece na busca.');
  });
  return (
    <Page title="Lugares" top={top}>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        {open && <SearchScreen field="to" near={near} recents={[]} favorites={[]} onPick={(p) => { setAt(p); setOpen(false); }} onClose={() => setOpen(false)} />}
      </Modal>
      <Text style={s.muted}>Algum comércio não aparece na busca? Coloque aqui.</Text>
      <Input placeholder="Nome (ex.: Academia do Zé)" maxLength={80} value={name} onChangeText={setName} />
      <Btn title={at ? 'Trocar a rua' : 'Procurar a rua e o número'} secondary onPress={() => setOpen(true)} />
      <Btn title="Estou aqui agora" secondary disabled={busy || !near} onPress={() => run(async () => setAt({ ...near, text: await describe(near) }))} />
      {!!at && <Text style={s.bold}>{at.text}</Text>}
      <Btn title={busy ? 'Aguarde…' : 'Salvar lugar'} disabled={busy} onPress={save} />
      {!!list?.length && <Text style={s.heading}>Colocados por você</Text>}
      {(list || []).map((p) => <PlaceRow key={p.id} icon="store" title={p.name} detail={p.detail} right={<TouchableOpacity accessibilityLabel={`Tirar ${p.name}`} style={{ padding: 8 }}
        onPress={() => confirm(`Tirar ${p.name}?`, 'Ele some da busca.', () => run(async () => { await rpc('admin_remove_place', { p_id: p.id }); await load(); }))}><Icon name="trash-can-outline" color={C.muted} size={26} /></TouchableOpacity>} />)}
    </Page>
  );
}

function Rates({ d, load, top }) {
  const [busy, run] = useAction();
  const [f, setF] = useState(() => ({ ...Object.fromEntries(FIELDS.map(([k]) => [k, String(Number(d.settings[k] ?? d.settings.per_km)).replace('.', ',')])),
    ...Object.fromEntries(FLAGS.map(([k]) => [k, d.settings[k]])), support_whatsapp: (d.settings.support_whatsapp || '').replace(/^55/, '') }));
  const save = () => run(async () => {
    const out = {};
    for (const [k, l] of FIELDS) { if (!(k in d.settings)) continue; const v = Number(String(f[k]).replace(',', '.')); if (String(f[k]).trim() === '' || !Number.isFinite(v) || v < 0) throw new Error(`Confira: ${l}`); out[k] = v; }
    if (out.commission_percent > 50) throw new Error('A taxa vai até 50%');
    for (const [k] of FLAGS) if (k in d.settings) out[k] = f[k];
    const w = f.support_whatsapp.replace(/\D/g, ''); if (w && ![10, 11].includes(w.length)) throw new Error('WhatsApp com DDD, só números'); out.support_whatsapp = w ? '55' + w : null;
    const { error } = await supabase.from('platform_settings').update(out).eq('id', 1).select().single();
    if (error) throw new Error('Algum valor está fora do permitido'); await load(); Alert.alert('Ajustes salvos', 'Valem para as próximas corridas.');
  });
  return (
    <Page title="Ajustes" top={top}>
      {FIELDS.filter(([k]) => k in d.settings).map(([k, l]) => <View key={k}><Text style={{ color: C.muted, marginTop: 8 }}>{l}</Text><Input keyboardType="decimal-pad" value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} /></View>)}
      <Text style={{ color: C.muted, marginTop: 8 }}>WhatsApp do suporte, com DDD (vazio esconde o botão)</Text>
      <Input keyboardType="phone-pad" value={f.support_whatsapp} onChangeText={(v) => setF({ ...f, support_whatsapp: v })} />
      {FLAGS.filter(([k]) => k in d.settings).map(([k, l]) => <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}><Text style={{ color: C.white, flex: 1 }}>{l}</Text>
        <Switch value={f[k]} onValueChange={(v) => setF({ ...f, [k]: v })} trackColor={{ true: C.red, false: '#444' }} thumbColor="#fff" /></View>)}
      <Btn title={busy ? 'Salvando…' : 'Salvar ajustes'} disabled={busy} onPress={save} />
    </Page>
  );
}
