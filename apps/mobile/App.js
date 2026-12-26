import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Image, Linking, Platform, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { googleEnabled, rpc, savedSession, signInWithGoogle, supabase } from './src/lib/supabase';
import { stopFollowing } from './src/lib/acompanha';
import { useOnline } from './src/lib/net';
import { stopTracking } from './src/lib/tracking';
import { loadPrefs, onPrefs } from './src/theme';
import { Btn, C, Connecting, Logo, Page, s } from './src/ui';
import Auth, { Complete } from './src/screens/Auth';
import Passenger from './src/screens/Passenger';
import Driver from './src/screens/Driver';
import Admin from './src/screens/Admin';
import Dialogs from './src/Dialog';
import Welcome from './src/screens/Welcome';
import Follow from './src/screens/Follow';
import { Mode } from './src/screens/Shared';

// Fonte limpa do Android (Roboto) em todo o app, mesmo se o celular da pessoa
// estiver com uma fonte manuscrita configurada no sistema.
Text.defaultProps = { ...(Text.defaultProps || {}), style: { fontFamily: 'Roboto' } };
TextInput.defaultProps = { ...(TextInput.defaultProps || {}), style: { fontFamily: 'Roboto' } };

function Root() {
  const { top } = useSafeAreaInsets();
  const [session, setSession] = useState(undefined), [profile, setProfile] = useState(null), [failed, setFailed] = useState(false), [mode, setMode] = useState(null), [opening, setOpening] = useState(true);
  const userId = session?.user.id;
  // tempo mínimo da abertura, para ela não piscar em internet rápida
  useEffect(() => { const t = setTimeout(() => setOpening(false), 900); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!supabase) return setSession(null);
    savedSession().then(setSession, () => setSession(null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((e, x) => { if (e !== 'INITIAL_SESSION') setSession(x); });
    return () => subscription.unsubscribe();
  }, []);
  const load = async () => {
    setFailed(false);
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (data) { setProfile(data); AsyncStorage.setItem('perfil-' + userId, JSON.stringify(data)).catch(() => {}); return; }
    // sem internet: abre com o último cadastro conhecido, sem deslogar
    const old = await AsyncStorage.getItem('perfil-' + userId).catch(() => null);
    old ? setProfile((p) => p || JSON.parse(old)) : setFailed(true);
  };
  useEffect(() => { setProfile(null); setMode(null); if (userId) { load(); (async () => {
    const wants = await AsyncStorage.getItem('quer-dirigir'); // o que tocou nas boas-vindas
    if (wants) { await AsyncStorage.setItem('quer-dirigir', ''); await AsyncStorage.setItem('modo-' + userId, wants === '0' || Platform.OS === 'web' ? 'passenger' : 'driver'); }
    const m = await AsyncStorage.getItem('modo-' + userId); setMode((x) => x || m);
  })().catch(() => {}); } }, [userId]);
  const changeMode = async (to) => {
    // o Safari para o GPS com a tela apagada: o passageiro ficaria esperando um motorista sumido
    if (Platform.OS === 'web' && to === 'driver') return Alert.alert('Motorista só no Android', 'Para dirigir, o celular precisa enviar a posição com a tela apagada, e o iPhone não permite isso nesta versão. Entre com esta mesma conta em um Android.');
    const side = to === 'driver' ? 'passenger_id' : 'driver_id';
    const { data, error } = await supabase.from('rides').select('id').eq(side, userId).in('status', ['requested', 'accepted', 'arrived', 'in_progress']).limit(1);
    if (error) throw new Error('Sem conexão. Tente de novo');
    if (data.length) throw new Error('Termine a corrida atual antes de trocar de modo');
    // cliente não fica rastreado nem recebe toque de corrida
    if (to === 'passenger') { if (profile.role === 'driver') await rpc('set_driver_online', { p_online: false }).catch(() => {}); await stopTracking().catch(() => {}); }
    await AsyncStorage.setItem('modo-' + userId, to); setMode(to);
  };
  const signOut = async () => {
    await stopFollowing().catch(() => {});
    // para o GPS antes de sair: depois do logout não há mais quem mande parar
    if (profile?.role === 'driver') { await rpc('set_driver_online', { p_online: false }).catch(() => {}); await stopTracking().catch(() => {}); }
    await supabase.auth.signOut({ scope: 'local' });
  };
  // sem conta aberta, começa sempre pelas boas-vindas. Quem escolhe dirigir já entra no cadastro de motorista depois de criar a conta
  const [first, setFirst] = useState(true), [start, setStart] = useState(null), [google, setGoogle] = useState(false);
  useEffect(() => { googleEnabled().then(setGoogle).catch(() => {}); }, []);
  useEffect(() => { if (userId) setFirst(true); }, [userId]); // ao sair da conta, volta para as boas-vindas
  const choose = (what) => {
    if (what === 'driver' && Platform.OS === 'web') return Alert.alert('Motorista só no Android', 'No iPhone dá para pedir corridas. Para dirigir, instale o aplicativo em um celular Android.');
    AsyncStorage.setItem('quer-dirigir', what === 'driver' ? '1' : what === 'passenger' ? '0' : '').catch(() => {});
    setStart(what === 'login' ? null : what); setFirst(false);
  };
  const support = async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    if (data?.support_whatsapp) Linking.openURL('https://wa.me/' + data.support_whatsapp);
  };
  const logo = <Logo size={34} style={{ marginBottom: 8 }} />;
  if (opening || session === undefined || (session && !profile && !failed)) return <Connecting />;
  if (!session) return first ? <Welcome onChoose={choose} onGoogle={() => (google ? signInWithGoogle().catch(() => Alert.alert('Não foi possível entrar com o Google', 'Tente de novo ou crie sua conta.')) : choose('login'))} /> : <Auth start={start} onBack={() => setFirst(true)} />;
  if (failed) return <Page title={logo} top={top}><Text style={s.muted}>Sem conexão com o servidor.</Text><Btn title="Tentar de novo" onPress={load} /><Btn title="Sair" secondary onPress={signOut} /></Page>;
  if (profile.is_blocked) return <Page title={logo} top={top}>
    <Text style={s.heading}>Conta bloqueada. Fale com o suporte.</Text><Btn title="Falar no WhatsApp" onPress={support} /><Btn title="Sair" secondary onPress={signOut} /></Page>;
  if (!profile.phone && profile.role !== 'admin') return <Page title={logo} top={top}><Complete profile={profile} onDone={load} onSignOut={signOut} /></Page>;
  const now = profile.role === 'admin' ? 'admin' : Platform.OS === 'web' ? 'passenger' : mode || profile.role;
  const Screen = { driver: Driver, admin: Admin }[now] || Passenger;
  return <Mode.Provider value={now === 'admin' ? null : { now, change: changeMode }}><Screen key={userId + now} userId={userId} profile={profile} onProfile={load} onSignOut={signOut} /></Mode.Provider>;
}

/** Faixa que aparece por cima de tudo quando o servidor para de responder. */
function Offline() {
  const { top } = useSafeAreaInsets();
  if (useOnline()) return null;
  return <View accessibilityLiveRegion="polite" pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: top + 5, paddingBottom: 7, backgroundColor: '#b3580a', alignItems: 'center', elevation: 30, zIndex: 30 }}>
    <Text style={{ color: '#fff', fontWeight: '800' }}>Sem internet, tentando reconectar…</Text></View>;
}

// link de acompanhar: .../app/#acompanhar=codigo
const following = Platform.OS === 'web' && (window.location.hash.match(/acompanhar=([0-9a-f]{64})/) || [])[1];

export default function App() {
  // trocar o tema redesenha tudo, sem fechar a tela em que a pessoa está
  const [, redraw] = useState(0);
  useEffect(() => { const off = onPrefs(() => redraw((n) => n + 1)); loadPrefs(); return off; }, []);
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}><StatusBar style="light" />{following ? <Follow token={following} /> : <Root />}<Offline /><Dialogs /></View>
    </SafeAreaProvider>
  );
}
