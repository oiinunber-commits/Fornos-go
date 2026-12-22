import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import { rpc, supabase, uploadDocument } from '../lib/supabase';
import MapScreen from '../MapScreen';
import { useMyPosition } from '../RideMap';
import { Activity, Menu, Tabs } from './Shared';
import Wallet from './Wallet';
import { giveConsent, hasConsent, ignoreRide, silence, startTracking, stopTracking } from '../lib/tracking';
import { ACTIVE, Btn, C, Choice, Input, keep, money, Page, PlaceRow, s, useAction, usePolling } from '../ui';

const TABS = [['home', 'steering', 'Início'], ['money', 'wallet', 'Ganhos'], ['rides', 'history', 'Corridas'], ['menu', 'menu', 'Menu']];

export default function Driver({ userId, profile, onProfile, onSignOut }) {
  const [tab, setTab] = useState('home'), [map, setMap] = useState({}), here = useMyPosition(false), { top } = useSafeAreaInsets();
  const [state, setState] = useState(null);
  const load = async () => {
    const [d, r] = await Promise.all([
      supabase.from('drivers').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('rides').select('*').eq('driver_id', userId).order('created_at', { ascending: false }).limit(20)]);
    if (d.error || r.error) throw d.error || r.error;
    setState(keep({ driver: d.data, rides: r.data }));
  };
  usePolling(load, 6000);
  const active = state?.rides.find((r) => ACTIVE.includes(r.status));
  const shouldTrack = !!state && (!!active || !!state.driver?.is_online);
  const [gpsError, setGpsError] = useState('');
  const resume = async () => { try { if (await hasConsent()) await startTracking(); setGpsError(''); } catch (e) { setGpsError(e.message); } };
  // religa o GPS se o app foi fechado enquanto o motorista estava online
  useEffect(() => { if (state) shouldTrack ? resume() : stopTracking().catch(() => {}); }, [!!state, shouldTrack]);
  const warning = !!gpsError && <Btn title={`GPS parado: ${gpsError} Toque para tentar de novo`} onPress={resume} />;
  const driver = state?.driver;
  let home;
  if (!state) home = <Page title="Carregando…" top={top}><ActivityIndicator color={C.white} /></Page>;
  else if (!driver || driver.application_status === 'rejected')
    home = <Page title="Cadastro de motorista" top={top}><Application userId={userId} reason={driver?.rejection_reason} reload={load} /></Page>;
  else if (!active && !driver.approved) home = (
    <Page title="Cadastro em análise" top={top}>
      <Text style={s.muted}>Recebemos seus documentos. Você poderá aceitar corridas depois da aprovação. Esta tela muda sozinha quando sair o resultado.</Text>
      <View style={s.card}><PlaceRow icon={driver.vehicle_type === 'moto' ? 'motorbike' : 'car'} title={driver.vehicle_model} detail={driver.plate} /></View>
    </Page>);
  else home = (
    <MapScreen map={{ ...(active ? map : {}), ...(here && { driver: here }), vehicle: driver.vehicle_type }}>
      {warning}
      {active ? <Trip ride={active} reload={load} setMap={setMap} /> : <Available driver={driver} reload={load} onWallet={() => setTab('money')} />}
    </MapScreen>);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{home}
        {tab !== 'home' && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {tab === 'money' ? <Wallet /> : tab === 'rides' ? <Activity driver rides={state?.rides} /> : <Menu {...{ profile, onProfile, onSignOut }} />}
        </View>}
      </View>
      <Tabs items={TABS} tab={tab} onTab={setTab} />
    </View>
  );
}

