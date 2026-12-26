import React, { useRef, useState } from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { CategoryIcon, Icon, Logo } from '../ui';
import { WELCOME_STREET } from '../welcomeArt';

const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f6f5ef', TEXTO = '#2c331f', SUAVE = '#6b7258';
const CLARO = '#e4e8d2', CLARO2 = '#eef0e2', LINHA = '#dde1cf', BRANCO = '#ffffff';

const cartao = {
  backgroundColor: BRANCO, borderWidth: 1, borderColor: LINHA, borderRadius: 22,
  shadowColor: ESCURO, shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2,
};
const titulo = { color: ESCURO, fontSize: 30, lineHeight: 35, fontWeight: '900', letterSpacing: -0.4 };
const destaque = { color: MUSGO, fontStyle: 'italic' };
const texto = { color: TEXTO, fontSize: 15.5, lineHeight: 22, marginTop: 10 };
const selo = { backgroundColor: CLARO2, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 };

function Cabecalho({ pagina, aoPular, top }) {
  return (
    <View style={{ paddingTop: top + 10, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Logo size={28} color={ESCURO} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={selo}><Text style={{ color: MUSGO, fontSize: 12, fontWeight: '900' }}>0{pagina + 1}</Text></View>
        {pagina < 3 ? (
          <Text accessibilityRole="button" accessibilityLabel="Pular apresentação" onPress={aoPular}
            style={{ color: MUSGO, fontSize: 15, fontWeight: '800', paddingVertical: 8 }}>Pular</Text>
        ) : null}
      </View>
    </View>
  );
}

function Rota({ cor = MUSGO }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 3, borderColor: cor, backgroundColor: BRANCO }} />
      <View style={{ flex: 1, height: 2, backgroundColor: CLARO, marginHorizontal: 6 }} />
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: CLARO }} />
      <View style={{ flex: 1, height: 2, backgroundColor: CLARO, marginHorizontal: 6 }} />
      <Icon name="map-marker" size={20} color={cor} />
    </View>
  );
}

function Pagina1({ width, fotoAltura }) {
  const categorias = [
    ['motorbike', 'Moto', 'Rápido e econômico'],
    ['car-outline', 'Carro', 'Para o seu dia a dia'],
    ['package-variant-closed', 'Entrega', 'Seus pedidos a caminho'],
  ];
  return (
    <View style={{ width, paddingHorizontal: 24, justifyContent: 'center' }}>
      <View style={{ borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: LINHA, backgroundColor: ESCURO }}>
        <Image source={{ uri: WELCOME_STREET }} resizeMode="cover" accessibilityIgnoresInvertColors
          accessibilityLabel="Rua de Paragominas com carro e moto da AEL"
          style={{ width: '100%', height: fotoAltura }} />
      </View>

      <Text style={[titulo, { marginTop: 22 }]}>A AEL chegou para inovar <Text style={destaque}>Paragominas</Text></Text>
      <Text style={texto}>Mobilidade, entregas e praticidade em um só app, feito para a nossa cidade.</Text>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
        {categorias.map(([icon, nome, detalhe]) => (
          <View key={nome} style={[cartao, { flex: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6 }]}>
            <Icon name={icon} size={30} color={MUSGO} />
            <Text style={{ color: ESCURO, fontSize: 14, fontWeight: '900', marginTop: 7 }}>{nome}</Text>
            <Text style={{ color: SUAVE, fontSize: 10.5, lineHeight: 14, textAlign: 'center', marginTop: 3 }}>{detalhe}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Pagina2({ width }) {
  const linhas = [
    ['qrcode', 'Pix rápido', 'Pague em segundos'],
    ['cash', 'Dinheiro', 'Pague como preferir'],
    ['shield-check-outline', 'Sem surpresa', 'O valor da tela é o valor final'],
  ];
  return (
    <View style={{ width, paddingHorizontal: 24, justifyContent: 'center' }}>
      <Text style={titulo}>Preço fechado{'\n'}<Text style={destaque}>na tela</Text></Text>
      <Text style={texto}>Você sabe quanto vai pagar antes de confirmar.</Text>

      <View style={[cartao, { padding: 18, marginTop: 22 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <CategoryIcon kind="car" size={58} wide />
          <View style={{ flex: 1 }}>
            <Text style={{ color: SUAVE, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 }}>SUA CORRIDA</Text>
            <Text style={{ color: ESCURO, fontSize: 17, fontWeight: '900', marginTop: 3 }}>Paragominas • Centro</Text>
            <Text style={{ color: SUAVE, fontSize: 13, marginTop: 2 }}>Preço conhecido antes de confirmar</Text>
          </View>
        </View>
        <Rota />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 14 }}>
          <View>
            <Text style={{ color: SUAVE, fontSize: 12.5 }}>Distância</Text>
            <Text style={{ color: ESCURO, fontSize: 19, fontWeight: '900', marginTop: 2 }}>3,0 km</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: MUSGO, fontSize: 26, fontWeight: '900' }}>R$ 9,90</Text>
            <View style={{ backgroundColor: CLARO, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 }}>
              <Text style={{ color: ESCURO, fontSize: 11.5, fontWeight: '900' }}>Preço fechado</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={[cartao, { paddingHorizontal: 16, paddingVertical: 6, marginTop: 14 }]}>
        {linhas.map(([icon, nome, detalhe], i) => (
          <View key={nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: CLARO2 }}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: CLARO2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} color={MUSGO} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: ESCURO, fontSize: 15, fontWeight: '900' }}>{nome}</Text>
              <Text style={{ color: SUAVE, fontSize: 12.5, marginTop: 1 }}>{detalhe}</Text>
            </View>
            <Icon name="check-circle" size={20} color={MUSGO} />
          </View>
        ))}
      </View>
    </View>
  );
}

