import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { searchPlaces } from './lib/places';
import { C, Input, s } from './ui';

/** Campo com sugestões. `place` só existe depois que a pessoa escolhe um lugar de verdade. */
export default function PlaceInput({ label, color, place, near, active, onFocus, onPick, onClear }) {
  const [text, setText] = useState(''), [list, setList] = useState(null), [loading, setLoading] = useState(false);
  const nearRef = useRef(near); nearRef.current = near;
  useEffect(() => { if (place) { setText(place.text); setList(null); } }, [place]);
  useEffect(() => {
    if (place || text.trim().length < 3) { setList(null); setLoading(false); return; }
    const ctl = new AbortController(); setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchPlaces(text, nearRef.current, ctl.signal).catch(() => []);
      if (!ctl.signal.aborted) { setList(r); setLoading(false); }
    }, 450);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [text, place]);

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
        <Input placeholder={label} value={text} onFocus={onFocus}
          onChangeText={(v) => { setText(v); if (place) onClear(); }}
          style={[s.input, { flex: 1 }, active && { borderColor: color }]} />
        {loading && <ActivityIndicator color={C.white} />}
      </View>
      {active && list && (
        <View style={[s.card, { padding: 0, marginTop: 0 }]}>
          {list.map((p, i) => (
            <TouchableOpacity key={i} accessibilityRole="button" onPress={() => onPick({ lat: p.lat, lng: p.lng, text: [p.title, p.detail].filter(Boolean).join(', ').slice(0, 300) })}
              style={{ padding: 14, borderTopWidth: i ? 1 : 0, borderColor: C.line }}>
              <Text style={{ color: C.white, fontWeight: '700' }}>{p.title}</Text>
              <Text style={{ color: C.muted, marginTop: 2 }}>{p.detail}{p.km != null ? ` · ${p.km < 10 ? p.km.toFixed(1).replace('.', ',') : Math.round(p.km)} km` : ''}</Text>
            </TouchableOpacity>
          ))}
          {!list.length && <Text style={{ color: C.muted, padding: 14 }}>Não achei esse lugar. Toque no mapa para marcar o ponto.</Text>}
        </View>
      )}
    </View>
  );
}
