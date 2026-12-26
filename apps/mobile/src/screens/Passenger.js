import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, Linking, Modal, ScrollView, Share, Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createPix, photoUrl, rpc, rpcPlus, supabase } from '../lib/supabase';

import { calcularRota } from '../lib/route';
import { describe, kmBetween, minutesFor } from '../lib/places';
import { setupNotifications } from '../lib/notify';
import { almostThere, followRide, metersText, stopFollowing, tellNear, tellNews } from '../lib/acompanha';
import PixBox from '../PixBox';
import DirectPix from '../DirectPix';
import Searching from './Searching';
import MapScreen from '../MapScreen';
import SearchScreen, { short } from '../SearchScreen';
import RideMap, { useMyPosition } from '../RideMap';
import { HOME_CARRO, HOME_ENTREGA, HOME_MOTO } from '../homeCards';
import { ACTIVE, Btn, C, CategoryIcon, Chips, Choice, firstName, FONT, Icon, Input, keep, Logo, money, Page, PlaceRow, rideCode, s, scheduleText, Sheet, STATUS, waitingSchedule, useAction, usePolling } from '../ui';
import { HOME_CITY, prefs } from '../theme';
import Details, { myDetails } from './Details';
import { Activity, Finished, Menu, QuickChat, Rate, Tabs } from './Shared';

const TABS = [['home', 'home-variant', 'Início'], ['rides', 'clipboard-text-outline', 'Atividade'], ['fav', 'star', 'Favoritos'], ['menu', 'menu', 'Menu']];
const SITE = 'https://oiinunber-commits.github.io/AEL-APP/';
const DRAFT = 'pedido-em-aberto';
const NO_PACK = { item: '', name: '', phone: '', payer: 'sender', size: 'small', mode: 'send' };
const pair = (p) => p && [p.lat, p.lng];

export default function Passenger({ userId, profile, onProfile, onSignOut }) {
  const [tab, setTab] = useState('home'), [rides, setRides] = useState(null), [favorites, setFavorites] = useState([]);
  const [target, setTarget] = useState(null), [map, setMap] = useState({ plain: true }), [center, setCenter] = useState(null);
  const riding = !!rides?.some((r) => ['accepted', 'arrived', 'in_progress'].includes(r.status));
  const gps = useMyPosition(true, riding), seen = useRef(null), [done, setDone] = useState(null);
  // cidade escolhida nas Configurações: vale quando o GPS está desligado ou a pessoa está em outra cidade
  const city = prefs.city && !(gps && kmBetween({ lat: gps[0], lng: gps[1] }, prefs.city) <= 40) ? prefs.city : null, me = city ? null : gps;
  const load = async () => {
    const { data, error } = await supabase.from('rides').select('*,ride_deliveries(ride_id,item,receiver_name,receiver_phone,payer,size,code_confirmed,pickup_photo_path,delivery_photo_path)').eq('passenger_id', userId).order('created_at', { ascending: false }).limit(30);
    if (error) throw error;
    // avisa cada mudança da corrida, com som, também com o app fora da tela
    const last = data[0], before = seen.current;
    if (last) { tellNews(last, last.cancelled_by === userId); (data.some((r) => ACTIVE.includes(r.status) && !waitingSchedule(r)) ? followRide : stopFollowing)().catch(() => {}); }
    if (last && before?.id === last.id && before.status !== last.status) {
      if (last.status === 'completed') setDone(last);
      if (last.status === 'cancelled' && last.cancelled_by !== userId) Alert.alert('Corrida cancelada', last.cancel_reason || 'Peça outra quando quiser.');
    }
    seen.current = last && { id: last.id, status: last.status };
    setRides(keep(data));
  };
  // sem internet ao abrir: mostra a última situação conhecida
  useEffect(() => { AsyncStorage.getItem('corridas-' + userId).then((v) => v && setRides((r) => r || JSON.parse(v))).catch(() => {}); }, []);
  useEffect(() => { if (rides) AsyncStorage.setItem('corridas-' + userId, JSON.stringify(rides.slice(0, 8))).catch(() => {}); AsyncStorage.getAllKeys().then((k) => AsyncStorage.multiRemove(k.filter((x) => x.startsWith('contato-') && !rides.some((r) => ACTIVE.includes(r.status) && x === 'contato-' + r.id)))).catch(() => {}); }, [rides]);
  usePolling(load, 8000);
  const [face, setFace] = useState(null);
  useEffect(() => { if (tab === 'home') myDetails(userId).then((x) => x.photo_path && photoUrl(x.photo_path).then(setFace)).catch(() => {}); }, [tab]);
  // uma vez só, com o app parado: convida a pôr foto, endereço e contato de emergência
  const [invite, setInvite] = useState(false), idle = !!rides && !rides.some((r) => ACTIVE.includes(r.status) && !waitingSchedule(r));
  useEffect(() => { if (idle) (async () => {
    const key = 'convite-dados-' + userId; if (await AsyncStorage.getItem(key)) return;
    const x = await myDetails(userId); await AsyncStorage.setItem(key, '1');
    if (!x.photo_path && !x.address && !x.emergency_phone) setInvite(true);
  })().catch(() => {}); }, [idle]);
  const loadFav = async () => { const { data } = await supabase.from('saved_places').select('*').order('created_at'); if (data) setFavorites(data.map((f) => ({ ...f, text: f.place }))); };
  useEffect(() => { loadFav(); setupNotifications().catch(() => {}); }, []);

  // o que o cliente excluiu da lista dele (o registro da corrida continua no servidor)
  const [gone, setGone] = useState({ rides: [], places: {} });
  useEffect(() => { AsyncStorage.getItem('excluidas-' + userId).then((v) => v && setGone(JSON.parse(v))).catch(() => {}); }, []);
  const forget = (next) => { setGone(next); AsyncStorage.setItem('excluidas-' + userId, JSON.stringify(next)).catch(() => {}); };
  const shown = useMemo(() => rides && rides.filter((r) => !gone.rides.includes(r.id)), [rides, gone]);
  const star = async (p) => {
    const old = favorites.find((f) => f.text === p.text);
    const { error } = old ? await supabase.from('saved_places').delete().eq('id', old.id) : await supabase.from('saved_places').insert({ place: p.text, lat: p.lat, lng: p.lng });
    if (error) throw new Error(old ? 'Não foi possível remover' : 'Não foi possível salvar');
    await loadFav();
  };
  const [, runStar] = useAction();
  const recents = useMemo(() => {
    const out = new Map();
    for (const r of shown || []) if (r.destination_lat != null && !(gone.places[r.destination_text] >= r.created_at) && !out.has(r.destination_text)) out.set(r.destination_text, { lat: r.destination_lat, lng: r.destination_lng, text: r.destination_text });
    return [...out.values()].slice(0, 6);
  }, [shown, gone]);
  const active = rides?.find((r) => ACTIVE.includes(r.status) && !waitingSchedule(r));
  const scheduled = (rides || []).filter(waitingSchedule).sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for));
  const goTo = (p) => { if (active) return Alert.alert('Você já tem uma corrida em andamento'); setTarget({ ...p, at: Date.now() }); setTab('home'); };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <MapScreen face={{ uri: face, name: profile.full_name, onPress: () => setTab('menu') }} own={!!rides && !active} toPickup="até você" map={{ ...map, me: active ? gps : me, city: active ? null : city }} onCenter={setCenter}>
          {!rides ? <ActivityIndicator color={C.white} style={{ margin: 30 }} />
            : active ? <ActiveRide key={active.id} ride={active} reload={load} setMap={setMap} />
            : <NewRide key={prefs.city?.name || 'gps'} {...{ userId, me, city, recents, favorites, target, center, setCenter, setMap, scheduled }} face={face} onFace={() => setTab('menu')} onBell={() => setTab('rides')} name={firstName(profile.full_name)} lastDone={done ? null : rides.find((r) => r.status === 'completed')?.id} reload={load} />}
        </MapScreen>
        {tab !== 'home' && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {tab === 'rides' && <Activity rides={shown} favorites={favorites} onRepeat={goTo} onStar={(p) => runStar(() => star(p))} onHide={(r) => forget({ ...gone, rides: [...gone.rides, r.id].slice(-200) })} />}
          {tab === 'fav' && <Favorites {...{ favorites, recents, me: me || pair(city) }} onStar={star} onGo={goTo} onForget={(p) => forget({ ...gone, places: { ...gone.places, [p.text]: new Date().toISOString() } })} />}
          {tab === 'menu' && <Menu {...{ profile, onProfile, onSignOut }} />}
        </View>}
      </View>
      <Tabs items={TABS} tab={tab} onTab={setTab} />
      {invite && idle && <Details first userId={userId} onClose={() => setInvite(false)} />}
      {!!done && <Finished ride={done} onClose={() => { setTab('home'); setDone(null); }} />}
    </View>
  );
}

