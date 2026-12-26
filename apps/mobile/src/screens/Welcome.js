import React, { useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { Icon, Logo } from '../ui';

const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f6f5ef', TEXTO = '#2c331f', SUAVE = '#6b7258';

/** As 3 primeiras telinhas explicam a AEL; a quarta é a escolha do caminho. */
const TELINHAS = [
  {
    icon: 'map-marker-radius-outline',
    titulo: 'A AEL chegou para inovar Paragominas',
    texto: 'Moto, carro e entrega num aplicativo só, feito para a nossa cidade.',
    selos: [['motorbike', 'AEL Moto'], ['car-outline', 'AEL Carro'], ['package-variant-closed', 'AEL Entrega']],
  },
  {
    icon: 'tag-outline',
    titulo: 'Preço fechado na tela',
    texto: 'Você vê quanto vai pagar antes de pedir. Sem surpresa no caminho.',
    selos: [['qrcode', 'Pix rápido'], ['cash', 'Dinheiro'], ['shield-check-outline', 'Sem surpresa']],
  },
  {
    icon: 'calendar-clock-outline',
    titulo: 'Agende ou negocie o preço',
    texto: 'Marque a corrida para depois ou ofereça um preço. Código de embarque para você e código de confirmação na entrega.',
    selos: [['calendar-check-outline', 'Agendar'], ['handshake-outline', 'Negociar'], ['key-outline', 'Códigos']],
  },
];

/**
 * Apresentação de boas-vindas em 4 telinhas deslizando pro lado, antes do login.
 * A última telinha mantém a escolha de sempre: passageiro, motorista ou entrar.
 */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [pagina, setPagina] = useState(0);
  const rolagem = useRef(null);
  const irPara = (i) => { rolagem.current?.scrollTo({ x: i * width, animated: true }); setPagina(i); };
  const aoRolar = (e) => setPagina(Math.round(e.nativeEvent.contentOffset.x / width));

  return (
    <View style={{ flex: 1, backgroundColor: BEGE }}>
      <StatusBar style="dark" />
      <View style={{ position: 'absolute', top: -90, right: -70, width: 230, height: 230, borderRadius: 115, backgroundColor: '#e4e8d2' }} />
      <View style={{ position: 'absolute', bottom: -120, left: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: '#e9ecd9' }} />

      <View style={{ paddingTop: top + 10, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo size={30} color={ESCURO} />
        {pagina < 3 ? (
          <Text accessibilityRole="button" accessibilityLabel="Pular apresentação" onPress={() => irPara(3)}
            style={{ color: MUSGO, fontSize: 15, fontWeight: '800', paddingVertical: 8, paddingLeft: 16 }}>Pular</Text>
        ) : <View style={{ width: 52 }} />}
      </View>

      <ScrollView ref={rolagem} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={aoRolar} style={{ flex: 1 }}>
        {TELINHAS.map((t) => (
          <View key={t.titulo} style={{ width, paddingHorizontal: 30, justifyContent: 'center', alignItems: 'center' }}>
            <View style={{ width: 118, height: 118, borderRadius: 59, backgroundColor: MUSGO, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={t.icon} color="#fff" size={56} />
            </View>
            <Text style={{ color: ESCURO, fontSize: 29, lineHeight: 35, fontWeight: '800', textAlign: 'center', marginTop: 28 }}>{t.titulo}</Text>
            <View style={{ width: 72, height: 4, borderRadius: 2, backgroundColor: MUSGO, marginTop: 12 }} />
            <Text style={{ color: TEXTO, fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 14 }}>{t.texto}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch', marginTop: 30 }}>
              {t.selos.map(([icon, label]) => (
                <View key={label} style={{ alignItems: 'center', width: '31%' }}>
                  <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#e4e8d2', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={icon} color={MUSGO} />
                  </View>
                  <Text style={{ color: SUAVE, fontSize: 12, textAlign: 'center', marginTop: 6 }}>{label}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        <View style={{ width, paddingHorizontal: 26, justifyContent: 'center' }}>
          <Text style={{ color: ESCURO, fontSize: 29, lineHeight: 35, fontWeight: '800', textAlign: 'center' }}>Escolha seu caminho</Text>
          <View style={{ alignSelf: 'center', width: 72, height: 4, borderRadius: 2, backgroundColor: MUSGO, marginTop: 12 }} />
          <Text style={{ color: TEXTO, fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 14 }}>
            Peça sua corrida ou trabalhe com a AEL. Leva só um minutinho para começar.
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quero pedir corrida" onPress={() => onChoose('passenger')}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: MUSGO, borderRadius: 999, paddingVertical: 17, marginTop: 26 }}>
            <Icon name="map-marker" color="#fff" />
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>Quero pedir corrida</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Quero ser motorista" onPress={() => onChoose('driver')}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1.5, borderColor: MUSGO, borderRadius: 999, paddingVertical: 16, marginTop: 12 }}>
            <Icon name="steering" color={MUSGO} />
            <Text style={{ color: ESCURO, fontSize: 17, fontWeight: '800' }}>Quero ser motorista</Text>
          </TouchableOpacity>
          <Text style={{ color: SUAVE, fontSize: 13, textAlign: 'center', marginTop: 10 }}>Motorista: cadastre sua moto ou carro e receba direto do cliente.</Text>
          <Text accessibilityRole="button" onPress={() => onChoose('login')} style={{ color: TEXTO, fontSize: 16, textAlign: 'center', paddingVertical: 16 }}>
            Já tenho conta. <Text style={{ color: MUSGO, fontWeight: '800', textDecorationLine: 'underline' }}>Entrar</Text>
          </Text>
        </View>
      </ScrollView>

      <View style={{ paddingBottom: bottom + 18, paddingHorizontal: 26, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: pagina === i ? 26 : 9, height: 9, borderRadius: 5, backgroundColor: pagina === i ? MUSGO : '#cfd4b8' }} />
          ))}
        </View>
        {pagina < 3 ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continuar" onPress={() => irPara(pagina + 1)}
            style={{ alignSelf: 'stretch', alignItems: 'center', backgroundColor: MUSGO, borderRadius: 999, paddingVertical: 16, marginTop: 18 }}>
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>Continuar</Text>
          </TouchableOpacity>
        ) : (
          <Text style={{ color: SUAVE, fontSize: 13, textAlign: 'center', marginTop: 18 }}>Feito para Paragominas</Text>
        )}
      </View>
    </View>
  );
}
