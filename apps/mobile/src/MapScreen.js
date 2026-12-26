import React, { useState } from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { TouchableOpacity } from './Toque';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RideMap, { useLastPosition } from './RideMap';
import { useRoute } from './lib/route';
import { C, Icon } from './ui';

/** Mapa em tela cheia com um painel embaixo. `own`: o conteúdo cuida da própria rolagem (botão fixo embaixo). */
export default function MapScreen({ map, onCenter, onPin, children, own, face, toPickup = 'até o passageiro' }) {
  const { height } = useWindowDimensions(), { top } = useSafeAreaInsets();
  const [sheet, setSheet] = useState(300), [recenter, setRecenter] = useState(0);
  const last = useLastPosition(map.me || map.driver), home = map.city ? [map.city.lat, map.city.lng] : last;
  const trip = map.driver && map.focus;
  // hook sempre na mesma ordem: retorno antecipado antes dele fechava o app ao trocar de tela
  const route = useRoute(map.plain || map.picking || map.searching ? null : trip ? map.driver : map.pickup, trip ? (map.focus === 'a' ? map.pickup : map.dest) : map.dest);
  // telas aprovadas em bege ocupam a tela toda, sem o mapa atrás
  if (map.plain) return <View style={{ flex: 1, backgroundColor: '#ffffff' }}>{children}</View>;
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <RideMap data={{ ...map, home, route: route?.line, top: top + 6, bottom: Math.round(Math.max(0, sheet - 8)) }} recenter={recenter} onCenter={onCenter} onPin={onPin} />
      {!route && !map.picking && map.chrome !== false && <View pointerEvents="none" style={{ position: 'absolute', top: top + 14, left: 14, backgroundColor: '#101c0d', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 14, elevation: 5 }}>
        <Text style={{ color: '#f6f5ef', fontFamily: 'Roboto', fontSize: 18, fontWeight: '900', letterSpacing: 1 }}>AEL</Text>
      </View>}
      {!route && !map.picking && (map.chrome !== false || map.faceOnly) && !!face && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Abrir o menu" onPress={face.onPress} style={{ position: 'absolute', top: top + 14, right: 14, width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: '#556B2F', backgroundColor: '#f6f5ef', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', elevation: 5 }}>
        {face.uri ? <Image source={{ uri: face.uri }} style={{ width: 52, height: 52 }} /> : <Text style={{ color: '#556B2F', fontFamily: 'Roboto', fontSize: 20, fontWeight: '900' }}>{(face.name || '?').trim().charAt(0).toUpperCase()}</Text>}
      </TouchableOpacity>}
      {!!route && <View style={{ position: 'absolute', top: top + 34, alignSelf: 'center', backgroundColor: '#556B2F', borderRadius: 999, paddingVertical: 9, paddingHorizontal: 18, elevation: 6 }}>
        <Text style={{ color: '#fff', fontWeight: '800' }}>{trip ? `${route.min} min · ${route.km.toFixed(1).replace('.', ',')} km ${map.focus === 'a' ? toPickup : 'até o destino'}` : `${route.km.toFixed(1).replace('.', ',')} km · ${route.min} min`}</Text></View>}
      {/* o painel fica sempre visível: arrastar o mapa não esconde mais a parte de baixo */}
      <View style={{ maxHeight: '100%' }}>
      {<TouchableOpacity accessibilityRole="button" accessibilityLabel="Centralizar o mapa" onPress={() => setRecenter((n) => n + 1)}
        style={{ alignSelf: 'flex-end', margin: 14, width: 52, height: 52, borderRadius: 26, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', elevation: 5 }}>
        <Icon name="crosshairs-gps" size={26} color="#101c0d" />
      </TouchableOpacity>}
      <View onLayout={(e) => setSheet(e.nativeEvent.layout.height)}
        style={{ backgroundColor: '#ffffff', borderTopLeftRadius: 34, borderTopRightRadius: 34, borderTopWidth: 1, borderColor: C.line, maxHeight: height * (map.searching ? 0.84 : map.sheetRatio || 0.7), elevation: 12, overflow: 'hidden' }}>
        {own ? children : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 14 }}>{children}</ScrollView>}
      </View>
      </View>
    </View>
  );
}
