import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, Linking, PanResponder, Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import { click } from '../lib/toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getPhoto, SELFIE } from '../lib/foto';
import * as Location from 'expo-location';
import { photoUrl, rpc, supabase, uploadDocument } from '../lib/supabase';
import { minutesFor } from '../lib/places';
import { nomeCerto, startOf } from '../lib/pontos';
import { pixCode } from '../lib/pix';
import QrCode from '../QrCode';
import MapScreen from '../MapScreen';
import { useMyPosition } from '../RideMap';
import { Activity, Menu, QuickChat, Rate, Tabs } from './Shared';
import Insurance from './Insurance';
import Wallet from './Wallet';
import { giveConsent, hasConsent, ignoreRide, silence, startTracking, stopTracking } from '../lib/tracking';
import { ACTIVE, Btn, C, Choice, FONT, Icon, Input, keep, money, Page, PlaceRow, rideCode, s, scheduleText, useAction, usePolling } from '../ui';

const TABS = [['home', 'home-variant', 'Início'], ['money', 'chart-bar', 'Ganhos'], ['rides', 'clipboard-text-outline', 'Corridas'], ['menu', 'menu', 'Menu']];

export default function Driver({ userId, profile, onProfile, onSignOut }) {
  const [tab, setTab] = useState('home'), [map, setMap] = useState({}), { top } = useSafeAreaInsets();
  const [state, setState] = useState(null), here = useMyPosition(false, !!state?.rides.some((r) => ACTIVE.includes(r.status)));
  const load = async () => {
    const [d, r] = await Promise.all([
      supabase.from('drivers').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('rides').select('*,ride_deliveries(ride_id,item,receiver_name,receiver_phone,payer,size,code_confirmed,pickup_photo_path,delivery_photo_path)').eq('driver_id', userId).order('created_at', { ascending: false }).limit(60)]);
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
  const driver = state?.driver, [face, setFace] = useState(null);
  useEffect(() => { if (driver?.photo_path) photoUrl(driver.photo_path).then(setFace, () => {}); }, [driver?.photo_path]);
  let home;
  if (!state) home = <Page title="Carregando…" top={top}><ActivityIndicator color={C.white} /></Page>;
  else if (!driver || driver.application_status === 'rejected')
    home = <Page title="Cadastro de motorista" top={top}><Application userId={userId} reason={driver?.rejection_reason} reload={load} /></Page>;
  else if (!active && !driver.approved) home = (
    <Page title="Cadastro em análise" top={top}>
      <Btn big title="Ficar online" disabled />
      <Text style={s.bold}>Cadastro em análise. Entre em contato com o suporte para ativar.</Text>
      <Text style={s.muted}>Recebemos seus documentos. O botão libera sozinho quando a conta for aprovada. O WhatsApp do suporte está no Menu.</Text>
      <View style={s.card}><PlaceRow icon={driver.vehicle_type === 'moto' ? 'motorbike' : 'car'} title={driver.vehicle_model} detail={driver.plate} />{'insurance_path' in driver && <Insurance userId={userId} driver={driver} reload={load} />}</View>
    </Page>);
  else home = (
    <MapScreen face={{ uri: face, name: profile.full_name, onPress: () => setTab('menu') }} map={{ ...(active ? map : {}), ...(here && { driver: here }), vehicle: driver.vehicle_type }}>
      {warning}
      {active ? <Trip ride={active} name={profile.full_name} userId={userId} reload={load} setMap={setMap} /> : <Available today={state.rides.filter((r) => r.status === 'completed' && new Date(r.completed_at).toDateString() === new Date().toDateString())} lastDone={state.rides.find((r) => r.status === 'completed')?.id} userId={userId} driver={driver} reload={load} onWallet={() => setTab('money')} />}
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
  const [f, setF] = useState({ type: 'moto', model: '', color: '', plate: '', photo: null, cnh: null, crlv: null, record: null });
  const [busy, run] = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const pick = (k) => run(async () => {
    const file = await getPhoto(k === 'photo' ? SELFIE : { doc: true, title: { cnh: 'CNH', crlv: 'Documento do veículo', record: 'Antecedentes criminais' }[k], text: 'Tire uma foto bem nítida, sem reflexo, ou escolha o arquivo.' });
    if (file) set(k)(file);
  });
  const submit = () => run(async () => {
    if (f.model.trim().length < 3) throw new Error('Informe o modelo do veículo');
    if (f.color.trim().length < 3) throw new Error('Informe a cor do veículo');
    if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(f.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''))) throw new Error('Placa inválida. Exemplo: ABC1D23');
    if (!f.photo) throw new Error('Coloque uma foto do seu rosto. O passageiro confere no embarque');
    if (!f.cnh || !f.crlv) throw new Error('Anexe a CNH e o documento do veículo');
    if (!f.record) throw new Error('Anexe a certidão de antecedentes criminais');
    const photo = await uploadDocument(userId, 'foto', f.photo), cnh = await uploadDocument(userId, 'cnh', f.cnh), crlv = await uploadDocument(userId, 'crlv', f.crlv), record = await uploadDocument(userId, 'antecedentes', f.record);
    await rpc('submit_driver_application', { p_vehicle_type: f.type, p_vehicle_model: `${f.model.trim()}, ${f.color.trim().toLowerCase()}`, p_plate: f.plate,
      p_license_path: cnh, p_vehicle_document_path: crlv });
    await rpc('set_driver_record', { p_path: record });
    await rpc('set_driver_photo', { p_path: photo });
    await reload();
  });
  return (
    <>
      {!!reason && <Text style={s.bold}>Cadastro reprovado: {reason}. Corrija e envie de novo.</Text>}
      <Choice value={f.type} onChange={set('type')} options={[['moto', 'Moto'], ['car', 'Carro']]} />
      <Input placeholder="Modelo (ex.: Honda CG 160)" value={f.model} onChangeText={set('model')} />
      <Input placeholder="Cor" value={f.color} onChangeText={set('color')} />
      <Input placeholder="Placa" autoCapitalize="characters" value={f.plate} onChangeText={set('plate')} />
      <Btn title={f.photo ? 'Foto do rosto anexada ✓' : 'Tirar foto do seu rosto'} secondary onPress={() => pick('photo')} />
      <Btn title={f.cnh ? 'CNH anexada ✓' : 'Anexar CNH'} secondary onPress={() => pick('cnh')} />
      <Btn title={f.crlv ? 'Documento do veículo anexado ✓' : 'Anexar documento do veículo (CRLV)'} secondary onPress={() => pick('crlv')} />
      <Btn title={f.record ? 'Antecedentes anexados ✓' : 'Anexar antecedentes criminais'} secondary onPress={() => pick('record')} />
      <Text accessibilityRole="button" onPress={() => Linking.openURL('https://www.gov.br/pt-br/servicos/emitir-certidao-de-antecedentes-criminais')} style={{ color: C.muted, textDecorationLine: 'underline', textAlign: 'center', paddingVertical: 8 }}>A certidão é grátis. Emitir no site do governo</Text>
      <Btn title={busy ? 'Aguarde…' : 'Enviar para análise'} disabled={busy} onPress={submit} />
    </>
  );
}

