import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from './Texto';
import { TouchableOpacity } from './Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RideMap, { useLastPosition } from './RideMap';
import { useRoute } from './lib/route';
import { C, Icon } from './ui';

/** Mapa em tela cheia com um painel embaixo. `own`: o conteúdo cuida da própria rolagem (botão fixo embaixo). */
export default function MapScreen({ map, onCenter, children, own, face, toPickup = 'até o passageiro' }) {
  const { height } = useWindowDimensions(), { top } = useSafeAreaInsets();
  const [sheet, setSheet] = useState(300), [recenter, setRecenter] = useState(0), [full, setFull] = useState(height);
  const last = useLastPosition(map.me || map.driver), home = map.city ? [map.city.lat, map.city.lng] : last;
  // arrastando o mapa: o painel desce e o mapa fica inteiro; soltou, ele volta
  const [held, setHeld] = useState(false), slide = useRef(new Animated.Value(0)).current;
  useEffect(() => { const t = setTimeout(() => Animated.timing(slide, { toValue: held ? 1 : 0, duration: held ? 180 : 240, useNativeDriver: true }).start(), held ? 0 : 200); return () => clearTimeout(t); }, [held]);
  const down = { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, sheet + 80] }) }] };
  const trip = map.driver && map.focus;
  const route = useRoute(map.picking || map.searching ? null : trip ? map.driver : map.pickup, trip ? (map.focus === 'a' ? map.pickup : map.dest) : map.dest);
  return (
    <View onLayout={(e) => setFull(e.nativeEvent.layout.height)} style={{ flex: 1, justifyContent: 'flex-end' }}>
      <RideMap data={{ ...map, home, route: route?.line, top: top + 6, bottom: Math.round(Math.max(0, sheet - 8)) }} recenter={recenter} onCenter={onCenter} onHand={setHeld} />
      {!!map.aim && !map.picking && !held && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: full - (top + 6 + (full - top + 2 - sheet) / 2) + 36, alignItems: 'center' }}>
        <View accessibilityLiveRegion="polite" style={{ maxWidth: '62%', backgroundColor: '#0a0b0df2', borderWidth: 1, borderColor: '#8d93a3', borderRadius: 20, paddingVertical: 6, paddingHorizontal: 15, alignItems: 'center', boxShadow: '0 0 14px #b9c8ee44' }}>
          <Text style={{ color: C.muted, fontSize: 12 }}>{map.aimTitle}</Text><Text numberOfLines={1} style={{ color: C.white, fontSize: 15, fontWeight: '700' }}>{map.aimText}</Text></View></View>}
      {!route && !map.picking && !!face && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Abrir o menu" onPress={face.onPress} style={{ position: 'absolute', top: top + 24, right: 14, width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: C.red, backgroundColor: '#1a1a1d', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {face.uri ? <Image source={{ uri: face.uri }} style={{ width: 48, height: 48 }} /> : <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{(face.name || '?').trim().charAt(0).toUpperCase()}</Text>}
      </TouchableOpacity>}
      {!!route && <View style={{ position: 'absolute', top: top + 34, alignSelf: 'center', backgroundColor: C.bg, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 16, elevation: 6 }}>
        <Text style={{ color: C.white, fontWeight: '800' }}>{trip ? `${route.min} min · ${route.km.toFixed(1).replace('.', ',')} km ${map.focus === 'a' ? toPickup : 'até o destino'}` : `${route.min} min de viagem`}</Text></View>}
      <Animated.View style={[{ maxHeight: '100%' }, down]} pointerEvents={held ? 'none' : 'box-none'}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Centralizar o mapa" onPress={() => setRecenter((n) => n + 1)}
        style={{ alignSelf: 'flex-end', margin: 14, width: 50, height: 50, borderRadius: 25, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center', elevation: 5 }}>
        <Icon name="crosshairs-gps" size={24} />
      </TouchableOpacity>
      <View onLayout={(e) => setSheet(e.nativeEvent.layout.height)}
        style={{ backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, borderColor: C.line, maxHeight: height * 0.7, elevation: 12, overflow: 'hidden' }}>
        {own ? children : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 14 }}>{children}</ScrollView>}
      </View>
      </Animated.View>
    </View>
  );
}
