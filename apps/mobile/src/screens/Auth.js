import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, Image, Linking, Modal, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { googleEnabled, rpc, signInWithGoogle, supabase } from '../lib/supabase';
import { Birth, readBirth } from './Details';
import { ART, Btn, C, Connecting, Icon, Input, s, useAction } from '../ui';

const PT = {
  user_already_exists: 'Este e-mail já tem conta. Volte e toque em "Entrar".',
  email_exists: 'Este e-mail já tem conta. Volte e toque em "Entrar".',
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres.',
  email_address_invalid: 'E-mail inválido.',
  validation_failed: 'Confira o e-mail e a senha.',
  over_email_send_rate_limit: 'Muitos cadastros agora. Tente de novo mais tarde.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
};
const translate = (e) => new Error(PT[e.code] || 'Não foi possível entrar. Confira a internet e tente de novo.');

const Field = ({ icon, right, ...props }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderColor: C.secondLine, borderWidth: 1, borderRadius: 26, marginVertical: 6, paddingLeft: 14 }}>
    <Icon name={icon} color={C.muted} /><TextInput placeholderTextColor={C.hint} {...props} style={{ flex: 1, minWidth: 0, color: C.white, fontSize: 16, paddingVertical: 15, paddingHorizontal: 12, outlineStyle: Platform.OS === 'web' ? 'none' : undefined }} />{right}
  </View>);

export default function Auth({ start = null, onBack }) {
  const [signup, setSignup] = useState(!!start), [see, setSee] = useState(false);
  const { width, height } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets(), tall = signup ? 120 : Math.min(150, height * 0.19);
  const [f, setF] = useState({ name: '', phone: '', birth: '', email: '', password: '' });
  const [busy, run] = useAction(), [google, setGoogle] = useState(false), [wait, setWait] = useState(false);
  const online = async (fn) => { setWait(true); try { return await fn(); } finally { setWait(false); } };
  useEffect(() => { googleEnabled().then(setGoogle).catch(() => {}); }, []);
  useEffect(() => { const h = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => h.remove(); }, []);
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
    Linking.openURL(`https://wa.me/${data?.support_whatsapp || '5591920008379'}?text=${encodeURIComponent('Esqueci a senha da minha conta no AEL. Meu e-mail é: ' + f.email.trim())}`);
  };
  // com o Google a pessoa entra na mesma conta, sem precisar da senha
  const forgot = () => (google ? Alert.alert('Entre pelo Google', 'Use o mesmo e-mail da sua conta e entre sem senha.', [{ text: 'Falar no WhatsApp', onPress: ask }, { text: 'Continuar com Google', onPress: () => run(() => online(signInWithGoogle)) }]) : ask());
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}><Image source={ART.start} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%' }} />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: top + 12 }} keyboardShouldPersistTaps="handled">
      <Modal visible={wait} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}><Connecting /></Modal>
      <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" fadeDuration={0} style={{ width: '100%', height: tall }} />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar" onPress={onBack} style={{ position: 'absolute', top: top + 8, left: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: '#08090a', borderWidth: 1, borderColor: '#5b5e66', alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-left" color="#fff" /></TouchableOpacity>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: bottom + 24, marginTop: 16 }}>
      <Text style={{ color: C.white, fontSize: 32, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center' }}>{signup ? (start === 'driver' ? 'Conta de motorista' : start === 'passenger' ? 'Conta de cliente' : 'Crie sua conta') : 'Entre na sua conta'}</Text>
      <Text style={{ color: C.muted, fontSize: 15, textAlign: 'center', marginTop: 4, marginBottom: 16 }}>{signup ? (start === 'driver' ? 'Primeiro crie a conta. Depois mande os dados da moto ou do carro.' : start === 'passenger' ? 'Para pedir moto, carro e entrega.' : 'Uma conta só, para pedir e para dirigir.') : 'Moto, carro e entrega na sua cidade.'}</Text>
      {google && <>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continuar com o Google" disabled={busy} onPress={() => run(() => online(signInWithGoogle))} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 30, borderWidth: 1, borderColor: '#d8d8de', padding: 15, opacity: busy ? 0.5 : 1 }}>
          <Icon name="google" color="#4285f4" /><Text style={{ color: '#1f1f1f', fontWeight: '800', fontSize: 16 }}>Continuar com o Google</Text></TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 14 }}><View style={{ flex: 1, height: 1, backgroundColor: C.secondLine }} /><Text style={{ color: C.muted }}>ou com e-mail</Text><View style={{ flex: 1, height: 1, backgroundColor: C.secondLine }} /></View>
      </>}
      {signup && <>
        <Field icon="account-outline" placeholder="Nome completo" value={f.name} onChangeText={set('name')} />
        <Field icon="phone-outline" placeholder="Telefone com DDD" keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} />
        <Birth value={f.birth} onChange={set('birth')} />
      </>}
      <Field icon="email-outline" placeholder="E-mail" autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set('email')} />
      <Field icon="lock-outline" placeholder="Senha" secureTextEntry={!see} autoCapitalize="none" value={f.password} onChangeText={set('password')}
        right={<TouchableOpacity accessibilityRole="button" accessibilityLabel={see ? 'Esconder a senha' : 'Mostrar a senha'} onPress={() => setSee(!see)} style={{ padding: 14 }}><Icon name={see ? 'eye-off-outline' : 'eye-outline'} color={C.muted} /></TouchableOpacity>} />
      {!signup && <Text accessibilityRole="button" onPress={forgot} style={{ color: C.ink, fontWeight: '700', textAlign: 'right', paddingVertical: 10 }}>Esqueci minha senha</Text>}
      <Btn title={busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar'} disabled={busy} onPress={submit} arrow glow />
      <Text accessibilityRole="button" onPress={() => setSignup(!signup)} style={{ color: C.white, textAlign: 'center', paddingVertical: 18, fontSize: 15 }}>{signup ? 'Já tem conta? ' : 'Não tem conta? '}<Text style={{ color: C.ink, fontWeight: '800' }}>{signup ? 'Entrar' : 'Criar conta'}</Text></Text>
      </View>
    </ScrollView></View>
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