function Pagina3({ width }) {
  const dias = [['SEG', '12'], ['TER', '13'], ['QUA', '14'], ['QUI', '15'], ['SEX', '16']];
  const codigos = [
    ['qrcode', 'Código de embarque', 'Mostre ao motorista', 'AEL • 4827'],
    ['package-variant-closed', 'Código de entrega', 'Acompanhe seu pedido', 'ENT • 9031'],
  ];
  return (
    <View style={{ width, paddingHorizontal: 24, justifyContent: 'center' }}>
      <Text style={titulo}>Agende ou negocie{'\n'}<Text style={destaque}>o preço</Text></Text>
      <Text style={texto}>Você escolhe o melhor horário e combina do seu jeito.</Text>

      <View style={[cartao, { padding: 16, marginTop: 18 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="calendar-check-outline" size={20} color={MUSGO} />
            <Text style={{ color: ESCURO, fontSize: 15, fontWeight: '900' }}>Agende sua corrida</Text>
          </View>
          <View style={selo}><Text style={{ color: MUSGO, fontSize: 11, fontWeight: '900' }}>Hoje</Text></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          {dias.map(([dia, numero], i) => (
            <View key={dia} style={{ flex: 1, alignItems: 'center', borderRadius: 14, paddingVertical: 9, backgroundColor: i === 2 ? MUSGO : CLARO2 }}>
              <Text style={{ color: i === 2 ? BEGE : SUAVE, fontSize: 10, fontWeight: '900' }}>{dia}</Text>
              <Text style={{ color: i === 2 ? BRANCO : ESCURO, fontSize: 16, fontWeight: '900', marginTop: 2 }}>{numero}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[cartao, { padding: 16, marginTop: 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: CLARO, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="account" size={21} color={MUSGO} />
          </View>
          <View>
            <Text style={{ color: ESCURO, fontSize: 14, fontWeight: '900' }}>Motorista parceiro</Text>
            <Text style={{ color: MUSGO, fontSize: 12, fontWeight: '700' }}>online</Text>
          </View>
        </View>
        <View style={{ alignSelf: 'flex-end', backgroundColor: CLARO2, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, marginTop: 12 }}>
          <Text style={{ color: TEXTO, fontSize: 13.5 }}>Posso fazer por R$ 11,00?</Text>
        </View>
        <View style={{ alignSelf: 'flex-start', backgroundColor: MUSGO, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, marginTop: 8 }}>
          <Text style={{ color: BRANCO, fontSize: 13.5, fontWeight: '800' }}>Fechado! Te espero às 14h.</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1, borderWidth: 1, borderColor: LINHA, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 }}>
            <Text style={{ color: SUAVE, fontSize: 13 }}>Negocie o preço...</Text>
          </View>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: MUSGO, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={17} color={BRANCO} />
          </View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        {codigos.map(([icon, nome, detalhe, codigo]) => (
          <View key={nome} style={[cartao, { flex: 1, alignItems: 'center', padding: 13 }]}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: CLARO2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} color={MUSGO} />
            </View>
            <Text style={{ color: ESCURO, fontSize: 13, fontWeight: '900', textAlign: 'center', marginTop: 7 }}>{nome}</Text>
            <Text style={{ color: SUAVE, fontSize: 11, textAlign: 'center', marginTop: 2 }}>{detalhe}</Text>
            <View style={{ backgroundColor: CLARO2, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 8 }}>
              <Text style={{ color: ESCURO, fontSize: 11.5, fontWeight: '900' }}>{codigo}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Escolha({ icon, nome, detalhe, principal, onPress, label }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={[cartao, { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginTop: 12, borderColor: principal ? MUSGO : LINHA }]}>
      <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: principal ? MUSGO : CLARO2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={30} color={principal ? BRANCO : MUSGO} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: ESCURO, fontSize: 16.5, fontWeight: '900' }}>{nome}</Text>
        <Text style={{ color: SUAVE, fontSize: 13, marginTop: 2 }}>{detalhe}</Text>
      </View>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: principal ? MUSGO : CLARO2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="arrow-right" size={20} color={principal ? BRANCO : MUSGO} />
      </View>
    </TouchableOpacity>
  );
}

function Pagina4({ width, onChoose }) {
  return (
    <View style={{ width, paddingHorizontal: 24, justifyContent: 'center' }}>
      <View style={{ backgroundColor: MUSGO, borderRadius: 26, paddingHorizontal: 18, paddingVertical: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: -45, right: -25, width: 130, height: 130, borderRadius: 65, backgroundColor: '#6b7f3e' }} />
        <Text style={{ color: BEGE, fontSize: 13, fontWeight: '900', letterSpacing: 1.5 }}>AEL • CARROS & MOTOS</Text>
        <Text style={{ color: BRANCO, fontSize: 15, fontWeight: '700', marginTop: 4 }}>Mobilidade • Corrida • Entrega • Paragominas - PA</Text>
      </View>

      <Text style={[titulo, { textAlign: 'center', marginTop: 22 }]}>Escolha seu{'\n'}<Text style={destaque}>caminho</Text></Text>
      <Text style={[texto, { textAlign: 'center' }]}>Como você quer usar a AEL?</Text>

      <View style={{ marginTop: 14 }}>
        <Escolha principal icon="car-outline" nome="Quero pedir corrida" detalhe="Moto, carro ou entrega"
          label="Quero pedir corrida" onPress={() => onChoose('passenger')} />
        <Escolha icon="steering" nome="Quero ser motorista" detalhe="Cadastre-se e comece a ganhar"
          label="Quero ser motorista" onPress={() => onChoose('driver')} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Já tenho conta. Entrar" onPress={() => onChoose('login')}
          style={[cartao, { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, marginTop: 12 }]}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: CLARO2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="account" size={30} color={MUSGO} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: ESCURO, fontSize: 16.5, fontWeight: '900' }}>Já tenho conta</Text>
            <Text style={{ color: SUAVE, fontSize: 13, marginTop: 2 }}>Acesse com seu login</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: MUSGO, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 }}>
            <Text style={{ color: BRANCO, fontSize: 14, fontWeight: '900' }}>Entrar</Text>
            <Icon name="arrow-right" size={16} color={BRANCO} />
          </View>
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 20 }}>
        {[['shield-check-outline', 'Seguro'], ['clock-outline', 'Rápido'], ['heart-outline', 'Feito para você']].map(([icon, nome]) => (
          <View key={nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={icon} size={16} color={MUSGO} />
            <Text style={{ color: SUAVE, fontSize: 11.5, fontWeight: '700' }}>{nome}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Apresentação de boas-vindas premium em 4 telinhas deslizando pro lado, antes do login.
 * A última telinha mantém a escolha de sempre: passageiro, motorista ou entrar.
 */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [pagina, setPagina] = useState(0);
  const rolagem = useRef(null);
  const irPara = (i) => { rolagem.current?.scrollTo({ x: i * width, animated: true }); setPagina(i); };
  const aoRolar = (e) => setPagina(Math.round(e.nativeEvent.contentOffset.x / width));
  const fotoAltura = height < 730 ? 195 : 252;

  return (
    <View style={{ flex: 1, backgroundColor: BEGE }}>
      <StatusBar style="dark" />
      <View style={{ position: 'absolute', top: -100, right: -80, width: 240, height: 240, borderRadius: 120, backgroundColor: CLARO2 }} />
      <View style={{ position: 'absolute', bottom: -130, left: -90, width: 270, height: 270, borderRadius: 135, backgroundColor: '#e9ecd9' }} />

      <Cabecalho pagina={pagina} top={top} aoPular={() => irPara(3)} />

      <ScrollView ref={rolagem} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={aoRolar} style={{ flex: 1 }}>
        <Pagina1 width={width} fotoAltura={fotoAltura} />
        <Pagina2 width={width} />
        <Pagina3 width={width} />
        <Pagina4 width={width} onChoose={onChoose} />
      </ScrollView>

      <View style={{ paddingBottom: bottom + 16, paddingHorizontal: 24, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 7 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: pagina === i ? 28 : 8, height: 8, borderRadius: 4, backgroundColor: pagina === i ? MUSGO : '#cfd4b8' }} />
          ))}
        </View>
        {pagina < 3 ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continuar" onPress={() => irPara(pagina + 1)}
            style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: MUSGO, borderRadius: 999, paddingVertical: 16, marginTop: 16 }}>
            <Text style={{ color: BRANCO, fontSize: 17, fontWeight: '900' }}>Continuar</Text>
            <View style={{ position: 'absolute', right: 8, width: 38, height: 38, borderRadius: 19, backgroundColor: ESCURO, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="arrow-right" size={20} color={BRANCO} />
            </View>
          </TouchableOpacity>
        ) : (
          <Text style={{ color: SUAVE, fontSize: 13, textAlign: 'center', marginTop: 16 }}>Termos de uso • Privacidade</Text>
        )}
      </View>
    </View>
  );
}
