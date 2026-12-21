import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createPix, rpc, supabase } from '../lib/supabase';
import PixBox from '../PixBox';
import { Btn, C, Icon, Input, money, Page, parseMoney, s, useAction, usePolling, when } from '../ui';

const KIND = { topup: 'Recarga por Pix', topup_reversed: 'Recarga estornada', ride_fee: 'Taxa de corrida em dinheiro', ride_credit: 'Corrida paga em Pix',
  payout: 'Saque pedido', payout_returned: 'Saque devolvido', adjust: 'Bônus ou ajuste' };

export default function Wallet() {
  const { top } = useSafeAreaInsets(), [busy, run] = useAction();
  const [w, setW] = useState(null), [entries, setEntries] = useState([]), [payout, setPayout] = useState(null);
  const [mode, setMode] = useState(null), [amount, setAmount] = useState(''), [key, setKey] = useState(''), [pix, setPix] = useState(null);
  const load = async () => {
    const [[wallet], e, p] = await Promise.all([rpc('my_wallet'),
      supabase.from('wallet_entries').select('id,kind,amount,note,created_at').order('id', { ascending: false }).limit(40),
      supabase.from('payout_requests').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle()]);
    setW(wallet); if (e.data) setEntries(e.data); setPayout(p.data);
    if (pix) {
      const { data } = await supabase.from('payment_records').select('status').eq('id', pix.id).maybeSingle();
      if (data?.status === 'approved') { setPix(null); setMode(null); Alert.alert('Crédito confirmado', `${money(pix.amount)} já está no seu saldo.`); }
      else if (['cancelled', 'rejected', 'expired'].includes(data?.status)) setPix(null);
    }
  };
  usePolling(load, 5000);
  if (!w) return <Page title="Ganhos" top={top}><ActivityIndicator color={C.white} /></Page>;
  const bal = Number(w.balance), free = Number(w.withdrawable ?? w.balance), bonus = Number(w.bonus || 0), waiting = payout?.status === 'requested';
  const open = (m) => { setMode(mode === m ? null : m); setPix(null); setAmount(m === 'out' ? free.toFixed(2).replace('.', ',') : ''); };
  const topup = (v) => run(async () => { if (!v) throw new Error('Informe o valor'); setPix(await createPix({ topup: v })); });
  const ask = () => run(async () => {
    const v = parseMoney(amount); if (!v) throw new Error('Informe o valor');
    await rpc('request_payout', { p_amount: v, p_pix_key: key }); setMode(null); await load();
    Alert.alert('Saque pedido', 'Você recebe por Pix depois que o administrador fizer o pagamento.');
  });
  return (
    <Page title="Ganhos" top={top}>
      <View style={s.card}>
        <Text style={s.muted}>Seu saldo</Text>
        <Text style={[s.price, { fontSize: 36, marginVertical: 0, color: bal < 0 ? C.red : C.white }]}>{money(bal)}</Text>
        {bonus > 0 && <Text style={{ color: '#ffbf73', marginTop: 6 }}>{money(bonus)} é bônus: paga a taxa das corridas, mas não pode ser sacado.</Text>}
        <Text style={{ color: C.muted, marginTop: 6 }}>Disponível para saque: {money(free)}</Text>
        {w.cash_limit != null && <Text style={[s.muted, { marginTop: 8 }]}>{Number(w.cash_limit) > 0
          ? `Seu crédito cobre corridas em dinheiro de até ${money(w.cash_limit)}.` : 'Sem crédito, você só recebe corridas pagas em Pix.'}</Text>}
        <View style={s.row}>
          <View style={{ flex: 1 }}><Btn title="Recarregar" secondary={mode === 'out'} onPress={() => open('in')} /></View>
          <View style={{ flex: 1 }}><Btn title="Sacar" secondary={mode !== 'out'} disabled={waiting || free < Number(w.min_payout)} onPress={() => open('out')} /></View>
        </View>
        {mode === 'in' && (pix ? <PixBox pix={pix} /> : <>
          <View style={s.row}>{[...new Set([Number(w.min_topup), 20, 50])].map((v) => <View key={v} style={{ flex: 1 }}><Btn title={money(v).replace(',00', '')} secondary disabled={busy} onPress={() => topup(v)} /></View>)}</View>
          <Input placeholder={`Outro valor (mínimo ${money(w.min_topup)})`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          <Btn title={busy ? 'Gerando Pix…' : 'Gerar Pix'} disabled={busy} onPress={() => topup(parseMoney(amount))} />
        </>)}
        {mode === 'out' && <>
          <Input placeholder="Valor" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          <Input placeholder="Sua chave Pix" autoCapitalize="none" value={key} onChangeText={setKey} />
          <Btn title={busy ? 'Pedindo…' : 'Pedir saque'} disabled={busy} onPress={ask} />
        </>}
        {waiting && <Text style={s.bold}>Saque de {money(payout.amount)} aguardando pagamento.</Text>}
        {payout?.status === 'rejected' && <Text style={s.muted}>Último saque devolvido: {payout.note}</Text>}
      </View>
      <Text style={s.note}>A taxa é de {Number(w.commission_percent)}% por corrida. Em dinheiro, ela sai do seu crédito. Em Pix, já entra no saldo descontada.</Text>
      <Text style={s.heading}>Extrato</Text>
      {!entries.length && <Text style={s.muted}>Nada por aqui ainda.</Text>}
      {entries.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: '#222' }}>
          <Icon name={e.amount > 0 ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'} color={e.amount > 0 ? C.green : C.muted} />
          <View style={{ flex: 1 }}><Text style={{ color: C.white }}>{KIND[e.kind]}</Text><Text style={{ color: C.muted, fontSize: 12 }}>{when(e.created_at)}{e.note ? ` · ${e.note}` : ''}</Text></View>
          <Text style={{ color: e.amount > 0 ? C.green : C.white, fontWeight: '800' }}>{e.amount > 0 ? '+' : '−'} {money(Math.abs(e.amount))}</Text>
        </View>
      ))}
    </Page>
  );
}
