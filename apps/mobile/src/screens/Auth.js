import React, { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Text } from 'react-native';
import { googleEnabled, rpc, signInWithGoogle, supabase } from '../lib/supabase';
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
  otp_expired: 'Código errado ou vencido. Confira ou peça outro.',
  same_password: 'Essa já é a sua senha. Escolha outra.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
};
const translate = (e) => new Error(PT[e.code] || 'Não foi possível entrar. Confira a internet e tente de novo.');

export default function Auth() {
  const [signup, setSignup] = useState(false), [forgot, setForgot] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' });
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
    const { data, error } = await online(() => supabase.auth.signUp({
      email, password: f.password,
      options: { data: { full_name: f.name.trim(), phone: f.phone } },
    }));
    if (error) throw translate(error);
    if (!data.session) { setSignup(false); Alert.alert('Confirme seu e-mail', 'Abra o link que enviamos e depois entre no app.'); }
  });

  if (forgot) return <Forgot start={f.email} onBack={() => setForgot(false)} />;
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
      </>}
      <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set('email')} />
      <Input placeholder="Senha" secureTextEntry value={f.password} onChangeText={set('password')} />
      <Btn title={busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar'} secondary={google} disabled={busy} onPress={submit} />
      {!signup && <Text accessibilityRole="button" onPress={() => setForgot(true)} style={{ color: C.white, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 12 }}>Esqueci minha senha</Text>}
      <Btn title={signup ? 'Já tenho conta' : 'Criar conta'} secondary onPress={() => setSignup(!signup)} />
    </>
  );
}

/** Senha nova pelo código enviado ao e-mail. */
function Forgot({ start, onBack }) {
  const [email, setEmail] = useState(start.trim()), [sent, setSent] = useState(false), [code, setCode] = useState(''), [pass, setPass] = useState(''), [again, setAgain] = useState('');
  const [busy, run] = useAction();
  const help = async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    Linking.openURL(`https://wa.me/${data?.support_whatsapp || '5591920008379'}?text=${encodeURIComponent('Esqueci a senha da minha conta no FORNOS GO. Meu e-mail é: ' + email.trim())}`);
  };
  const send = () => run(async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Informe o e-mail da sua conta');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error?.code?.startsWith('over_')) throw new Error('Espere 1 minuto para pedir outro código.');
    if (error) return Alert.alert('Não foi possível enviar o e-mail', 'Fale com o suporte, a gente resolve por lá.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Abrir WhatsApp', onPress: help }]);
    setSent(true);
  });
  const save = () => run(async () => {
    if (code.length < 6) throw new Error('Digite o código que chegou no seu e-mail');
    if (pass.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
    if (pass !== again) throw new Error('As duas senhas estão diferentes');
    const check = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: 'recovery' });
    if (check.error) throw translate(check.error);
    const { error } = await supabase.auth.updateUser({ password: pass });
    if (error) throw translate(error);
    Alert.alert('Senha trocada', 'Você já entrou na sua conta.');
  });
  return (
    <>
      <Text style={s.heading}>Trocar a senha</Text>
      {!sent ? <>
        <Text style={s.muted}>Digite o e-mail da sua conta. Vamos mandar um código para ele.</Text>
        <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Btn title={busy ? 'Enviando…' : 'Enviar código'} disabled={busy} onPress={send} />
      </> : <>
        <Text style={s.muted}>Se existir uma conta com {email.trim()}, o código chega em instantes. Olhe também o spam.</Text>
        <Input placeholder="Código do e-mail" keyboardType="number-pad" maxLength={8} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} />
        <Input placeholder="Senha nova" secureTextEntry value={pass} onChangeText={setPass} />
        <Input placeholder="Repita a senha nova" secureTextEntry value={again} onChangeText={setAgain} />
        <Btn title={busy ? 'Salvando…' : 'Salvar senha nova'} disabled={busy} onPress={save} />
        <Btn title="Mandar outro código" secondary disabled={busy} onPress={send} />
      </>}
      <Text accessibilityRole="button" onPress={help} style={{ color: C.muted, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 12 }}>Não chegou? Fale no WhatsApp</Text>
      <Btn title="Voltar" secondary disabled={busy} onPress={onBack} />
    </>
  );
}

/** Quem entrou pelo Google ainda precisa dizer o telefone. */
export function Complete({ profile, onDone, onSignOut }) {
  const [f, setF] = useState({ name: profile.full_name || '', phone: '', role: profile.role }), [busy, run] = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => run(async () => { await rpc('complete_profile', { p_name: f.name, p_phone: f.phone, p_role: f.role }); await onDone(); });
  return (
    <>
      <Text style={s.heading}>Falta pouco</Text>
      <Text style={s.muted}>Confirme seu nome e telefone. Para trabalhar como motorista, depois é só abrir o Menu.</Text>
      <Input placeholder="Nome completo" value={f.name} onChangeText={set('name')} />
      <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
      <Btn title={busy ? 'Salvando…' : 'Continuar'} disabled={busy} onPress={save} />
      <Btn title="Sair" secondary disabled={busy} onPress={onSignOut} />
    </>
  );
}
