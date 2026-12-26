import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { TouchableOpacity } from '../Toque';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createPix, rpc, supabase } from '../lib/supabase';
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
  const bal = Number(w.balance), fee = Number(w.app_fee ?? 0.5), waiting = payout?.status === 'requested';
  const open = (m) => { setMode(mode === m ? null : m); setPix(null); setAmount(m === 'out' ? bal.toFixed(2).replace('.', ',') : ''); };
  const topup = (v) => run(async () => { if (!v) throw new Error('Informe o valor'); setPix(await createPix({ topup: v })); });
  const ask = () => run(async () => {
    const v = parseMoney(amount); if (!v) throw new Error('Informe o valor');
    await rpc('request_payout', { p_amount: v, p_pix_key: key }); setMode(null); await load();
    Alert.alert('Saque pedido', 'Você recebe por Pix depois que o administrador fizer o pagamento.');
  });
  const saveKey = () => run(async () => { await rpc('set_pix_key', { p_type: keyType, p_key: key }); setEditKey(false); setKey(''); await load(); });
  return (
    <Page title={<></>} top={top}>
      <Week />
      <View style={{ backgroundColor: '#101c0d', borderRadius: 28, padding: 20, marginTop: 12, overflow: 'hidden', elevation: 3, shadowColor: '#101c0d', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        <View style={{ position: 'absolute', top: -70, right: -50, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(246,245,239,0.07)' }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ color: '#d8dcc6', fontSize: 15, fontWeight: '600' }}>{pixKey?.direct ? 'Saldo em crédito' : 'Seu saldo'}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: bal < 0 ? '#ffb3ab' : '#f6f5ef', fontSize: 42, fontWeight: '900', marginTop: 4 }}>{money(bal)}</Text>
          </View>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: 'rgba(246,245,239,0.13)', alignItems: 'center', justifyContent: 'center' }}><Icon name="wallet" size={30} color="#e8edd9" /></View>
        </View>
        {w.cash_limit != null && fee > 0 && <Text style={{ color: '#c9d6a8', marginTop: 4, marginBottom: 6 }}>{bal >= fee
          ? `Crédito para as taxas: cobre ${Math.floor(bal / fee)} ${Math.floor(bal / fee) === 1 ? 'corrida' : 'corridas'}.` : 'Recarregue para receber corridas.'}</Text>}
        <TouchableOpacity accessibilityRole="button" onPress={() => open('in')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#e8edd9', borderRadius: 18, paddingVertical: 17, marginTop: 10 }}>
          <Icon name="qrcode" color="#101c0d" /><Text style={{ color: '#101c0d', fontSize: 17, fontWeight: '900' }}>{mode === 'in' ? 'Fechar recarga' : 'Recarregar com Pix'}</Text>
        </TouchableOpacity>
        {!pixKey?.direct && <TouchableOpacity accessibilityRole="button" disabled={waiting || bal < Number(w.min_payout)} onPress={() => open('out')} style={{ alignItems: 'center', borderWidth: 1, borderColor: 'rgba(246,245,239,0.4)', borderRadius: 18, paddingVertical: 14, marginTop: 9, opacity: waiting || bal < Number(w.min_payout) ? 0.5 : 1 }}>
          <Text style={{ color: '#f6f5ef', fontWeight: '800' }}>Sacar</Text>
        </TouchableOpacity>}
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
        {waiting && <Text style={[s.bold, { color: '#f6f5ef', marginTop: 10 }]}>Saque de {money(payout.amount)} aguardando pagamento.</Text>}
        {payout?.status === 'rejected' && <Text style={[s.muted, { color: '#c9d6a8', marginTop: 10 }]}>Último saque devolvido: {payout.note}</Text>}
      </View>
      {pixKey?.direct && <View style={{ backgroundColor: '#101c0d', borderRadius: 28, padding: 20, marginTop: 12, elevation: 3, shadowColor: '#101c0d', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(246,245,239,0.14)', alignItems: 'center', justifyContent: 'center' }}><Icon name="qrcode" color="#e8edd9" /></View>
          <Text style={[s.bold, { marginBottom: 0, color: '#d8dcc6' }]}>Chave Pix</Text>
        </View>
        <Text style={{ color: '#f6f5ef', fontSize: 16, fontWeight: '700', marginBottom: 4 }}>{pixKey.pix_key || 'Cadastre a chave do seu banco'}</Text>
        <Text style={{ color: '#c9d6a8', marginBottom: 10 }}>O passageiro paga direto nela no destino.</Text>
        {editKey ? <>
          <Choice value={keyType} onChange={setKeyType} options={[['cpf', 'CPF'], ['phone', 'Celular']]} />
          <Choice value={keyType} onChange={setKeyType} options={[['email', 'E-mail'], ['random', 'Aleatória']]} />
          <Input placeholder={KEY_HINT[keyType]} autoCapitalize="none" keyboardType={KEY_BOARD[keyType]} value={key} onChangeText={setKey} />
          <Btn title={busy ? 'Salvando…' : 'Salvar chave'} disabled={busy} onPress={saveKey} />
          <Btn title="Voltar" secondary disabled={busy} onPress={() => setEditKey(false)} />
        </> : <View style={{ flexDirection: 'row', gap: 9 }}>
          {!!pixKey.pix_key && <TouchableOpacity accessibilityRole="button" onPress={() => Clipboard.setStringAsync(pixKey.pix_key).then(() => Alert.alert('Chave copiada', 'Sua chave Pix foi copiada.'))} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderColor: 'rgba(246,245,239,0.4)', borderRadius: 16, paddingVertical: 13 }}>
            <Icon name="content-copy" size={19} color="#f6f5ef" /><Text style={{ color: '#f6f5ef', fontWeight: '800' }}>Copiar</Text>
          </TouchableOpacity>}
          <TouchableOpacity accessibilityRole="button" onPress={() => { setKey(''); setEditKey(true); }} style={{ flex: 1, alignItems: 'center', backgroundColor: '#e8edd9', borderRadius: 16, paddingVertical: 13 }}>
            <Text style={{ color: '#101c0d', fontWeight: '900' }}>{pixKey.pix_key ? 'Trocar chave' : 'Cadastrar chave Pix'}</Text>
          </TouchableOpacity>
        </View>}
      </View>}
      <Text style={s.note}>Você recebe o valor da corrida cheio. A taxa de {money(fee)} por corrida já vem no preço que o passageiro paga{pixKey?.direct ? ' e sai do seu crédito.' : ': em dinheiro ela sai do seu crédito, e no Pix pela plataforma ela já vem separada.'}</Text>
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
