import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { rpc, supabase } from './src/lib/supabase';
import { stopTracking } from './src/lib/tracking';
import { Btn, C, Page, s } from './src/ui';
import Auth, { Complete } from './src/screens/Auth';
import Passenger from './src/screens/Passenger';
import Driver from './src/screens/Driver';
import Admin from './src/screens/Admin';

function Root() {
  const { top } = useSafeAreaInsets();
  const [session, setSession] = useState(undefined), [profile, setProfile] = useState(null), [failed, setFailed] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!supabase) return setSession(null);
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, x) => setSession(x));
    return () => subscription.unsubscribe();
  }, []);
  const load = async () => {
    setFailed(false);
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    data ? setProfile(data) : setFailed(true);
  };
  useEffect(() => { setProfile(null); if (userId) load(); }, [userId]);
  const signOut = async () => {
    // para o GPS antes de sair: depois do logout não há mais quem mande parar
    if (profile?.role === 'driver') { await rpc('set_driver_online', { p_online: false }).catch(() => {}); await stopTracking().catch(() => {}); }
    await supabase.auth.signOut({ scope: 'local' });
  };
  const support = async () => {
    const { data } = await supabase.from('platform_settings').select('support_whatsapp').single();
    if (data?.support_whatsapp) Linking.openURL('https://wa.me/' + data.support_whatsapp);
  };
  const logo = <Text style={s.logo}>FORNOS <Text style={{ color: C.red }}>GO</Text></Text>;
  if (session === undefined || (session && !profile && !failed)) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{logo}<ActivityIndicator color={C.red} size="large" /></View>;
  if (!session) return <Page title={logo} top={top}><Auth /></Page>;
  if (failed) return <Page title={logo} top={top}><Text style={s.muted}>Sem conexão com o servidor.</Text><Btn title="Tentar de novo" onPress={load} /><Btn title="Sair" secondary onPress={signOut} /></Page>;
  if (profile.is_blocked) return <Page title={logo} top={top}>
    <Text style={s.heading}>Conta bloqueada. Fale com o suporte.</Text><Btn title="Falar no WhatsApp" onPress={support} /><Btn title="Sair" secondary onPress={signOut} /></Page>;
  if (!profile.phone && profile.role !== 'admin') return <Page title={logo} top={top}><Complete profile={profile} onDone={load} onSignOut={signOut} /></Page>;
  const Screen = { driver: Driver, admin: Admin }[profile.role] || Passenger;
  return <Screen key={userId} userId={userId} profile={profile} onProfile={load} onSignOut={signOut} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}><StatusBar style="light" /><Root /></View>
    </SafeAreaProvider>
  );
}
