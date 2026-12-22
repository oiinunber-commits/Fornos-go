import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { rpc } from '../lib/supabase';
import { ACCENTS, HOME_CITY, prefs, setPrefs } from '../theme';
import { C, Choice, Icon, s, Sheet } from '../ui';

const Title = ({ children }) => <Text style={{ color: C.white, fontSize: 17, fontWeight: '800', marginTop: 18, marginBottom: 6 }}>{children}</Text>;

/** Cidade, tema e cor. Fica guardado neste celular. */
export default function Settings({ city, onClose }) {
  const [cities, setCities] = useState([HOME_CITY]);
  useEffect(() => { if (city) rpc('service_cities').then((list) => setCities([HOME_CITY, ...list.filter((c) => c.name.trim().toLowerCase() !== 'paragominas')]), () => {}); }, []);
  const option = (on, icon, title, detail, press) => (
    <TouchableOpacity key={title} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={press} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 }}>
      <Icon name={icon} color={C.muted} />
      <View style={{ flex: 1 }}><Text style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{title}</Text>{!!detail && <Text style={{ color: C.muted, marginTop: 2 }}>{detail}</Text>}</View>
      <Icon name={on ? 'radiobox-marked' : 'radiobox-blank'} color={on ? C.ink : C.muted} />
    </TouchableOpacity>);
  return (
    <Sheet title="Configurações" onClose={onClose}>
      {city && <>
        <Title>Cidade</Title>
        {option(!prefs.city, 'crosshairs-gps', 'Automática', 'Usa a cidade onde você está', () => setPrefs({ city: null }))}
        {cities.map((c) => option(prefs.city?.name === c.name, 'city', c.name, null, () => setPrefs({ city: { name: c.name, lat: Number(c.lat), lng: Number(c.lng) } })))}
        <Text style={[s.note, { marginTop: 2 }]}>Escolha a cidade se o GPS estiver desligado ou se for pedir corrida para alguém de lá.</Text>
      </>}
      <Title>Tema</Title>
      <Choice options={[['dark', 'Escuro'], ['light', 'Claro']]} value={prefs.mode} onChange={(mode) => setPrefs({ mode })} />
      <Title>Cor do aplicativo</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 4 }}>
        {ACCENTS.map(([id, name, color]) => { const on = prefs.accent === id; return (
          <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={() => setPrefs({ accent: id })} style={{ width: '33.3%', alignItems: 'center' }}>
            <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: color, borderWidth: 3, borderColor: on ? C.white : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on && <Icon name="check-bold" color="#fff" />}</View>
            <Text style={{ color: on ? C.white : C.muted, fontWeight: on ? '800' : '500', marginTop: 5 }}>{name}</Text>
          </TouchableOpacity>); })}
      </View>
      <Text style={s.note}>O mapa e o botão de emergência não mudam.</Text>
    </Sheet>
  );
}
