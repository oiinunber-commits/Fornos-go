import React, { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { rpc, supabase } from './src/lib/supabase';
import { stopTracking } from './src/lib/tracking';
import { ScrollLock } from './src/RideMap';
import { Btn, C, s } from './src/ui';
import Auth from './src/screens/Auth';
import Passenger from './src/screens/Passenger';
import Driver from './src/screens/Driver';

export default function App() {
  const [session, setSession] = useState(null), [profile, setProfile] = useState(null), [failed, setFailed] = useState(false);
  const [mapTouched, setMapTouched] = useState(false);
  const userId = session?.user.id;
  useEffect(() => {
    if (!supabase) return;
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
    await supabase.auth.signOut();
  };

  return (
    <SafeAreaProvider><ScrollLock.Provider value={setMapTouched}><SafeAreaView style={s.container}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={s.body} scrollEnabled={!mapTouched} keyboardShouldPersistTaps="handled">
        <Text style={s.logo}>FORNOS <Text style={{ color: C.red }}>GO</Text></Text>
        {!session ? <Auth /> : failed ? <Btn title="Sem conexão. Tentar de novo" onPress={load} /> : !profile ? <Text style={s.muted}>Carregando…</Text> : <>
          <Text style={s.muted}>Olá, {profile.full_name || profile.email}</Text>
          {profile.is_blocked ? <Text style={s.heading}>Conta bloqueada. Fale com o suporte.</Text>
            : profile.role === 'driver' ? <Driver userId={userId} />
            : profile.role === 'passenger' ? <Passenger userId={userId} />
            : <Text style={s.heading}>Use o painel web para administrar.</Text>}
        </>}
        {session && <Btn title="Sair" secondary onPress={signOut} />}
      </ScrollView>
    </SafeAreaView></ScrollLock.Provider></SafeAreaProvider>
  );
}
