import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { TouchableOpacity } from './Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { C, s } from './theme';

export { C, s };
const LOGOS = [require('../assets/logo.png'), require('../assets/logo-claro.png')];
export const ART = { radar: require('../assets/radar.webp'), dim: require('../assets/apagada.webp'), lit: require('../assets/acesa.webp'), energy: require('../assets/energia.webp'), sky: require('../assets/ceu.webp'), galaxy: require('../assets/galaxia.webp'), box: require('../assets/caixa.webp'), meet: require('../assets/encontro.webp'), shield: require('../assets/escudo.webp'), ring: require('../assets/orbita.webp'), planet: require('../assets/planeta.webp'), sun: require('../assets/sol.png'), star: require('../assets/estrela.png'), route: require('../assets/rota.webp'), moto: require('../assets/moto.png'), car: require('../assets/carro.png'), delivery: require('../assets/pacote.png'), opening: require('../assets/abertura.jpg'), get logoDark() { return LOGOS[0]; }, get logo() { return C.light ? LOGOS[1] : LOGOS[0]; }, start: require('../assets/fundo-inicio.webp') };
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
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.circle, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={color} /></View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: C.white, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {!!detail && <Text numberOfLines={2} style={{ color: C.muted, marginTop: 2 }}>{detail}</Text>}
      </View>
      {right}
    </TouchableOpacity>
  );
}
/** Hora e bateria do celular: escuras no tema claro. Em cima do mapa ficam brancas. */
export const Bar = () => <StatusBar style={C.light ? 'dark' : 'light'} />;
export function Page({ title, children, top }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}><Image source={ART.sky} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%' }} /><ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 18, paddingTop: top + 14, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Bar />
      {typeof title === 'string' ? <Text style={[s.heading, { marginTop: 0, fontSize: 26 }]}>{title}</Text> : title}{children}
    </ScrollView></View>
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
      <Image source={ART.opening} accessibilityLabel="AEL" resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: height * 0.932, alignItems: 'center', gap: 4, paddingHorizontal: 20 }}>
        <View accessibilityLabel="Carregando" style={{ width: 190, height: 5, borderRadius: 3, backgroundColor: '#ffffff24', overflow: 'hidden', marginVertical: 8 }}>
          <Animated.View style={{ width: 80, height: 5, borderRadius: 3, backgroundColor: '#faf1e4', transform: [{ translateX: turn.interpolate({ inputRange: [0, 1], outputRange: [-80, 190] }) }] }} />
        </View>
        {slow && <Text accessibilityLiveRegion="polite" numberOfLines={1} style={{ color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center' }}>Ainda conectando… Confira a sua internet</Text>}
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
            <View style={{ width: 46, height: 5, borderRadius: 3, backgroundColor: C.idle, alignSelf: 'center', marginBottom: 14 }} />
            <Text selectable={false} style={{ color: C.white, fontSize: 21, fontWeight: '800' }}>{title}</Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: bottom + 18 }}>{children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Btn({ title, onPress, secondary, disabled, big, arrow, glow }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={[s.btn, big && { padding: 22 }, secondary && s.secondary, glow && { boxShadow: '0 0 20px #f6ead677' }, disabled && { opacity: 0.5 }]}>
      <Text style={[s.btnText, { textAlign: 'center' }, secondary && { color: C.white }, big && { fontSize: 20 }]}>{title}</Text>
      {arrow && <View style={{ position: 'absolute', right: 22 }}><Icon name="arrow-right" size={26} color={secondary ? C.white : C.on} /></View>}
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