function Application({ userId, reason, reload }) {
  const [f, setF] = useState({ type: 'moto', model: '', plate: '', cnh: null, crlv: null });
  const [busy, run] = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const pick = (k) => run(async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'application/pdf'], copyToCacheDirectory: true });
    if (r.canceled) return;
    if (r.assets[0].size > 10 * 1024 * 1024) throw new Error('O arquivo deve ter até 10 MB');
    set(k)(r.assets[0]);
  });
  const submit = () => run(async () => {
    if (!f.cnh || !f.crlv) throw new Error('Anexe a CNH e o documento do veículo');
    const cnh = await uploadDocument(userId, 'cnh', f.cnh), crlv = await uploadDocument(userId, 'crlv', f.crlv);
    await rpc('submit_driver_application', { p_vehicle_type: f.type, p_vehicle_model: f.model, p_plate: f.plate,
      p_license_path: cnh, p_vehicle_document_path: crlv });
    await reload();
  });
  return (
    <>
      {!!reason && <Text style={s.bold}>Cadastro reprovado: {reason}. Corrija e envie de novo.</Text>}
      <Choice value={f.type} onChange={set('type')} options={[['moto', 'Moto'], ['car', 'Carro']]} />
      <Input placeholder="Modelo do veículo" value={f.model} onChangeText={set('model')} />
      <Input placeholder="Placa" autoCapitalize="characters" value={f.plate} onChangeText={set('plate')} />
      <Btn title={f.cnh ? 'CNH anexada ✓' : 'Anexar CNH'} secondary onPress={() => pick('cnh')} />
      <Btn title={f.crlv ? 'Documento do veículo anexado ✓' : 'Anexar documento do veículo (CRLV)'} secondary onPress={() => pick('crlv')} />
      <Btn title={busy ? 'Aguarde…' : 'Enviar para análise'} disabled={busy} onPress={submit} />
    </>
  );
}

function Available({ driver, reload, onWallet }) {
  const [list, setList] = useState([]), [ignored, setIgnored] = useState([]), [wallet, setWallet] = useState(null), [pix, setPix] = useState(null);
  usePolling(async () => { setWallet((await rpc('my_wallet'))[0]); setPix((await rpc('my_pix'))[0]); }, 20000);
  const low = wallet?.cash_limit != null && Number(wallet.cash_limit) < 20;
  const [busy, run] = useAction();
  usePolling(async () => {
    if (!driver.is_online) return setList([]);
    const p = await Location.getLastKnownPositionAsync().catch(() => null);
    setList(keep(await rpc('available_rides', { p_lat: p?.coords.latitude ?? null, p_lng: p?.coords.longitude ?? null })));
  }, 5000);
  const goOnline = () => run(async () => {
    await startTracking();
    try { await rpc('set_driver_online', { p_online: true }); } catch (e) { await stopTracking(); throw e; }
    await reload();
  });
  const goOffline = () => run(async () => { await rpc('set_driver_online', { p_online: false }); await stopTracking(); await reload(); });
  const toggle = async () => {
    if (driver.is_online) return goOffline();
    if (await hasConsent()) return goOnline();
    // aviso destacado exigido pelo Google Play antes da permissão
    Alert.alert('Uso da sua localização',
      'O FORNOS GO coleta sua localização enquanto você está online ou em corrida, mesmo com o app fechado ou a tela apagada, para mostrar corridas próximas e deixar o passageiro acompanhar sua chegada. Uma notificação fica visível o tempo todo. A coleta para quando você fica offline.',
      [{ text: 'Agora não' }, { text: 'Concordo', onPress: async () => { await giveConsent(); goOnline(); } }]);
  };
  const accept = (id) => run(async () => {
    try { await rpc('accept_ride', { p_ride: id }); await silence(); } catch (e) { setList((l) => l.filter((r) => r.id !== id)); throw e; }
    await reload();
  });
  return (
    <>
      <Text style={[s.heading, { marginTop: 0, color: driver.is_online ? C.green : C.white }]}>{driver.is_online ? 'Você está online' : 'Você está offline'}</Text>
      <Text style={s.muted}>{driver.is_online ? 'O celular toca quando aparecer uma corrida perto, mesmo com a tela apagada.' : 'Fique online para receber corridas.'}</Text>
      {low && <PlaceRow icon="wallet" color="#ffbf73" title={Number(wallet.cash_limit) > 0 ? 'Crédito acabando' : 'Sem crédito'} detail={Number(wallet.cash_limit) > 0 ? `Só cobre corridas de até ${money(wallet.cash_limit)}. Toque para recarregar.` : 'Recarregue para receber corridas. Toque aqui.'} onPress={onWallet} />}
      {pix?.direct && !pix.pix_key && <PlaceRow icon="cash-fast" color="#ffbf73" title="Falta sua chave Pix" detail="Sem ela você não recebe corridas em Pix. Toque para cadastrar." onPress={onWallet} />}
      <Btn title={driver.is_online ? 'Ficar offline' : 'Ficar online'} secondary={driver.is_online} disabled={busy} onPress={toggle} />
      {driver.is_online && <Text style={s.heading}>Solicitações próximas</Text>}
      {driver.is_online && !list.some((r) => !ignored.includes(r.id)) && <Text style={s.muted}>Nenhuma corrida no momento.</Text>}
      {list.filter((r) => !ignored.includes(r.id)).map((r) => (
        <View style={s.card} key={r.id}>
          <Text style={s.bold}>{r.origin_text} → {r.destination_text}</Text>
          <Text style={s.muted}>{money(r.estimated_fare)} · {r.payment_method === 'pix' ? 'Pix' : 'Dinheiro'} · viagem de {r.distance_km} km
            {r.km_to_pickup != null ? ` · a ${r.km_to_pickup} km de você` : ''}</Text>
          <Btn title="Aceitar corrida" disabled={busy} onPress={() => accept(r.id)} />
          <Btn title="Ignorar" secondary disabled={busy} onPress={() => { setIgnored((x) => [...x, r.id]); ignoreRide(r.id); }} />
        </View>
      ))}
    </>
  );
}