function usePhoto(userId, reload) {
  const [busy, run] = useAction();
  const pick = () => run(async () => {
    const file = await getPhoto(SELFIE); if (!file) return;
    await rpc('set_driver_photo', { p_path: await uploadDocument(userId, 'foto', file) }); await reload();
  });
  return [busy, pick];
}
/** Foto que o passageiro vê depois que o motorista aceita. */
function Photo({ driver, busy, pick }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { if (driver.photo_path) photoUrl(driver.photo_path).then(setUrl, () => {}); }, [driver.photo_path]);
  return <PlaceRow icon="camera" color={C.ink} title={driver.photo_path ? 'Sua foto' : 'Falta sua foto'} detail={busy ? 'Enviando…' : driver.photo_path ? 'Toque para trocar' : 'O passageiro confere no embarque. Toque para enviar.'} onPress={busy ? undefined : pick}
    right={url && <Image source={{ uri: url }} style={{ width: 48, height: 48, borderRadius: 24 }} />} />;
}

const VALID = 60; // o pedido do cliente dura 60 segundos
/** Corrida nova: quanto paga, onde é e quanto tempo falta para aceitar. */
function Offer({ ride: r, busy, onAccept, onIgnore }) {
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = r.scheduled_for ? Math.max(0, Math.floor((new Date(r.scheduled_for) - Date.now()) / 1000)) : Math.min(VALID, Math.max(0, VALID - Math.floor((Date.now() - new Date(r.created_at)) / 1000))), pack = r.category === 'delivery';
  const km = (n) => `${String(n).replace('.', ',')} km`, dot = (icon, color) => <Icon name={icon} color={color} size={24} />;
  return (
    <View style={{ marginBottom: 6 }}>
      <View style={{ backgroundColor: C.panel, borderColor: C.red, borderWidth: 2, borderRadius: 20, padding: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.mine, borderRadius: 8, paddingVertical: 5, paddingHorizontal: 10 }}><Icon name={pack ? 'package-variant-closed' : 'circle-medium'} size={18} color={C.ink} /><Text style={{ color: C.white, fontWeight: '800' }}>{pack ? 'Nova entrega' : r.scheduled_for ? `Corrida agendada · ${scheduleText(r.scheduled_for)}` : 'Nova corrida'}</Text></View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="clock-outline" size={20} color={left <= 15 ? C.ink : C.muted} /><Text style={{ color: left <= 15 ? C.ink : C.white, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{r.scheduled_for ? `${Math.floor(left / 60)} min` : `00:${String(left).padStart(2, '0')}`}</Text></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ alignItems: 'center' }}>{dot('circle-slice-8', C.green)}<View style={{ width: 2, flex: 1, minHeight: 10, backgroundColor: C.secondLine }} />{dot('map-marker', C.ink)}</View>
          <View style={{ flex: 1, gap: 12 }}><Text numberOfLines={2} style={{ color: C.white, fontSize: 18, fontWeight: '800' }}>{nomeCerto(r.origin_text, startOf(r))}</Text><Text numberOfLines={2} style={{ color: C.white, fontSize: 18, fontWeight: '800' }}>{nomeCerto(r.destination_text, startOf(r))}</Text></View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', borderTopWidth: 1, borderColor: C.edge, marginTop: 14, paddingTop: 12 }}>
          <View><Text style={{ color: C.white, fontSize: 26, fontWeight: '900' }}>{money(r.estimated_fare)}</Text><Text style={{ color: C.muted }}>{r.payment_method === 'pix' ? 'Pix' : 'Dinheiro'}, viagem de {km(r.distance_km)}{r.app_fee != null ? ` · você recebe ${money(Number(r.estimated_fare) - Number(r.app_fee) - Number(r.debt_fee || 0))}` : ''}</Text>
            {r.normal_fare != null && Number(r.normal_fare) !== Number(r.estimated_fare) && <Text style={{ color: '#556B2F', fontWeight: '800', marginTop: 2 }}>Preço negociado · normal seria {money(r.normal_fare)}</Text>}
            {pack && r.delivery_size && <Text style={{ color: C.muted, marginTop: 2 }}>Pacote {{ small: 'pequeno', medium: 'médio', large: 'grande' }[r.delivery_size]}</Text>}</View>
          {r.km_to_pickup != null && <View style={{ alignItems: 'flex-end' }}><Text style={{ color: C.white, fontSize: 18, fontWeight: '800' }}>{minutesFor(Number(r.km_to_pickup))} min</Text><Text style={{ color: C.muted }}>a {km(r.km_to_pickup)} de você</Text></View>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <View style={{ flex: 2 }}><Btn big title={pack ? 'Aceitar entrega' : 'Aceitar corrida'} disabled={busy} onPress={onAccept} /></View>
        <View style={{ flex: 1 }}><Btn big title="Ignorar" secondary disabled={busy} onPress={onIgnore} /></View>
      </View>
    </View>
  );
}

/** Chavinha online/offline que arrasta de verdade: direita fica online, esquerda fica offline.
    Soltando no meio, vale o lado mais perto. Toque simples também funciona. */
function DragSwitch({ online, busy, onChange }) {
  const TRAVEL = 28; // distância que a bolinha anda dentro da chavinha
  const pos = useRef(new Animated.Value(online ? 1 : 0)).current;
  const value = useRef(online ? 1 : 0), start = useRef(0), dragging = useRef(false);
  const [shown, setShown] = useState(!!online);
  const shownRef = useRef(!!online);
  const props = useRef({});
  props.current = { online: !!online, busy, onChange };
  const show = (v) => { const s = v >= 0.5; if (s !== shownRef.current) { shownRef.current = s; setShown(s); } };
  const spring = (to) => { value.current = to; show(to);
    Animated.spring(pos, { toValue: to, useNativeDriver: false, speed: 22, bounciness: 6 }).start(); };
  const finish = async (target) => {
    const cur = props.current;
    if (cur.busy || target === cur.online) return spring(cur.online ? 1 : 0);
    click(); spring(target ? 1 : 0);
    // se não puder ficar online (foto, consentimento, erro), a chavinha volta sozinha
    const ok = await cur.onChange(target).catch(() => false);
    if (!ok) spring(props.current.online ? 1 : 0);
  };
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !props.current.busy,
    onMoveShouldSetPanResponder: () => !props.current.busy,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { dragging.current = true; pos.stopAnimation((v) => { start.current = v; value.current = v; }); },
    onPanResponderMove: (_, g) => {
      const v = Math.min(1, Math.max(0, start.current + g.dx / TRAVEL));
      value.current = v; pos.setValue(v); show(v);
    },
    onPanResponderRelease: (_, g) => {
      dragging.current = false;
      if (Math.abs(g.dx) < 5) return finish(!props.current.online); // toque simples
      finish(value.current >= 0.5); // soltou: vale o lado mais perto
    },
    onPanResponderTerminate: () => { dragging.current = false; spring(props.current.online ? 1 : 0); },
  })).current;
  // estado real mudou por fora (botão Ficar online, consentimento aceito, etc.): acompanha
  useEffect(() => { if (!dragging.current) spring(online ? 1 : 0); }, [!!online]);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.circle, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: shown ? '#556B2F' : C.idle }} />
        <Text style={{ color: C.white, fontFamily: FONT, fontSize: 14, fontWeight: '800' }}>{shown ? 'Online' : 'Offline'}</Text>
      </View>
      <View {...responder.panHandlers} accessible accessibilityRole="switch"
        accessibilityLabel={online ? 'Arrastar para ficar offline' : 'Arrastar para ficar online'}
        accessibilityState={{ checked: !!online, disabled: busy }}
        onAccessibilityTap={() => finish(!online)}
        style={{ width: 72, height: 44, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
        <Animated.View style={{ width: 64, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.secondLine, justifyContent: 'center', paddingHorizontal: 3,
          backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: [C.circle, '#556B2F'], extrapolate: 'clamp' }) }}>
          <Animated.View style={{ width: 28, height: 28, borderRadius: 14,
            backgroundColor: pos.interpolate({ inputRange: [0, 1], outputRange: ['#556B2F', '#f6f5ef'], extrapolate: 'clamp' }),
            transform: [{ translateX: pos.interpolate({ inputRange: [0, 1], outputRange: [0, TRAVEL], extrapolate: 'clamp' }) }] }} />
        </Animated.View>
      </View>
    </>
  );
}

