import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TouchableOpacity } from './Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { C, FONT, s } from './theme';
import { CAR_ART, DELIVERY_ART, MOTO_ART } from './categoryArt';

export { C, FONT, s };
/** "EVANDERSOM SILVA" vira "Evandersom". */
export const firstName = (n) => { const w = (n || '').trim().split(/\s+/)[0]; return w && w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); };
export const money = (n) => 'R$ ' + Number(n || 0).toFixed(2).replace('.', ',');
/** Aceita "20", "20,50" e "1.234,50". */
export const parseMoney = (v) => { const t = String(v).replace(/[^\d,.]/g, ''), n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
export const when = (d) => { const t = new Date(d), p = (n) => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()}, ${p(t.getHours())}:${p(t.getMinutes())}`; };
export const STATUS = {
  requested: 'Procurando motorista', accepted: 'Motorista a caminho', arrived: 'Motorista chegou',
  in_progress: 'Em viagem', completed: 'Concluída', cancelled: 'Cancelada',
};
export const ACTIVE = ['requested', 'accepted', 'arrived', 'in_progress'];
// agendada que ainda não foi liberada (só entra na busca 20 minutos antes da hora)
export const waitingSchedule = (r) => r?.status === 'requested' && r.scheduled_for && new Date(r.scheduled_for) > Date.now() + 20 * 60000;
export const scheduleText = (d) => {
  const t = new Date(d), now = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((day(t) - day(now)) / 86400000), hh = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  return diff === 0 ? `hoje às ${hh}` : diff === 1 ? `amanhã às ${hh}` : `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')} às ${hh}`;
};


export const Icon = ({ name, size = 22, color = C.white }) => <MaterialCommunityIcons name={name} size={size} color={color} />;
/** Linha tocável com ícone redondo, título e detalhe. */
export function PlaceRow({ icon, title, detail, onPress, right, color = C.white }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={color} /></View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: C.white, fontFamily: FONT, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {!!detail && <Text numberOfLines={2} style={{ color: C.muted, fontFamily: FONT, marginTop: 2 }}>{detail}</Text>}
      </View>
      {right}
    </TouchableOpacity>
  );
}
/** Hora e bateria do celular: escuras no tema claro. Em cima do mapa ficam brancas. */
export const Bar = () => <StatusBar style={C.light ? 'dark' : 'light'} />;
export function Page({ title, children, top }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 18, paddingTop: top + 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Bar />
      {typeof title === 'string' ? <Text style={[s.heading, { marginTop: 0, fontSize: 26 }]}>{title}</Text> : title}{children}
    </ScrollView>
  );
}
/** Logo da AEL só com o nome, sem desenho. Letra por letra, com margem:
 *  num texto só, a caixa cortava o L final em alguns celulares ("AE"). */