function NewRide({ userId, name, face, onFace, onBell, me, city, recents, favorites, target, center, setCenter, setMap, scheduled = [], reload, lastDone }) {
  const { top } = useSafeAreaInsets();
  const [from, setFrom] = useState(null), [to, setTo] = useState(null);
  const [search, setSearch] = useState(null), [picking, setPicking] = useState(null), [pinText, setPinText] = useState(''), [quick, setQuick] = useState(''), [mapTouch, setMapTouch] = useState(false);
  const [category, setCategory] = useState('moto'), [pack, setPack] = useState(NO_PACK), [payment, setPayment] = useState('pix');
  const [prices, setPrices] = useState(null), [change, setChange] = useState(0), [other, setOther] = useState(null), [quote, setQuote] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [nearby, setNearby] = useState([]), [busy, run] = useAction();
  const [toRate, setToRate] = useState(null);
  const [offer, setOffer] = useState(null), [sched, setSched] = useState(false), [schedDay, setSchedDay] = useState(1), [schedHour, setSchedHour] = useState(7), [schedMin, setSchedMin] = useState(0);
  const schedDate = () => { const d = new Date(); d.setDate(d.getDate() + schedDay); d.setHours(schedHour, schedMin, 0, 0); return d; };
  useEffect(() => { if (lastDone) rpc('ride_to_rate').then((r) => setToRate(r[0] || null), () => {}); }, [lastDone]);
  const here = me && { lat: me[0], lng: me[1] };

  useEffect(() => { supabase.from('platform_settings').select('*').single().then(({ data }) => data && setPrices((p) => ({ ...data, ...p?.here, here: p?.here }))); }, []);
  // o preço inicial é o da cidade onde a corrida começa
  const spot = from || here || city;
  useEffect(() => { if (spot) rpc('price_at', { p_lat: spot.lat, p_lng: spot.lng }).then((r) => { const c = Array.isArray(r) ? r[0] : r; if (c?.moto_base != null) { const now = { moto_base: c.moto_base, car_base: c.car_base }; setPrices((p) => ({ ...p, ...now, here: now })); } }, () => {}); }, [spot?.lat?.toFixed(2), spot?.lng?.toFixed(2)]);
  // guarda a escolha: se o app fechar ou a internet cair, volta como estava (por 30 minutos)
  const [restored, setRestored] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { AsyncStorage.getItem(DRAFT).then((v) => {
    const d = v && JSON.parse(v); if (!d || Date.now() - d.at > 1800000) return;
    setTo((t) => t || d.to); setFailed(!!d.failed); if (d.from) setFrom(d.from); setCategory(d.category); setPayment(d.payment); if (d.pack) setPack(d.pack);
  }).catch(() => {}).finally(() => setRestored(true)); }, []);
  useEffect(() => { if (restored) (to ? AsyncStorage.setItem(DRAFT, JSON.stringify({ to, from: from?.chosen ? from : null, category, payment, pack, at: Date.now() })) : AsyncStorage.removeItem(DRAFT)).catch(() => {}); }, [restored, to, from, category, payment, pack]);
  useEffect(() => { if (target) setTo(target); }, [target]);
  // partida automática: onde a pessoa está
  useEffect(() => {
    if (!here || from) return;
    let alive = true;
    describe(here).then((text) => alive && setFrom((f) => f || { ...here, text }));
    return () => { alive = false; };
  }, [!!here, !!from]);
  usePolling(async () => { const p = from || here || city; if (p) setNearby(keep(await rpc('nearby_drivers', { p_lat: p.lat, p_lng: p.lng }))); }, 15000);

  useEffect(() => {
    setMap(picking ? { picking: true, center: pair(picking === 'from' ? from || here || city : to || from || here || city) }
      : { plain: !to, chrome: false, pickup: pair(from), dest: pair(to), nearby: to ? [] : nearby });
  }, [picking, from, to, nearby]);
  useEffect(() => {
    if (!picking || !center) return;
    setPinText('Procurando endereço…');
    let alive = true;
    const t = setTimeout(() => describe(center).then((x) => alive && setPinText(x)), 400);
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

  useEffect(() => { setOffer(null); }, [category, pack.size]);
  useEffect(() => {
    setQuote(null); setError('');
    if (!from || !to) return;
    let alive = true;
    const extra = {}; // preço pela rota real das ruas
    const ask = (c) => rpcPlus('quote_ride', { p_category: c, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng }, extra).then((r) => r[0]);
    calcularRota(from, to).then((r) => { extra.p_route_km = r.estimada ? null : r.distanciaKm; return Promise.all([ask('moto'), ask('car')]); }).then(([moto, car]) => alive && setQuote({ moto, car, delivery: moto, km: extra.p_route_km }), (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, retry]);

  // Casa e Trabalho ficam só neste celular; segurar o botão troca o endereço
  const [spots, setSpots] = useState({});
  useEffect(() => { AsyncStorage.getItem('atalhos-' + userId).then((v) => v && setSpots(JSON.parse(v))).catch(() => {}); }, []);
  const choose = (field, p) => {
    if (field === 'casa' || field === 'trab') { const next = { ...spots, [field]: { lat: p.lat, lng: p.lng, text: p.text } }; setSpots(next); setSearch(null); AsyncStorage.setItem('atalhos-' + userId, JSON.stringify(next)).catch(() => {}); return; }
    field === 'from' ? setFrom({ ...p, chosen: true }) : setTo(p); setSearch(null); setPicking(null); };
  // pino no mapa: limpa o ponto antigo para nunca confirmar o lugar errado
  const openPicking = (field) => { setCenter(null); setPinText('Procurando endereço…'); setPicking(field); };
  const parcel = category === 'delivery'; // a entrega vai de moto, com desconto para ganhar da concorrência
  const sizeFee = parcel ? Number(pack.size === 'medium' ? prices?.delivery_medium_fee ?? 2 : pack.size === 'large' ? prices?.delivery_large_fee ?? 4 : 0) : 0;
  // entrega: desconto sobre o preço da moto, com valor mínimo para o motorista
  const deliveryFare = (fare) => Math.max(+(Number(fare) + sizeFee - Number(prices?.delivery_discount ?? 1.9)).toFixed(2), Number(prices?.delivery_min_fare ?? 4.5) + Number(quote?.delivery?.debt ?? 0));
  const normalFare = quote ? (parcel ? deliveryFare(quote[category].fare) : +Number(quote[category].fare).toFixed(2)) : null;
  const finalFare = offer ?? normalFare;
  // negociar com mais e menos: passo de R$ 0,50, dentro da faixa do painel
  const offerMin = normalFare ? Math.ceil(normalFare * (prices?.negotiate_min_percent ?? 70)) / 100 : null;
  const offerMax = normalFare ? Math.floor(normalFare * (prices?.negotiate_max_percent ?? 150)) / 100 : null;
  const stepOffer = (delta) => { const v = +Math.min(offerMax, Math.max(offerMin, finalFare + delta)).toFixed(2); setOffer(v === normalFare ? null : v); };
  const request = (whenDate) => run(async () => {
    const when = whenDate instanceof Date ? whenDate : null; // toque no botão não é data
    const q = quote[category];
    if (parcel && pack.item.trim().length < 2) throw new Error('Diga o que vai ser entregue');
    if (parcel && (pack.name.trim().length < 2 || pack.phone.replace(/\D/g, '').length < 10)) throw new Error('Informe o nome e o telefone com DDD de quem vai receber');
    if (!parcel && other && (other.name.trim().length < 2 || other.phone.replace(/\D/g, '').length < 10)) throw new Error('Informe o nome e o telefone com DDD de quem vai');
    try {
      const place = { p_origin_text: from.text, p_destination_text: to.text, p_payment_method: payment, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng, p_expected_fare: normalFare };
      if (parcel) await rpc('request_delivery', { ...place, p_item: pack.item, p_receiver_name: pack.name, p_receiver_phone: pack.phone, p_payer: pack.payer, p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null, p_size: pack.size, p_offer_fare: offer });
      else if (when) await rpc('schedule_ride', { ...place, p_category: category, p_scheduled_for: when.toISOString(),
        p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null, p_rider_name: other?.name || null, p_rider_phone: other?.phone || null, p_offer_fare: offer });
      else if (offer) await rpc('request_ride', { ...place, p_category: category, p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null, p_rider_name: other?.name || null, p_rider_phone: other?.phone || null, p_offer_fare: offer });
      else await rpcPlus('request_ride', { ...place, p_category: category },
        { p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null, p_rider_name: other?.name || null, p_rider_phone: other?.phone || null });
    } catch (e) { setRetry((n) => n + 1); throw e; }
    await AsyncStorage.removeItem(DRAFT).catch(() => {});
    setFailed(false);
    if (when) { setSched(false); setTo(null); Alert.alert('Corrida agendada', `Sua corrida está marcada para ${scheduleText(when)}. Vamos chamar um motorista perto do horário. Você paga só na hora da corrida.`); }
    await reload();
  });
  const cancelScheduled = (r) => Alert.alert('Cancelar agendamento?', `A corrida de ${scheduleText(r.scheduled_for)} será cancelada. Você não paga nada.`,
    [{ text: 'Voltar' }, { text: 'Cancelar agendamento', style: 'destructive', onPress: () => run(async () => { await rpc('cancel_ride', { p_ride: r.id, p_reason: 'Agendamento cancelado pelo passageiro' }); await reload(); }) }]);

  if (picking) return (
    <View style={{ padding: 16 }}>
      <Text style={[s.heading, { marginTop: 0 }]}>{picking === 'from' ? 'Ajustar a partida no mapa' : 'Ajustar o destino no mapa'}</Text>
      <Text style={s.muted}>Arraste o mapa e deixe o pino verde no lugar certinho. O endereço atualiza sozinho.</Text>
      <Text numberOfLines={2} style={s.bold}>{pinText || 'Procurando endereço…'}</Text>
      <Btn title={picking === 'from' ? 'Confirmar partida aqui' : 'Confirmar destino aqui'} disabled={!center} onPress={() => choose(picking, { ...center, text: pinText.startsWith('Procurando') ? 'Ponto no mapa' : pinText })} />
      <Btn title="Voltar" secondary onPress={() => setPicking(null)} />
    </View>
  );

  const box = { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 24, paddingHorizontal: 14, paddingVertical: to ? 8 : 13, marginBottom: 8 };
  const wait = (c) => { // o servidor manda o mais perto primeiro
    const n = nearby.find((x) => x.category === c), p = from || here || city;
    return n && p ? minutesFor(kmBetween(p, n)) : null; };
  const eta = { moto: wait('moto'), car: wait('car') }; eta.delivery = eta.moto;
  const fast = eta.moto && eta.car && eta.moto !== eta.car ? (eta.moto < eta.car ? 'moto' : 'car') : null;
  const clock = (min) => { const t = new Date(Date.now() + min * 60000); return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  const near = (v) => (eta[v] ? `chega em ~${eta[v]} min` : v !== 'car' ? 'nenhuma perto agora' : 'nenhum perto agora');
  return (
    <>
      <Modal visible={!!search} animationType="slide" onRequestClose={() => { setSearch(null); setQuick(''); }} statusBarTranslucent>
        {!!search && <SearchScreen field={['casa', 'trab'].includes(search) ? 'fav' : search} near={from || here || city} {...{ recents, favorites }} initial={search === 'to' ? quick : ''}
          onPick={(p) => { setQuick(''); choose(search, p); }}
          onMap={['casa', 'trab'].includes(search) ? undefined : () => { openPicking(search); setSearch(null); setQuick(''); }} onClose={() => { setSearch(null); setQuick(''); }} />}
      </Modal>
      <ScrollView scrollEnabled={!mapTouch} style={{ flexGrow: 0, flexShrink: 1, backgroundColor: to ? 'transparent' : '#f7f3e8' }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingTop: to ? 16 : top + 8, paddingBottom: to ? 6 : 16 }}>
      {scheduled.map((r) => <View key={r.id} style={{ backgroundColor: '#e6e9da', borderWidth: 1.5, borderColor: '#556B2F', borderRadius: 24, padding: 16, marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#556B2F', alignItems: 'center', justifyContent: 'center' }}><Icon name="calendar-clock" color="#fff" /></View>
          <View style={{ flex: 1 }}><Text style={{ color: '#33401d', fontWeight: '900', fontSize: 16 }}>Corrida agendada para {scheduleText(r.scheduled_for)}</Text>
            <Text numberOfLines={1} style={{ color: '#556B2F', fontSize: 13, marginTop: 2 }}>{r.origin_text.split(',')[0]} → {r.destination_text.split(',')[0]} · {money(r.estimated_fare)}</Text></View>
        </View>
        <Text style={{ color: '#556B2F', fontSize: 13, marginTop: 8 }}>Vamos chamar um motorista perto do horário. Você paga só na hora da corrida.</Text>
        <Btn title="Cancelar agendamento" secondary disabled={busy} onPress={() => cancelScheduled(r)} />
      </View>)}
      {!!toRate && !to && <Rate by="passenger" ride={toRate} onDone={() => setToRate(null)} />}
      {!to && <>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 }}>
          <Logo size={36} color="#33401d" style={{ alignItems: 'flex-start', paddingHorizontal: 0, marginLeft: -6 }} />
          <View style={{ flex: 1 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Avisos e suas corridas" onPress={onBell} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#fffdf6', alignItems: 'center', justifyContent: 'center', elevation: 2, marginRight: 10 }}>
            <Icon name="bell-outline" size={24} color="#33401d" />
            <View style={{ position: 'absolute', top: 9, right: 11, width: 9, height: 9, borderRadius: 5, backgroundColor: '#556B2F', borderWidth: 1.5, borderColor: '#fffdf6' }} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Abrir o menu" onPress={onFace} style={{ width: 50, height: 50, borderRadius: 25, borderWidth: 2, borderColor: '#556B2F', backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {face ? <Image source={{ uri: face }} style={{ width: 50, height: 50 }} /> : <Text style={{ color: '#33401d', fontFamily: FONT, fontSize: 20, fontWeight: '900' }}>{(name || '?').charAt(0).toUpperCase()}</Text>}
          </TouchableOpacity>
        </View>
        {!toRate && <>
          <Text style={{ color: '#33401d', fontFamily: FONT, fontSize: 19, fontWeight: '600', marginTop: 8 }}>Olá{name ? `, ${name}` : ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, color: '#2f3d1c', fontFamily: FONT, fontSize: 39, lineHeight: 45, fontWeight: '900' }}>Bora pra onde?</Text>
            <View style={{ alignItems: 'flex-end', paddingBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#fffdf6', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 }}>
                <Icon name="map-marker" size={14} color="#33401d" />
                <Text allowFontScaling={false} style={{ color: '#33401d', fontFamily: FONT, fontSize: 11.5, fontWeight: '800' }}>{city?.name || 'Paragominas'}, PA</Text>
              </View>
              <Text allowFontScaling={false} style={{ color: '#6b7258', fontFamily: FONT, fontSize: 10.5, marginTop: 3 }}>seu destino, seu preço</Text>
            </View>
          </View>
        </>}
      </>}
      {!!to ? <View style={{ backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 26, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Editar partida" onPress={() => setSearch('from')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="circle-outline" size={22} color="#556B2F" />
          <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>De</Text>
            <Text numberOfLines={1} style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{from ? short(from)[0] : 'Escolha onde buscar você'}</Text></View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ajustar partida no mapa" onPress={() => openPicking('from')} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}><Icon name="crosshairs-gps" size={19} color="#556B2F" /></TouchableOpacity>
        </TouchableOpacity>
        <View style={{ height: 1, backgroundColor: C.edge, marginVertical: 10, marginLeft: 34 }} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Editar destino" onPress={() => setSearch('to')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="map-marker" size={24} color="#33401d" />
          <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>Para</Text>
            <Text numberOfLines={1} style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{short(to)[0]}</Text>
            {!!short(to)[1] && <Text numberOfLines={1} style={{ color: C.muted, fontSize: 12 }}>{short(to)[1]}</Text>}</View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ajustar destino no mapa" onPress={() => openPicking('to')} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}><Icon name="pencil-outline" size={19} color="#556B2F" /></TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Limpar destino" onPress={() => setTo(null)} style={{ padding: 4 }}><Icon name="close" color={C.muted} /></TouchableOpacity>
          </View>
        </TouchableOpacity>
      </View> : <>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Para onde você quer ir?" onPress={() => setSearch('to')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fffdf6', borderRadius: 26, padding: 7, paddingLeft: 9, marginTop: 12, marginBottom: 7, elevation: 3, shadowColor: '#33401d', shadowOpacity: 0.10, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#33401d', alignItems: 'center', justifyContent: 'center' }}><Icon name="magnify" size={23} color="#f6f5ef" /></View>
        <Text numberOfLines={1} style={{ flex: 1, color: '#5f6656', fontFamily: FONT, fontSize: 17, fontWeight: '600' }}>Para onde você quer ir?</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#33401d', borderRadius: 18, paddingHorizontal: 15, paddingVertical: 12 }}>
          <Icon name="tune-variant" size={17} color="#f6f5ef" />
          <Text style={{ color: '#f6f5ef', fontFamily: FONT, fontSize: 15, fontWeight: '800' }}>Buscar</Text>
        </View>
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, paddingHorizontal: 4 }}>
        <Icon name="circle-slice-8" size={15} color="#556B2F" />
        <Text numberOfLines={1} style={{ flex: 1, color: '#6b7258', fontFamily: FONT, fontSize: 12.5 }}>Partida: <Text style={{ color: '#33401d', fontWeight: '800' }}>{from ? short(from)[0] : me ? 'Localizando…' : 'escolha onde buscar você'}</Text></Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Trocar a partida" onPress={() => setSearch('from')}><Text style={{ color: '#556B2F', fontFamily: FONT, fontSize: 12.5, fontWeight: '800' }}>Trocar</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ajustar partida no mapa" onPress={() => openPicking('from')} style={{ padding: 3 }}><Icon name="map-marker-radius" size={18} color="#556B2F" /></TouchableOpacity>
      </View>
      </>}
      {failed && !!to && <View style={[s.card, { marginTop: 0, borderColor: C.danger }]}><Text style={[s.price, { fontSize: 19, marginVertical: 0 }]}>Nenhum motorista disponível</Text>
        <Text style={[s.muted, { marginBottom: 0 }]}>Ninguém aceitou em 1 minuto. Você não pagou nada. Tente novamente ou troque moto por carro.</Text>
        <Btn title="Tentar novamente" disabled={busy || !quote} onPress={() => request()} /></View>}
      {!to && <>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14, paddingHorizontal: 2 }}>
          {[['Centro', 'city-variant-outline'], ['Rodoviária', 'bus-stop'], ['UPA', 'hospital-box-outline'], ['Mercado', 'cart-outline']].map(([label, icon]) => (
            <TouchableOpacity key={label} accessibilityRole="button" accessibilityLabel={`Buscar destino: ${label}`} onPress={() => { setQuick(label === 'UPA' ? 'UPA 24h' : label); setSearch('to'); }} style={{ alignItems: 'center', width: 72 }}>
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#fffdf6', alignItems: 'center', justifyContent: 'center', elevation: 2 }}>
                <Icon name={icon} size={28} color="#33401d" />
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#33401d', fontFamily: FONT, fontSize: 13, fontWeight: '700', marginTop: 6 }}>{label}</Text>
            </TouchableOpacity>))}
        </View>
        <View onTouchStart={() => setMapTouch(true)} onTouchEnd={() => setMapTouch(false)} onTouchCancel={() => setMapTouch(false)}
          style={{ height: 170, borderRadius: 26, overflow: 'hidden', backgroundColor: '#eef0e2', marginBottom: 14, borderWidth: 1, borderColor: '#e2e4d2' }}>
          <View style={{ flex: 1 }}>
            <RideMap data={{ me, pickup: pair(from), nearby, home: pair(city) || me || [HOME_CITY.lat, HOME_CITY.lng], top: 0, bottom: 0 }} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -17, marginTop: -42, alignItems: 'center' }}>
            <Icon name="map-marker" size={38} color="#556B2F" />
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher o local no mapa" onPress={() => openPicking('from')}
            style={{ position: 'absolute', left: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#33401d', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, elevation: 3 }}>
            <Icon name="map-marker-radius" size={17} color="#f6f5ef" />
            <Text style={{ color: '#f6f5ef', fontFamily: FONT, fontSize: 13, fontWeight: '900' }}>Escolher no mapa</Text>
          </TouchableOpacity>
          <View style={{ position: 'absolute', right: 12, top: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: '#fffdf6', alignItems: 'center', justifyContent: 'center', elevation: 2 }}>
            <Icon name="navigation-variant-outline" size={20} color="#33401d" />
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ajustar a partida no mapa" onPress={() => openPicking('from')} style={{ position: 'absolute', right: 12, bottom: 12, width: 42, height: 42, borderRadius: 21, backgroundColor: '#fffdf6', alignItems: 'center', justifyContent: 'center', elevation: 2 }}>
            <Icon name="crosshairs-gps" size={21} color="#33401d" />
          </TouchableOpacity>
        </View>
      </>}
      <View style={{ flexDirection: to ? 'column' : 'row', gap: 8 }}>
        {!!to && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, marginBottom: 8 }}><Text style={{ color: C.white, fontSize: 24, fontWeight: '900' }}>Escolha como quer ir</Text><Text style={{ color: '#556B2F', fontSize: 18, fontWeight: '900', letterSpacing: 1 }}>AEL</Text></View>}
        {[['moto', 'Moto', to ? 'Motoboy · 1 pessoa' : 'Rápido e econômico'], ['car', 'Carro', to ? 'Carro moderno · até 4 pessoas' : 'Conforto pra você'], ['delivery', 'Entrega', to ? 'Motoboy entregando pacote' : 'Seus pedidos aqui']].map(([v, label, seats]) => { const on = category === v; return (
          <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setCategory(v)}
            style={[{ backgroundColor: on ? (to ? '#33401d' : '#556B2F') : '#fffdf6', borderRadius: 24, borderWidth: 2, borderColor: on ? '#556B2F' : '#e8e6d8' }, to ? { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12 } : { flex: 1, flexBasis: 0, minWidth: 0, paddingVertical: 10, paddingHorizontal: 8, elevation: 2 }]}>
            {!!to && <CategoryIcon kind={v} size={64} selected={on} wide />}
            {to ? <>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#f6f5ef' : C.white, fontWeight: '900', fontSize: 30 }}>{label}</Text>
                  {fast === v && <Text style={{ color: '#33401d', backgroundColor: '#e6e9da', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, fontSize: 11, fontWeight: '800', overflow: 'hidden' }}>Mais rápido</Text>}</View>
                <Text numberOfLines={1} style={{ color: on ? '#e8edd9' : C.muted, fontSize: 12, marginTop: 1 }}>{seats}</Text>
                <Text style={{ color: on ? '#f6f5ef' : C.ink, fontSize: 14, fontWeight: '800', marginTop: 2 }}>{eta[v] ? `◷ ${eta[v]} min · chega ${clock(eta[v])}` : near(v)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text numberOfLines={1} style={{ color: on ? '#f6f5ef' : C.white, fontWeight: '900', fontSize: 24 }}>{quote ? money(v === 'delivery' ? deliveryFare(quote[v].fare) : Number(quote[v].fare)) : '…'}</Text>
                <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? '#e8edd9' : C.edge, backgroundColor: on ? '#e8edd9' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on && <Icon name="check-bold" size={15} color="#33401d" />}</View>
              </View>
            </> : <>
              <View style={{ height: 76, borderRadius: 16, backgroundColor: '#f3efe3', overflow: 'hidden' }}>
                <Image source={{ uri: v === 'car' ? HOME_CARRO : v === 'delivery' ? HOME_ENTREGA : HOME_MOTO }} resizeMode="contain" accessibilityIgnoresInvertColors
                  accessibilityLabel={v === 'car' ? 'Carro verde musgo moderno' : v === 'delivery' ? 'Moto de entrega com bau verde musgo' : 'Moto verde musgo simples, sem bau'} style={{ width: '100%', height: '100%' }} />
              </View>
              {on && <View style={{ position: 'absolute', top: 16, right: 14, width: 22, height: 22, borderRadius: 11, backgroundColor: '#556B2F', borderWidth: 1.5, borderColor: '#f6f5ef', alignItems: 'center', justifyContent: 'center' }}><Icon name="check-bold" size={14} color="#f6f5ef" /></View>}
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#f6f5ef' : '#2f3d1c', fontFamily: FONT, fontWeight: '900', fontSize: 18, marginTop: 8 }}>{label}</Text>
              <Text numberOfLines={1} style={{ color: on ? '#e8edd9' : '#6b7258', fontFamily: FONT, fontSize: 12, marginTop: 1 }}>a partir de</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#f6f5ef' : '#2f3d1c', fontFamily: FONT, fontSize: 21, fontWeight: '900' }}>{prices ? money(v === 'delivery' ? Math.max(Number(prices.moto_base) - Number(prices.delivery_discount ?? 1.9), Number(prices.delivery_min_fare ?? 4.5)) : prices[(v === 'car' ? 'car' : 'moto') + '_base']) : ' '}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? '#e8edd9' : '#6b7258', fontFamily: FONT, fontSize: 10.5, marginTop: 1 }}>{eta[v] ? `~ ${eta[v]} min perto de você` : near(v)}</Text>
            </>}
          </TouchableOpacity>); })}
      </View>
      {!to ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#33401d', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, marginTop: 14 }}>
        <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: '#556B2F', alignItems: 'center', justifyContent: 'center' }}><Icon name="shield-check-outline" size={25} color="#e8dcc0" /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#f6f5ef', fontFamily: FONT, fontSize: 16, fontWeight: '900' }}>Preço fechado</Text>
          <Text style={{ color: '#d8dec4', fontFamily: FONT, fontSize: 12.5 }}>sem surpresa</Text>
        </View>
        <Text style={{ color: '#e8edd9', fontFamily: FONT, fontSize: 11.5, lineHeight: 15, textAlign: 'right', maxWidth: 118 }}>Você sabe quanto vai pagar antes de chamar</Text>
        <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: '#e8dcc0', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={17} color="#e8dcc0" /></View>
      </View> : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, alignSelf: 'center', backgroundColor: '#e6e9da', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 10 }}>
        <Icon name="shield-check-outline" size={18} color="#556B2F" />
        <Text style={{ color: '#33401d', fontWeight: '800', fontSize: 13 }}>Preço fechado, sem surpresa</Text>
      </View>}
      {!to && <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {[['casa', 'home', 'Casa'], ['trab', 'briefcase', 'Trabalho']].map(([id, icon, label]) => { const spotSaved = spots[id]; return (
          <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={spotSaved ? `Ir para ${label}` : `Cadastrar ${label}`} onPress={() => (spotSaved ? setTo(spotSaved) : setSearch(id))} onLongPress={() => setSearch(id)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fffdf6', borderWidth: 1, borderColor: '#e8e6d8', borderRadius: 22, padding: 12 }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color="#556B2F" /></View>
            <View style={{ flex: 1 }}><Text style={{ color: '#2f3d1c', fontFamily: FONT, fontWeight: '800' }}>{label}</Text><Text numberOfLines={1} style={{ color: '#6b7258', fontFamily: FONT, fontSize: 12 }}>{spotSaved ? short(spotSaved)[0] : 'Adicionar'}</Text></View>
          </TouchableOpacity>); })}
      </View>}
      {!to && <View style={{ backgroundColor: C.panel, borderWidth: 1, borderColor: C.edge, borderRadius: 24, padding: 16, marginTop: 10 }}>
        <Text style={{ color: C.white, fontSize: 17, fontWeight: '900', marginBottom: 8 }}>Por que a AEL?</Text>
        {[['shield-check-outline', 'Preço fechado, sem surpresa'], ['cash-check', 'Pix ou dinheiro, você escolhe'], ['map-marker-radius-outline', 'Feita para Paragominas']].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={19} color="#556B2F" /></View>
            <Text style={{ flex: 1, color: C.white, fontSize: 14, fontWeight: '700' }}>{text}</Text>
          </View>))}
      </View>}
      {!to && <TouchableOpacity accessibilityRole="button" accessibilityLabel="AEL Entrega: enviar ou receber pacote"
        onPress={() => { setCategory('delivery'); setSearch('to'); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#33401d', borderRadius: 24, padding: 16, marginTop: 10 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#556B2F', alignItems: 'center', justifyContent: 'center' }}><Icon name="package-variant-closed" color="#fff" size={26} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>AEL Entrega</Text>
          <Text style={{ color: '#e8edd9', fontSize: 13, marginTop: 2 }}>Enviar ou receber pacote, com código de confirmação</Text></View>
        <Icon name="chevron-right" color="#e8edd9" />
      </TouchableOpacity>}
      {!to && !!recents.length && <View style={{ marginTop: 14 }}>
        <Text style={{ color: C.white, fontWeight: '900', fontSize: 16, marginBottom: 6 }}>Destinos recentes</Text>
        {recents.slice(0, 4).map((r) => <PlaceRow key={r.text} icon="history" title={short(r)[0]} detail={short(r)[1]} onPress={() => setTo(r)} />)}
      </View>}
      {!to && !!prices?.support_whatsapp && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Falar com a AEL no WhatsApp"
        onPress={() => Linking.openURL('https://wa.me/' + prices.support_whatsapp)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.edge, borderRadius: 24, padding: 16, marginTop: 10 }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#e6e9da', alignItems: 'center', justifyContent: 'center' }}><Icon name="whatsapp" color="#0b7a49" size={24} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '900', fontSize: 15 }}>Falar com a AEL no WhatsApp</Text>
          <Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>Atendimento humano, aqui de Paragominas</Text></View>
        <Icon name="chevron-right" color={C.muted} />
      </TouchableOpacity>}
      {!!to && <>
        {quote && <Text style={[s.muted, { textAlign: 'center', marginTop: 6, marginBottom: 0 }]}>{Number(quote[category].distance_km).toFixed(1).replace('.', ',')} km pelas ruas · {Math.max(1, Math.round(Number(quote[category].distance_km) * 2))} min de viagem · preço fechado{prices?.surge_on ? ` · +${Number(prices.surge_percent)}% (chuva ou horário de pico)` : ''}</Text>}
        {Number(quote?.[category].debt) > 0 && <Text style={{ color: C.amber, fontSize: 13, textAlign: 'center', marginTop: 4 }}>Inclui {money(quote[category].debt)} de taxa de cancelamento da corrida anterior. Ela vai para o motorista que foi buscar você.</Text>}
        {parcel && <View style={s.card}>
          <Text style={[s.bold, { fontSize: 18 }]}>AEL Entrega</Text>
          <Choice value={pack.mode} onChange={(mode) => setPack({ ...pack, mode, payer: mode === 'send' ? 'sender' : 'receiver' })}
            options={[['send', 'Enviar'], ['receive', 'Receber']]} />
          <Text style={[s.muted, { marginTop: 2 }]}>{pack.mode === 'send' ? 'A gente busca o pacote com você e entrega para a pessoa. Você paga na coleta.' : 'A gente busca o pacote e traz para você. Você paga quando receber.'}</Text>
          <Text style={[s.bold, { marginTop: 8 }]}>Tamanho do pacote</Text>
          <Choice value={pack.size} onChange={(size) => setPack({ ...pack, size })}
            options={[['small', 'Pequeno'], ['medium', `Médio +${money(prices?.delivery_medium_fee ?? 2)}`], ['large', `Grande +${money(prices?.delivery_large_fee ?? 4)}`]]} />
          <Text style={[s.muted, { marginTop: 2 }]}>Pequeno: documento ou chave. Médio: caixa de sapato. Grande: mochila ou caixa maior, até 10 kg.</Text>
          <Text style={[s.bold, { marginTop: 8 }]}>O que vai na entrega?</Text>
          <Input placeholder="Ex.: documento, chave, roupa" maxLength={80} value={pack.item} onChangeText={(item) => setPack({ ...pack, item })} />
          <Text style={[s.bold, { marginTop: 8 }]}>{pack.mode === 'send' ? 'Entregar para quem?' : 'Quem vai receber?'}</Text>
          <Input placeholder="Nome de quem recebe" maxLength={60} value={pack.name} onChangeText={(name) => setPack({ ...pack, name })} />
          <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={pack.phone} onChangeText={(phone) => setPack({ ...pack, phone })} />
          <Text style={[s.bold, { marginTop: 8 }]}>Quem paga?</Text>
          <Choice value={pack.payer} onChange={(payer) => setPack({ ...pack, payer })} options={[['sender', 'Eu, na coleta'], ['receiver', 'Quem recebe']]} />
          <Text style={[s.note, { marginTop: 4 }]}>Precisa caber na moto e pesar até 10 kg. Não pode mandar dinheiro, arma, droga nem animal.</Text>
        </View>}
        {!!quote && prices?.negotiate_on !== false && <View style={s.card}>
          <Text style={[s.bold, { fontSize: 18 }]}>Negociar preço</Text>
          <Text style={[s.muted, { marginTop: 2 }]}>Preço normal {money(normalFare)}. Use o menos e o mais para oferecer um valor e o motorista aceita se quiser. Se ninguém aceitar, peça pelo preço normal.</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#e6e9da', borderRadius: 999, padding: 6, marginTop: 10 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Diminuir a oferta em 50 centavos" disabled={finalFare <= offerMin} onPress={() => stepOffer(-0.5)}
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: finalFare <= offerMin ? '#c9cfb8' : '#556B2F', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="minus" size={28} color="#fff" /></TouchableOpacity>
            <View style={{ alignItems: 'center' }}>
              <Text style={{ color: '#33401d', fontSize: 26, fontWeight: '900' }}>{money(finalFare)}</Text>
              <Text style={{ color: '#556B2F', fontSize: 12, fontWeight: '800' }}>{offer ? (offer < normalFare ? `${money(normalFare - offer)} a menos` : `${money(offer - normalFare)} a mais`) : 'preço normal'}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Aumentar a oferta em 50 centavos" disabled={finalFare >= offerMax} onPress={() => stepOffer(0.5)}
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: finalFare >= offerMax ? '#c9cfb8' : '#556B2F', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" size={28} color="#fff" /></TouchableOpacity>
          </View>
          <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>Você pode oferecer de {money(offerMin)} até {money(offerMax)}</Text>
          <Chips value={offer ?? 0} onChange={(v) => setOffer(v || null)}
            options={[[0, `Normal ${money(normalFare)}`],
              ...[0.8, 0.9, 1.2].map((f) => { const v = Math.min(Math.floor(normalFare * (prices?.negotiate_max_percent ?? 150) / 100),
                Math.max(Math.ceil(normalFare * (prices?.negotiate_min_percent ?? 70) / 100), Math.round(normalFare * f)));
                return [v, money(v)]; }).filter(([v], i, a) => v !== normalFare && a.findIndex(([x]) => x === v) === i)]} />
          {!!offer && <Text style={{ color: '#556B2F', fontWeight: '800' }}>Você oferece {money(offer)} · preço fechado, sem surpresa</Text>}
        </View>}
        <View style={{ marginTop: 10, marginBottom: 2 }}><Text style={{ color: C.muted, fontSize: 12 }}>Pagamento</Text>
          <Text style={{ color: C.white, fontWeight: '900', fontSize: 17 }}>Pix ou dinheiro</Text></View>
        <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginBottom: 2 }}>{parcel ? (pack.payer === 'sender' ? 'Pague ao motorista quando ele pegar o pacote.' : 'Quem recebe paga ao motorista na entrega. Combine antes com a pessoa.') : payment === 'cash' ? 'Pague diretamente ao motorista no destino.' : prices?.pix_direct === false ? 'O código Pix aparece aqui quando ele chegar.' : 'Pague diretamente ao motorista no destino. A chave Pix aparece aqui durante a viagem.'}</Text>
        {payment === 'cash' && !!quote && <Chips value={change} onChange={setChange} options={[[0, 'Sem troco'], ...[20, 50, 100].filter((n) => n > finalFare).map((n) => [n, `Troco p/ ${n}`])]} />}
        {parcel ? null : other ? <View style={s.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={[s.bold, { flex: 1, marginBottom: 0 }]}>Quem vai na corrida?</Text><TouchableOpacity accessibilityLabel="A corrida é para mim" onPress={() => setOther(null)} style={{ padding: 4 }}><Icon name="close" color={C.muted} /></TouchableOpacity></View>
          <Input placeholder="Nome" maxLength={60} value={other.name} onChangeText={(name) => setOther({ ...other, name })} />
          <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={other.phone} onChangeText={(phone) => setOther({ ...other, phone })} />
          <Text style={[s.muted, { marginBottom: 0 }]}>Passe para essa pessoa a placa e o código que vão aparecer aqui.</Text>
        </View> : <Text accessibilityRole="button" onPress={() => setOther({ name: '', phone: '' })} style={{ color: C.white, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 6 }}>Pedir para outra pessoa</Text>}
      </>}
      </ScrollView>
      {!!to && <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, borderTopWidth: 1, borderColor: C.edge }}>
        {error ? <><Text style={s.bold}>{error}</Text><Btn title="Calcular de novo" secondary onPress={() => setRetry((n) => n + 1)} /></>
          : <><Btn big style={{ backgroundColor: '#33401d', borderRadius: 999 }} textStyle={{ color: '#f6f5ef', fontSize: 20 }} title={busy ? 'Pedindo…' : quote ? `Pedir ${{ moto: 'Moto', car: 'Carro', delivery: 'Entrega' }[category]} · ${money(finalFare)}` : from ? 'Calculando…' : 'Escolha a partida'} disabled={busy || !quote} onPress={() => request()} />
            {!parcel && <Btn title="Agendar para depois" secondary disabled={busy || !quote} onPress={() => setSched(true)} />}</>}
        {sched && !!quote && <Sheet title="Agendar corrida" onClose={() => setSched(false)}>
          <Text style={s.muted}>Escolha o dia e a hora. Vamos chamar um motorista perto do horário, e você paga só na hora da corrida, {money(finalFare)}.</Text>
          <Chips value={schedDay} onChange={setSchedDay} options={[[0, 'Hoje'], [1, 'Amanhã']]} />
          <Text style={[s.bold, { marginTop: 6 }]}>Hora</Text>
          <Chips value={schedHour} onChange={setSchedHour} options={Array.from({ length: 24 }, (_, h) => [h, `${String(h).padStart(2, '0')}h`])} />
          <Chips value={schedMin} onChange={setSchedMin} options={[[0, 'em ponto'], [30, 'e meia']]} />
          <Btn title={`Agendar para ${scheduleText(schedDate())}`} disabled={busy}
            onPress={() => (schedDate() < new Date(Date.now() + 25 * 60000)
              ? Alert.alert('Horário muito perto', 'Escolha um horário pelo menos 25 minutos à frente, ou peça a corrida agora.')
              : request(schedDate()))} />
          <Btn title="Voltar" secondary onPress={() => setSched(false)} />
        </Sheet>}
      </View>}
    </>
  );
}

