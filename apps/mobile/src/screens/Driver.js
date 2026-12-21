import React, { useEffect, useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import { rpc, supabase, uploadDocument } from '../lib/supabase';
import RideMap, { useMyPosition } from '../RideMap';
import { giveConsent, hasConsent, startTracking, stopTracking } from '../lib/tracking';
import { ACTIVE, Btn, Choice, Input, money, s, STATUS, useAction, usePolling } from '../ui';

export default function Driver({ userId }) {
  const [state, setState] = useState(null);
  const load = async () => {
    const [d, r] = await Promise.all([
      supabase.from('drivers').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('rides').select('*').eq('driver_id', userId).order('created_at', { ascending: false }).limit(20)]);
    if (d.error || r.error) throw d.error || r.error;
    setState({ driver: d.data, rides: r.data });
  };
  usePolling(load, 6000);
  const active = state?.rides.find((r) => ACTIVE.includes(r.status));
  const shouldTrack = !!state && (!!active || !!state.driver?.is_online);
  const [gpsError, setGpsError] = useState('');
  const resume = async () => { try { if (await hasConsent()) await startTracking(); setGpsError(''); } catch (e) { setGpsError(e.message); } };
  // religa o GPS se o app foi fechado enquanto o motorista estava online
  useEffect(() => { if (state) shouldTrack ? resume() : stopTracking().catch(() => {}); }, [!!state, shouldTrack]);
  const warning = !!gpsError && <Btn title={`GPS parado: ${gpsError} Toque para tentar de novo`} onPress={resume} />;
  if (!state) return <Text style={s.muted}>Carregando…</Text>;
  const { driver } = state;
  if (!driver || driver.application_status === 'rejected')
    return <Application userId={userId} reason={driver?.rejection_reason} reload={load} />;
  if (active) return <>{warning}<Trip ride={active} reload={load} /></>;
  if (!driver.approved) return (
    <><Text style={s.heading}>Cadastro em análise</Text>
      <Text style={s.muted}>Recebemos seus documentos. Você poderá aceitar corridas depois da aprovação.</Text></>);
  return <>{warning}<Available driver={driver} reload={load} /></>;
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
      <Text style={s.heading}>Cadastro de motorista</Text>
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

function Available({ driver, reload }) {
  const [list, setList] = useState([]);
  const [busy, run] = useAction();
  usePolling(async () => {
    if (!driver.is_online) return setList([]);
    const p = await Location.getLastKnownPositionAsync().catch(() => null);
    setList(await rpc('available_rides', { p_lat: p?.coords.latitude ?? null, p_lng: p?.coords.longitude ?? null }));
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
    try { await rpc('accept_ride', { p_ride: id }); } catch (e) { setList((l) => l.filter((r) => r.id !== id)); throw e; }
    await reload();
  });
  return (
    <>
      <Text style={s.heading}>{driver.is_online ? 'Você está online' : 'Você está offline'}</Text>
      <Btn title={driver.is_online ? 'Ficar offline' : 'Ficar online'} secondary={driver.is_online} disabled={busy} onPress={toggle} />
      {driver.is_online && <Text style={s.heading}>Solicitações próximas</Text>}
      {driver.is_online && !list.length && <Text style={s.muted}>Nenhuma corrida no momento.</Text>}
      {list.map((r) => (
        <View style={s.card} key={r.id}>
          <Text style={s.bold}>{r.origin_text} → {r.destination_text}</Text>
          <Text style={s.muted}>{money(r.estimated_fare)} · {r.payment_method === 'pix' ? 'Pix' : 'Dinheiro'} · viagem de {r.distance_km} km
            {r.km_to_pickup != null ? ` · a ${r.km_to_pickup} km de você` : ''}</Text>
          <Btn title="Aceitar corrida" disabled={busy} onPress={() => accept(r.id)} />
        </View>
      ))}
    </>
  );
}

const NEXT = { accepted: ['arrived', 'Cheguei ao local'], arrived: ['in_progress', 'Iniciar viagem'], in_progress: ['completed', 'Finalizar corrida'] };
function Trip({ ride, reload }) {
  const [c, setC] = useState(null);
  const [busy, run] = useAction();
  usePolling(async () => setC((await rpc('ride_contact', { p_ride: ride.id }))[0] || null), 5000);
  const here = useMyPosition();
  const [to, label] = NEXT[ride.status];
  const goingToPickup = ride.status !== 'in_progress';
  const cancel = () => Alert.alert('Cancelar corrida?', 'O passageiro será avisado e precisará pedir outra.', [
    { text: 'Voltar' },
    { text: 'Cancelar corrida', style: 'destructive', onPress: () => run(async () => {
      await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Cancelada pelo motorista' }); await reload(); }) },
  ]);
  return (
    <View style={s.card}>
      <Text style={s.price}>{STATUS[ride.status]}</Text>
      <Text style={s.bold}>{ride.origin_text} → {ride.destination_text}</Text>
      <Text style={s.muted}>{money(ride.estimated_fare)} · {ride.payment_method === 'cash' ? 'Receber em dinheiro' : c?.pix_paid ? 'Pix pago ✓' : ride.status === 'accepted' ? 'Pix na sua chegada' : 'Aguardando o Pix do passageiro'}</Text>
      <RideMap height={320} pickup={[ride.pickup_lat, ride.pickup_lng]} dest={[ride.destination_lat, ride.destination_lng]}
        driver={here} vehicle={ride.category} focus={goingToPickup ? 'a' : 'b'} />
      <Text style={s.muted}>Verde: passageiro · Vermelho: destino</Text>
      {c && <>
        <Text style={s.bold}>{c.name}</Text>
        {!!c.phone && <Btn title="Ligar para o passageiro" secondary onPress={() => Linking.openURL('tel:' + c.phone)} />}
        <Btn title={goingToPickup ? 'Navegar até o passageiro' : 'Navegar até o destino'} secondary onPress={() => {
          const [lat, lng] = goingToPickup ? [c.pickup_lat, c.pickup_lng] : [c.destination_lat, c.destination_lng];
          Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`); }} />
      </>}
      <Btn title={busy ? 'Aguarde…' : label} disabled={busy} onPress={() => run(async () => { await rpc('advance_ride', { p_ride: ride.id, p_to: to }); await reload(); })} />
      {goingToPickup && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
    </View>
  );
}
