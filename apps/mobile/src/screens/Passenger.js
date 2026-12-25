import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, Linking, Modal, ScrollView, Share, View } from 'react-native';
import { Text } from '../Texto';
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
import Cancel from './Cancel';
import Delivery from './Delivery';
import Safety from './Safety';
import Schedule, { Marked } from './Schedule';
import Searching from './Searching';
import MapScreen from '../MapScreen';
import SearchScreen, { short } from '../SearchScreen';
import { useMyPosition } from '../RideMap';
import { StarButton } from '../Space';
import { ACTIVE, ART, Btn, C, Chips, Choice, firstName, Icon, Input, keep, money, Page, PlaceRow, rideCode, s, useAction, usePolling } from '../ui';
import { prefs } from '../theme';
import Details, { myDetails } from './Details';
import { Activity, Finished, Menu, QuickChat, Rate, Tabs } from './Shared';

const TABS = [['home', 'home-variant', 'Início'], ['rides', 'clipboard-text-outline', 'Atividade'], ['fav', 'star', 'Favoritos'], ['menu', 'menu', 'Menu']];
const SITE = 'https://oiinunber-commits.github.io/Fornos-go/';
const DRAFT = 'pedido-em-aberto';
const NO_PACK = { item: '', name: '', phone: '', payer: 'sender' };
const pair = (p) => p && [p.lat, p.lng];
const cardGlow = { backgroundColor: '#0a0b0dee', borderWidth: 1, borderColor: '#747a89', borderRadius: 22, boxShadow: '0 0 12px #b9c8ee22' };

export default function Passenger({ userId, profile, onProfile, onSignOut }) {
  const [tab, setTab] = useState('home'), [rides, setRides] = useState(null), [favorites, setFavorites] = useState([]);
  const [target, setTarget] = useState(null), [map, setMap] = useState({}), [center, setCenter] = useState(null);
  const riding = !!rides?.some((r) => ['accepted', 'arrived', 'in_progress'].includes(r.status));
  const gps = useMyPosition(true, riding), seen = useRef(null), [done, setDone] = useState(null);
  const city = prefs.city && !(gps && kmBetween({ lat: gps[0], lng: gps[1] }, prefs.city) <= 40) ? prefs.city : null, me = city ? null : gps;
  const load = async () => {
    const { data, error } = await supabase.from('rides').select('*,ride_deliveries(*)').eq('passenger_id', userId).order('created_at', { ascending: false }).limit(30);
    if (error) throw error;
    const last = data[0], before = seen.current;
    if (last) { tellNews(last, last.cancelled_by === userId); (ACTIVE.includes(last.status) ? followRide : stopFollowing)().catch(() => {}); }
    if (last && before?.id === last.id && before.status !== last.status) {
      if (last.status === 'completed') setDone(last);
      if (last.status === 'cancelled' && last.cancelled_by !== userId) Alert.alert('Corrida cancelada', last.cancel_reason || 'Peça outra quando quiser.');
    }
    seen.current = last && { id: last.id, status: last.status };
    setRides(keep(data));
  };
  useEffect(() => { AsyncStorage.getItem('corridas-' + userId).then((v) => v && setRides((r) => r || JSON.parse(v))).catch(() => {}); }, []);
  useEffect(() => { if (rides) AsyncStorage.setItem('corridas-' + userId, JSON.stringify(rides.slice(0, 8))).catch(() => {}); AsyncStorage.getAllKeys().then((k) => AsyncStorage.multiRemove(k.filter((x) => x.startsWith('contato-') && !rides.some((r) => ACTIVE.includes(r.status) && x === 'contato-' + r.id)))).catch(() => {}); }, [rides]);
  usePolling(load, 4000);
  const [face, setFace] = useState(null);
  const [invite, setInvite] = useState(false), idle = !!rides && !rides.some((r) => ACTIVE.includes(r.status));
  useEffect(() => { if (tab === 'home' && !invite) myDetails(userId).then((x) => x.photo_path && photoUrl(x.photo_path).then(setFace)).catch(() => {}); }, [tab, invite]);
  useEffect(() => { if (idle) (async () => {
    const key = 'convite-dados-' + userId; if (await AsyncStorage.getItem(key)) return;
    const x = await myDetails(userId); await AsyncStorage.setItem(key, '1');
    if (!x.photo_path && !x.address && !x.emergency_phone) setInvite(true);
  })().catch(() => {}); }, [idle]);
  const loadFav = async () => { const { data } = await supabase.from('saved_places').select('*').order('created_at'); if (data) setFavorites(data.map((f) => ({ ...f, text: f.place }))); };
  useEffect(() => { loadFav(); setupNotifications().catch(() => {}); }, []);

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
  const active = rides?.find((r) => ACTIVE.includes(r.status));
  const goTo = (p) => { if (active) return Alert.alert('Você já tem uma corrida em andamento'); setTarget({ ...p, at: Date.now() }); setTab('home'); };
  const searching = active?.status === 'requested';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flex: 1 }}>
        {searching ? <ActiveRide key={active.id + '-search'} ride={active} reload={load} setMap={setMap} /> : (
          <MapScreen face={{ uri: face, name: profile.full_name, onPress: () => setTab('menu') }} own={!!rides && !active} toPickup="até você" map={{ ...map, me: active ? gps : me, city: active ? null : city }} onCenter={setCenter}>
            {!rides ? <ActivityIndicator color={C.white} style={{ margin: 30 }} />
              : active ? <ActiveRide key={active.id} ride={active} reload={load} setMap={setMap} />
              : <NewRide key={prefs.city?.name || 'gps'} {...{ userId, me, city, recents, favorites, target, center, setMap }} name={firstName(profile.full_name)} lastDone={done ? null : rides.find((r) => r.status === 'completed')?.id} reload={load} />}
          </MapScreen>
        )}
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

