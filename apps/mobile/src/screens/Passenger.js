import React, { useState } from 'react';
import { Alert, Image, Linking, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { createPix, rpc, supabase } from '../lib/supabase';
import RideMap from '../RideMap';
import { ACTIVE, Btn, Choice, Input, money, s, STATUS, useAction, usePolling } from '../ui';

const CITY = 'Paragominas, PA, Brasil';

async function permission() {
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.status !== 'granted') throw new Error('Autorize a localização para pedir corridas.');
}
async function findPlace(text) {
  if (text.trim().length < 3) throw new Error('Informe origem e destino');
  const [hit] = await Location.geocodeAsync(`${text.trim()}, ${CITY}`);
  if (!hit) throw new Error(`Endereço não encontrado: ${text}. Tente rua, número e bairro.`);
  return { lat: hit.latitude, lng: hit.longitude };
}
async function describe({ lat, lng }) {
  const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  return [a?.street || a?.name, a?.streetNumber, a?.district, a?.city || a?.subregion].filter(Boolean).join(', ');
}

export default function Passenger({ userId }) {
  const [rides, setRides] = useState(null);
  const load = async () => {
    const { data, error } = await supabase.from('rides').select('*').eq('passenger_id', userId)
      .order('created_at', { ascending: false }).limit(20);
    if (error) throw error;
    setRides(data);
  };
  usePolling(load, 5000);
  if (!rides) return <Text style={s.muted}>Carregando…</Text>;
  const active = rides.find((r) => ACTIVE.includes(r.status));
  return (
    <>
      {active ? <ActiveRide key={active.id} ride={active} reload={load} /> : <NewRide reload={load} />}
      <Text style={s.heading}>Suas corridas</Text>
      {rides.filter((r) => r !== active).map((r) => (
        <View style={s.card} key={r.id}>
          <Text style={s.bold}>{r.origin_text} → {r.destination_text}</Text>
          <Text style={s.muted}>{STATUS[r.status]} · {money(r.final_fare ?? r.estimated_fare)}</Text>
        </View>
      ))}
    </>
  );
}

function NewRide({ reload }) {
  const [origin, setOrigin] = useState(''), [gps, setGps] = useState(null);
  const [destination, setDestination] = useState('');
  const [category, setCategory] = useState('moto'), [payment, setPayment] = useState('pix');
  const [quote, setQuote] = useState(null);
  const [busy, run] = useAction();
  const change = (fn) => (v) => { fn(v); setQuote(null); }; // qualquer mudança invalida o valor

  const locate = () => run(async () => {
    await permission();
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const p = { lat: l.coords.latitude, lng: l.coords.longitude };
    setGps(p); setOrigin((await describe(p)) || 'Minha localização atual'); setQuote(null);
  });
  const calculate = () => run(async () => {
    await permission();
    const from = gps || await findPlace(origin), to = await findPlace(destination);
    const [q] = await rpc('quote_ride', {
      p_category: category, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng });
    setQuote({ ...q, from, to, found: await describe(to) });
  });
  const request = () => run(async () => {
    try {
      await rpc('request_ride', {
        p_origin_text: origin, p_destination_text: destination, p_category: category, p_payment_method: payment,
        p_pickup_lat: quote.from.lat, p_pickup_lng: quote.from.lng, p_dest_lat: quote.to.lat, p_dest_lng: quote.to.lng,
        p_expected_fare: quote.fare });
    } catch (e) { setQuote(null); throw e; }
    await reload();
  });

  return (
    <>
      <Text style={s.heading}>Solicitar corrida</Text>
      <Btn title="Usar minha localização GPS" secondary disabled={busy} onPress={locate} />
      <Input placeholder="Origem" value={origin} onChangeText={(v) => { setOrigin(v); setGps(null); setQuote(null); }} />
      <Input placeholder="Para onde vamos?" value={destination} onChangeText={change(setDestination)} />
      <Choice value={category} onChange={change(setCategory)} options={[['moto', 'Moto'], ['car', 'Carro']]} />
      <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
      <Text style={s.muted}>Você só paga quando o motorista chegar.</Text>
      {quote ? <>
        <Text style={s.price}>{money(quote.fare)} · {Number(quote.distance_km).toFixed(1).replace('.', ',')} km</Text>
        {!!quote.found && <Text style={s.muted}>Destino encontrado: {quote.found}. Confira antes de pedir.</Text>}
        <Btn title={busy ? 'Aguarde…' : 'Confirmar corrida'} disabled={busy} onPress={request} />
      </> : <Btn title={busy ? 'Calculando…' : 'Calcular valor'} disabled={busy} onPress={calculate} />}
    </>
  );
}

