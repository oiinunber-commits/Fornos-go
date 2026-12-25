import React, { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Modal, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { rpc, supabase } from '../lib/supabase';
import { Sky } from '../Space';
import { ART, Bar, C, Icon, keep, useAction, usePolling } from '../ui';

const hour = (d) => { const t = new Date(d); return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };

/** Conversa da corrida. `quick`: respostas prontas, que saem com um toque. */
export default function Chat({ ride, me, name, detail, phone, photo, quick, driving, onClose }) {
  const { top, bottom } = useSafeAreaInsets(), end = useRef(null), [list, setList] = useState(null), [text, setText] = useState(''), [busy, run] = useAction();
  const load = async () => {
    const { data, error } = await supabase.from('ride_messages').select('id,sender_id,body,created_at').eq('ride_id', ride.id).order('id', { ascending: false }).limit(100);
    if (!error) setList(keep([...data].reverse()));
  };
  usePolling(load, 2500);
  const send = (body, clear) => run(async () => { await rpc('send_message', { p_ride: ride.id, p_body: body }); if (clear) setText(''); await load(); });
  useEffect(() => { const t = setTimeout(() => end.current?.scrollToEnd({ animated: true }), 80); return () => clearTimeout(t); }, [list?.length]);
  const round = { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' };
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>
        <Bar /><Sky /><Image source={ART.ring} accessible={false} fadeDuration={0} resizeMode="contain" style={{ position: 'absolute', top: top + 66, left: 0, width: '100%', aspectRatio: 900 / 317, opacity: 0.55 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: top + 8, marginHorizontal: 10, paddingVertical: 10, paddingRight: 12, borderWidth: 1, borderColor: '#747a89', borderRadius: 26, backgroundColor: '#0a0b0dee' }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar" onPress={onClose} style={{ padding: 6 }}><Icon name="chevron-left" size={32} /></TouchableOpacity>
          <View style={[round, { borderWidth: 2, borderColor: C.ink, backgroundColor: C.circle, overflow: 'hidden' }]}>{photo ? <Image source={{ uri: photo }} style={{ width: 48, height: 48 }} /> : <Icon name="account" size={28} />}</View>
          <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: C.white, fontSize: 19, fontWeight: '800' }}>{name}</Text>{!!detail && <Text numberOfLines={1} style={{ color: C.muted, marginTop: 1 }}>{detail}</Text>}</View>
          {!!phone && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Ligar para ${name}`} onPress={() => Linking.openURL('tel:' + phone)} style={[round, { backgroundColor: C.red }]}><Icon name="phone" color={C.on} /></TouchableOpacity>}
        </View>
        <ScrollView ref={end} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 10, flexGrow: 1 }}>
          {list?.length === 0 && <Text style={{ color: C.muted, textAlign: 'center', marginTop: 40, lineHeight: 21 }}>Mande um oi para {name}.{'\n'}A conversa some quando a corrida termina.</Text>}
          {(list || []).map((m) => { const mine = m.sender_id === me; return (
            <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: mine ? '#0a0b0df5' : '#1b1d22', borderWidth: 1, borderColor: mine ? '#c9d3ec' : '#33363e', boxShadow: mine ? '0 0 12px #b9c8ee44' : undefined, borderRadius: 20, borderBottomRightRadius: mine ? 6 : 20, borderBottomLeftRadius: mine ? 20 : 6, paddingVertical: 10, paddingHorizontal: 15 }}>
              <Text style={{ color: C.white, fontSize: 17 }}>{m.body}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 3 }}><Text style={{ color: C.muted, fontSize: 12 }}>{hour(m.created_at)}</Text>{mine && <Icon name="check" size={14} color={C.gold} />}</View>
            </View>); })}
        </ScrollView>
        {driving && <Text style={{ color: C.amber, textAlign: 'center', fontSize: 13, paddingHorizontal: 16, paddingBottom: 4 }}>Pilotando ou dirigindo? Pare antes de digitar.</Text>}
        {!!quick.length && <View><ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
          {quick.map((q) => <TouchableOpacity key={q} accessibilityRole="button" disabled={busy} onPress={() => send(q)} style={{ borderWidth: 1, borderColor: '#8d93a3', backgroundColor: '#0a0b0d', borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14, opacity: busy ? 0.5 : 1 }}><Text style={{ color: C.white, fontWeight: '600' }}>{q}</Text></TouchableOpacity>)}
        </ScrollView></View>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 10, paddingBottom: bottom + 10, borderTopWidth: 1, borderColor: C.edge }}>
          <TextInput placeholder="Escreva uma mensagem" placeholderTextColor={C.hint} value={text} onChangeText={setText} maxLength={300} multiline style={{ flex: 1, minWidth: 0, minHeight: 50, maxHeight: 120, color: C.white, backgroundColor: C.panel, borderWidth: 1, borderColor: C.secondLine, borderRadius: 25, paddingHorizontal: 18, paddingVertical: 13, fontSize: 16 }} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Enviar" disabled={busy || !text.trim()} onPress={() => send(text, true)} style={[round, { width: 50, height: 50, borderRadius: 25, backgroundColor: C.gold, opacity: busy || !text.trim() ? 0.45 : 1 }]}><Icon name="send" color={C.on} /></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
