import React, { useState } from 'react';
import { Alert, Text } from 'react-native';
import { supabase } from '../lib/supabase';
import { Btn, Choice, Input, s, useAction } from '../ui';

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
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '', role: 'passenger' });
  const [busy, run] = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const submit = () => run(async () => {
    if (!supabase) throw new Error('Preencha as variáveis do Supabase no arquivo .env e reinicie o Expo.');
    const email = f.email.trim();
    if (!signup) {
      const { error } = await supabase.auth.signInWithPassword({ email, password: f.password });
      if (error) throw translate(error);
      return;
    }
    if (f.name.trim().length < 2) throw new Error('Informe seu nome');
    if (f.phone.replace(/\D/g, '').length < 10) throw new Error('Informe o telefone com DDD');
    const { data, error } = await supabase.auth.signUp({
      email, password: f.password,
      options: { data: { full_name: f.name.trim(), phone: f.phone, requested_role: f.role } },
    });
    if (error) throw translate(error);
    if (!data.session) { setSignup(false); Alert.alert('Confirme seu e-mail', 'Abra o link que enviamos e depois entre no app.'); }
  });

  return (
    <>
      <Text style={s.muted}>Sua corrida de moto ou carro</Text>
      <Text style={s.heading}>{signup ? 'Criar conta' : 'Acesse sua conta'}</Text>
      {signup && <>
        <Choice value={f.role} onChange={set('role')} options={[['passenger', 'Passageiro'], ['driver', 'Motorista']]} />
        <Input placeholder="Nome completo" value={f.name} onChangeText={set('name')} />
        <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
      </>}
      <Input placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set('email')} />
      <Input placeholder="Senha" secureTextEntry value={f.password} onChangeText={set('password')} />
      <Btn title={busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar'} disabled={busy} onPress={submit} />
      <Btn title={signup ? 'Já tenho conta' : 'Criar conta'} secondary onPress={() => setSignup(!signup)} />
    </>
  );
}
