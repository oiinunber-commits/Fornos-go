import React, { useEffect, useState } from 'react';
import { Alert, Image, Modal, ScrollView, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import SearchScreen from '../SearchScreen';
import { rpc, supabase } from '../lib/supabase';
import { forgetReminder, remindAt } from '../lib/notify';
import { ART, Bar, Btn, C, Chips, Choice, Icon, Input, keep, money, s, useAction, usePolling } from '../ui';

const two = (n) => String(n).padStart(2, '0'), WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const dayOf = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const dayName = (n) => { const d = dayOf(n); return n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : `${WEEK[d.getDay()]} ${two(d.getDate())}/${two(d.getMonth() + 1)}`; };
export const whenText = (iso) => { const d = new Date(iso), n = Math.round((new Date(d).setHours(0, 0, 0, 0) - dayOf(0)) / 86400000); return `${dayName(n)}, ${two(d.getHours())}:${two(d.getMinutes())}`; };
const KIND = [['moto', 'motorbike', 'Moto'], ['car', 'car-side', 'Carro'], ['delivery', 'package-variant-closed', 'Entrega']];

/** Marcar corrida: lugar, dia, hora e veículo. O preço combinado não muda. */
export default function Schedule({ from, to, near, recents, favorites, quote, category, setCategory, payment, setPayment, pack, setPack, choose, onClose, onDone }) {
  const { top, bottom } = useSafeAreaInsets(), [busy, run] = useAction(), [find, setFind] = useState(null), [open, setOpen] = useState(null);
  const first = new Date(Date.now() + 60 * 60000), [day, setDay] = useState(first.getDate() === new Date().getDate() ? 0 : 1), [hour, setHour] = useState(first.getHours()), [min, setMin] = useState(Math.floor(first.getMinutes() / 15) * 15);
  const at = dayOf(day); at.setHours(hour, min);
  const fare = quote ? Number((Number(quote[category].fare) - Number(quote[category].debt || 0)).toFixed(2)) : null, parcel = category === 'delivery';
  const save = () => run(async () => {
    if (at - Date.now() < 31 * 60000) throw new Error('Escolha um horário daqui a pelo menos 30 minutos');
    const r = await rpc('schedule_ride', { p_when: at.toISOString(), p_category: category, p_origin_text: from.text, p_destination_text: to.text, p_payment_method: payment, p_pickup_lat: from.lat, p_pickup_lng: from.lng, p_dest_lat: to.lat, p_dest_lng: to.lng, p_expected_fare: fare, p_route_km: quote.km, p_pack: parcel ? pack : null });
    const m = Array.isArray(r) ? r[0] : r; remindAt(m.id, new Date(at - 10 * 60000), 'Sua corrida marcada', `Estamos chamando um motorista para ${to.text.split(',')[0]}. Abra o AEL para acompanhar.`);
    onDone(); Alert.alert('Corrida marcada', `${whenText(at)}. Chamamos os motoristas 10 minutos antes. Deixe as notificações ligadas e abra o app nessa hora.`);
  });
  const place = (icon, color, hint, p, field) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={hint} onPress={() => setFind(field)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.secondLine, borderRadius: 26, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 10 }}>
      <Icon name={icon} color={color} /><Text numberOfLines={1} style={{ flex: 1, color: p ? C.white : C.muted, fontSize: 17, fontWeight: p ? '700' : '500' }}>{p ? p.text.split(',')[0] : hint}</Text>
      <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.secondLine, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-right" size={20} /></View></TouchableOpacity>);
  const pick = (id, icon, label, value) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(open === id ? null : id)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.panel, borderWidth: open === id ? 2 : 1, borderColor: open === id ? C.white : C.secondLine, borderRadius: 26, paddingVertical: 14, paddingHorizontal: 12 }}>
      <Icon name={icon} size={20} /><View style={{ flex: 1 }}><Text style={{ color: C.muted, fontSize: 13 }}>{label}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{value}</Text></View><Icon name={open === id ? 'chevron-up' : 'chevron-down'} size={20} /></TouchableOpacity>);
  return (
    <Modal visible animationType="slide" onRequestClose={() => (find ? setFind(null) : onClose())} statusBarTranslucent navigationBarTranslucent>
      {find ? <SearchScreen field={find} near={near} {...{ recents, favorites }} onPick={(p) => { choose(find, p); setFind(null); }} onClose={() => setFind(null)} />
        : <View style={{ flex: 1, backgroundColor: '#000' }}><Bar />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: top + 12, paddingBottom: 12 }}>
            <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" fadeDuration={0} style={{ width: 108, height: 66, alignSelf: 'center' }} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar" onPress={onClose} style={{ position: 'absolute', left: 16, top: top + 18, width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: C.secondLine, backgroundColor: '#08090a', alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-left" size={28} /></TouchableOpacity>
            <View style={{ flexDirection: 'row', marginTop: 16, marginBottom: 18 }}><Text accessibilityRole="header" style={{ color: C.white, fontSize: 38, lineHeight: 43, fontWeight: '700', letterSpacing: -1 }}>{'Agendar\ncorrida'}</Text><Image source={ART.star} style={{ width: 34, height: 34, marginTop: -6 }} /></View>
            {place('circle-slice-8', C.white, 'De onde você sai?', from, 'from')}{place('star-four-points', C.gold, 'Para onde você vai?', to, 'to')}
            <View style={{ flexDirection: 'row', gap: 10 }}>{pick('day', 'calendar-blank-outline', 'Data', dayName(day))}{pick('time', 'clock-outline', 'Horário', `${two(hour)}:${two(min)}`)}</View>
            {open === 'day' && <Chips value={day} onChange={(n) => { setDay(n); setOpen('time'); }} options={[0, 1, 2, 3, 4, 5, 6].map((n) => [n, dayName(n)])} />}
            {open === 'time' && <><Chips value={hour} onChange={setHour} options={Array.from({ length: 24 }, (_, i) => i).filter((h) => day || h >= new Date(Date.now() + 31 * 60000).getHours()).map((h) => [h, `${two(h)}h`])} /><Chips value={min} onChange={(m) => { setMin(m); setOpen(null); }} options={[0, 15, 30, 45].map((m) => [m, `${two(hour)}:${two(m)}`])} /></>}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 20 }}>{KIND.map(([v, icon, label]) => { const on = category === v; return (
              <TouchableOpacity key={v} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={() => setCategory(v)}
                style={[{ width: 102, height: 102, borderRadius: 51, borderWidth: 1, borderColor: C.secondLine, backgroundColor: '#08090a', alignItems: 'center', justifyContent: 'center' }, on && { borderWidth: 2, borderColor: '#e6ebf7', boxShadow: '0 0 22px 3px #b9c8ee88, inset 0 0 16px #b9c8ee33' }]}><Icon name={icon} size={36} /><Text style={{ color: C.white, fontSize: 15, fontWeight: '600' }}>{label}</Text></TouchableOpacity>); })}</View>
            {parcel && <View style={s.card}><Input placeholder="O que vai na entrega?" maxLength={80} value={pack.item} onChangeText={(item) => setPack({ ...pack, item })} /><Input placeholder="Nome de quem recebe" maxLength={60} value={pack.name} onChangeText={(name) => setPack({ ...pack, name })} /><Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={pack.phone} onChangeText={(phone) => setPack({ ...pack, phone })} />
              <Choice value={pack.payer} onChange={(payer) => setPack({ ...pack, payer })} options={[['sender', 'Eu pago'], ['receiver', 'Quem recebe']]} /></View>}
            <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
            <Text style={[s.note, { textAlign: 'center' }]}>O preço fica combinado agora. Chamamos os motoristas 10 minutos antes; se nenhum estiver online, tentamos até 10 minutos depois da hora.</Text>
          </ScrollView>
          <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: bottom + 10 }}><Btn big arrow glow={!!quote} title={busy ? 'Marcando…' : fare != null ? `Agendar · ${money(fare)}` : from && to ? 'Calculando…' : 'Agendar'} disabled={busy || !quote || !from || !to} onPress={save} /></View>
        </View>}
    </Modal>
  );
}

