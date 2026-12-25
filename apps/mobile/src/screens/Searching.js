import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Texto';
import { Logo, Sky, Title, useLoop } from '../Space';
import { ART, Bar, C, Icon, money } from '../ui';

const TOTAL = 60;

/** Procurando: tela espacial com anéis dourados pulsando enquanto amplia a busca de 1,5 para 3 e 5 km. */
export default function Searching({ ride, near, waited, arrive, onCancel }) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const pack = ride.ride_deliveries;
  const n = near?.length || 0;
  const one = ride.category === 'car' ? 'carro' : 'moto';
  const fade = useRef(new Animated.Value(1)).current;
  const pulse = useLoop(2400);
  const spin = useLoop(14000);

  const ringBox = Math.min(width * 0.78, height < 740 ? 230 : 280);
  const title = waited < 4
    ? 'Enviando seu sinal'
    : waited < 15
      ? 'Chamando motoristas\nperto de você'
      : waited < 35
        ? 'Ampliando a órbita para 3 km'
        : 'Ampliando a órbita para 5 km';

  const tips = [
    pack ? 'Assim que aceitarem, você vê quem vai buscar o pacote.' : 'Assim que aceitarem, você vê a foto e a placa.',
    `O preço já está combinado: ${money(ride.estimated_fare)}.`,
    'Quem acender a estrela agora recebe seu pedido na hora.',
  ];
  const text = n
    ? (Math.floor(waited / 6) % 2
      ? tips[Math.floor(waited / 12) % 2]
      : `Chamando ${n} ${one}${n > 1 ? 's' : ''}. ${one === 'carro' ? 'O' : 'A'} mais perto está a ~${arrive} min.`)
    : tips[Math.floor(waited / 6) % 3];

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 450,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [title, text]);

  const stop = (icon, color, t) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} color={color} size={16} />
      <Text numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 14, fontWeight: '600' }}>{t.split(',')[0]}</Text>
    </View>
  );

  const rings = [1, 0.78, 0.58, 0.4, 0.25];

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Bar />
      <Sky />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'space-between',
          paddingTop: top + 12,
          paddingBottom: bottom + 18,
          paddingHorizontal: 22,
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <Logo />
          <View style={{ marginTop: 10 }}>
            <Title size={33}>{'Procurando sua\nestrela.'}</Title>
          </View>
        </View>

        <View accessible={false} style={{ alignSelf: 'center', width: ringBox, height: ringBox, alignItems: 'center', justifyContent: 'center', marginVertical: 10 }}>
          {rings.map((ratio, idx) => {
            const size = ringBox * ratio;
            const alpha = (0.14 + idx * 0.08).toFixed(2);
            return (
              <Animated.View
                key={ratio}
                style={{
                  position: 'absolute',
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderWidth: idx === rings.length - 1 ? 1.5 : 1,
                  borderColor: `rgba(255, 205, 88, ${alpha})`,
                  transform: [{
                    scale: pulse.interpolate({
                      inputRange: [0, 0.5, 1],
                      outputRange: [1, 1.03 + idx * 0.015, 1],
                    }),
                  }],
                }}
              />
            );
          })}
          <Animated.Image
            source={ART.sun}
            fadeDuration={0}
            style={{
              position: 'absolute',
              width: ringBox * 0.62,
              height: ringBox * 0.62,
              transform: [{
                scale: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.95, 1.18, 0.95] }),
              }],
            }}
          />
          <Animated.Image
            source={ART.star}
            fadeDuration={0}
            style={{
              width: ringBox * 0.24,
              height: ringBox * 0.24,
              transform: [{
                rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }),
              }],
            }}
          />
          <Image source={ART.star} fadeDuration={0} style={{ position: 'absolute', top: '16%', right: '14%', width: 14, height: 14, opacity: 0.7 }} />
          <Image source={ART.star} fadeDuration={0} style={{ position: 'absolute', bottom: '18%', left: '16%', width: 11, height: 11, opacity: 0.55 }} />
        </View>

        <View style={{ gap: 12 }}>
          <Animated.View accessibilityLiveRegion="polite" style={{ opacity: fade, alignItems: 'center' }}>
            <Text style={{ color: C.white, fontSize: 19, fontWeight: '700', textAlign: 'center', lineHeight: 24 }}>{title}</Text>
            <Text style={{ color: C.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 4 }}>{text}</Text>
          </Animated.View>

          <View accessibilityLabel="Busca em andamento" style={{ height: 4, borderRadius: 2, backgroundColor: '#1d1f26', overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, (waited / TOTAL) * 100)}%`, height: 4, borderRadius: 2, backgroundColor: C.gold }} />
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0a0b0dee', borderRadius: 22, borderWidth: 1, borderColor: '#747a89', paddingVertical: 12, paddingHorizontal: 14 }}>
            <View style={{ flex: 1, gap: 6 }}>
              {stop('circle-slice-8', C.white, ride.origin_text)}
              {stop('star-four-points', C.gold, ride.destination_text)}
            </View>
            <View style={{ borderLeftWidth: 1, borderColor: '#3a3d46', paddingLeft: 12, alignItems: 'flex-end' }}>
              <Text style={{ color: C.white, fontSize: 19, fontWeight: '800' }}>{money(ride.estimated_fare)}</Text>
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>
                {ride.payment_method === 'pix' ? 'Pix' : ride.change_for ? `Troco p/ ${money(ride.change_for)}` : 'Dinheiro'}
              </Text>
            </View>
          </View>

          {onCancel}
        </View>
      </ScrollView>
    </View>
  );
}