function ActiveRide({ ride, reload }) {
  const [contact, setContact] = useState(null), [pix, setPix] = useState(null), [payment, setPayment] = useState(null);
  const [live, setLive] = useState(null);
  const [busy, run] = useAction();
  usePolling(async () => {
    if (ride.status === 'requested') return;
    setContact((await rpc('ride_contact', { p_ride: ride.id }))[0] || null);
    if (ride.payment_method === 'pix') {
      const { data } = await supabase.from('payment_records').select('id,status').eq('ride_id', ride.id)
        .in('status', ['creating', 'pending', 'approved']).maybeSingle();
      setPayment(data);
    }
    const { data: position } = await supabase.from('ride_live_location').select('*').eq('ride_id', ride.id).maybeSingle();
    setLive(position);
  }, 5000);
  const age = live ? Math.round((Date.now() - new Date(live.recorded_at)) / 60000) : 0;
  const cancel = () => Alert.alert('Cancelar corrida?', 'Se você já pagou por Pix, o valor será devolvido.', [
    { text: 'Voltar' },
    { text: 'Cancelar corrida', style: 'destructive', onPress: () => run(async () => {
      await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Cancelada pelo passageiro' }); await reload(); }) },
  ]);
  const paid = payment?.status === 'approved';
  // o QR só vale enquanto for o da cobrança aberta
  const showPix = pix && !paid && (!payment || payment.id === pix.id) && new Date(pix.expires_at) > new Date();

  return (
    <View style={s.card}>
      <Text style={s.price}>{STATUS[ride.status]}</Text>
      <Text style={s.bold}>{ride.origin_text} → {ride.destination_text}</Text>
      <Text style={s.muted}>{money(ride.estimated_fare)} · {ride.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}</Text>
      {ride.status !== 'requested' && <RideMap pickup={[ride.pickup_lat, ride.pickup_lng]}
        dest={[ride.destination_lat, ride.destination_lng]} driver={live && [live.lat, live.lng]} />}
      {ride.status !== 'requested' && !live && <Text style={s.muted}>Aguardando a localização do motorista…</Text>}
      {age >= 2 && <Text style={s.muted}>Última posição do motorista há {age} min.</Text>}
      {contact && <>
        <Text style={s.bold}>{contact.name} · {contact.vehicle_model} · {contact.plate}</Text>
        {!!contact.phone && <Btn title="Ligar para o motorista" secondary onPress={() => Linking.openURL('tel:' + contact.phone)} />}
      </>}
      {['requested', 'accepted'].includes(ride.status) && <Text style={s.muted}>Você só paga quando o motorista chegar.</Text>}
      {ride.payment_method === 'cash' && ride.status === 'arrived' && <Text style={s.bold}>Pague {money(ride.estimated_fare)} em dinheiro ao motorista.</Text>}
      {ride.payment_method === 'pix' && ['arrived', 'in_progress'].includes(ride.status) && (paid
        ? <Text style={s.bold}>Pix confirmado ✓</Text>
        : showPix ? <>
            {!!pix.qr_code_base64 && <Image accessibilityLabel="QR Code Pix" style={{ width: 220, height: 220, alignSelf: 'center', marginVertical: 10, backgroundColor: '#fff' }}
              source={{ uri: 'data:image/png;base64,' + pix.qr_code_base64 }} />}
            <Btn title="Copiar código Pix" onPress={() => run(async () => { await Clipboard.setStringAsync(pix.qr_code); Alert.alert('Código copiado', 'Cole no app do seu banco, em Pix copia e cola.'); })} />
            <Text style={s.note}>A confirmação aparece aqui automaticamente.</Text>
          </>
        : <Btn title={busy ? 'Gerando…' : 'Pagar com Pix'} disabled={busy} onPress={() => run(async () => setPix(await createPix(ride.id)))} />)}
      {ride.status !== 'in_progress' && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
    </View>
  );
}
