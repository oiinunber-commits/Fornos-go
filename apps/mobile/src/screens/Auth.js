import React, { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Text } from 'react-native';
import { googleEnabled, rpc, signInWithGoogle, supabase } from '../lib/supabase';
import { Birth, readBirth } from './Details';
import { Btn, C, Connecting, Input, s, useAction } from '../ui';

const PT = {
  user_already_exists: 'Este e-mail já tem conta. Toque em "Já tenho conta" para entrar.',
  email_exists: 'Este e-mail já tem conta. Toque em "Já tenho conta" para entrar.',
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres.',
  email_address_invalid: 'E-mail inválido.',
  validation_failed: 'Confira o e-mail e a senha.',
  over_email_send_rate_limit: 'Muitos cadastros agora. Tente de novo mais tarde.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
};
const translate = (e) => new Error(PT[e.code] || 'Não foi possível entrar. Confira a internet e tente de novo.');

export default function Auth() {
  const [signup, setSignup] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', birth: '', email: '', password: '' });
  const [busy, run] = useAction(), [google, setGoogle] = useState(false), [wait, setWait] = useState(false);
  const online = async (fn) => { setWait(true); try { return await fn(); } finally { setWait(false); } };
  useEffect(() => { googleEnabled().then(setGoogle).catch(() => {}); }, []);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const submit = () => run(async () => {
    if (!supabase) throw new Error('Preencha as variáveis do Supabase no arquivo .env e reinicie o Expo.');
    const email = f.email.trim();
    if (!signup) {
      const { error } = await online(() => supabase.auth.signInWithPassword({ email, password: f.password }));
      if (error) throw translate(error);
      return;
    }
    if (f.name.trim().length < 2) throw new Error('Informe seu nome');
    if (f.phone.replace(/\D/g, '').length < 10) throw new Error('Informe o telefone com DDD');
    const birth_date = readBirth(f.birth);
    const { data, error } = await online(() => supabase.auth.signUp({
      email, password: f.password,
      options: { data: { full_name: f.name.trim(), phone: f.phone, birth_date } },
    }));
    if (error) throw translate(error);
    if (!data.session) { setSignup(false); Alert.alert('Confirme seu e-mail', 'Abra o link que enviamos e depois entre no app.'); }
  });

  const ask = async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    Linking.openURL(`https://wa.me/${data?.support_whatsapp || '5591920008379'}?text=${encodeURIComponent('Esqueci a senha da minha conta no FORNOS GO. Meu e-mail é: ' + f.email.trim())}`);
  };
  // com o Google a pessoa entra na mesma conta, sem precisar da senha
  const forgot = () => (google ? Alert.alert('Entre pelo Google', 'Use o mesmo e-mail da sua conta e entre sem senha.', [{ text: 'Falar no WhatsApp', onPress: ask }, { text: 'Continuar com Google', onPress: () => run(() => online(signInWithGoogle)) }]) : ask());
  return (
    <>
      <Modal visible={wait} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}><Connecting /></Modal>
      <Text style={s.muted}>Sua corrida de moto ou carro</Text>
      <Text style={s.heading}>{signup ? 'Criar conta' : 'Acesse sua conta'}</Text>
      {google && <>
        <Btn title="Continuar com Google" disabled={busy} onPress={() => run(() => online(signInWithGoogle))} />
        <Text style={[s.muted, { textAlign: 'center', marginVertical: 8 }]}>ou com e-mail</Text>
      </>}
      {signup && <>
        <Text style={s.muted}>Uma conta só, para pedir corridas e também para dirigir.</Text>
        <Input placeholder="Nome completo" value={f.name} onChangeText={set('name')} />
        <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
        <Birth value={f.birth} onChange={set('birth')} />
      </>}
      <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set('email')} />
      <Input placeholder="Senha" secureTextEntry value={f.password} onChangeText={set('password')} />
      <Btn title={busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar'} secondary={google} disabled={busy} onPress={submit} />
      {!signup && <Text accessibilityRole="button" onPress={forgot} style={{ color: C.white, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 12 }}>Esqueci minha senha</Text>}
      <Btn title={signup ? 'Já tenho conta' : 'Criar conta'} secondary onPress={() => setSignup(!signup)} />
    </>
  );
}

/** Quem entrou pelo Google ainda precisa dizer o telefone. */
export function Complete({ profile, onDone, onSignOut }) {
  const [f, setF] = useState({ name: profile.full_name || '', phone: '', birth: '', role: profile.role }), [busy, run] = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => run(async () => { const birth = readBirth(f.birth); await rpc('save_my_details', { p_birth: birth, p_address: null, p_emergency_name: null, p_emergency_phone: null }); await rpc('complete_profile', { p_name: f.name, p_phone: f.phone, p_role: f.role }); await onDone(); });
  return (
    <>
      <Text style={s.heading}>Falta pouco</Text>
      <Text style={s.muted}>Confirme seu nome, telefone e nascimento. Para trabalhar como motorista, depois é só abrir o Menu.</Text>
      <Input placeholder="Nome completo" value={f.name} onChangeText={set('name')} />
      <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
      <Birth value={f.birth} onChange={set('birth')} />
      <Btn title={busy ? 'Salvando…' : 'Continuar'} disabled={busy} onPress={save} />
      <Btn title="Sair" secondary disabled={busy} onPress={onSignOut} />
    </>
  );
}
