import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createPix, rpc, supabase } from '../lib/supabase';
import { describe, kmBetween, minutesFor } from '../lib/places';
import { notify, setupNotifications } from '../lib/notify';
import PixBox from '../PixBox';
import DirectPix from '../DirectPix';
import MapScreen from '../MapScreen';
import SearchScreen, { short } from '../SearchScreen';
import { useMyPosition } from '../RideMap';
import { ACTIVE, Btn, C, Choice, Icon, keep, money, Page, PlaceRow, s, STATUS, useAction, usePolling, when } from '../ui';
import { Activity, Menu, Tabs } from './Shared';

const TABS = [['home', 'home-variant', 'Início'], ['rides', 'history', 'Atividade'], ['fav', 'star', 'Favoritos'], ['menu', 'menu', 'Menu']];
const pair = (p) => p && [p.lat, p.lng];

export default function Passenger({ userId, profile, onProfile, onSignOut }) {
  const [tab, setTab] = useState('home'), [rides, setRides] = useState(null), [favorites, setFavorites] = useState([]);
  const [target, setTarget] = useState(null), [map, setMap] = useState({}), [center, setCenter] = useState(null);
  const me = useMyPosition(true), seen = useRef(null);
  const load = async () => {
    const { data, error } = await supabase.from('rides').select('*').eq('passenger_id', userId).order('created_at', { ascending: false }).limit(30);
    if (error) throw error;
    // avisa cada mudança da corrida, com som
    const last = data[0], before = seen.current;
    if (last && before?.id === last.id && before.status !== last.status) {
      if (last.status === 'accepted') notify('Motorista a caminho!', 'Acompanhe no mapa.');
      if (last.status === 'arrived') notify('Seu motorista chegou', last.payment_method === 'pix' ? 'Abra o app para ver o Pix e pagar.' : 'Ele está no local de embarque.');
      if (last.status === 'completed') Alert.alert('Corrida concluída', `Valor: ${money(last.final_fare)}. Obrigado por usar o FORNOS GO!`);
      if (last.status === 'cancelled' && last.cancelled_by !== userId) { notify('Corrida cancelada', last.cancel_reason || ''); Alert.alert('Corrida cancelada', last.cancel_reason || 'Peça outra quando quiser.'); }
    }
    seen.current = last && { id: last.id, status: last.status };
    setRides(keep(data));
  };
  usePolling(load, 4000);
  const loadFav = async () => { const { data } = await supabase.from('saved_places').select('*').order('created_at'); if (data) setFavorites(data.map((f) => ({ ...f, text: f.place }))); };
  useEffect(() => { loadFav(); setupNotifications().catch(() => {}); }, []);

  const recents = useMemo(() => {
    const out = new Map();
    for (const r of rides || []) if (r.destination_lat != null && !out.has(r.destination_text)) out.set(r.destination_text, { lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text });
    return [...out.values()].slice(0, 6);
  }, [rides]);
  const active = rides?.find((r) => ACTIVE.includes(r.status));
  const goTo = (p) => { if (active) return Alert.alert('Você já tem uma corrida em andamento'); setTarget({ ...p, at: Date.now() }); setTab('home'); };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <MapScreen toPickup="até você" map={{ ...map, me }} onCenter={setCenter}>
          {!rides ? <ActivityIndicator color={C.white} style={{ margin: 30 }} />
            : active ? <ActiveRide key={active.id} ride={active} reload={load} setMap={setMap} />
            : <NewRide {...{ me, recents, favorites, target, center, setMap }} lastDone={rides.find((r) => r.status === 'completed')?.id} reload={load} />}
        </MapScreen>
        {tab !== 'home' && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {tab === 'rides' && <Activity rides={rides} onRepeat={goTo} />}
          {tab === 'fav' && <Favorites {...{ favorites, recents }} reload={loadFav} onGo={goTo} />}
          {tab === 'menu' && <Menu {...{ profile, onProfile, onSignOut }} />}
        </View>}
      </View>
      <Tabs items={TABS} tab={tab} onTab={setTab} />
    </View>
  );
}

