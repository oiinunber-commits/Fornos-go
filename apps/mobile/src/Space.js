import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, View } from 'react-native';
import { Text } from './Texto';
import { TouchableOpacity } from './Toque';
import { ART, C, Icon } from './ui';

const T = Array.from({ length: 37 }, (_, i) => i / 36);
/** Valor que vai de 0 a 1 e recomeça, sem parar. */
export function useLoop(ms) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' })); a.start(); return () => a.stop(); }, []);
  return v;
}
// medidas de cada desenho em 1088 de largura: altura, centro, raios e inclinação do anel por onde a estrela anda; `sun`: brilho que pulsa
const RING = { planet: [720, 522, 314, 462, 271, 0.772, [543, 365]], galaxy: [660, 522, 353, 467, 275, 0.555], meet: [725, 537, 367, 472, 272, 0.837], shield: [705, 553, 362, 471, 258, 0.81, [543, 353]], box: [474], dim: [720, 522, 314, 462, 271, 0.772], energy: [720, 522, 314, 462, 271, 0.772] };
/** Desenho do espaço com a estrela dando a volta no anel: menor atrás, maior na frente. */
export function Orbit({ art, w, still, over }) {
  const turn = useLoop(5600), beat = useLoop(2200), [h, cx, cy, rx, ry, tilt, sun] = RING[art], k = w / 1088, size = Math.max(40, 150 * k);
  const at = (f) => turn.interpolate({ inputRange: T, outputRange: T.map((t) => f(t * 2 * Math.PI)) }), y = (a) => Math.sin(a - tilt);
  return (
    <View accessible={false} style={{ width: w, height: h * k }}>
      <Image source={ART[art]} fadeDuration={0} style={{ width: w, height: h * k }} />
      {over}
      {!!sun && <Animated.Image source={ART.sun} fadeDuration={0} style={{ position: 'absolute', left: (sun[0] - 110) * k, top: (sun[1] - 110) * k, width: 220 * k, height: 220 * k, transform: [{ scale: beat.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.35, 1] }) }] }} />}
      {!still && rx && <Animated.View style={{ position: 'absolute', left: cx * k - size / 2, top: cy * k - size / 2, width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: at((a) => rx * k * Math.cos(a)) }, { translateY: at((a) => ry * k * y(a)) }, { scale: at((a) => 0.85 + 0.35 * y(a)) }] }}>
        <View style={{ position: 'absolute', width: 11, height: 11, borderRadius: 6, backgroundColor: '#fff', boxShadow: '0 0 20px 8px #dfe8ffcc' }} /><Image source={ART.star} fadeDuration={0} style={{ width: size, height: size }} />
      </Animated.View>}
    </View>
  );
}
/** A estrela do motorista: apagada quando offline; acende devagar e fica pulsando quando online. */
export function DriverStar({ on, w }) {
  const light = useRef(new Animated.Value(on ? 1 : 0)).current, beat = useLoop(2600);
  useEffect(() => { Animated.timing(light, { toValue: on ? 1 : 0, duration: on ? 1400 : 600, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start(); }, [on]);
  return (
    <View accessible accessibilityLabel={on ? 'Estrela acesa' : 'Estrela apagada'}>
      <Orbit art="dim" w={w} over={<Animated.Image source={ART.lit} fadeDuration={0} style={{ position: 'absolute', width: w, height: w * 0.661, opacity: Animated.multiply(light, beat.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.72, 1] })) }} />} />
    </View>);
}
export const Sky = () => <Image source={ART.sky} resizeMode="cover" fadeDuration={0} accessible={false} style={{ position: 'absolute', width: '100%', height: '100%' }} />;
export const Logo = ({ w = 96 }) => <Image source={ART.logo} accessibilityLabel="AEL" resizeMode="contain" fadeDuration={0} style={{ width: w, height: w * 0.607, alignSelf: 'center' }} />;
/** Título grande centralizado com a estrelinha prata. */
export const Title = ({ children, note, size = 32 }) => (
  <View style={{ alignSelf: 'center', alignItems: 'center' }}>
    <View><Text accessibilityRole="header" style={{ color: C.white, fontSize: size, lineHeight: size * 1.15, fontWeight: '700', letterSpacing: -0.8, textAlign: 'center' }}>{children}</Text><Image source={ART.star} style={{ position: 'absolute', right: -28, bottom: size * 0.5, width: 28, height: 28 }} /></View>
    {!!note && <Text style={{ color: C.muted, fontSize: 15, textAlign: 'center', marginTop: 4 }}>{note}</Text>}</View>);
/** Botão redondo creme com a estrela girando. */
export function StarButton({ title, label = title, size = 126, disabled, onPress, live }) {
  const spin = useLoop(6000);
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ alignSelf: 'center', width: size, height: size, borderRadius: size / 2, backgroundColor: C.white, borderWidth: 4, borderColor: '#d9d2c6', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1, boxShadow: '0 0 30px 5px #b9c8ee88' }}>
      {live ? <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: '#2fd158', marginBottom: 6, boxShadow: '0 0 10px #2fd158' }} /> : <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}><Icon name="star-four-points" color="#f5b700" size={size * 0.3} /></Animated.View>}
      <Text style={{ color: C.on, fontSize: size * 0.17, lineHeight: size * 0.2, fontWeight: '700', textAlign: 'center' }}>{title}</Text></TouchableOpacity>);
}
/** Linha em cartão com contorno de luz. */
export const Row = ({ icon, color = C.white, title, detail, onPress, right, danger, label }) => (
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={label || title} onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#0a0b0dee', borderWidth: 1, borderColor: danger ? C.danger : '#747a89', borderRadius: 24, paddingVertical: 11, paddingHorizontal: 14, marginBottom: 9, boxShadow: '0 0 10px #b9c8ee22' }}>
    <View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: '#8d93a3', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={color} /></View>
    <View style={{ flex: 1 }}><Text numberOfLines={2} style={{ color: C.white, fontSize: 17, fontWeight: '700' }}>{title}</Text>{!!detail && <Text numberOfLines={2} style={{ color: C.muted, marginTop: 1 }}>{detail}</Text>}</View>
    {right || <Icon name="chevron-right" color={C.muted} />}</TouchableOpacity>);
export const Back = ({ onPress, top }) => <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar" onPress={onPress} style={{ position: 'absolute', left: 14, top: top + 12, width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: '#747a89', backgroundColor: '#08090a', alignItems: 'center', justifyContent: 'center' }}><Icon name="chevron-left" size={28} /></TouchableOpacity>;