function Favorites({ favorites, recents, me, onStar, onGo, onForget }) {
  const { top } = useSafeAreaInsets(), [busy, run] = useAction(), [adding, setAdding] = useState(false);
  const toggle = (p) => run(() => onStar(p));
  const others = recents.filter((r) => !favorites.some((f) => f.text === r.text));
  const iconFor = (p) => { const x = short(p)[0].toLowerCase();
    return /casa|lar/.test(x) ? 'home' : /trabalho|empresa|escrit/.test(x) ? 'briefcase' : /upa|hospital|saúde|saude|clínica|clinica/.test(x) ? 'medical-bag' : /mercado|loja|shopping/.test(x) ? 'storefront-outline' : /escola|faculdade/.test(x) ? 'school-outline' : 'map-marker-outline'; };
  const row = (p, fav) => (
    <TouchableOpacity key={fav ? p.id : p.text} accessibilityRole="button" onPress={() => onGo(p)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 24, padding: 16, marginVertical: 6, elevation: 2, shadowColor: '#33401d', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
      <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={fav ? iconFor(p) : 'history'} size={29} color={C.ink} />
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: C.white, fontSize: 19, fontWeight: '900' }}>{short(p)[0]}</Text>
        {!!short(p)[1] && <Text numberOfLines={2} style={{ color: C.muted, fontSize: 14, marginTop: 3 }}>{short(p)[1]}</Text>}
      </View>
      {fav
        ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remover favorito" disabled={busy} onPress={() => toggle(p)} style={{ padding: 6 }}><Icon name="star" size={30} color="#556B2F" /></TouchableOpacity>
        : <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Salvar favorito" disabled={busy} onPress={() => toggle(p)} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: C.secondLine, alignItems: 'center', justifyContent: 'center' }}><Icon name="plus" size={24} color={C.ink} /></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Excluir recente" disabled={busy} onPress={() => onForget(p)} style={{ padding: 6 }}><Icon name="trash-can-outline" size={23} color={C.muted} /></TouchableOpacity>
          </View>}
    </TouchableOpacity>);
  return (
    <Page title={<View style={{ marginBottom: 4 }}>
      <Text style={{ color: C.light ? '#33401d' : '#e8edd9', fontSize: 30, fontWeight: '900', letterSpacing: 2 }}>AEL</Text>
      <Text style={{ color: '#556B2F', fontSize: 11, fontWeight: '800', letterSpacing: 3, marginBottom: 14 }}>CARROS & MOTOS</Text>
      <Text style={{ color: C.light ? '#3f4d24' : '#c9d6a8', fontSize: 44, fontWeight: '900' }}>Favoritos</Text>
      <Text style={{ color: C.muted, fontSize: 17, marginTop: 6, lineHeight: 24 }}>Toque no + para guardar um lugar aonde você vai sempre</Text>
    </View>} top={top}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Adicionar favorito" onPress={() => setAdding(true)}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11, backgroundColor: '#3f4d24', borderRadius: 20, paddingVertical: 19, marginVertical: 12, elevation: 3, shadowColor: '#33401d', shadowOpacity: 0.18, shadowRadius: 9, shadowOffset: { width: 0, height: 4 } }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#f6f5ef', alignItems: 'center', justifyContent: 'center' }}><Icon name="plus" size={20} color="#f6f5ef" /></View>
        <Text style={{ color: '#f6f5ef', fontSize: 19, fontWeight: '900' }}>Adicionar favorito</Text>
      </TouchableOpacity>
      {favorites.map((p) => row(p, true))}
      {!!others.length && <Text style={{ color: C.light ? '#3f4d24' : '#c9d6a8', fontSize: 25, fontWeight: '900', marginTop: 20, marginBottom: 6 }}>Lugares recentes</Text>}
      {others.map((p) => row(p, false))}
      {!favorites.length && !others.length && <Text style={s.muted}>Seus lugares aparecem aqui depois da primeira corrida.</Text>}
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)} statusBarTranslucent>
        {adding && <SearchScreen field="fav" near={me && { lat: me[0], lng: me[1] }} recents={recents} favorites={[]} onClose={() => setAdding(false)} onPick={(p) => { setAdding(false); if (!favorites.some((f) => f.text === p.text)) toggle(p); }} />}
      </Modal>
    </Page>
  );
}

