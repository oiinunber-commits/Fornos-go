import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { createPix, rpc, supabase } from '../lib/supabase';
import { currentPosition, describe, kmBetween } from '../lib/places';
import PlaceInput from '../PlaceInput';
import RideMap, { useMyPosition } from '../RideMap';
import { ACTIVE, Btn, C, Choice, money, s, STATUS, useAction, usePolling } from '../ui';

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
  const [me, setMe] = useState(null), [from, setFrom] = useState(null), [to, setTo] = useState(null);
  const [field, setField] = useState('to'); // qual campo recebe o toque no mapa
  const [category, setCategory] = useState('moto'), [payment, setPayment] = useState('pix');
  const [quote, setQuote] = useState(null), [quoteError, setQuoteError] = useState(''), [retry, setRetry] = useState(0);
  const [busy, run] = useAction();
  const last = useRef(0);

  const locate = async () => {
    const p = await currentPosition(); setMe(p);
    setFrom({ ...p, text: await describe(p) }); setField('to');
  };
  useEffect(() => { locate().catch(() => {}); }, []); // sem permissão, a pessoa ainda pode digitar ou tocar no mapa

  const pick = async (p) => {
    const set = field === 'from' ? setFrom : setTo, id = ++last.current;
    set({ ...p, text: 'Ponto no mapa' });
    const text = await describe(p);
    if (last.current === id) set({ ...p, text });
  };

  useEffect(() => {
    setQuote(null); setQuoteError('');
    if (!from || !to) return;
    let alive = true;
    rpc('quote_ride', { p_category: category, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng })
      .then(([q]) => alive && setQuote(q), (e) => alive && setQuoteError(e.message));
    return () => { alive = false; };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, category, retry]);

  const request = () => run(async () => {
    try {
      await rpc('request_ride', {
        p_origin_text: from.text, p_destination_text: to.text, p_category: category, p_payment_method: payment,
        p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng, p_expected_fare: quote.fare });
    } catch (e) { setRetry((n) => n + 1); throw e; }
    await reload();
  });
  const pair = (p) => p && [p.lat, p.lng];

  return (
    <>
      <Text style={s.heading}>Para onde vamos?</Text>
      <PlaceInput label="Onde buscar você" color={C.green} place={from} near={me} active={field === 'from'}
        onFocus={() => setField('from')} onPick={(p) => { last.current++; setFrom(p); setField('to'); }} onClear={() => { last.current++; setFrom(null); }} />
      <PlaceInput label="Digite o destino" color={C.red} place={to} near={from || me} active={field === 'to'}
        onFocus={() => setField('to')} onPick={(p) => { last.current++; setTo(p); }} onClear={() => { last.current++; setTo(null); }} />
      <RideMap height={300} pickup={pair(from)} dest={pair(to)} me={pair(me)} onPick={pick} />
      <Text style={s.muted}>Toque no mapa para marcar {field === 'from' ? 'onde buscar você' : 'o destino'}.</Text>
      <Btn title={busy ? 'Aguarde…' : 'Usar minha localização'} secondary disabled={busy} onPress={() => run(locate)} />
      <Choice value={category} onChange={setCategory} options={[['moto', 'Moto'], ['car', 'Carro']]} />
      <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
      <Text style={s.muted}>Você só paga quando o motorista chegar.</Text>
      {quote && <Text style={s.price}>{money(quote.fare)} · {Number(quote.distance_km).toFixed(1).replace('.', ',')} km</Text>}
      {!!quoteError && <><Text style={s.bold}>{quoteError}</Text><Btn title="Calcular de novo" secondary onPress={() => setRetry((n) => n + 1)} /></>}
      <Btn title={busy ? 'Aguarde…' : quote ? 'Pedir corrida' : from && to ? 'Calculando…' : 'Escolha o destino'} disabled={busy || !quote} onPress={request} />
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
  const me = useMyPosition();
  const target = ride.status === 'in_progress' ? [ride.destination_lat, ride.destination_lng] : [ride.pickup_lat, ride.pickup_lng];
  const away = live ? kmBetween(live, { lat: target[0], lng: target[1] }) : null;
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
      <RideMap height={360} pickup={[ride.pickup_lat, ride.pickup_lng]} dest={[ride.destination_lat, ride.destination_lng]}
        driver={live && [live.lat, live.lng]} me={me} vehicle={ride.category} focus={ride.status === 'in_progress' ? 'b' : 'a'} />
      {away != null && ride.status !== 'arrived' && <Text style={s.bold}>{ride.status === 'in_progress' ? 'Faltam' : 'Motorista a'} {away < 1 ? `${Math.max(10, Math.round(away * 100) * 10)} m` : `${away.toFixed(1).replace('.', ',')} km`}{ride.status === 'in_progress' ? ' até o destino' : ' de você'} (em linha reta)</Text>}
      <Text style={s.muted}>Azul: você · Verde: embarque · Vermelho: destino</Text>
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