function Available({ userId, driver, reload, onWallet, lastDone, today }) {
  const [toRate, setToRate] = useState(null);
  useEffect(() => { if (lastDone) rpc('ride_to_rate').then((r) => setToRate(r[0] || null), () => {}); }, [lastDone]);
  const [list, setList] = useState([]), [ignored, setIgnored] = useState([]), [wallet, setWallet] = useState(null), [pix, setPix] = useState(null);
  usePolling(async () => { setWallet((await rpc('my_wallet'))[0]); setPix((await rpc('my_pix'))[0]); }, 20000);
  const low = wallet?.cash_limit != null && Number(wallet.balance) < 5;
  const [busy, run] = useAction();
  usePolling(async () => {
    if (!driver.is_online) return setList([]);
    const p = await Location.getLastKnownPositionAsync().catch(() => null);
    setList(keep(await rpc('available_rides', { p_lat: p?.coords.latitude ?? null, p_lng: p?.coords.longitude ?? null })));
  }, 5000);
  const goOnline = async () => { let ok = false; await run(async () => {
    await startTracking();
    try { await rpc('set_driver_online', { p_online: true }); } catch (e) { await stopTracking(); throw e; }
    await reload(); ok = true;
  }); return ok; };
  const goOffline = async () => { let ok = false; await run(async () => { await rpc('set_driver_online', { p_online: false }); await stopTracking(); await reload(); ok = true; }); return ok; };
  const [sending, pickPhoto] = usePhoto(userId, reload);
  const toggle = async () => {
    if (driver.is_online) return goOffline();
    if ('photo_path' in driver && !driver.photo_path) { Alert.alert('Coloque sua foto primeiro', 'O passageiro precisa ver quem vai buscar ele. Use uma foto do seu rosto, sem capacete e sem óculos escuros.', [{ text: 'Agora não' }, { text: 'Enviar foto', onPress: pickPhoto }]); return false; }
    if (await hasConsent()) return goOnline();
    // aviso destacado exigido pelo Google Play antes da permissão
    Alert.alert('Uso da sua localização',
      'O AEL coleta sua localização enquanto você está online ou em corrida, mesmo com o app fechado ou a tela apagada, para mostrar corridas próximas e deixar o passageiro acompanhar sua chegada. Uma notificação fica visível o tempo todo. A coleta para quando você fica offline.',
      [{ text: 'Agora não' }, { text: 'Concordo', onPress: async () => { await giveConsent(); goOnline(); } }]);
    return false;
  };
  const accept = (id) => run(async () => {
    try { await rpc('accept_ride', { p_ride: id }); await silence(); } catch (e) { setList((l) => l.filter((r) => r.id !== id)); throw e; }
    await reload();
  });
  const ganhosHoje = today.reduce((a, r) => a + Number(r.driver_net), 0);
  const stat = (icon, label, value, onPress) => (
    <TouchableOpacity key={label} accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
      style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} color={C.ink} /></View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontFamily: FONT, fontSize: 17, fontWeight: '900', marginTop: 5 }}>{value}</Text>
      <Text numberOfLines={1} style={{ color: C.muted, fontFamily: FONT, fontSize: 12, marginTop: 1 }}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <>
      {/* Cartão flutuante sobre o mapa, igual à opção 2 aprovada */}
      <View style={{ backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 28, padding: 18, marginBottom: 10, elevation: 8, shadowColor: '#101c0d', shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <DragSwitch online={!!driver.is_online} busy={busy} onChange={(target) => target === !!driver.is_online ? Promise.resolve(true) : toggle()} />
        </View>
        <Text style={{ color: C.muted, fontFamily: FONT, fontSize: 14, marginTop: 16 }}>Ganhos de hoje</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.light ? '#101c0d' : '#e8edd9', fontFamily: FONT, fontSize: 40, fontWeight: '900', lineHeight: 46 }}>{money(ganhosHoje)}</Text>
        <View style={{ flexDirection: 'row', marginTop: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.edge }}>
          {stat('steering', today.length === 1 ? 'corrida hoje' : 'corridas hoje', String(today.length))}
          <View style={{ width: 1, backgroundColor: C.edge, marginVertical: 12 }} />
          {stat('wallet', 'crédito', wallet ? money(wallet.balance) : '…', onWallet)}
          <View style={{ width: 1, backgroundColor: C.edge, marginVertical: 12 }} />
          {stat(driver.vehicle_type === 'moto' ? 'motorbike' : 'car', driver.plate || 'veículo', driver.vehicle_type === 'moto' ? 'Moto' : 'Carro')}
        </View>
        {!driver.is_online && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={toggle}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#556B2F', borderRadius: 999, paddingVertical: 17, marginTop: 14, opacity: busy ? 0.5 : 1 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#f6f5ef', alignItems: 'center', justifyContent: 'center' }}><Icon name="power" size={17} color="#556B2F" /></View>
          <Text style={{ color: '#fff', fontFamily: FONT, fontSize: 18, fontWeight: '900' }}>Ficar online</Text>
          <Icon name="arrow-right" size={20} color="#f6f5ef" />
        </TouchableOpacity>}
        <Text style={[s.muted, { marginTop: 10, marginBottom: 0 }]}>{driver.is_online ? 'Você está online. O celular toca quando aparecer uma corrida perto, mesmo com a tela apagada.' : 'Fique online para receber corridas.'}</Text>
      </View>
      {list.filter((r) => !ignored.includes(r.id)).map((r) => <Offer key={r.id} ride={r} busy={busy} onAccept={() => accept(r.id)} onIgnore={() => { setIgnored((x) => [...x, r.id]); ignoreRide(r.id); }} />)}
      {driver.is_online && !list.some((r) => !ignored.includes(r.id)) && <Text style={s.muted}>Nenhuma corrida no momento.</Text>}
      <View style={[s.card, { paddingVertical: 4 }]}>
        {low && <PlaceRow icon="wallet" color={C.ink} title={Number(wallet.balance) >= Number(wallet.app_fee ?? 0.5) ? 'Crédito acabando' : 'Sem crédito'} detail={Number(wallet.balance) >= Number(wallet.app_fee ?? 0.5) ? `Seu crédito está acabando: cada corrida usa ${money(wallet.app_fee ?? 0.5)} dele. Toque para recarregar.` : 'Recarregue para receber corridas. Toque aqui.'} onPress={onWallet} />}
        {pix?.direct && !pix.pix_key && <PlaceRow icon="cash-fast" color={C.ink} title="Falta sua chave Pix" detail="Sem ela você não recebe corridas em Pix. Toque para cadastrar." onPress={onWallet} />}
        {!!toRate && <Rate by="driver" ride={toRate} onDone={() => setToRate(null)} />}
        {'photo_path' in driver && <Photo driver={driver} busy={sending} pick={pickPhoto} />}
        {'insurance_path' in driver && <Insurance userId={userId} driver={driver} reload={reload} />}
      </View>
    </>
  );
}