function ActiveRide({ ride, reload, setMap }) {
  const [contact, setContact] = useState(null), [pix, setPix] = useState(null), [payment, setPayment] = useState(null), [direct, setDirect] = useState(null);
  const [deliveryCode, setDeliveryCode] = useState(null), [packPhotos, setPackPhotos] = useState({});
  useEffect(() => { if (ride.ride_deliveries) rpc('delivery_code', { p_ride: ride.id }).then(setDeliveryCode, () => {}); }, [ride.id]);
  useEffect(() => { const e = ride.ride_deliveries; if (!e) return;
    [['pickup', e.pickup_photo_path], ['delivery', e.delivery_photo_path]].forEach(([k, path]) => {
      if (path && !packPhotos[k]) photoUrl(path).then((url) => setPackPhotos((x) => ({ ...x, [k]: url })), () => {}); });
  }, [ride.ride_deliveries?.pickup_photo_path, ride.ride_deliveries?.delivery_photo_path]);
  const [photo, setPhoto] = useState(null), [moving, setMoving] = useState(false), [leaving, setLeaving] = useState(false);
  useEffect(() => { if (contact?.photo_path) photoUrl(contact.photo_path).then(setPhoto, () => {}); }, [contact?.photo_path]);
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const [fee, setFee] = useState(0); useEffect(() => { supabase.from('platform_settings').select('*').single().then(({ data }) => setFee(Number(data?.cancel_fee || 0))); }, []);
  // a mesma regra do servidor: grátis nos 2 primeiros minutos, ou se o motorista demora mais de 15
  const since = ride.accepted_at ? (Date.now() - new Date(ride.accepted_at)) / 60000 : 0, charged = fee > 0 && (ride.status === 'arrived' || (ride.status === 'accepted' && since >= 2 && since <= 15));
  const opened = useRef(Date.now()), waited = Math.floor((Date.now() - opened.current) / 1000), closing = useRef(false);
  const [said, setSaid] = useState(null); // última mensagem do motorista, em destaque no alto
  const [live, setLive] = useState(null), [nearby, setNearby] = useState(null);
  const pack = ride.ride_deliveries, iPay = pack?.payer !== 'receiver';
  const [busy, run] = useAction();
  // placa, telefone e chave Pix ficam no celular: sem sinal, o passageiro ainda tem tudo na mão
  const kept = 'contato-' + ride.id;
  useEffect(() => { AsyncStorage.getItem(kept).then((v) => { const d = v && JSON.parse(v); if (d) { setContact((c) => c || d.contact); setDirect((c) => c || d.direct); } }).catch(() => {}); }, []);
  useEffect(() => { if (contact) AsyncStorage.setItem(kept, JSON.stringify({ contact, direct })).catch(() => {}); }, [contact, direct]);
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
    setLive(keep(position)); tellNear(ride, position);
  }, 4000);
  const ring = waited < 15 ? 1.5 : waited < 35 ? 3 : 5; // o mesmo raio que o servidor usa
  const near = nearby?.filter((n) => n.category === ride.category && kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, n) <= ring);
  const target = ride.status === 'in_progress' ? [ride.destination_lat, ride.destination_lng] : [ride.pickup_lat, ride.pickup_lng];
  const away = live ? kmBetween(live, { lat: target[0], lng: target[1] }) : null;
  const close = almostThere(ride, live);
  const age = live ? Math.round((Date.now() - new Date(live.recorded_at)) / 60000) : 0;
  const giveUp = async () => { // 60 segundos sem ninguém: volta para o pedido já preenchido
    const { data: now } = await supabase.from('rides').select('status').eq('id', ride.id).single();
    if (now?.status !== 'requested') return reload();
    await AsyncStorage.setItem(DRAFT, JSON.stringify({ to: { lat: ride.destination_lat, lng: ride.destination_lng, text: ride.destination_text }, from: { lat: ride.pickup_lat, lng: ride.pickup_lng, text: ride.origin_text, chosen: true }, category: pack ? 'delivery' : ride.category, pack: pack ? { item: pack.item, name: pack.receiver_name, phone: pack.receiver_phone, payer: pack.payer } : undefined, payment: ride.payment_method, failed: true, at: Date.now() })).catch(() => {});
    await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Nenhum motorista disponível' }); await reload(); };
  useEffect(() => {
    if (ride.status !== 'requested' || waited < 60 || closing.current) return;
    if (ride.scheduled_for && Date.now() < new Date(ride.scheduled_for).getTime() + 15 * 60000) return; // agendada: procura até 15 min depois da hora
    closing.current = true; giveUp().catch(() => { setTimeout(() => { closing.current = false; }, 5000); });
  }, [ride.status, waited]);
  const drop = (why) => run(async () => { await rpc('cancel_ride', { p_ride: ride.id, p_reason: why }); setLeaving(false); await reload(); });
  // ao cancelar, sempre pergunta o motivo antes de cancelar de verdade
  const cancel = () => setLeaving(true);
  useEffect(() => {
    if (ride.status === 'requested') return setMap({ plain: true, searching: true, pickup: [ride.pickup_lat, ride.pickup_lng], nearby: near });
    setMap({ pickup: [ride.pickup_lat, ride.pickup_lng], dest: [ride.destination_lat, ride.destination_lng],
      driver: live && [live.lat, live.lng], vehicle: ride.category, focus: ride.status === 'in_progress' ? 'b' : 'a' });
  }, [live?.lat, live?.lng, ride.status, ride.destination_lat, ride.destination_lng, JSON.stringify(near)]);
  const dist = away == null ? '' : away < 1 ? `${Math.max(10, Math.round(away * 100) * 10)} m` : `${away.toFixed(1).replace('.', ',')} km`;
  const score = contact && (contact.rating ? `★ ${Number(contact.rating).toFixed(1).replace('.', ',')}` : 'novo') + (contact.trips ? ` · ${contact.trips} ${contact.trips === 1 ? 'corrida' : 'corridas'}` : '');
  const move = async (p) => {
    const from = { lat: ride.pickup_lat, lng: ride.pickup_lng }, r = await calcularRota(from, p), km = r.estimada ? null : r.distanciaKm;
    const [q] = await rpcPlus('quote_ride', { p_category: ride.category, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: p.lat, p_dest_lng: p.lng }, { p_route_km: km });
    const fare = Math.max(Number(q.fare) - Number(q.debt || 0) + Number(ride.debt_fee || 0), Number(ride.estimated_fare));
    Alert.alert(`Novo valor: ${money(fare)}`, `Mudar o destino para ${p.text.split(',')[0]}? O valor nunca fica menor que o combinado. Só vale se o motorista aceitar.`, [{ text: 'Voltar' },
      { text: 'Pedir mudança', onPress: () => run(async () => { await rpc('ask_new_destination', { p_ride: ride.id, p_text: p.text, p_lat: p.lat, p_lng: p.lng, p_route_km: km }); await reload(); }) }]);
  };
  const help = async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    const mine = await myDetails(ride.passenger_id).catch(() => ({}));
    const support = () => {
      if (!data?.support_whatsapp) return Alert.alert('Ajuda', 'O suporte não está disponível agora. Em perigo, ligue 190.');
      Linking.openURL(`https://wa.me/${data.support_whatsapp}?text=${encodeURIComponent(`Preciso de ajuda na corrida ${rideCode(ride.id)} do AEL, de ${ride.origin_text.split(',')[0]} para ${ride.destination_text.split(',')[0]}, ${money(ride.estimated_fare)}. `)}`);
    };
    if (!mine.emergency_phone) return support();
    Alert.alert('Ajuda', 'Em perigo, ligue 190.', [{ text: 'Voltar' }, { text: `Ligar para ${mine.emergency_name}`, onPress: () => Linking.openURL('tel:' + mine.emergency_phone) }, { text: 'Suporte', onPress: support }]);
  };
  const share = async () => {
    const link = await rpc('share_ride', { p_ride: ride.id }).then((t) => `${SITE}app/#acompanhar=${t}`, () => null);
    return Share.share({ message: `${pack ? 'Entrega a caminho pelo AEL.' : 'Estou em uma corrida do AEL.'}\nMotorista: ${contact.name}\nVeículo: ${contact.vehicle_model}, placa ${contact.plate}\nDe ${ride.origin_text}\nPara ${ride.destination_text}${link ? `\nAcompanhe ao vivo: ${link}` : live ? `\nPosição agora: https://www.google.com/maps?q=${live.lat},${live.lng}` : ''}` }).catch(() => {}); };
  const paid = payment?.status === 'approved';
  // o QR só vale enquanto for o da cobrança aberta
  const showPix = pix && !paid && (!payment || payment.id === pix.id) && new Date(pix.expires_at) > new Date();

  // motivo do cancelamento: procurando motorista, as perguntas são as da desistência;
  // com o motorista a caminho, valem os motivos que protegem o passageiro da taxa
  const reasons = ride.status === 'requested'
    ? [['timer-sand', 'Demorou muito'], ['sync', 'Mudei de ideia'], ['cash', 'Preço alto'], ['map-marker-alert-outline', 'Pedi errado'], ['dots-horizontal-circle-outline', 'Outro']]
    : [['timer-sand', 'O motorista está demorando'], ['account-alert-outline', 'O motorista pediu para cancelar'], ['map-marker-alert-outline', 'Coloquei o endereço errado'], ['car-alert', 'O veículo ou a placa é outro'], ['sync', 'Desisti da corrida']];
  const reasonSheet = leaving && <Sheet title="Por que você desistiu?" onClose={() => setLeaving(false)}>
    <Text style={s.muted}>{ride.status === 'requested' ? 'Você não paga nada. Conta pra gente o motivo, pra AEL melhorar.' : `${ride.status === 'arrived' ? 'O motorista já chegou e gastou combustível para vir.' : 'O motorista já está vindo e gasta combustível.'} ${charged ? `Cancelar agora custa ${money(fee)}, cobrados na sua próxima corrida. O valor vai para ele. Se o motorista pediu para cancelar ou o veículo é outro, é grátis.` : 'Cancelar agora é grátis.'} Quem cancela 3 vezes assim em 2 horas fica um tempo sem poder pedir.`}</Text>
    {reasons.map(([icon, t]) => <PlaceRow key={t} icon={icon} color={C.ink} title={t} onPress={busy ? undefined : () => drop('Passageiro: ' + t)} />)}
    <Btn title={ride.status === 'requested' ? 'Voltar' : 'Continuar com a corrida'} onPress={() => setLeaving(false)} />
  </Sheet>;

  if (ride.status === 'requested') return <><Searching {...{ ride, near, waited }} arrive={near?.length ? minutesFor(kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, near[0])) : null}
    onCancel={<><TouchableOpacity accessibilityRole="button" accessibilityLabel={pack ? 'Cancelar entrega' : 'Cancelar corrida'} disabled={busy} onPress={cancel} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#33401d', borderRadius: 999, paddingVertical: 17, marginTop: 16, opacity: busy ? 0.5 : 1 }}><Icon name="close" size={22} color="#f6f5ef" /><Text style={{ color: '#f6f5ef', fontFamily: FONT, fontSize: 18, fontWeight: '800' }}>Cancelar</Text></TouchableOpacity><Text style={{ color: '#6b7258', fontFamily: FONT, fontSize: 13, textAlign: 'center', marginTop: 9 }}>Você pode cancelar sem custo</Text></>} />{reasonSheet}</>;

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={[s.price, { marginVertical: 2 }]}>{pack && ride.status === 'in_progress' ? 'Entrega a caminho' : STATUS[ride.status]}</Text>
          {ride.status === 'accepted' && <Text style={{ alignSelf: 'flex-start', color: '#fff', backgroundColor: '#556B2F', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontWeight: '800', overflow: 'hidden', marginTop: 4 }}>{pack ? 'Entregador a caminho' : 'Motorista a caminho'}</Text>}
          {ride.status === 'accepted' && !!dist && <Text style={{ color: C.green, fontWeight: '800', fontSize: 16 }}>Chega em cerca de {minutesFor(away)} min · a {dist}</Text>}
          {ride.status === 'in_progress' && !!dist && <Text style={{ color: C.green, fontWeight: '800', fontSize: 16 }}>Faltam cerca de {minutesFor(away)} min · {dist}</Text>}
        </View>
        {<Icon name={pack ? 'package-variant-closed' : ride.category === 'moto' ? 'motorbike' : 'car'} size={40} color={C.ink} />}
      </View>
      {!!said && !!contact && ['accepted', 'arrived'].includes(ride.status) && <View accessibilityLiveRegion="polite" style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.ink, borderWidth: 1.5, marginTop: 10 }]}>
        <Icon name="message-text" color={C.ink} />
        <View style={{ flex: 1 }}><Text style={{ color: C.muted }}>{contact.name.split(' ')[0]} avisou</Text><Text style={{ color: C.white, fontWeight: '800', fontSize: 17, marginTop: 1 }}>{said}</Text></View>
      </View>}
      {close !== null && <View accessibilityLiveRegion="polite" style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.green, borderWidth: 1.5, marginTop: 10 }]}>
        <Icon name="bell-ring" color={C.green} />
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>Seu motorista está chegando</Text><Text style={{ color: C.muted, marginTop: 2 }}>A cerca de {metersText(close)}. Vá para o local de partida.</Text></View>
      </View>}
      {ride.status !== 'requested' && !live && <Text style={s.muted}>Aguardando a localização do motorista…</Text>}
      {age >= 2 && <Text style={s.muted}>Última posição do motorista há {age} min.</Text>}
      <View style={[s.card, { marginTop: 10 }]}>
        <Text style={s.bold}>{ride.origin_text.split(',')[0]} → {ride.destination_text.split(',')[0]}</Text>
        <Text style={[s.muted, { marginBottom: 0 }]}>{money(ride.estimated_fare)} · {ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Dinheiro, troco para ${money(ride.change_for)}` : 'Dinheiro'}{ride.rider_name ? ` · para ${ride.rider_name}` : ''}</Text>
        {!!pack && <Text style={{ color: C.white, marginTop: 6 }}>{pack.item} ({{ small: 'pacote pequeno', medium: 'pacote médio', large: 'pacote grande' }[pack.size] || 'pacote'}), para {pack.receiver_name}. {iPay ? 'Você paga na coleta.' : 'Quem recebe paga.'}</Text>}
      {!!pack && !!deliveryCode && <View style={[s.card, { borderColor: '#556B2F', borderWidth: 1.5, alignItems: 'center' }]}>
        <Text style={{ color: C.muted, fontWeight: '700' }}>Código de confirmação da entrega</Text>
        <Text style={{ color: '#556B2F', fontWeight: '900', fontSize: 38, letterSpacing: 6 }}>{deliveryCode}</Text>
        <Text style={{ color: C.muted, textAlign: 'center' }}>Passe este código para {pack.receiver_name}. O motorista só entrega para quem falar o código certo.</Text>
      </View>}
      {!!pack && (!!packPhotos.pickup || !!packPhotos.delivery) && <View style={{ flexDirection: 'row', gap: 10, marginVertical: 6 }}>
        {[['pickup', 'Foto na coleta'], ['delivery', 'Foto na entrega']].filter(([k]) => packPhotos[k]).map(([k, label]) => (
          <View key={k} style={{ flex: 1 }}><Image source={{ uri: packPhotos[k] }} accessibilityLabel={label} style={{ width: '100%', height: 120, borderRadius: 16, backgroundColor: C.panel }} />
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, textAlign: 'center' }}>{label}</Text></View>))}
      </View>}
      </View>
      {contact && <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }}>
          {photo ? <Image source={{ uri: photo }} accessibilityLabel="Foto do motorista" style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.panel }} /> : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name="account" size={34} /></View>}
          <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 17 }}>{contact.name || 'Motorista'}</Text><Text style={{ color: C.muted }}>{score}</Text>{!!contact.praise?.length && <Text style={{ color: C.gold, marginTop: 2 }}>{contact.praise.join(' · ')}</Text>}</View></View>
        <QuickChat compact ride={ride} contact={contact} photo={photo} from="Mensagem do motorista" title="Avisar o motorista" onLast={setSaid} options={ride.status === 'in_progress' ? [] : ['Estou descendo', 'Estou na frente', 'Estou de camisa clara', 'Estou de camisa escura', 'Me espera 2 minutos', 'Não estou te achando']} />
        <View style={[s.card, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}><Text style={{ color: C.white, flex: 1 }}>{contact.vehicle_model}</Text>
          <Text style={{ color: '#111', backgroundColor: '#fff', borderWidth: 1, borderColor: '#8a8a8a', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '900', fontSize: 18, letterSpacing: 1.5 }}>{contact.plate}</Text></View>
        {ride.status !== 'in_progress' && <View style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.green }]}><Text style={{ color: C.white, flex: 1 }}>{pack ? 'Confira a placa, entregue o pacote e fale este código ao motorista:' : 'Código de embarque: confira a placa e fale este código ao motorista para começar:'}</Text>
          <Text style={{ color: C.green, fontWeight: '900', fontSize: 30, letterSpacing: 3 }}>{rideCode(ride.id)}</Text></View>}
        <View style={s.row}><View style={{ flex: 1 }}><Btn title={pack ? 'Avisar quem recebe' : 'Compartilhar corrida'} secondary onPress={() => run(share)} /></View><View style={{ flex: 1 }}><Btn title="Ajuda" secondary onPress={() => run(help)} /></View></View>
        <TouchableOpacity accessibilityRole="button" onPress={() => Linking.openURL('tel:190')} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.danger, borderRadius: 16, paddingVertical: 11, marginVertical: 6 }}><Icon name="phone-alert" color={C.danger} /><Text style={{ color: C.white, fontWeight: '800' }}>Emergência: ligar 190</Text></TouchableOpacity>
        {!!contact.phone && <Btn title="Ligar para o motorista" secondary onPress={() => Linking.openURL('tel:' + contact.phone)} />}
      </>}
      {!!contact && 'new_dest_fare' in ride && (ride.new_dest_fare != null
        ? <View style={s.card}><Text style={s.bold}>Novo destino: {ride.new_dest_text.split(',')[0]}, {money(ride.new_dest_fare)}</Text><Text style={s.muted}>Esperando o motorista aceitar. Até lá, vale o destino antigo.</Text>
          <Btn title="Desistir da mudança" secondary disabled={busy} onPress={() => run(async () => { await rpc('answer_new_destination', { p_ride: ride.id, p_ok: false }); await reload(); })} /></View>
        : <Btn title="Mudar o destino" secondary disabled={busy} onPress={() => setMoving(true)} />)}
      <Modal visible={moving} animationType="slide" onRequestClose={() => setMoving(false)} statusBarTranslucent>
        {moving && <SearchScreen field="to" near={{ lat: ride.pickup_lat, lng: ride.pickup_lng }} recents={[]} favorites={[]} onClose={() => setMoving(false)} onPick={(p) => { setMoving(false); run(() => move(p)); }} />}
      </Modal>
      {['requested', 'accepted'].includes(ride.status) && <Text style={s.muted}>{pack ? '' : 'Você paga no destino. '}{fee > 0 ? `Cancelar é grátis até 2 minutos depois que o motorista aceita. Depois custa ${money(fee)}, cobrados na próxima corrida.` : pack ? 'Cancelar antes da coleta é grátis.' : 'Cancelar antes de embarcar é grátis.'}</Text>}
      {ride.payment_method === 'cash' && ride.status === 'in_progress' && iPay && <Text style={s.bold}>{pack ? 'Pague agora' : 'No destino, pague'} {money(ride.estimated_fare)} em dinheiro ao motorista.</Text>}
      {direct && ride.status === 'in_progress' && iPay && !!direct.pix_key && <DirectPix pix={direct} amount={ride.estimated_fare} />}
      {ride.payment_method === 'pix' && !direct && ['arrived', 'in_progress'].includes(ride.status) && (paid
        ? <Text style={s.bold}>Pix confirmado ✓</Text>
        : showPix ? <>
            <PixBox pix={pix} />
          </>
        : <Btn title={busy ? 'Gerando…' : 'Pagar com Pix'} disabled={busy} onPress={() => run(async () => setPix(await createPix({ ride_id: ride.id })))} />)}
      {ride.status !== 'in_progress' && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
      {reasonSheet}
    </>
  );
}