function NewRide({ userId, name, me, city, recents, favorites, target, center, setMap, reload, lastDone }) {
  const [from, setFrom] = useState(null), [to, setTo] = useState(null);
  const [search, setSearch] = useState(null), [picking, setPicking] = useState(null), [pinText, setPinText] = useState('');
  const [category, setCategory] = useState('moto'), [pack, setPack] = useState(NO_PACK), [payment, setPayment] = useState('pix');
  const [prices, setPrices] = useState(null), [change, setChange] = useState(0), [other, setOther] = useState(null), [quote, setQuote] = useState(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [nearby, setNearby] = useState([]), [busy, run] = useAction();
  const [toRate, setToRate] = useState(null), [agenda, setAgenda] = useState(false), [sending, setSending] = useState(false), [canBook, setCanBook] = useState(false), [booked, setBooked] = useState(0);
  useEffect(() => { if (lastDone) rpc('ride_to_rate').then((r) => setToRate(r[0] || null), () => {}); }, [lastDone]);
  const here = me && { lat: me[0], lng: me[1] };

  useEffect(() => { supabase.from('platform_settings').select('*').single().then(({ data }) => data && setPrices((p) => ({ ...data, ...p?.here, here: p?.here }))); }, []);
  const spot = from || here || city;
  useEffect(() => { if (spot) rpc('price_at', { p_lat: spot.lat, p_lng: spot.lng }).then((r) => { const c = Array.isArray(r) ? r[0] : r; if (c?.moto_base != null) { const now = { moto_base: c.moto_base, car_base: c.car_base }; setPrices((p) => ({ ...p, ...now, here: now })); } }, () => {}); }, [spot?.lat?.toFixed(2), spot?.lng?.toFixed(2)]);
  const [restored, setRestored] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { AsyncStorage.getItem(DRAFT).then((v) => {
    const d = v && JSON.parse(v); if (!d || Date.now() - d.at > 1800000) return;
    setTo((t) => t || d.to); setFailed(!!d.failed); if (d.from) setFrom(d.from); setCategory(d.category); setPayment(d.payment); if (d.pack) setPack(d.pack);
  }).catch(() => {}).finally(() => setRestored(true)); }, []);
  useEffect(() => { if (restored) (to ? AsyncStorage.setItem(DRAFT, JSON.stringify({ to, from: from?.chosen ? from : null, category, payment, pack, at: Date.now() })) : AsyncStorage.removeItem(DRAFT)).catch(() => {}); }, [restored, to, from, category, payment, pack]);
  useEffect(() => { if (target) setTo(target); }, [target]);
  useEffect(() => {
    if (!here || from) return;
    let alive = true;
    describe(here).then((text) => alive && setFrom((f) => f || { ...here, text }));
    return () => { alive = false; };
  }, [!!here, !!from]);
  usePolling(async () => { const p = from || here || city; if (p) setNearby(keep(await rpc('nearby_drivers', { p_lat: p.lat, p_lng: p.lng }))); }, 10000);
  useEffect(() => {
    setMap(picking ? { picking: true, center: pair(picking === 'from' ? from || here || city : to || from || here || city) }
      : { pickup: pair(from), dest: pair(to), nearby: to ? [] : nearby, ...(!to && from ? { aim: true, aimTitle: 'Buscar aqui', aimText: from.text.split(',')[0] } : {}) });
  }, [picking, from, to, nearby]);

  const born = useRef(Date.now());
  useEffect(() => {
    if (!center?.hand || picking || to || center.at < born.current) return;
    const { lat, lng } = center; setFrom({ lat, lng, text: 'Procurando endereço…', chosen: true });
    let alive = true;
    const t = setTimeout(() => describe({ lat, lng }).then((text) => alive && setFrom((f) => (f?.lat === lat && f.lng === lng ? { ...f, text } : f))), 350);
    return () => { alive = false; clearTimeout(t); };
  }, [center]);
  useEffect(() => {
    if (!picking || !center) return;
    setPinText('Procurando endereço…');
    let alive = true;
    const t = setTimeout(() => describe(center).then((x) => alive && setPinText(x)), 400);
    return () => { alive = false; clearTimeout(t); };
  }, [center, picking]);
  useEffect(() => {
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
    const extra = {};
    const ask = (c) => rpcPlus('quote_ride', { p_category: c, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng }, extra).then((r) => r[0]);
    calcularRota(from, to).then((r) => { extra.p_route_km = r.estimada ? null : r.distanciaKm; return Promise.all([ask('moto'), ask('car')]); }).then(([moto, car]) => alive && setQuote({ moto, car, delivery: moto, km: extra.p_route_km }), (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, retry]);

  const [spots, setSpots] = useState({});
  useEffect(() => { AsyncStorage.getItem('atalhos-' + userId).then((v) => v && setSpots(JSON.parse(v))).catch(() => {}); }, []);
  const choose = (field, p) => {
    if (field === 'casa' || field === 'trab') { const next = { ...spots, [field]: { lat: p.lat, lng: p.lng, text: p.text } }; setSpots(next); setSearch(null); AsyncStorage.setItem('atalhos-' + userId, JSON.stringify(next)).catch(() => {}); return; }
    field === 'from' ? setFrom({ ...p, chosen: true }) : setTo(p); setSearch(null); setPicking(null);
  };
  const parcel = category === 'delivery';
  const request = () => run(async () => {
    const q = quote[category];
    if (parcel && pack.item.trim().length < 2) throw new Error('Diga o que vai ser entregue');
    if (parcel && (pack.name.trim().length < 2 || pack.phone.replace(/\D/g, '').length < 10)) throw new Error('Informe o nome e o telefone com DDD de quem vai receber');
    if (!parcel && other && (other.name.trim().length < 2 || other.phone.replace(/\D/g, '').length < 10)) throw new Error('Informe o nome e o telefone com DDD de quem vai');
    try {
      const place = { p_origin_text: from.text.startsWith('Procurando') ? 'Ponto no mapa' : from.text, p_destination_text: to.text, p_payment_method: payment, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng, p_expected_fare: q.fare };
      if (parcel) await rpc('request_delivery', { ...place, p_item: pack.item, p_receiver_name: pack.name, p_receiver_phone: pack.phone, p_payer: pack.payer, p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null });
      else await rpcPlus('request_ride', { ...place, p_category: category }, { p_route_km: quote.km, p_change_for: payment === 'cash' && change ? change : null, p_rider_name: other?.name || null, p_rider_phone: other?.phone || null });
    } catch (e) { setRetry((n) => n + 1); throw e; }
    await AsyncStorage.removeItem(DRAFT).catch(() => {});
    await reload();
  });

  if (picking) return (
    <View style={{ padding: 16 }}>
      <Text style={[s.heading, { marginTop: 0 }]}>{picking === 'from' ? 'Onde buscar você?' : 'Para onde vamos?'}</Text>
      <Text style={s.muted}>Arraste o mapa e deixe o pino no lugar certo.</Text>
      <Text numberOfLines={1} style={s.bold}>{pinText}</Text>
      <Btn title="Confirmar este lugar" disabled={!center} onPress={() => choose(picking, { ...center, text: pinText.startsWith('Procurando') ? 'Ponto no mapa' : pinText })} />
      <Btn title="Voltar" secondary onPress={() => setPicking(null)} />
    </View>
  );

  const wait = (c) => { const n = nearby.find((x) => x.category === c), p = from || here || city; return n && p ? minutesFor(kmBetween(p, n)) : null; };
  const eta = { moto: wait('moto'), car: wait('car') }; eta.delivery = eta.moto;
  const fast = eta.moto && eta.car && eta.moto !== eta.car ? (eta.moto < eta.car ? 'moto' : 'car') : null;
  const near = (v) => (eta[v] ? `~${eta[v]} min` : v !== 'car' ? 'sem moto perto' : 'sem carro perto');

  return (
    <>
      <Modal visible={!!search} animationType="slide" onRequestClose={() => setSearch(null)} statusBarTranslucent>
        {!!search && <SearchScreen field={['casa', 'trab'].includes(search) ? 'fav' : search} near={from || here || city} {...{ recents, favorites }} onPick={(p) => choose(search, p)}
          onMap={['casa', 'trab'].includes(search) ? undefined : () => { setPicking(search); setSearch(null); }} onClose={() => setSearch(null)} />}
      </Modal>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 14 }}>
        {sending && <Delivery {...{ from, to, near: from || here || city, recents, favorites, quote, error, payment, setPayment, pack, setPack, choose, busy }} onRequest={request} onClose={() => { setSending(false); if (!to) setCategory('moto'); }} />}
        {agenda && <Schedule {...{ from, to, near: from || here || city, recents, favorites, quote, category, setCategory, payment, setPayment, pack, setPack, choose }} onClose={() => setAgenda(false)} onDone={() => { setAgenda(false); setTo(null); setBooked((n) => n + 1); }} />}
        {!!toRate && !to && <Rate by="passenger" ride={toRate} onDone={() => setToRate(null)} />}

        {!to && !toRate && (
          <View style={{ alignItems: 'center', marginBottom: 14 }}>
            {!!name && <Text numberOfLines={1} style={{ color: C.muted, fontSize: 13, marginBottom: 2 }}>Olá, {name}</Text>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: C.white, fontSize: 25, fontWeight: '700', letterSpacing: -0.6 }}>Para onde a gente vai?</Text>
              <Image source={ART.star} style={{ width: 20, height: 20 }} />
            </View>
          </View>
        )}

        {!!to && !failed && (
          <View style={{ alignItems: 'center', marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: C.white, fontSize: 25, fontWeight: '700', letterSpacing: -0.6 }}>{parcel ? 'Envie pela órbita.' : 'Escolha sua nave.'}</Text>
              <Image source={ART.star} style={{ width: 20, height: 20 }} />
            </View>
          </View>
        )}

        {!to ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginBottom: 14 }}>
              {[['moto', 'motorbike', 'Moto'], ['car', 'car-side', 'Carro'], ['delivery', 'package-variant-closed', 'Entrega']].map(([v, icon, label]) => {
                const on = category === v;
                return (
                  <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setCategory(v); if (v === 'delivery') setSending(true); }} style={{ alignItems: 'center', gap: 6, flex: 1 }}>
                    <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: on ? '#141720' : '#0a0b0d', borderWidth: on ? 2 : 1, borderColor: on ? C.white : '#5b5e66', alignItems: 'center', justifyContent: 'center', boxShadow: on ? '0 0 18px #dfe8ff66' : '0 0 10px #b9c8ee22' }}>
                      <Icon name={icon} size={30} color={on ? C.white : C.muted} />
                    </View>
                    <Text style={{ color: on ? C.white : C.muted, fontSize: 15, fontWeight: on ? '800' : '600' }}>{label}</Text>
                    <Text style={{ color: C.muted, fontSize: 11 }}>{prices ? `a partir de ${money(prices[(v === 'car' ? 'car' : 'moto') + '_base'])}` : ' '}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('to')} style={[cardGlow, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderColor: C.ink, borderWidth: 1.4, marginBottom: 8 }]}>
              <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#8d93a3', backgroundColor: '#12141a', alignItems: 'center', justifyContent: 'center' }}><Icon name="map-marker-outline" size={20} color={C.ink} /></View>
              <Text style={{ flex: 1, color: C.white, fontSize: 18, fontWeight: '700' }}>Para onde?</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher no mapa" onPress={() => setPicking('to')} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#5b5e66', alignItems: 'center', justifyContent: 'center' }}><Icon name="crosshairs-gps" size={18} color={C.ink} /></TouchableOpacity>
              <Icon name="chevron-right" color={C.muted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('from')} style={[cardGlow, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 }]}>
              <Icon name="circle-slice-8" size={18} color={C.white} />
              <View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 11 }}>Partida</Text><Text numberOfLines={1} style={{ color: C.white, fontWeight: '700', fontSize: 14 }}>{from ? short(from)[0] : me ? 'Localizando…' : 'Escolha onde buscar você'}</Text></View>
              <Icon name="pencil" size={16} color={C.muted} />
            </TouchableOpacity>
            <Marked onReady={setCanBook} again={booked} />
            {canBook && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Agendar corrida" onPress={() => setAgenda(true)} style={[cardGlow, { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', paddingVertical: 11, marginBottom: 8 }]}><Icon name="calendar-clock-outline" size={19} color={C.ink} /><Text style={{ color: C.white, fontWeight: '700', fontSize: 14 }}>Agendar corrida</Text></TouchableOpacity>}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[['casa', 'home', 'Casa'], ['trab', 'briefcase', 'Trabalho']].map(([id, icon, label]) => {
                const p = spots[id];
                return (
                  <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={p ? `Ir para ${label}` : `Cadastrar ${label}`} onPress={() => (p ? setTo(p) : setSearch(id))} onLongPress={() => setSearch(id)} style={[cardGlow, { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 18 }]}>
                    <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#5b5e66', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={18} color={C.ink} /></View>
                    <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '700', fontSize: 14 }}>{label}</Text><Text numberOfLines={1} style={{ color: C.muted, fontSize: 11 }}>{p ? short(p)[0] : 'Adicionar'}</Text></View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : (
          <>
            <View style={[cardGlow, { paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10, gap: 6 }]}>
              <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('from')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="circle-slice-8" size={16} color={C.white} /><Text numberOfLines={1} style={{ flex: 1, color: C.muted, fontSize: 13 }}>{from ? short(from)[0] : 'Escolher partida'}</Text><Icon name="pencil" size={14} color={C.muted} />
              </TouchableOpacity>
              <View style={{ height: 1, backgroundColor: '#23262f' }} />
              <TouchableOpacity accessibilityRole="button" onPress={() => setSearch('to')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="star-four-points" size={16} color={C.gold} /><Text numberOfLines={1} style={{ flex: 1, color: C.white, fontWeight: '700', fontSize: 14 }}>{short(to)[0]}</Text>
                <TouchableOpacity accessibilityLabel="Limpar destino" onPress={() => setTo(null)} style={{ padding: 2 }}><Icon name="close" size={18} color={C.muted} /></TouchableOpacity>
              </TouchableOpacity>
            </View>
            {failed && <View style={[cardGlow, { borderColor: C.danger, padding: 14, marginBottom: 10 }]}><Text style={{ color: C.white, fontSize: 17, fontWeight: '800' }}>Nenhum motorista disponível</Text><Text style={[s.muted, { marginBottom: 6, marginTop: 2 }]}>Ninguém aceitou em 1 minuto. Você não pagou nada. Tente de novo ou troque moto por carro.</Text><Btn title="Tentar novamente" disabled={busy || !quote} onPress={request} /></View>}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              {[['moto', 'motorbike', 'Moto', '1 pessoa'], ['car', 'car-side', 'Carro', 'até 4 pessoas'], ['delivery', 'package-variant-closed', 'Entrega', 'até 10 kg']].filter(([v]) => (v === 'delivery') === parcel).map(([v, icon, label, seats]) => {
                const on = category === v;
                return (
                  <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setCategory(v)}
                    style={{ flex: 1, backgroundColor: on ? '#12141aee' : '#0a0b0dee', borderRadius: 22, borderWidth: on ? 1.8 : 1, borderColor: on ? C.white : '#4a4e59', paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center', boxShadow: on ? '0 0 18px #dfe8ff55' : undefined }}>
                    <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: on ? C.white : '#676c79', backgroundColor: '#0e1015', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}><Icon name={icon} size={28} color={on ? C.white : C.muted} /></View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 17 }}>{label}</Text>{fast === v && <Icon name="lightning-bolt" size={14} color={C.gold} />}</View>
                    <Text style={{ color: C.white, fontWeight: '800', fontSize: 16, marginTop: 4 }}>{quote ? money(quote[v].fare) : '…'}</Text>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{eta[v] ? `${eta[v]} min · ${seats}` : near(v)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {quote && <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginBottom: 6 }}>{Number(quote[category].distance_km).toFixed(1).replace('.', ',')} km pelas ruas · preço fechado{prices?.surge_on ? ` · +${Number(prices.surge_percent)}%` : ''}</Text>}
            {Number(quote?.[category].debt) > 0 && <Text style={{ color: C.amber, fontSize: 12, textAlign: 'center', marginBottom: 6 }}>Inclui {money(quote[category].debt)} de taxa de cancelamento anterior.</Text>}
            {parcel && <View style={[cardGlow, { padding: 14, marginBottom: 10 }]}><Text style={s.bold}>O que vai na entrega?</Text><Input placeholder="Ex.: documento, chave, roupa" maxLength={80} value={pack.item} onChangeText={(item) => setPack({ ...pack, item })} /><Text style={[s.bold, { marginTop: 8 }]}>Quem vai receber?</Text><Input placeholder="Nome de quem recebe" maxLength={60} value={pack.name} onChangeText={(name) => setPack({ ...pack, name })} /><Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={pack.phone} onChangeText={(phone) => setPack({ ...pack, phone })} /><Text style={[s.bold, { marginTop: 8 }]}>Quem paga?</Text><Choice value={pack.payer} onChange={(payer) => setPack({ ...pack, payer })} options={[['sender', 'Eu, na coleta'], ['receiver', 'Quem recebe']]} /><Text style={[s.note, { marginTop: 4 }]}>Precisa caber na moto e pesar até 10 kg.</Text></View>}
            <View style={{ flexDirection: 'row', gap: 10, marginVertical: 4 }}>
              {[['pix', 'qrcode', 'Pix'], ['cash', 'cash', 'Dinheiro']].map(([v, icon, label]) => {
                const on = payment === v;
                return (
                  <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setPayment(v)}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 22, backgroundColor: on ? '#141720' : '#0a0b0d', borderWidth: on ? 1.5 : 1, borderColor: on ? C.white : '#4a4e59', boxShadow: on ? '0 0 12px #dfe8ff44' : undefined }}>
                    <Icon name={icon} size={18} color={on ? C.white : C.muted} /><Text style={{ color: on ? C.white : C.muted, fontWeight: '700', fontSize: 15 }}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginTop: 4, marginBottom: 4 }}>{parcel ? (pack.payer === 'sender' ? 'Pague ao motorista na coleta.' : 'Quem recebe paga na entrega.') : payment === 'cash' ? 'Pague diretamente ao motorista no destino.' : prices?.pix_direct === false ? 'O código Pix aparece aqui quando ele chegar.' : 'Pague ao motorista no destino. A chave Pix aparece na viagem.'}</Text>
            {payment === 'cash' && !!quote && <Chips value={change} onChange={setChange} options={[[0, 'Sem troco'], ...[20, 50, 100].filter((n) => n > quote[category].fare).map((n) => [n, `Troco p/ ${n}`])]} />}
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, marginVertical: 4 }}>
              <Text accessibilityRole="button" onPress={() => setCategory(parcel ? 'moto' : 'delivery')} style={{ color: C.ink, fontSize: 13, textDecorationLine: 'underline', paddingVertical: 4 }}>{parcel ? 'Quero uma corrida' : 'Mandar um pacote'}</Text>
              {!parcel && !other && <Text accessibilityRole="button" onPress={() => setOther({ name: '', phone: '' })} style={{ color: C.muted, fontSize: 13, textDecorationLine: 'underline', paddingVertical: 4 }}>Pedir para outra pessoa</Text>}
            </View>
            {!parcel && other && <View style={[cardGlow, { padding: 14, marginTop: 4, marginBottom: 8 }]}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={[s.bold, { flex: 1, marginBottom: 0 }]}>Quem vai na corrida?</Text><TouchableOpacity accessibilityLabel="A corrida é para mim" onPress={() => setOther(null)} style={{ padding: 4 }}><Icon name="close" color={C.muted} /></TouchableOpacity></View><Input placeholder="Nome" maxLength={60} value={other.name} onChangeText={(name) => setOther({ ...other, name })} /><Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={other.phone} onChangeText={(phone) => setOther({ ...other, phone })} /><Text style={[s.muted, { marginBottom: 0 }]}>Passe a placa e o código para essa pessoa.</Text></View>}
            {error ? <View style={{ marginTop: 6 }}><Text style={[s.bold, { textAlign: 'center' }]}>{error}</Text><Btn title="Calcular de novo" secondary onPress={() => setRetry((n) => n + 1)} /></View>
              : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 8 }}>{canBook && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Agendar para depois" onPress={() => setAgenda(true)} style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: '#747a89', backgroundColor: '#0a0b0d', alignItems: 'center', justifyContent: 'center' }}><Icon name="calendar-clock-outline" color={C.white} /></TouchableOpacity>}<StarButton size={112} title={busy ? 'Pedindo…' : quote ? 'Pedir' : '…'} label={quote ? `Pedir ${{ moto: 'moto', car: 'carro', delivery: 'entrega' }[category]} ${money(quote[category].fare)}` : 'Calculando'} disabled={busy || !quote} onPress={request} /></View>}
          </>
        )}
      </ScrollView>
    </>
  );
}

