import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { Text, TextInput } from './Texto';
import { TouchableOpacity } from './Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { searchPlaces } from './lib/places';
import { landmarks, nomeCerto } from './lib/pontos';
import { supabase } from './lib/supabase';
import { Bar, C, Icon, PlaceRow, s } from './ui';

export const short = (p) => { const [a, ...b] = nomeCerto(p?.text, p).split(', '); return [a, b.join(', ')]; };

/** Tela cheia de busca: o teclado nunca cobre os resultados. */
export default function SearchScreen({ field, near, recents, favorites, onPick, onMap, onClose }) {
  const [text, setText] = useState(''), [list, setList] = useState(null), [loading, setLoading] = useState(false);
  const nearRef = useRef(near); nearRef.current = near;
  const { top } = useSafeAreaInsets(), [support, setSupport] = useState(null);
  useEffect(() => { supabase.from('platform_settings').select('support_whatsapp').single().then(({ data }) => setSupport(data?.support_whatsapp)); }, []);
  useEffect(() => {
    if (text.trim().length < 3) { setList(null); setLoading(false); return; }
    const ctl = new AbortController(); setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchPlaces(text, nearRef.current, ctl.signal).catch(() => []);
      if (!ctl.signal.aborted) { setList(r); setLoading(false); }
    }, 400);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [text]);
  const saved = (icon) => (p) => <PlaceRow key={icon + p.text} icon={icon} title={short(p)[0]} detail={short(p)[1]} onPress={() => onPick(p)} />;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg, paddingTop: top }}>
      <Bar />
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 }}>
        <TouchableOpacity accessibilityLabel="Voltar" onPress={onClose} style={{ padding: 6 }}><Icon name="arrow-left" size={26} /></TouchableOpacity>
        <TextInput autoFocus style={[s.input, { flex: 1, marginVertical: 0, borderColor: field === 'from' ? C.green : C.red }]} placeholderTextColor={C.hint}
          placeholder={{ from: 'Onde buscar você?', fav: 'Qual lugar quer guardar?', city: 'Qual cidade?' }[field] || 'Para onde vamos?'} value={text} onChangeText={setText} />
        {loading && <ActivityIndicator color={C.white} />}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
        {field === 'from' && !!onMap && <PlaceRow icon="map-marker-radius" title="Ajustar no mapa" detail="Arraste até o ponto exato onde você está" onPress={onMap} />}
        {list ? <>
          {list.map((p, i) => <PlaceRow key={i} icon="map-marker" title={p.title}
            detail={[p.km != null && `${p.km < 10 ? p.km.toFixed(1).replace('.', ',') : Math.round(p.km)} km`, p.detail].filter(Boolean).join(' · ')}
            onPress={() => onPick({ lat: p.lat, lng: p.lng, text: [p.title, p.detail].filter(Boolean).join(', ').slice(0, 300) })} />)}
          {!list.length && !loading && <Text style={[s.muted, { marginTop: 16 }]}>{field === 'city' ? `Não achei "${text.trim()}". Escreva o nome da cidade e o estado.` : `Não achei "${text.trim()}" na sua cidade. Tente a rua e o número.`}</Text>}
          {!loading && field !== 'city' && !!support && <PlaceRow icon="store-plus" title="Não apareceu o lugar?" detail="Avise no WhatsApp e a gente coloca" onPress={() => Linking.openURL(`https://wa.me/${support}?text=${encodeURIComponent(`Falta este lugar no AEL: ${text.trim()}. Fica na rua: `)}`)} />}
          {!loading && field === 'to' && !!onMap && <PlaceRow icon="map-marker-radius" title="Mostrar no mapa" detail="Se não achar pelo nome nem pela rua" onPress={onMap} />}
        </> : <>{favorites.map(saved('star'))}{recents.map(saved('history'))}{(field === 'city' ? [] : landmarks(near)).map((p) => saved(p.icon)(p))}</>}
      </ScrollView>
    </View>
  );
}
