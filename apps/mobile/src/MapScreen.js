import React, { useState } from 'react';
import { ScrollView, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RideMap from './RideMap';
import { C, Icon } from './ui';

/** Mapa em tela cheia com um painel embaixo. */
export default function MapScreen({ map, onCenter, children }) {
  const { height } = useWindowDimensions(), { top } = useSafeAreaInsets();
  const [sheet, setSheet] = useState(300), [recenter, setRecenter] = useState(0);
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <RideMap data={{ ...map, top: top + 6, bottom: Math.round(Math.max(0, sheet - 8)) }} recenter={recenter} onCenter={onCenter} />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Centralizar o mapa" onPress={() => setRecenter((n) => n + 1)}
        style={{ alignSelf: 'flex-end', margin: 14, width: 50, height: 50, borderRadius: 25, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center', elevation: 5 }}>
        <Icon name="crosshairs-gps" size={24} />
      </TouchableOpacity>
      <View onLayout={(e) => setSheet(e.nativeEvent.layout.height)}
        style={{ backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: height * 0.62, elevation: 12, overflow: 'hidden' }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 14 }}>{children}</ScrollView>
      </View>
    </View>
  );
}