const STATUS_DRIVER = { accepted: 'Busque o passageiro', arrived: 'Aguardando embarque', in_progress: 'Em viagem' };
const NEXT = { accepted: ['arrived', 'Cheguei ao local'], arrived: ['in_progress', 'Iniciar viagem'], in_progress: ['completed', 'Finalizar corrida'] };
function Trip({ ride, reload, setMap }) {
  const [c, setC] = useState(null), [direct, setDirect] = useState(false);
  const [busy, run] = useAction();
  usePolling(async () => { setC((await rpc('ride_contact', { p_ride: ride.id }))[0] || null); setDirect(!!(await rpc('my_pix'))[0]?.direct); }, 5000);
  const cash = ride.payment_method === 'cash', byHand = cash || direct;
  const [to, next] = NEXT[ride.status], label = byHand && ride.status === 'arrived' ? 'Recebi, iniciar viagem' : next;
  const go = () => run(async () => { await rpc('advance_ride', { p_ride: ride.id, p_to: to }); await reload(); });
  const advance = () => byHand && ride.status === 'arrived' ? Alert.alert(`Você recebeu ${money(ride.estimated_fare)}?`,
    cash ? 'Confira o dinheiro antes de começar.' : 'Olhe no app do seu banco se o Pix caiu. Não confie só no comprovante.', [{ text: 'Ainda não' }, { text: 'Recebi', onPress: go }]) : go();
  const goingToPickup = ride.status !== 'in_progress';
  useEffect(() => { setMap({ pickup: [ride.pickup_lat, ride.pickup_lng], dest: [ride.destination_lat, ride.destination_lng], focus: goingToPickup ? 'a' : 'b' }); }, [ride.id, ride.status]);
  const cancel = () => Alert.alert('Cancelar corrida?', 'O passageiro será avisado e precisará pedir outra.', [
    { text: 'Voltar' },
    { text: 'Cancelar corrida', style: 'destructive', onPress: () => run(async () => {
      await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Cancelada pelo motorista' }); await reload(); }) },
  ]);
  return (
    <>
      <Text style={[s.price, { marginTop: 0 }]}>{STATUS_DRIVER[ride.status]}</Text>
      <Text style={s.bold}>{ride.origin_text} → {ride.destination_text}</Text>
      <Text style={s.muted}>{money(ride.estimated_fare)} · {cash ? 'Receber em dinheiro' : direct ? ({ accepted: 'Pix na sua chave, quando você chegar', arrived: 'Confira o Pix no app do seu banco', in_progress: 'Pix recebido ✓' })[ride.status] : c?.pix_paid ? 'Pix pago ✓' : ride.status === 'accepted' ? 'Pix na sua chegada' : 'Aguardando o Pix do passageiro'}</Text>
      {c && <>
        <Text style={s.bold}>{c.name}</Text>
        {!!c.phone && <Btn title="Ligar para o passageiro" secondary onPress={() => Linking.openURL('tel:' + c.phone)} />}
        <Btn title={goingToPickup ? 'Navegar até o passageiro' : 'Navegar até o destino'} secondary onPress={() => {
          const [lat, lng] = goingToPickup ? [c.pickup_lat, c.pickup_lng] : [c.destination_lat, c.destination_lng];
          Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`); }} />
      </>}
      <Btn title={busy ? 'Aguarde…' : label} disabled={busy} onPress={advance} />
      {goingToPickup && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
    </>
  );
}
