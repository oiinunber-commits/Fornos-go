import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, View } from 'react-native';
import { Text } from '../Texto';
import { TouchableOpacity } from '../Toque';
import { getPhoto, SELFIE } from '../lib/foto';
import { photoUrl, rpc, supabase, uploadDocument } from '../lib/supabase';
import { Btn, C, Icon, Input, s, Sheet, useAction } from '../ui';

export const myDetails = async (id) => { const { data, error } = await supabase.from('client_details').select('*').eq('user_id', id).maybeSingle(); if (error) throw error; return data || {}; };

const show = (iso) => (iso || '').split('-').reverse().join('/');
/** Vai pondo as barras enquanto a pessoa digita: 05051990 vira 05/05/1990. */
export const mask = (v) => { const n = v.replace(/\D/g, '').slice(0, 8); return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'); };
/** Confere a data e a idade. Devolve no formato do banco. */
export function readBirth(text) {
  const [d, m, y] = text.split('/').map(Number), t = new Date(y, m - 1, d), now = new Date();
  if (!/^\d\d\/\d\d\/\d{4}$/.test(text) || t.getDate() !== d || t.getMonth() !== m - 1 || y < 1901 || t > now) throw new Error('Confira a data de nascimento. Exemplo: 05/08/1990');
  if (new Date(y + 18, m - 1, d) > now) throw new Error('O AEL é para maiores de 18 anos. Peça para um responsável chamar a corrida');
  return text.split('/').reverse().join('-');
}
export const Birth = ({ value, onChange }) => <Input placeholder="Data de nascimento (dia/mês/ano)" accessibilityLabel="Data de nascimento" keyboardType="number-pad" maxLength={10} value={value} onChangeText={(v) => onChange(mask(v))} />;

/** Dados do cliente. `first`: aberta sozinha na primeira vez, com a opção de deixar para depois. */
export default function Details({ userId, first, onClose }) {
  const [f, setF] = useState(null), [saved, setSaved] = useState({}), [photo, setPhoto] = useState(null), [busy, run] = useAction(), [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); return myDetails(userId).then((x) => { setSaved(x); setF({ birth: '', address: x.address || '', name: x.emergency_name || '', phone: x.emergency_phone || '' }); if (x.photo_path) photoUrl(x.photo_path).then(setPhoto, () => {}); }, () => setFailed(true)); };
  useEffect(() => { load(); }, []);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const pick = () => run(async () => {
    const file = await getPhoto(SELFIE); if (!file) return;
    const prev = photo;
    setPhoto(file.base64 ? `data:${file.mimeType};base64,${file.base64}` : file.uri);
    try {
      const path = await uploadDocument(userId, 'cliente', file);
      await rpc('set_client_photo', { p_path: path });
      setPhoto(await photoUrl(path));
    } catch (e) {
      setPhoto(prev);
      throw e;
    }
  });
  const save = () => run(async () => {
    await rpc('save_my_details', { p_birth: f.birth ? readBirth(f.birth) : null, p_address: f.address, p_emergency_name: f.name, p_emergency_phone: f.phone });
    Alert.alert('Dados salvos'); onClose();
  });
  return (
    <Sheet title={first ? 'Complete seu cadastro' : 'Meus dados'} onClose={onClose}>
      {failed ? <Btn title="Sem conexão. Tentar de novo" onPress={load} /> : !f ? <ActivityIndicator color={C.white} style={{ margin: 30 }} /> : <>
        {first && <Text style={s.muted}>Leva um minuto e deixa a corrida mais segura. Nada aqui é obrigatório.</Text>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Tirar ou escolher foto" disabled={busy} onPress={pick} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: C.ink, backgroundColor: C.tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {photo ? <Image source={{ uri: photo }} onError={() => setPhoto(null)} style={{ width: 72, height: 72 }} /> : <Icon name="camera-plus" size={28} />}
          </View>
          <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: '800', fontSize: 16 }}>{busy ? 'Enviando foto…' : photo ? 'Trocar foto' : 'Colocar sua foto'}</Text><Text style={{ color: C.muted, marginTop: 2 }}>Só o motorista da sua corrida vê, para te reconhecer.</Text></View>
        </TouchableOpacity>
        {saved.birth_date ? <Text style={[s.muted, { marginTop: 6 }]}>Nascimento: {show(saved.birth_date)}</Text> : <Birth value={f.birth} onChange={set('birth')} />}
        <Input placeholder="Seu endereço (rua, número e bairro)" maxLength={200} value={f.address} onChangeText={set('address')} />
        <Text style={s.note}>O motorista não vê o seu endereço.</Text>
        <Text style={[s.bold, { marginTop: 14 }]}>Contato de emergência</Text>
        <Input placeholder="Nome (ex.: mãe, esposa)" maxLength={80} value={f.name} onChangeText={set('name')} />
        <Input placeholder="Telefone do contato com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
        <Text style={s.note}>Fica no botão Ajuda durante a corrida, para você ligar com um toque.</Text>
        <Btn title={busy ? 'Aguarde…' : 'Salvar'} disabled={busy} onPress={save} />
        {first && <Btn title="Agora não" secondary disabled={busy} onPress={onClose} />}
      </>}
    </Sheet>
  );
}
