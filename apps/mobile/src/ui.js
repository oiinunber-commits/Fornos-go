import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export const C = { bg: '#09090a', panel: '#151517', red: '#ea1b2f', white: '#fff', muted: '#a9a9ae', line: '#3a1d22', green: '#25c982' };
export const ART = { moto: require('../assets/moto.png'), car: require('../assets/carro.png'), opening: require('../assets/abertura.jpg'), logo: require('../assets/logo.png'), night: require('../assets/noite.png') };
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

export const Icon = ({ name, size = 22, color = C.white }) => <MaterialCommunityIcons name={name} size={size} color={color} />;
/** Linha tocável com ícone redondo, título e detalhe. */
export function PlaceRow({ icon, title, detail, onPress, right, color = C.white }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#262626', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={color} /></View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: C.white, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {!!detail && <Text numberOfLines={2} style={{ color: C.muted, marginTop: 2 }}>{detail}</Text>}
      </View>
      {right}
    </TouchableOpacity>
  );
}
export function Page({ title, children, top }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 18, paddingTop: top + 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      {typeof title === 'string' ? <Text style={[s.heading, { marginTop: 0, fontSize: 26 }]}>{title}</Text> : title}{children}
    </ScrollView>
  );
}
/** Imagem na largura da tela. Medida em números: com largura em %, o Android usa o tamanho original do arquivo. */
export function Wide({ source, ratio, margin = 0, style, ...rest }) {
  const w = Math.min(useWindowDimensions().width - margin * 2, 480);
  return <Image source={source} resizeMode="contain" {...rest} style={[style, { width: w, height: w / ratio, alignSelf: 'center' }]} />;
}
/** Tela de abertura e de entrada. */
export function Connecting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t); }, []);
  const turn = useRef(new Animated.Value(0)).current, { height } = useWindowDimensions();
  useEffect(() => { const spin = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' })); spin.start(); return () => spin.stop(); }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#020203', overflow: 'hidden' }}>
      <Image source={ART.opening} accessibilityLabel="FORNOS GO" resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: height * 0.805, alignItems: 'center', gap: 8, paddingHorizontal: 20 }}>
        <Animated.View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 4, borderColor: '#2b2b2e', borderTopColor: '#ff0f1f', borderRightColor: '#ff0f1f', transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }} />
        <Text accessibilityLiveRegion="polite" style={{ color: C.white, fontSize: 18, fontWeight: '600', marginTop: 4 }}>{slow ? 'Ainda conectando…' : 'Carregando…'}</Text>
        <Text style={{ color: '#9a9a9f', fontSize: 13, textAlign: 'center' }}>{slow ? 'Confira a sua internet' : 'Preparando sua melhor experiência'}</Text>
      </View>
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
        <Animated.View style={{ transform: [{ translateY: y }], maxHeight: '88%', backgroundColor: C.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
          <View {...pan.panHandlers} accessibilityLabel="Arraste para baixo para fechar" style={{ paddingTop: 10, paddingHorizontal: 18, paddingBottom: 6 }}>
            <View style={{ width: 46, height: 5, borderRadius: 3, backgroundColor: '#666', alignSelf: 'center', marginBottom: 14 }} />
            <Text selectable={false} style={{ color: C.white, fontSize: 21, fontWeight: '800' }}>{title}</Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: bottom + 18 }}>{children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Btn({ title, onPress, secondary, disabled, big }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[s.btn, big && { padding: 22 }, secondary && s.secondary, disabled && { opacity: 0.5 }]}>
      <Text style={[s.btnText, { textAlign: 'center' }, big && { fontSize: 20 }]}>{title}</Text>
    </TouchableOpacity>
  );
}
export const Input = (props) => <TextInput style={s.input} placeholderTextColor="#888" {...props} />;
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
      style={{ backgroundColor: value === v ? C.red : '#292929', borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14, marginRight: 8 }}><Text style={{ color: C.white, fontWeight: '700' }}>{label}</Text></TouchableOpacity>)}
  </ScrollView>
);
/** Impede toque duplo e mostra o erro vindo do servidor. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = async (fn) => {
    if (running.current) return;
    running.current = true; setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('Não foi possível concluir', e.message); }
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

export const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  body: { padding: 18, paddingTop: 20, paddingBottom: 45 },
  logo: { fontSize: 32, fontWeight: '900', color: C.white, marginBottom: 8 },
  heading: { fontSize: 22, fontWeight: '800', color: C.white, marginTop: 24, marginBottom: 12 },
  muted: { color: C.muted, marginBottom: 10 },
  input: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14, color: C.white, marginVertical: 7 },
  btn: { backgroundColor: C.red, padding: 15, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
  secondary: { backgroundColor: '#1d1d20', borderWidth: 1, borderColor: '#3b3b40' },
  btnText: { color: C.white, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 8 },
  card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 18, padding: 14, marginVertical: 6 },
  bold: { color: C.white, fontWeight: '700', marginBottom: 5 },
  price: { fontSize: 24, fontWeight: '900', color: C.white, marginVertical: 12 },
  note: { fontSize: 12, color: C.muted, lineHeight: 18, marginTop: 10 },
});