const STATUS_DRIVER = { accepted: 'Busque o passageiro', arrived: 'Aguardando embarque', in_progress: 'Em viagem' };
const NEXT = { accepted: ['arrived', 'Cheguei ao local'], arrived: ['in_progress', 'Iniciar viagem'], in_progress: ['completed', 'Finalizar corrida'] };
function Trip({ ride, name, userId, reload, setMap }) {
  const [c, setC] = useState(null), [direct, setDirect] = useState(false), [key, setKey] = useState(null);
  const [code, setCode] = useState(''), [deliveryCode, setDeliveryCode] = useState('');
  const [busy, run] = useAction();
  usePolling(async () => { setC((await rpc('ride_contact', { p_ride: ride.id }))[0] || null); const [px] = await rpc('my_pix'); setDirect(!!px?.direct); setKey(px?.pix_key || null); }, 5000);
  const [face, setFace] = useState(null);
  useEffect(() => { c?.photo_path ? photoUrl(c.photo_path).then(setFace, () => {}) : setFace(null); }, [c?.photo_path]);
  const pack = ride.ride_deliveries, early = pack?.payer === 'sender'; // quem envia paga na coleta
  const cash = ride.payment_method === 'cash', byHand = cash || direct;
  const [to, next] = pack && ride.status !== 'accepted' ? { arrived: ['in_progress', 'Peguei o pacote'], in_progress: ['completed', 'Pacote entregue'] }[ride.status] : NEXT[ride.status], label = byHand && ride.status === 'in_progress' ? (pack ? 'Entreguei e recebi o pagamento' : cash ? 'Recebi o dinheiro, finalizar' : 'Confirmar recebimento Pix') : next;
  const go = () => run(async () => { await rpc('advance_ride', { p_ride: ride.id, p_to: to }); await reload(); });
  const start = () => go();
  const finish = () => Alert.alert(`Você recebeu ${money(ride.estimated_fare)}?`, cash ? 'Confira o dinheiro antes de encerrar.' : 'Olhe no app do seu banco se o dinheiro caiu. Comprovante pode ser falso, e Pix agendado ainda não é pagamento.', [
    { text: 'Não recebi', onPress: () => Alert.alert('Não encerre ainda', 'Peça o pagamento a quem combinou de pagar. Se ele não pagar, fale com o suporte em Menu e informe a corrida.') }, { text: 'Recebi', onPress: go }]);
  const advance = () => { // o código garante que é o passageiro certo
    if (pack && ride.status === 'in_progress' && !pack.code_confirmed) {
      if (deliveryCode.length !== 4) return Alert.alert('Falta o código da entrega', 'Peça os 4 números a quem recebeu o pacote e digite aqui para finalizar.');
      return run(async () => { await rpc('confirm_delivery', { p_ride: ride.id, p_code: deliveryCode }); await reload();
        Alert.alert('Código confirmado', 'Agora é só finalizar a entrega.'); });
    }
    if (byHand && ride.status === 'in_progress') return finish();
    if (ride.status !== 'arrived' || code === rideCode(ride.id)) return start();
    Alert.alert(code ? 'Código errado' : 'Falta o código', 'Peça ao passageiro os 4 números que aparecem no app dele.', [{ text: 'Voltar' }, { text: 'Ele está sem o código', onPress: () => Alert.alert(`É ${c?.name || 'o passageiro'}?`, 'Confirme o nome da pessoa antes de começar.', [{ text: 'Não' }, { text: 'Sim, é a pessoa', onPress: start }]) }]);
  };
  const goingToPickup = ride.status !== 'in_progress';
  useEffect(() => { setMap({ pickup: [ride.pickup_lat, ride.pickup_lng], dest: [ride.destination_lat, ride.destination_lng], focus: goingToPickup ? 'a' : 'b' }); }, [ride.id, ride.status, ride.destination_lat, ride.destination_lng]);
  const cancel = () => Alert.alert('Cancelar corrida?', 'O passageiro será avisado e precisará pedir outra.', [
    { text: 'Voltar' },
    { text: 'Cancelar corrida', style: 'destructive', onPress: () => run(async () => {
      await rpc('cancel_ride', { p_ride: ride.id, p_reason: 'Cancelada pelo motorista' }); await reload(); }) },
  ]);
  return (
    <>
      <Text style={[s.price, { marginTop: 0 }]}>{pack ? { accepted: 'Busque o pacote', arrived: 'Pegue o pacote', in_progress: 'Entregue o pacote' }[ride.status] : STATUS_DRIVER[ride.status]}</Text>
      <Text style={s.bold}>{nomeCerto(ride.origin_text, startOf(ride))} → {nomeCerto(ride.destination_text, startOf(ride))}</Text>
      <Text style={s.muted}>{money(ride.estimated_fare)} · {cash ? `Receber em dinheiro ${early ? 'na coleta' : 'no destino'}${ride.change_for ? `, leve troco para ${money(ride.change_for)}` : ''}` : direct ? `Pix na sua chave, ${early ? 'na coleta' : 'no destino'}` : c?.pix_paid ? 'Pix pago ✓' : ride.status === 'accepted' ? 'Pix na sua chegada' : 'Aguardando o Pix do passageiro'}</Text>
      {Number(ride.debt_fee) > 0 && <Text style={{ color: C.amber, marginBottom: 8 }}>O valor inclui {money(ride.debt_fee)} de uma taxa de cancelamento antiga. Você recebe do passageiro, e esses {money(ride.debt_fee)} saem do seu crédito para o outro motorista.</Text>}
      {!!pack && <View style={[s.card, { borderColor: C.ink }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Icon name="package-variant-closed" color={C.ink} /><Text style={[s.bold, { flex: 1, marginBottom: 0, fontSize: 16 }]}>{pack.item}</Text></View>
        <Text style={{ color: C.white, marginTop: 8 }}>Entregar para {pack.receiver_name} · pacote {{ small: 'pequeno', medium: 'médio', large: 'grande' }[pack.size] || 'pequeno'}</Text>
        <Text style={{ color: C.amber, fontWeight: '700', marginTop: 4 }}>{early ? 'Quem envia paga: receba ao pegar o pacote.' : 'Quem recebe paga: cobre na entrega.'}</Text>
        {ride.status === 'accepted' ? null : <Btn title="Ligar para quem recebe" secondary onPress={() => Linking.openURL('tel:' + pack.receiver_phone)} />}
        <Text style={[s.note, { marginTop: 4 }]}>Confira o que está levando. Se não for permitido ou não couber, não leve.</Text>
        {ride.status !== 'accepted' && <Btn title={pack.pickup_photo_path ? 'Foto da coleta enviada ✓' : 'Tirar foto do pacote na coleta'} secondary disabled={busy}
          onPress={() => run(async () => { const file = await getPhoto({ title: 'Foto do pacote', text: 'Mostre o pacote na coleta. Quem enviou vê a foto no app.' }); if (!file) return;
            await rpc('set_delivery_photo', { p_ride: ride.id, p_kind: 'pickup', p_path: await uploadDocument(userId, 'pacote', file) }); await reload(); })} />}
        {ride.status === 'in_progress' && <Btn title={pack.delivery_photo_path ? 'Foto da entrega enviada ✓' : 'Tirar foto na entrega'} secondary disabled={busy}
          onPress={() => run(async () => { const file = await getPhoto({ title: 'Foto da entrega', text: 'Mostre o pacote entregue. Quem enviou vê a foto no app.' }); if (!file) return;
            await rpc('set_delivery_photo', { p_ride: ride.id, p_kind: 'delivery', p_path: await uploadDocument(userId, 'pacote', file) }); await reload(); })} />}
        {ride.status === 'in_progress' && (pack.code_confirmed
          ? <Text style={{ color: C.green, fontWeight: '800', marginTop: 8 }}>Código de entrega confirmado ✓</Text>
          : <><Text style={[s.bold, { marginTop: 10 }]}>Código de quem recebeu</Text>
            <Input placeholder="4 números que a pessoa falar" keyboardType="number-pad" maxLength={4} value={deliveryCode} onChangeText={setDeliveryCode} /></>)}
      </View>}
      {c && <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>{!!face && <Image source={{ uri: face }} accessibilityLabel="Foto do passageiro" style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: C.panel }} />}<Text style={[s.bold, { flex: 1 }]}>{c.name}</Text></View>
        {!!c.phone && <Btn title={pack ? 'Ligar para quem envia' : 'Ligar para o passageiro'} secondary onPress={() => Linking.openURL('tel:' + c.phone)} />}
        <Text style={[s.muted, { marginTop: 8, marginBottom: 0 }]}>{goingToPickup ? (pack ? 'Navegar até a coleta' : 'Navegar até o passageiro') : 'Navegar até o destino'}</Text>
        <View style={s.row}>{[['Google Maps', (la, ln) => `https://www.google.com/maps/dir/?api=1&destination=${la},${ln}`], ['Waze', (la, ln) => `https://waze.com/ul?ll=${la},${ln}&navigate=yes`]].map(([t, url]) => (
          <View key={t} style={{ flex: 1 }}><Btn title={t} secondary onPress={() => Linking.openURL(goingToPickup ? url(ride.pickup_lat, ride.pickup_lng) : url(ride.destination_lat, ride.destination_lng))} /></View>))}</View>
      </>}
      {ride.new_dest_fare != null && <View style={[s.card, { borderColor: C.red }]}><Text style={s.bold}>O passageiro quer mudar o destino</Text>
        <Text style={s.muted}>Para {ride.new_dest_text}. Novo valor: {money(ride.new_dest_fare)}.</Text>
        <View style={s.row}>{[['Aceitar', true], ['Recusar', false]].map(([t, ok]) => <View key={t} style={{ flex: 1 }}><Btn title={t} secondary={!ok} disabled={busy} onPress={() => run(async () => { await rpc('answer_new_destination', { p_ride: ride.id, p_ok: ok }); await reload(); })} /></View>)}</View></View>}
      {!!c && <QuickChat ride={ride} contact={c} photo={face} driving from="Mensagem do passageiro" title={pack ? 'Avisar quem envia' : 'Avisar o passageiro'} options={ride.status === 'accepted' ? ['Estou a caminho', 'Chego em 5 minutos', 'Chego em 2 minutos', 'Estou chegando', 'Estou preso no trânsito', 'Qual a cor da camisa?'] : ride.status === 'arrived' ? ['Cheguei, estou na frente', 'Pode vir para a frente', 'Não estou te achando', 'Qual a cor da camisa?'] : []} />}
      {ride.status === 'arrived' && <Input placeholder={pack ? 'Código de quem envia (4 números)' : 'Código do passageiro (4 números)'} keyboardType="number-pad" maxLength={4} value={code} onChangeText={setCode} />}
      {ride.status === 'in_progress' && !cash && direct && !!key && <View style={s.card}><Text style={[s.bold, { textAlign: 'center' }]}>{pack ? (early ? 'Mostre a quem envia, antes de sair' : 'Mostre a quem recebe') : 'Mostre ao passageiro'}: {money(ride.estimated_fare)}</Text>
        <QrCode text={pixCode({ key, name, amount: ride.estimated_fare })} /><Text style={[s.muted, { textAlign: 'center', marginBottom: 0 }]}>Cai direto na sua chave Pix, já com o valor.</Text></View>}
      <Btn big={byHand && ride.status === 'in_progress'} title={busy ? 'Aguarde…' : label} disabled={busy} onPress={advance} />
      {ride.status === 'arrived' && !!ride.arrived_at && <Btn title="Passageiro não apareceu" secondary disabled={busy} onPress={() => run(async () => { await rpc('passenger_no_show', { p_ride: ride.id }); await reload(); })} />}
      {goingToPickup && <Btn title="Cancelar corrida" secondary disabled={busy} onPress={cancel} />}
    </>
  );
}