/** Corridas marcadas, no Início. `onReady(true)` quando o servidor já aceita agendamento. */
export function Marked({ onReady, again }) {
  const [list, setList] = useState([]), [busy, run] = useAction();
  const load = async () => {
    const { data, error } = await supabase.from('scheduled_rides').select('id,when_at,category,destination_text,fare,status').in('status', ['scheduled', 'called', 'failed']).gte('when_at', new Date(Date.now() - 2 * 3600000).toISOString()).order('when_at');
    if (error) return; onReady(true); setList(keep(data || []));
  };
  usePolling(load, 20000); useEffect(() => { if (again) load(); }, [again]);
  const drop = (m) => Alert.alert('Cancelar o agendamento?', `${whenText(m.when_at)}, para ${m.destination_text.split(',')[0]}. É grátis.`, [{ text: 'Voltar', style: 'cancel' }, { text: 'Cancelar agendamento', style: 'destructive', onPress: () => run(async () => { await rpc('cancel_schedule', { p_id: m.id }); forgetReminder(m.id); await load(); }) }]);
  return list.map((m) => (
    <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: m.status === 'failed' ? C.danger : C.secondLine, borderRadius: 22, padding: 12, marginBottom: 8 }}>
      <Icon name={m.status === 'failed' ? 'calendar-remove-outline' : 'calendar-clock-outline'} size={26} />
      <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{whenText(m.when_at)}</Text><Text numberOfLines={2} style={{ color: C.muted }}>{m.status === 'failed' ? 'Nenhum motorista aceitou. Peça agora ou marque outra hora.' : m.status === 'called' ? 'Procurando motorista…' : `${m.destination_text.split(',')[0]}, ${money(m.fare)}`}</Text></View>
      {m.status === 'scheduled' && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancelar agendamento" disabled={busy} onPress={() => drop(m)} style={{ padding: 8 }}><Icon name="close" color={C.muted} /></TouchableOpacity>}
    </View>));
}