function Favorites({ favorites, recents, me, onStar, onGo, onForget }) {
  const { top } = useSafeAreaInsets(), [busy, run] = useAction(), [adding, setAdding] = useState(false);
  const toggle = (p) => run(() => onStar(p));
  const others = recents.filter((r) => !favorites.some((f) => f.text === r.text));
  const act = (icon, label, fn) => <TouchableOpacity accessibilityLabel={label} disabled={busy} onPress={fn} style={{ padding: 8 }}><Icon name={icon} color={C.muted} size={26} /></TouchableOpacity>;
  return (
    <Page title="Favoritos" top={top}>
      {!favorites.length && <Text style={s.muted}>Toque no + para guardar um lugar aonde você vai sempre.</Text>}
      <Btn title="Adicionar favorito" secondary onPress={() => setAdding(true)} />
      {favorites.map((p) => <PlaceRow key={p.id} icon="star" color={C.ink} title={short(p)[0]} detail={short(p)[1]} onPress={() => onGo(p)} right={act('trash-can-outline', 'Remover', () => toggle(p))} />)}
      {!!others.length && <Text style={s.heading}>Lugares recentes</Text>}
      {others.map((p) => <PlaceRow key={p.text} icon="history" title={short(p)[0]} detail={short(p)[1]} onPress={() => onGo(p)} right={<View style={{ flexDirection: 'row' }}>{act('plus-circle-outline', 'Salvar', () => toggle(p))}{act('trash-can-outline', 'Excluir', () => onForget(p))}</View>} />)}
      {!favorites.length && !others.length && <Text style={s.muted}>Seus lugares aparecem aqui depois da primeira corrida.</Text>}
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)} statusBarTranslucent>
        {adding && <SearchScreen field="fav" near={me && { lat: me[0], lng: me[1] }} recents={recents} favorites={[]} onClose={() => setAdding(false)} onPick={(p) => { setAdding(false); if (!favorites.some((f) => f.text === p.text)) toggle(p); }} />}
      </Modal>
    </Page>
  );
}