function NewRide({ me, recents, favorites, target, center, setMap, reload, lastDone }) {
  const [from, setFrom] = useState(null), [to, setTo] = useState(null);
  const [search, setSearch] = useState(null), [picking, setPicking] = useState(null), [pinText, setPinText] = useState('');
  const [category, setCategory] = useState('moto'), [payment, setPayment] = useState('pix');
  const [prices, setPrices] = useState(null), [quote, setQuote] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [nearby, setNearby] = useState([]), [busy, run] = useAction();
  const [toRate, setToRate] = useState(null);
  useEffect(() => { if (lastDone) rpc('ride_to_rate').then((r) => setToRate(r[0] || null), () => {}); }, [lastDone]);
  const here = me && { lat: me[0], lng: me[1] };

  useEffect(() => { supabase.from('platform_settings').select('moto_base,car_base,pix_direct').single().then(({ data }) => setPrices(data)); }, []);
  useEffect(() => { if (target) setTo(target); }, [target]);
  // partida automática: onde a pessoa está
  useEffect(() => {
    if (!here || from) return;
    let alive = true;
    describe(here).then((text) => alive && setFrom((f) => f || { ...here, text }));
    return () => { alive = false; };
  }, [!!here, !!from]);
  usePolling(async () => { const p = from || here; if (p) setNearby(keep(await rpc('nearby_drivers', { p_lat: p.lat, p_lng: p.lng }))); }, 10000);

  useEffect(() => {
    setMap(picking ? { picking: true, center: pair(picking === 'from' ? from || here : to || from || here) }
      : { pickup: pair(from), dest: pair(to), nearby: to ? [] : nearby });
  }, [picking, from, to, nearby]);
  useEffect(() => {
    if (!picking || !center) return;
    setPinText('Procurando endereço…');
    let alive = true;
    const t = setTimeout(() => describe(center).then((x) => alive && setPinText(x)), 350);
    return () => { alive = false; clearTimeout(t); };
  }, [center, picking]);
  useEffect(() => { // botão voltar do Android
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (picking) { setPicking(null); return true; }
      if (to) { setTo(null); return true; }
      return false;
    });
    return () => h.remove();
  }, [picking, to]);

  useEffect(() => {
    setQuote(null); setError('');
    if (!from || !to) return;
    let alive = true;
    const ask = (c) => rpc('quote_ride', { p_category: c, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng }).then((r) => r[0]);
    Promise.all([ask('moto'), ask('car')]).then(([moto, car]) => alive && setQuote({ moto, car }), (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, retry]);

  const choose = (field, p) => { (field === 'from' ? setFrom : setTo)(p); setSearch(null); setPicking(null); };
  const request = () => run(async () => {
    const q = quote[category];
    try {
      await rpc('request_ride', { p_origin_text: from.text, p_destination_text: to.text, p_category: category, p_payment_method: payment,
        p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng, p_expected_fare: q.fare });
    } catch (e) { setRetry((n) => n + 1); throw e; }
    await reload();
  });

  if (picking) return (
    <>
      <Text style={[s.heading, { marginTop: 0 }]}>{picking === 'from' ? 'Onde buscar você?' : 'Para onde vamos?'}</Text>
      <Text style={s.muted}>Arraste o mapa e deixe o pino no lugar certo.</Text>
      <Text numberOfLines={1} style={s.bold}>{pinText}</Text>
      <Btn title="Confirmar este lugar" disabled={!center} onPress={() => choose(picking, { ...center, text: pinText.startsWith('Procurando') ? 'Ponto no mapa' : pinText })} />
      <Btn title="Voltar" secondary onPress={() => setPicking(null)} />
    </>
  );

  const box = { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderRadius: 16, paddingHorizontal: 14, paddingVertical: to ? 9 : 14, marginBottom: 8 };
  const wait = (c) => { // o servidor manda o mais perto primeiro
    const n = nearby.find((x) => x.category === c), p = from || here;
    return n && p ? `chega em ~${minutesFor(kmBetween(p, n))} min` : c === 'moto' ? 'nenhuma por perto agora' : 'nenhum por perto agora'; };
  return (
    <>
      <Modal visible={!!search} animationType="slide" onRequestClose={() => setSearch(null)} statusBarTranslucent>
        {!!search && <SearchScreen field={search} near={from || here} {...{ recents, favorites }} onPick={(p) => choose(search, p)}
          onMap={() => { setPicking(search); setSearch(null); }} onClose={() => setSearch(null)} />}
      </Modal>
      {!!toRate && !to && <Rate ride={toRate} onDone={() => setToRate(null)} />}
      <TouchableOpacity accessibilityRole="button" style={box} onPress={() => setSearch('from')}>
        <Icon name="circle-slice-8" color={C.green} />
        <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>Partida</Text>
          <Text numberOfLines={1} style={{ color: C.white, fontWeight: '700' }}>{from ? short(from)[0] : me ? 'Localizando…' : 'Escolha onde buscar você'}</Text>
          {!to && !!from && !!short(from)[1] && <Text numberOfLines={1} style={{ color: C.muted, fontSize: 12 }}>{short(from)[1]}</Text>}</View>
        <Icon name="pencil" size={18} color={C.muted} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" style={[box, !to && { borderWidth: 1.5, borderColor: C.red }]} onPress={() => setSearch('to')}>
        <Icon name="flag-checkered" color={C.red} />
        <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: C.white, fontWeight: '800', fontSize: to ? 15 : 19 }}>{to ? short(to)[0] : 'Para onde?'}</Text>
          {!!to && !!short(to)[1] && <Text numberOfLines={1} style={{ color: C.muted, fontSize: 12 }}>{short(to)[1]}</Text>}</View>
        {to ? <TouchableOpacity accessibilityLabel="Limpar destino" onPress={() => setTo(null)}><Icon name="close" color={C.muted} /></TouchableOpacity> : <Icon name="magnify" color={C.muted} />}
      </TouchableOpacity>
      {!to && (favorites.length + recents.length > 0) && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginBottom: 8 }}>
        {[...favorites.map((p) => [p, 'star']), ...recents.filter((r) => !favorites.some((f) => f.text === r.text)).map((p) => [p, 'history'])].slice(0, 8).map(([p, icon]) => (
          <TouchableOpacity key={icon + p.text} accessibilityRole="button" onPress={() => setTo(p)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: C.panel, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, marginRight: 8 }}>
            <Icon name={icon} size={18} color={C.muted} /><Text numberOfLines={1} style={{ color: C.white, maxWidth: 170 }}>{short(p)[0]}</Text>
          </TouchableOpacity>))}
      </ScrollView>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[['moto', 'motorbike', 'Moto'], ['car', 'car', 'Carro']].map(([v, icon, label]) => (
          <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: category === v }} onPress={() => setCategory(v)}
            style={{ flex: 1, alignItems: 'center', backgroundColor: C.panel, borderRadius: 18, padding: to ? 6 : 12, borderWidth: 2, borderColor: category === v ? C.red : C.panel }}>
            <View style={{ flexDirection: to ? 'row' : 'column', alignItems: 'center', gap: to ? 8 : 0 }}><Icon name={icon} size={to ? 26 : 42} color={category === v ? C.red : '#b9b9b9'} />
              <Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{label}</Text></View>
            <Text style={{ color: quote ? C.white : C.muted, fontWeight: quote ? '800' : '400', fontSize: quote ? 18 : 13 }}>
              {quote ? money(quote[v].fare) : prices ? `a partir de ${money(prices[v + '_base'])}` : ' '}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{v === 'moto' ? '1 pessoa, mochila' : 'até 4 pessoas, malas'}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{wait(v)}</Text>
          </TouchableOpacity>))}
      </View>
      {!!to && <>
        {quote && <Text style={[s.muted, { textAlign: 'center', marginTop: 6, marginBottom: 0 }]}>{Number(quote[category].distance_km).toFixed(1).replace('.', ',')} km</Text>}
        <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginBottom: 2 }}>{payment === 'cash' ? 'Pague ao motorista quando ele chegar.' : prices?.pix_direct === false ? 'O código Pix aparece aqui quando ele chegar.' : 'Pix direto para o motorista: a chave aparece aqui quando ele chegar.'} Cancelar antes é grátis.</Text>
        {error ? <><Text style={s.bold}>{error}</Text><Btn title="Calcular de novo" secondary onPress={() => setRetry((n) => n + 1)} /></>
          : <Btn title={busy ? 'Pedindo…' : quote ? `Pedir ${category === 'moto' ? 'moto' : 'carro'} · ${money(quote[category].fare)}` : from ? 'Calculando…' : 'Escolha a partida'} disabled={busy || !quote} onPress={request} />}
      </>}
    </>
  );
}