export function Logo({ size = 44, color, style }) {
  const ink = color || (C.light ? '#33401d' : '#e8edd9');
  return (
    <View accessibilityLabel="AEL Carros e Motos" style={[{ alignItems: 'center', paddingHorizontal: 10 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
        {['A', 'E', 'L'].map((letter, i) => (
          <Text key={letter} allowFontScaling={false} style={{ color: ink, fontFamily: FONT, fontSize: size, fontWeight: '900', lineHeight: size + 6, marginLeft: i ? 3 : 0, paddingHorizontal: 1 }}>{letter}</Text>
        ))}
      </View>
      <Text allowFontScaling={false} style={{ color: '#556B2F', fontFamily: FONT, fontSize: Math.max(11, size * 0.32), fontWeight: '800', letterSpacing: 3, paddingHorizontal: 6, textAlign: 'center' }}>CARROS & MOTOS</Text>
    </View>
  );
}
/** Moto, carro e entrega (motoboy na porta) de lado nos cartões de categoria. */
export function CategoryIcon({ kind, size = 64, selected, style, wide }) {
  const icon = kind === 'car' ? 'car' : kind === 'delivery' ? 'package-variant-closed' : 'motorbike';
  if (wide) {
    const art = kind === 'car' ? CAR_ART : kind === 'moto' ? MOTO_ART : kind === 'delivery' ? DELIVERY_ART : null;
    return (
      <View style={[{ width: Math.round(size * 1.62), height: size, borderRadius: 18, backgroundColor: '#f6f5ef', borderWidth: 1, borderColor: selected ? '#e8edd9' : '#e6e9da', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}>
        {art ? <Image source={{ uri: art }} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: '94%', height: '94%' }} />
          : <Icon name={icon} size={Math.round(size * 0.58)} color="#556B2F" />}
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: selected ? '#f6f5ef' : '#e6e9da', alignItems: 'center', justifyContent: 'center' }, style]}>
      <Icon name={icon} size={Math.round(size * 0.55)} color="#556B2F" />
    </View>
  );
}
/** Tela de abertura e de entrada. */
export function Connecting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t); }, []);
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => { const spin = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' })); spin.start(); return () => spin.stop(); }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#2f3d1c', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: 72 }}>
      <StatusBar style="light" />
      <View accessibilityLabel="AEL Carros e Motos" style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: '#f6f5ef', alignItems: 'center', justifyContent: 'center' }}>
        <Text allowFontScaling={false} style={{ color: '#2f3d1c', fontFamily: FONT, fontSize: 30, fontWeight: '900', letterSpacing: 1 }}>AEL</Text>
      </View>
      <Text style={{ color: '#f6f5ef', fontFamily: FONT, fontSize: 19, fontWeight: '900', letterSpacing: 2, marginTop: 18 }}>AEL</Text>
      <Text style={{ color: '#d8dec4', fontFamily: FONT, fontSize: 12, fontWeight: '800', letterSpacing: 3, marginTop: 3 }}>CARROS & MOTOS</Text>
      <View accessibilityLabel="Carregando" style={{ width: 150, height: 5, borderRadius: 3, backgroundColor: '#46582b', overflow: 'hidden', marginTop: 26 }}>
        <Animated.View style={{ width: 64, height: 5, borderRadius: 3, backgroundColor: '#e8edd9', transform: [{ translateX: turn.interpolate({ inputRange: [0, 1], outputRange: [-64, 150] }) }] }} />
      </View>
      {slow && <Text accessibilityLiveRegion="polite" style={{ color: '#d8dec4', fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 14 }}>Ainda conectando… Confira a sua internet</Text>}
    </View>
  );
}
/** Janela que sobe de baixo; fecha arrastando para baixo, tocando fora ou no voltar do celular. */
export function Sheet({ title, onClose, children }) {
  const { bottom } = useSafeAreaInsets(), y = useRef(new Animated.Value(700)).current, end = useRef(onClose); end.current = onClose;
  const up = () => Animated.spring(y, { toValue: 0, useNativeDriver: false, bounciness: 3 }).start();
  const down = () => Animated.timing(y, { toValue: 900, duration: 200, useNativeDriver: false }).start(() => end.current());
  useEffect(up, []);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4, onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => y.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_e, g) => (g.dy > 110 || g.vy > 0.8 ? down() : up()), onPanResponderTerminate: up,
  })).current;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={down} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#000b' }}>
        <TouchableOpacity accessibilityLabel="Fechar" activeOpacity={1} onPress={down} style={StyleSheet.absoluteFill} />
        <Animated.View style={{ transform: [{ translateY: y }], maxHeight: '88%', backgroundColor: C.panel, borderTopLeftRadius: 32, borderTopRightRadius: 32 }}>
          <View {...pan.panHandlers} accessibilityLabel="Arraste para baixo para fechar" style={{ paddingTop: 10, paddingHorizontal: 18, paddingBottom: 6 }}>
            <View style={{ width: 46, height: 5, borderRadius: 3, backgroundColor: C.idle, alignSelf: 'center', marginBottom: 14 }} />
            <Text selectable={false} style={{ color: C.white, fontSize: 21, fontWeight: '800' }}>{title}</Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: bottom + 18 }}>{children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Btn({ title, onPress, secondary, disabled, big, style, textStyle }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[s.btn, big && { padding: 22 }, secondary && s.secondary, style, disabled && { opacity: 0.5 }]}>
      <Text style={[s.btnText, { textAlign: 'center' }, secondary && { color: C.white }, big && { fontSize: 20 }, textStyle]}>{title}</Text>
    </TouchableOpacity>
  );
}
export const Input = (props) => <TextInput style={s.input} placeholderTextColor={C.hint} {...props} />;
export function Choice({ options, value, onChange }) {
  return (
    <View style={s.row}>
      {options.map(([v, label]) => (
        <View key={v} style={{ flex: 1 }}><Btn title={label} secondary={value !== v} onPress={() => onChange(v)} /></View>
      ))}
    </View>
  );
}
/** Opções pequenas que rolam para o lado. */
export const Chips = ({ options, value, onChange }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginVertical: 4 }}>
    {options.map(([v, label]) => <TouchableOpacity key={String(v)} accessibilityRole="button" accessibilityState={{ selected: value === v }} onPress={() => onChange(v)}
      style={{ backgroundColor: value === v ? C.red : C.chip, borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14, marginRight: 8 }}><Text style={{ color: value === v ? C.on : C.white, fontWeight: '700' }}>{label}</Text></TouchableOpacity>)}
  </ScrollView>
);
/** Impede toque duplo e mostra o erro vindo do servidor. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = async (fn) => {
    if (running.current) return;
    running.current = true; setBusy(true);
    try { await fn(); } catch (e) {
      const msg = String(e?.message || '');
      // erro técnico não aparece para a pessoa: mensagem simples, em português
      const friendly = /is not a function|TypeError|ReferenceError|Cannot read|Network request failed|Failed to fetch/i.test(msg)
        ? 'Algo deu errado. Confira sua internet e tente de novo.' : msg || 'Algo deu errado. Tente de novo.';
      Alert.alert('Não foi possível concluir', friendly);
    }
    finally { running.current = false; setBusy(false); }
  };
  return [busy, run];
}
/** Código de embarque: o passageiro vê e fala, o motorista digita. */
export const rideCode = (id) => String([...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 999983, 7) % 10000).padStart(4, '0');
/** Guarda o valor antigo quando o novo é igual, para a tela não redesenhar à toa. */
export const keep = (next) => (prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
/** Atualiza agora e a cada `ms`, sem empilhar chamadas em rede lenta. */
export function usePolling(fn, ms) {
  const latest = useRef(fn); latest.current = fn;
  useEffect(() => {
    let alive = true, timer;
    const tick = async () => {
      try { await latest.current(); } catch { /* sem rede: tenta no próximo ciclo */ }
      if (alive) timer = setTimeout(tick, ms);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [ms]);
}