function ActiveRide({ ride, reload, setMap }) {
  const [contact, setContact] = useState(null), [pix, setPix] = useState(null), [payment, setPayment] = useState(null), [direct, setDirect] = useState(null);
  const [photo, setPhoto] = useState(null), [moving, setMoving] = useState(false), [leaving, setLeaving] = useState(false), [safe, setSafe] = useState(false);
  useEffect(() => { if (contact?.photo_path) photoUrl(contact.photo_path).then(setPhoto, () => {}); }, [contact?.photo_path]);
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const [fee, setFee] = useState(0); useEffect(() => { supabase.from('platform_settings').select('*').single().then(({ data }) => setFee(Number(data?.cancel_fee || 0))); }, []);
  const since = ride.accepted_at ? (Date.now() - new Date(ride.accepted_at)) / 60000 : 0, charged = fee > 0 && (ride.status === 'arrived' || (ride.status === 'accepted' && since >= 2 && since <= 15));
  const opened = useRef(Date.now()), waited = Math.floor((Date.now() - opened.current) / 1000), closing = useRef(false);
  const [said, setSaid] = useState(null), [live, setLive] = useState(null), [nearby, setNearby] = useState(null);
  const far = useRef(0); useEffect(() => { far.current = 0; }, [ride.status]);
  const pack = ride.ride_deliveries, iPay = pack?.payer !== 'receiver';
  const [busy, run] = useAction(), kept = 'contato-' + ride.id;
  useEffect(() => { AsyncStorage.getItem(kept).then((v) => { const d = v && JSON.parse(v); if (d) { setContact((c) => c || d.contact); setDirect((c) => c || d.direct); } }).catch(() => {}); }, []);
  useEffect(() => { if (contact) AsyncStorage.setItem(kept, JSON.stringify({ contact, direct })).catch(() => {}); }, [contact, direct]);
  usePolling(async () => {
    if (ride.status === 'requested') return setNearby(keep(await rpc('nearby_drivers', { p_lat: ride.pickup_lat, p_lng: ride.pickup_lng })));
    setContact(keep((await rpc('ride_contact', { p_ride: ride.id }))[0] || null));
    if (ride.payment_method === 'pix') {
      const [mode] = await rpc('my_pix'); const [key] = mode?.direct ? await rpc('ride_pix_key', { p_ride: ride.id }) : [];
      setDirect(keep(mode?.direct ? key || {} : null));
      const { data } = await supabase.from('payment_records').select('id,status').eq('ride_id', ride.id).in('status', ['creating', 'pending', 'approved']).maybeSingle();
      setPayment(data);
    }
    const { data: position } = await supabase.from('ride_live_location').select('*').eq('ride_id', ride.id).maybeSingle();
    setLive(keep(position)); tellNear(ride, position);
  }, 4000);
  const ring = waited < 15 ? 1.5 : waited < 35 ? 3 : 5;
  const near = nearby?.filter((n) => n.category === ride.category && kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, n) <= ring);
  const target = ride.status === 'in_progress' ? [ride.destination_lat, ride.destination_lng] : [ride.pickup_lat, ride.pickup_lng];
  const away = live ? kmBetween(live, { lat: target[0], lng: target[1] }) : null;
  const close = almostThere(ride, live), age = live ? Math.round((Date.now() - new Date(live.recorded_at)) / 60000) : 0;
  const giveUp = async () => {
    const { data: now } = await supabase.from('rides').select('status').eq('id', ride.id).single();
    if (now?.status !== 'requested') return reload();
    await AsyncStorage.setItem(DRAFT, JSON.stringify({ to: { lat: ride.destination_lat, lng: ride.destination_lng, text: ride.destination_text }, from: { lat: ride.pickup_lat, lng: ride.pickup_lng, text: ride.origin_text, chosen: true }, category: pack ? 'delivery' : ride.category, pack: pack ? { item: pack.item, name: pack.receiver_name, phone: pack.receiver_phone, payer: pack.payer } : undefined, payment: ride.payment_method, failed: true, at: Date.now() })).catch(() => {});
    await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Nenhum motorista disponível' }); await reload();
  };
  useEffect(() => {
    if (ride.status !== 'requested' || waited < 60 || closing.current) return;
    closing.current = true; giveUp().catch(() => { setTimeout(() => { closing.current = false; }, 5000); });
  }, [ride.status, waited]);
  const drop = (why) => run(async () => { await rpc('cancel_ride', { p_ride: ride.id, p_reason: why }); setLeaving(false); await reload(); });
  const cancel = () => setLeaving(true);
  const leave = leaving && <Cancel who={ride.status === 'requested' ? 'waiting' : 'passenger'} arrived={ride.status === 'arrived'} fee={charged ? fee : 0} pack={!!pack} busy={busy} onConfirm={(t) => drop('Passageiro: ' + t)} onClose={() => setLeaving(false)} />;
  useEffect(() => {
    if (ride.status === 'requested') return setMap({ searching: true, zoom: waited < 15 ? 15.2 : waited < 35 ? 14.5 : 13.9, pickup: [ride.pickup_lat, ride.pickup_lng], nearby: near });
    setMap({ pickup: [ride.pickup_lat, ride.pickup_lng], dest: [ride.destination_lat, ride.destination_lng], driver: live && [live.lat, live.lng], vehicle: ride.category, focus: ride.status === 'in_progress' ? 'b' : 'a' });
  }, [live?.lat, live?.lng, ride.status, ride.destination_lat, ride.destination_lng, JSON.stringify(near), waited < 15, waited < 35]);

  const dist = away == null ? '' : away < 1 ? `${Math.max(10, Math.round(away * 100) * 10)} m` : `${away.toFixed(1).replace('.', ',')} km`;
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
    return Share.share({ message: `${pack ? 'Entrega a caminho pelo AEL.' : 'Estou em uma corrida do AEL.'}\nMotorista: ${contact.name}\nVeículo: ${contact.vehicle_model}, placa ${contact.plate}\nDe ${ride.origin_text}\nPara ${ride.destination_text}${link ? `\nAcompanhe ao vivo: ${link}` : live ? `\nPosição agora: https://www.google.com/maps?q=${live.lat},${live.lng}` : ''}` }).catch(() => {});
  };
  const paid = payment?.status === 'approved';
  const showPix = pix && !paid && (!payment || payment.id === pix.id) && new Date(pix.expires_at) > new Date();

  if (ride.status === 'requested') {
    return (
      <Searching
        {...{ ride, near, waited }}
        arrive={near?.length ? minutesFor(kmBetween({ lat: ride.pickup_lat, lng: ride.pickup_lng }, near[0])) : null}
        onCancel={<View>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={cancel} style={{ borderWidth: 1.2, borderColor: '#747a89', backgroundColor: '#0a0b0dee', borderRadius: 28, paddingVertical: 14, alignItems: 'center', boxShadow: '0 0 12px #b9c8ee33', opacity: busy ? 0.5 : 1 }}>
            <Text style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{pack ? 'Cancelar entrega' : 'Cancelar'}</Text>
          </TouchableOpacity>
          <Text style={[s.note, { textAlign: 'center', marginTop: 6 }]}>Cancelar agora é grátis.</Text>
          {leave}
        </View>}
      />
    );
  }

  const etaMin = dist ? minutesFor(away) : null;
  const pct = away != null ? Math.max(8, Math.min(100, 100 - (away / Math.max(away, far.current = Math.max(far.current, away))) * 100)) : 12;
  const catLabel = pack ? 'Entrega' : ride.category === 'moto' ? 'Moto' : 'Carro';

  return (
    <View style={{ gap: 10 }}>
      {ride.status === 'in_progress' ? (
        <View style={[cardGlow, { padding: 14 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>{pack ? 'ENTREGA A CAMINHO' : 'A CAMINHO DO DESTINO'}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 }}>{etaMin ? `Chega em ${etaMin} min` : 'Em viagem…'}</Text>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: '#22252e', marginTop: 8, overflow: 'hidden' }}><View style={{ width: `${pct}%`, height: 4, borderRadius: 2, backgroundColor: C.white, boxShadow: '0 0 8px #ffffffaa' }} /></View>
              {!!dist && <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>Faltam {dist} · {ride.destination_text.split(',')[0]}</Text>}
            </View>
            <View style={{ borderLeftWidth: 1, borderColor: '#3a3d46', paddingLeft: 14, alignItems: 'center' }}>
              <Icon name={pack ? 'package-variant-closed' : ride.category === 'moto' ? 'motorbike' : 'car-side'} size={28} />
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{catLabel}</Text>
              <Text style={{ color: C.white, fontSize: 18, fontWeight: '900', marginTop: 2 }}>{money(ride.estimated_fare)}</Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ alignItems: 'center', marginBottom: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: C.white, fontSize: 23, fontWeight: '700', letterSpacing: -0.5 }}>{ride.status === 'arrived' ? 'Sua estrela chegou!' : 'Sua estrela está vindo.'}</Text>
            <Image source={ART.star} style={{ width: 18, height: 18 }} />
          </View>
        </View>
      )}
      {!!said && !!contact && ['accepted', 'arrived'].includes(ride.status) && <View accessibilityLiveRegion="polite" style={[cardGlow, { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.ink, borderWidth: 1.5, padding: 12 }]}><Icon name="message-text" color={C.ink} /><View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 12 }}>{contact.name.split(' ')[0]} avisou</Text><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{said}</Text></View></View>}
      {close !== null && <View accessibilityLiveRegion="polite" style={[cardGlow, { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.green, borderWidth: 1.5, padding: 12 }]}><Icon name="bell-ring" color={C.green} /><View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 15 }}>Seu motorista está chegando</Text><Text style={{ color: C.muted, fontSize: 12, marginTop: 1 }}>A cerca de {metersText(close)}. Vá para o local de partida.</Text></View></View>}
      {ride.status !== 'requested' && !live && <Text style={[s.muted, { marginBottom: 0, textAlign: 'center' }]}>Aguardando localização do motorista…</Text>}
      {age >= 2 && <Text style={[s.muted, { marginBottom: 0, textAlign: 'center' }]}>Última posição do motorista há {age} min.</Text>}
      {contact && (
        <View style={[cardGlow, { padding: 14 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 2, borderColor: C.ink, backgroundColor: '#12141a', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {photo ? <Image source={{ uri: photo }} onError={() => setPhoto(null)} accessibilityLabel="Foto do motorista" style={{ width: 58, height: 58 }} /> : <Icon name="account" size={30} />}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 18 }}>{contact.name || 'Motorista'}</Text><Text style={{ color: C.gold, fontWeight: '800', fontSize: 14 }}>{contact.rating ? `★ ${Number(contact.rating).toFixed(1).replace('.', ',')}` : '★ novo'}</Text></View>
              <Text numberOfLines={1} style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>{contact.vehicle_model}</Text>
              <View style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: '#8d93a3', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, marginTop: 5, backgroundColor: '#000' }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 13, letterSpacing: 1.2 }}>{contact.plate}</Text></View>
            </View>
            {ride.status !== 'in_progress' && (
              <View style={{ borderLeftWidth: 1, borderColor: '#30343e', paddingLeft: 12, alignItems: 'center' }}>
                <Icon name="clock-outline" size={18} color={C.muted} /><Text style={{ color: C.muted, fontSize: 11, marginTop: 3 }}>{ride.status === 'arrived' ? 'No local' : 'Chega em'}</Text>
                <Text style={{ color: C.white, fontSize: 20, fontWeight: '800' }}>{ride.status === 'arrived' ? 'Agora' : etaMin ? `${etaMin} min` : '…'}</Text>
              </View>
            )}
          </View>
          {!!contact.praise?.length && <Text style={{ color: C.gold, fontSize: 12, marginTop: 8 }}>{contact.praise.join(' · ')}</Text>}
        </View>
      )}
      {contact && ride.status !== 'in_progress' && (
        <View style={{ alignItems: 'center', marginVertical: 2 }}>
          <View accessible accessibilityLabel={`Seu código ${rideCode(ride.id)}`} style={{ flexDirection: 'row', gap: 10 }}>
            {[...rideCode(ride.id)].map((n, i) => <View key={i} style={{ width: 54, height: 60, borderRadius: 16, borderWidth: 1, borderColor: '#e6ebf7', backgroundColor: '#050608', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 12px #b9c8ee66' }}><Text style={{ color: C.white, fontSize: 28, fontWeight: '800' }}>{n}</Text></View>)}
          </View>
          <Text style={{ color: C.muted, fontSize: 13, marginTop: 6 }}>{pack ? 'Seu código · fale ao motorista ao entregar o pacote' : 'Seu código'}</Text>
        </View>
      )}
      <View style={[cardGlow, { paddingVertical: 10, paddingHorizontal: 14 }]}>
        <Text numberOfLines={1} style={s.bold}>{ride.origin_text.split(',')[0]} → {ride.destination_text.split(',')[0]}</Text>
        <Text style={[s.muted, { marginBottom: 0, fontSize: 13 }]}>{money(ride.estimated_fare)} · {ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Dinheiro (troco p/ ${money(ride.change_for)})` : 'Dinheiro'}{ride.rider_name ? ` · para ${ride.rider_name}` : ''}</Text>
        {!!pack && <Text style={{ color: C.white, fontSize: 13, marginTop: 4 }}>{pack.item}, para {pack.receiver_name}. {iPay ? 'Você paga na coleta.' : 'Quem recebe paga.'}</Text>}
      </View>
      {contact && <>
        <QuickChat compact ride={ride} contact={contact} photo={photo} from="Mensagem do motorista" title="Avisar o motorista" onLast={setSaid} options={ride.status === 'in_progress' ? [] : ['Já estou saindo', 'Estou aqui.', 'Estou na frente', 'Me espera 2 minutos', 'Não estou te achando']} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Segurança" onPress={() => setSafe(true)} style={[cardGlow, { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 28, paddingVertical: 13 }]}><Icon name="shield-check-outline" size={20} color={C.white} /><Text style={{ color: C.white, fontWeight: '800' }}>Segurança</Text></TouchableOpacity>
          {!!contact.phone && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Ligar para o motorista" onPress={() => Linking.openURL('tel:' + contact.phone)} style={[cardGlow, { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 28, paddingHorizontal: 18, paddingVertical: 13 }]}><Icon name="phone" size={19} color={C.white} /><Text style={{ color: C.white, fontWeight: '800' }}>Ligar</Text></TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Emergência: ligar 190" onPress={() => Linking.openURL('tel:190')} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', borderWidth: 1.5, borderColor: C.danger, borderRadius: 28, paddingHorizontal: 16, paddingVertical: 13 }}><Icon name="phone-alert" size={19} color={C.danger} /><Text style={{ color: C.white, fontWeight: '800' }}>190</Text></TouchableOpacity>
        </View>
        {safe && <Safety pack={!!pack} busy={busy} onShare={() => run(share)} onHelp={() => run(help)} onClose={() => setSafe(false)} />}
      </>}
      {!!contact && 'new_dest_fare' in ride && (ride.new_dest_fare != null
        ? <View style={[cardGlow, { padding: 14 }]}><Text style={s.bold}>Novo destino: {ride.new_dest_text.split(',')[0]}, {money(ride.new_dest_fare)}</Text><Text style={s.muted}>Esperando o motorista aceitar. Até lá, vale o destino antigo.</Text><Btn title="Desistir da mudança" secondary disabled={busy} onPress={() => run(async () => { await rpc('answer_new_destination', { p_ride: ride.id, p_ok: false }); await reload(); })} /></View>
        : <Btn title="Mudar o destino" secondary disabled={busy} onPress={() => setMoving(true)} />)}
      <Modal visible={moving} animationType="slide" onRequestClose={() => setMoving(false)} statusBarTranslucent>{moving && <SearchScreen field="to" near={{ lat: ride.pickup_lat, lng: ride.pickup_lng }} recents={[]} favorites={[]} onClose={() => setMoving(false)} onPick={(p) => { setMoving(false); run(() => move(p)); }} />}</Modal>
      {['requested', 'accepted'].includes(ride.status) && <Text style={[s.muted, { textAlign: 'center', marginBottom: 0 }]}>{pack ? '' : 'Você paga no destino. '}{fee > 0 ? `Cancelar é grátis até 2 minutos depois que o motorista aceita. Depois custa ${money(fee)}, cobrados na próxima corrida.` : pack ? 'Cancelar antes da coleta é grátis.' : 'Cancelar antes de embarcar é grátis.'}</Text>}
      {ride.payment_method === 'cash' && ride.status === 'in_progress' && iPay && <Text style={[s.bold, { textAlign: 'center' }]}>{pack ? 'Pague agora' : 'No destino, pague'} {money(ride.estimated_fare)} em dinheiro ao motorista.</Text>}
      {direct && ride.status === 'in_progress' && iPay && !!direct.pix_key && <DirectPix pix={direct} amount={ride.estimated_fare} />}
      {ride.payment_method === 'pix' && !direct && ['arrived', 'in_progress'].includes(ride.status) && (paid ? <Text style={[s.bold, { textAlign: 'center' }]}>Pix confirmado ✓</Text> : showPix ? <PixBox pix={pix} /> : <Btn title={busy ? 'Gerando…' : 'Pagar com Pix'} disabled={busy} onPress={() => run(async () => setPix(await createPix({ ride_id: ride.id })))} />)}
      {ride.status !== 'in_progress' && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
      {leave}
    </View>
  );
}
