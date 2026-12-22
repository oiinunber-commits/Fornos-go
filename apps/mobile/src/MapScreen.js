import React, { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RideMap, { useLastPosition } from './RideMap';
import { useRoute } from './lib/route';
import { C, Icon } from './ui';

/** Mapa em tela cheia com um painel embaixo. `own`: o conteúdo cuida da própria rolagem (botão fixo embaixo). */
export default function MapScreen({ map, onCenter, children, own, toPickup = 'até o passageiro' }) {
  const { height } = useWindowDimensions(), { top } = useSafeAreaInsets();
  const [sheet, setSheet] = useState(300), [recenter, setRecenter] = useState(0);
  const last = useLastPosition(map.me || map.driver), home = map.city ? [map.city.lat, map.city.lng] : last;
  // arrastando o mapa: o painel desce e o mapa fica inteiro; soltou, ele volta
  const [held, setHeld] = useState(false), slide = useRef(new Animated.Value(0)).current;
  useEffect(() => { const t = setTimeout(() => Animated.timing(slide, { toValue: held ? 1 : 0, duration: held ? 180 : 240, useNativeDriver: true }).start(), held ? 0 : 200); return () => clearTimeout(t); }, [held]);
  const down = { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, sheet + 80] }) }] };
  const trip = map.driver && map.focus;
  const route = useRoute(map.picking || map.searching ? null : trip ? map.driver : map.pickup, trip ? (map.focus === 'a' ? map.pickup : map.dest) : map.dest);
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <RideMap data={{ ...map, home, route: route?.line, top: top + 6, bottom: Math.round(Math.max(0, sheet - 8)) }} recenter={recenter} onCenter={onCenter} onHand={setHeld} />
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
