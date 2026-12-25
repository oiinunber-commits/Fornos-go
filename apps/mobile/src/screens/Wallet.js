import React, { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createPix, rpc, supabase } from '../lib/supabase';
import { Orbit, Title } from '../Space';
import Week from './Week';
import PixBox from '../PixBox';
import { Btn, C, Choice, Icon, Input, money, Page, parseMoney, s, useAction, usePolling, when } from '../ui';

const KIND = { topup: 'Recarga por Pix', topup_reversed: 'Recarga estornada', ride_fee: 'Taxa da corrida', ride_credit: 'Corrida paga em Pix',
  payout: 'Saque pedido', payout_returned: 'Saque devolvido', adjust: 'Ajuste do administrador',
  cancel_fee: 'Taxa de cancelamento recebida', cancel_fee_out: 'Taxa de cancelamento repassada' };

const KEY_HINT = { cpf: 'CPF ou CNPJ', phone: 'Celular com DDD', email: 'E-mail', random: 'Cole a chave aleatória' };
const KEY_BOARD = { cpf: 'number-pad', phone: 'phone-pad', email: 'email-address', random: 'default' };

export default function Wallet() {
  const { top } = useSafeAreaInsets(), [busy, run] = useAction();
  const [w, setW] = useState(null), [entries, setEntries] = useState([]), [payout, setPayout] = useState(null), [pixKey, setPixKey] = useState(null);
  const [editKey, setEditKey] = useState(false), [keyType, setKeyType] = useState('cpf');
  const [mode, setMode] = useState(null), [amount, setAmount] = useState(''), [key, setKey] = useState(''), [pix, setPix] = useState(null);
  const load = async () => {
    const [[wallet], e, p, acc] = await Promise.all([rpc('my_wallet'),
      supabase.from('wallet_entries').select('id,kind,amount,note,created_at').order('id', { ascending: false }).limit(40),
      supabase.from('payout_requests').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      rpc('my_pix')]);
    setW(wallet); if (e.data) setEntries(e.data); setPayout(p.data); setPixKey(acc[0]);
    if (pix) {
      const { data } = await supabase.from('payment_records').select('status').eq('id', pix.id).maybeSingle();
      if (data?.status === 'approved') { setPix(null); setMode(null); Alert.alert('Crédito confirmado', `${money(pix.amount)} já está no seu saldo.`); }
      else if (['cancelled', 'rejected', 'expired'].includes(data?.status)) setPix(null);
    }
  };
  usePolling(load, 5000);
  if (!w) return <Page title="Ganhos" top={top}><ActivityIndicator color={C.white} /></Page>;
  const bal = Number(w.balance), waiting = payout?.status === 'requested';
  const open = (m) => { setMode(mode === m ? null : m); setPix(null); setAmount(m === 'out' ? bal.toFixed(2).replace('.', ',') : ''); };
  const topup = (v) => run(async () => { if (!v) throw new Error('Informe o valor'); setPix(await createPix({ topup: v })); });
  const ask = () => run(async () => {
    const v = parseMoney(amount); if (!v) throw new Error('Informe o valor');
    await rpc('request_payout', { p_amount: v, p_pix_key: key }); setMode(null); await load();
    Alert.alert('Saque pedido', 'Você recebe por Pix depois que o administrador fizer o pagamento.');
  });
  const saveKey = () => run(async () => { await rpc('set_pix_key', { p_type: keyType, p_key: key }); setEditKey(false); setKey(''); await load(); });
  return (
    <Page title="Ganhos" top={top}>
      <Week />
      <View style={[s.card, { backgroundColor: '#000', borderColor: '#747a89' }]}>
        <Text style={s.muted}>{pixKey?.direct ? 'Seu crédito' : 'Seu saldo'}</Text>
        <Text style={[s.price, { fontSize: 36, marginVertical: 0, color: bal < 0 ? C.danger : C.white }]}>{money(bal)}</Text>
        {w.cash_limit != null && <Text style={[s.muted, { marginTop: 8 }]}>{Number(w.cash_limit) > 0
          ? `Seu crédito cobre corridas de até ${money(w.cash_limit)}.` : 'Recarregue para receber corridas.'}</Text>}
        <View style={s.row}>
          <View style={{ flex: 1 }}><Btn title={mode === 'in' ? 'Fechar recarga' : 'Recarregar com Pix'} secondary={mode === 'out'} onPress={() => open('in')} /></View>
          {!pixKey?.direct && <View style={{ flex: 1 }}><Btn title="Sacar" secondary={mode !== 'out'} disabled={waiting || bal < Number(w.min_payout)} onPress={() => open('out')} /></View>}
        </View>
        {mode === 'in' && !pix && <View style={{ alignItems: 'center', marginTop: 14, marginHorizontal: -16 }}><Title size={27}>Recarregue sua luz.</Title><Orbit art="energy" w={300} /></View>}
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
      {pixKey?.direct && <View style={s.card}>
        <Text style={s.bold}>Sua chave Pix</Text>
        <Text style={s.muted}>{pixKey.pix_key ? `${pixKey.pix_key}. O passageiro paga direto nela no destino.` : 'Cadastre a chave do seu banco. O passageiro paga direto para você no destino.'}</Text>
        {editKey ? <>
          <Choice value={keyType} onChange={setKeyType} options={[['cpf', 'CPF'], ['phone', 'Celular']]} />
          <Choice value={keyType} onChange={setKeyType} options={[['email', 'E-mail'], ['random', 'Aleatória']]} />
          <Input placeholder={KEY_HINT[keyType]} autoCapitalize="none" keyboardType={KEY_BOARD[keyType]} value={key} onChangeText={setKey} />
          <Btn title={busy ? 'Salvando…' : 'Salvar chave'} disabled={busy} onPress={saveKey} />
          <Btn title="Voltar" secondary disabled={busy} onPress={() => setEditKey(false)} />
        </> : <Btn title={pixKey.pix_key ? 'Trocar chave' : 'Cadastrar chave Pix'} secondary={!!pixKey.pix_key} onPress={() => { setKey(''); setEditKey(true); }} />}
      </View>}
      <Text style={s.note}>A taxa é de {Number(w.commission_percent)}% por corrida.{pixKey?.direct ? ' Você recebe o valor cheio do passageiro, e a taxa sai do seu crédito.' : ' Em dinheiro, ela sai do seu crédito. Em Pix, já entra no saldo descontada.'}</Text>
      <Text style={s.heading}>Extrato</Text>
      {!entries.length && <Text style={s.muted}>Nada por aqui ainda.</Text>}
      {entries.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderColor: C.edge }}>
          <Icon name={e.amount > 0 ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'} color={e.amount > 0 ? C.green : C.muted} />
          <View style={{ flex: 1 }}><Text style={{ color: C.white }}>{KIND[e.kind]}</Text><Text style={{ color: C.muted, fontSize: 12 }}>{when(e.created_at)}{e.note ? ` · ${e.note}` : ''}</Text></View>
          <Text style={{ color: e.amount > 0 ? C.green : C.white, fontWeight: '800' }}>{e.amount > 0 ? '+' : '−'} {money(Math.abs(e.amount))}</Text>
        </View>
      ))}
    </Page>
  );
}