function Rate({ ride, onDone }) {
  const [busy, run] = useAction();
  return (
    <View style={[s.card, { marginTop: 0, marginBottom: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={[s.bold, { flex: 1 }]}>Como foi a corrida com {(ride.name || 'o motorista').split(' ')[0]}?</Text>
        <TouchableOpacity accessibilityLabel="Não avaliar agora" onPress={onDone} style={{ padding: 4 }}><Icon name="close" color={C.muted} /></TouchableOpacity></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>{[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} accessibilityRole="button" accessibilityLabel={`${n} estrelas`} disabled={busy} style={{ padding: 6 }}
          onPress={() => run(async () => { await rpc('rate_ride', { p_ride: ride.id, p_stars: n }); onDone(); })}><Icon name="star-outline" size={34} color="#ffc928" /></TouchableOpacity>))}</View>
    </View>
  );
}

function Favorites({ favorites, recents, reload, onGo }) {
  const { top } = useSafeAreaInsets(), [busy, run] = useAction();
  const add = (p) => run(async () => { const { error } = await supabase.from('saved_places').insert({ place: p.text, lat: p.lat, lng: p.lng }); if (error) throw new Error('Não foi possível salvar'); await reload(); });
  const del = (p) => run(async () => { const { error } = await supabase.from('saved_places').delete().eq('id', p.id); if (error) throw new Error('Não foi possível remover'); await reload(); });
  const others = recents.filter((r) => !favorites.some((f) => f.text === r.text));
  const act = (icon, label, fn) => <TouchableOpacity accessibilityLabel={label} disabled={busy} onPress={fn} style={{ padding: 8 }}><Icon name={icon} color={C.muted} size={26} /></TouchableOpacity>;
  return (
    <Page title="Favoritos" top={top}>
      {!favorites.length && <Text style={s.muted}>Toque no + para guardar um lugar aonde você vai sempre.</Text>}
      {favorites.map((p) => <PlaceRow key={p.id} icon="star" color={C.red} title={short(p)[0]} detail={short(p)[1]} onPress={() => onGo(p)} right={act('trash-can-outline', 'Remover', () => del(p))} />)}
      {!!others.length && <Text style={s.heading}>Lugares recentes</Text>}
      {others.map((p) => <PlaceRow key={p.text} icon="history" title={short(p)[0]} detail={short(p)[1]} onPress={() => onGo(p)} right={act('plus-circle-outline', 'Salvar', () => add(p))} />)}
      {!favorites.length && !others.length && <Text style={s.muted}>Seus lugares aparecem aqui depois da primeira corrida.</Text>}
    </Page>
  );
}

function ActiveRide({ ride, reload, setMap }) {
  const [contact, setContact] = useState(null), [pix, setPix] = useState(null), [payment, setPayment] = useState(null), [direct, setDirect] = useState(null);
  const [live, setLive] = useState(null), [nearby, setNearby] = useState(null);
  const [busy, run] = useAction();
  usePolling(async () => {
    if (ride.status === 'requested') return setNearby(keep(await rpc('nearby_drivers', { p_lat: ride.pickup_lat, p_lng: ride.pickup_lng })));
    setContact(keep((await rpc('ride_contact', { p_ride: ride.id }))[0] || null));
    if (ride.payment_method === 'pix') {
      const [mode] = await rpc('my_pix'); const [key] = mode?.direct ? await rpc('ride_pix_key', { p_ride: ride.id }) : [];
      setDirect(keep(mode?.direct ? key || {} : null));
      const { data } = await supabase.from('payment_records').select('id,status').eq('ride_id', ride.id)
        .in('status', ['creating', 'pending', 'approved']).maybeSingle();
      setPayment(data);
    }
    const { data: position } = await supabase.from('ride_live_location').select('*').eq('ride_id', ride.id).maybeSingle();
    setLive(keep(position));
  }, 5000);
  const target = ride.status === 'in_progress' ? [ride.destination_lat, ride.destination_lng] : [ride.pickup_lat, ride.pickup_lng];
  const away = live ? kmBetween(live, { lat: target[0], lng: target[1] }) : null;
  const age = live ? Math.round((Date.now() - new Date(live.recorded_at)) / 60000) : 0;
  const cancel = () => Alert.alert('Cancelar corrida?', 'Se você já pagou, peça a devolução ao motorista antes de cancelar.', [
    { text: 'Voltar' },
    { text: 'Cancelar corrida', style: 'destructive', onPress: () => run(async () => {
      await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Cancelada pelo passageiro' }); await reload(); }) },
  ]);
  useEffect(() => {
    setMap({ pickup: [ride.pickup_lat, ride.pickup_lng], dest: [ride.destination_lat, ride.destination_lng],
      driver: live && [live.lat, live.lng], vehicle: ride.category, focus: ride.status === 'in_progress' ? 'b' : 'a' });
  }, [live?.lat, live?.lng, ride.status]);
  const dist = away == null ? '' : away < 1 ? `${Math.max(10, Math.round(away * 100) * 10)} m` : `${away.toFixed(1).replace('.', ',')} km`;
  const veh = ride.category === 'moto' ? ['moto', 'motos', 'nenhuma moto'] : ['carro', 'carros', 'nenhum carro'], near = nearby?.filter((n) => n.category === ride.category);
  const limit = when(new Date(new Date(ride.created_at).getTime() + 20 * 60000)).slice(-5);
  const score = contact && (contact.rating ? `★ ${Number(contact.rating).toFixed(1).replace('.', ',')}` : 'novo') + (contact.trips ? ` · ${contact.trips} ${contact.trips === 1 ? 'corrida' : 'corridas'}` : '');
  const paid = payment?.status === 'approved';
  // o QR só vale enquanto for o da cobrança aberta
  const showPix = pix && !paid && (!payment || payment.id === pix.id) && new Date(pix.expires_at) > new Date();

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={[s.price, { marginVertical: 2 }]}>{STATUS[ride.status]}</Text>
          {ride.status === 'accepted' && !!dist && <Text style={{ color: C.green, fontWeight: '700' }}>Chega em cerca de {minutesFor(away)} min · a {dist}</Text>}
          {ride.status === 'in_progress' && !!dist && <Text style={{ color: C.green, fontWeight: '700' }}>Faltam cerca de {minutesFor(away)} min · {dist}</Text>}
        </View>
        {ride.status === 'requested' ? <ActivityIndicator size="large" color={C.red} /> : <Icon name={ride.category === 'moto' ? 'motorbike' : 'car'} size={40} color={C.red} />}
      </View>
      {ride.status === 'requested' && !!near && <Text style={s.muted}>{near.length ? `Chamando ${near.length} ${near.length === 1 ? veh[0] : veh[1]} perto de você. Chega em ~${minutesFor(kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, near[0]))} min.`
        : `No momento, ${veh[2]} por perto. O pedido continua aberto e avisa quem ficar online.`} Se ninguém aceitar até {limit}, ele é cancelado sozinho e você não paga nada.</Text>}
      {ride.status !== 'requested' && !live && <Text style={s.muted}>Aguardando a localização do motorista…</Text>}
      {age >= 2 && <Text style={s.muted}>Última posição do motorista há {age} min.</Text>}
      <View style={[s.card, { marginTop: 10 }]}>
        <Text style={s.bold}>{ride.origin_text.split(',')[0]} → {ride.destination_text.split(',')[0]}</Text>
        <Text style={[s.muted, { marginBottom: 0 }]}>{money(ride.estimated_fare)} · {ride.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}</Text>
      </View>
      {contact && <>
        <PlaceRow icon="account" title={contact.name || 'Motorista'} detail={score} />
        <View style={[s.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}><Text style={{ color: C.white, flex: 1 }}>{contact.vehicle_model}</Text>
          <Text style={{ color: '#111', backgroundColor: C.white, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '900', fontSize: 18, letterSpacing: 1.5 }}>{contact.plate}</Text></View>
        {!!contact.phone && <Btn title="Ligar para o motorista" secondary onPress={() => Linking.openURL('tel:' + contact.phone)} />}
      </>}
      {['requested', 'accepted'].includes(ride.status) && <Text style={s.muted}>Você só paga quando o motorista chegar. Cancelar antes é grátis.</Text>}
      {ride.payment_method === 'cash' && ride.status === 'arrived' && <Text style={s.bold}>Pague {money(ride.estimated_fare)} em dinheiro ao motorista.</Text>}
      {direct && ride.status === 'arrived' && !!direct.pix_key && <DirectPix pix={direct} amount={ride.estimated_fare} />}
      {direct && ride.status === 'in_progress' && <Text style={s.bold}>Pagamento confirmado pelo motorista ✓</Text>}
      {ride.payment_method === 'pix' && !direct && ['arrived', 'in_progress'].includes(ride.status) && (paid
        ? <Text style={s.bold}>Pix confirmado ✓</Text>
        : showPix ? <>
            <PixBox pix={pix} />
          </>
        : <Btn title={busy ? 'Gerando…' : 'Pagar com Pix'} disabled={busy} onPress={() => run(async () => setPix(await createPix({ ride_id: ride.id })))} />)}
      {ride.status !== 'in_progress' && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
    </>
  );
}
