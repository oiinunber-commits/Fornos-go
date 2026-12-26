import React, { useRef, useState } from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TouchableOpacity } from '../Toque';
import { CategoryIcon, Icon, Logo } from '../ui';
import { WELCOME_STREET } from '../welcomeArt';
import { WELCOME_MOTO, WELCOME_CARRO, WELCOME_ENTREGA } from '../welcomeCards';
import { ESCOLHA_ENTRAR, ESCOLHA_MOTORISTA, ESCOLHA_PASSAGEIRO } from '../welcomeEscolhaArt';

const MUSGO = '#556B2F', ESCURO = '#33401d', BEGE = '#f6f5ef', TEXTO = '#2c331f', SUAVE = '#6b7258';
const CLARO = '#e4e8d2', CLARO2 = '#eef0e2', LINHA = '#dde1cf', BRANCO = '#ffffff';

const cartao = {
  backgroundColor: BRANCO, borderWidth: 1, borderColor: LINHA, borderRadius: 20,
  shadowColor: ESCURO, shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2,
};

// u encolhe tudo junto em celular baixo, pra caber sem rolar e sem cortar.
const titulo = (u) => ({ color: ESCURO, fontSize: 29 * u, lineHeight: 34 * u, fontWeight: '900', letterSpacing: -0.4 });
const destaque = { color: MUSGO, fontStyle: 'italic' };
const texto = (u) => ({ color: TEXTO, fontSize: 14.5 * u, lineHeight: 20 * u, marginTop: 8 * u });
const selo = { backgroundColor: CLARO2, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 };

function Cabecalho({ pagina, aoPular, top, u }) {
  return (
    <View style={{ paddingTop: top + 8 * u, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Logo size={26 * u} color={ESCURO} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={selo}><Text style={{ color: MUSGO, fontSize: 12, fontWeight: '900' }}>0{pagina + 1}</Text></View>
        {pagina < 3 ? (
          <Text accessibilityRole="button" accessibilityLabel="Pular apresentação" onPress={aoPular}
            style={{ color: MUSGO, fontSize: 15, fontWeight: '800', paddingVertical: 6 }}>Pular</Text>
        ) : null}
      </View>
    </View>
  );
}

function Rota() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 3, borderColor: MUSGO, backgroundColor: BRANCO }} />
      <View style={{ flex: 1, height: 2, backgroundColor: CLARO, marginHorizontal: 6 }} />
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: CLARO }} />
      <View style={{ flex: 1, height: 2, backgroundColor: CLARO, marginHorizontal: 6 }} />
      <Icon name="map-marker" size={19} color={MUSGO} />
    </View>
  );
}

function Pagina1({ width, height, top, u, aoPular }) {
  const categorias = [
    [WELCOME_MOTO, 'Moto', 'Rápido e econômico'],
    [WELCOME_CARRO, 'Carro', 'Para o seu dia a dia'],
    [WELCOME_ENTREGA, 'Entrega', 'Seus pedidos a caminho'],
  ];
  const fotoAltura = Math.max(210, Math.min(330, height * 0.40));
  return (
    <View style={{ width }}>
      <View style={{ overflow: 'hidden', backgroundColor: ESCURO }}>
        <Image source={{ uri: WELCOME_STREET }} resizeMode="cover" accessibilityIgnoresInvertColors
          accessibilityLabel="Rua de Paragominas com carro e moto da AEL"
          style={{ width: '100%', height: fotoAltura }} />
        <View style={{ position: 'absolute', top: top + 10, left: 20 }}>
          <Text style={{ color: BRANCO, fontSize: 30 * u, lineHeight: 32 * u, fontWeight: '900', letterSpacing: 2 }}>AEL</Text>
          <Text style={{ color: BRANCO, fontSize: 10.5, fontWeight: '800', letterSpacing: 2.2 }}>CARROS & MOTOS</Text>
        </View>
        <View style={{ position: 'absolute', top: top + 12, right: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(51,64,29,0.55)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Icon name="map-marker" size={13} color={BRANCO} />
            <Text style={{ color: BRANCO, fontSize: 11.5, fontWeight: '800' }}>Paragominas - PA</Text>
          </View>
          <Text accessibilityRole="button" accessibilityLabel="Pular apresentação" onPress={aoPular}
            style={{ color: BRANCO, fontSize: 14, fontWeight: '800', paddingVertical: 5 }}>Pular</Text>
        </View>
        <View style={{ position: 'absolute', bottom: -46, left: -40, right: -40, height: 80, borderRadius: 60, backgroundColor: BEGE }} />
      </View>

      <View style={{ paddingHorizontal: 22 }}>
        <Text style={[titulo(u), { marginTop: 2 }]}>A AEL chegou para inovar <Text style={destaque}>Paragominas</Text></Text>
        <Text style={texto(u)}>Mobilidade, entregas e praticidade em um só app, feito para a nossa cidade.</Text>
        <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 * u }}>
          {categorias.map(([foto, nome, detalhe]) => (
            <View key={nome} style={[cartao, { flex: 1, alignItems: 'center', paddingVertical: 9 * u, paddingHorizontal: 5, overflow: 'hidden' }]}>
              <Image source={{ uri: foto }} resizeMode="contain" accessibilityIgnoresInvertColors
                accessibilityLabel={nome + ' da AEL com pessoa'}
                style={{ width: '100%', height: 62 * u, borderRadius: 13, backgroundColor: '#f3efe3' }} />
              <Text style={{ color: ESCURO, fontSize: 14, fontWeight: '900', marginTop: 5 }}>{nome}</Text>
              <Text style={{ color: SUAVE, fontSize: 10, lineHeight: 13, textAlign: 'center', marginTop: 2 }}>{detalhe}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Pagina2({ width, u }) {
  const linhas = [
    ['qrcode', 'Pix rápido', 'Pague em segundos'],
    ['cash', 'Dinheiro', 'Pague como preferir'],
    ['shield-check-outline', 'Sem surpresa', 'O valor da tela é o valor final'],
  ];
  return (
    <View style={{ width, paddingHorizontal: 22, paddingTop: 10 * u }}>
      <Text style={titulo(u)}>Preço fechado{'\n'}<Text style={destaque}>na tela</Text></Text>
      <Text style={texto(u)}>Você sabe quanto vai pagar antes de confirmar.</Text>

      <View style={[cartao, { padding: 16 * u, marginTop: 16 * u }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <CategoryIcon kind="car" size={54 * u} wide />
          <View style={{ flex: 1 }}>
            <Text style={{ color: ESCURO, fontSize: 15.5, fontWeight: '900' }}>Sua corrida</Text>
            <Text style={{ color: SUAVE, fontSize: 13, marginTop: 2 }}>Paragominas - Centro</Text>
          </View>
        </View>
        <Rota />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 10 * u }}>
          <View>
            <Text style={{ color: SUAVE, fontSize: 12 }}>Distância</Text>
            <Text style={{ color: ESCURO, fontSize: 19 * u, fontWeight: '900', marginTop: 1 }}>3,0 km</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: MUSGO, fontSize: 26 * u, fontWeight: '900' }}>R$ 9,90</Text>
            <View style={{ backgroundColor: CLARO, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 3 }}>
              <Text style={{ color: ESCURO, fontSize: 11, fontWeight: '900' }}>Preço fechado</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={[cartao, { paddingHorizontal: 15, paddingVertical: 4, marginTop: 12 * u }]}>
        {linhas.map(([icon, nome, detalhe], i) => (
          <View key={nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 * u, borderTopWidth: i ? 1 : 0, borderTopColor: CLARO2 }}>
            <View style={{ width: 40 * u, height: 40 * u, borderRadius: 20 * u, backgroundColor: i === 1 ? MUSGO : CLARO2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={21 * u} color={i === 1 ? BRANCO : MUSGO} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: ESCURO, fontSize: 14.5, fontWeight: '900' }}>{nome}</Text>
              <Text style={{ color: SUAVE, fontSize: 12, marginTop: 1 }}>{detalhe}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Pagina3({ width, u }) {
  const dias = [['SEG', '12'], ['TER', '13'], ['QUA', '14'], ['QUI', '15'], ['SEX', '16']];
  const codigos = [
    ['qrcode', 'Código de embarque', 'Mostre ao motorista', 'AEL • 4827'],
    ['package-variant-closed', 'Código de entrega', 'Acompanhe seu pedido', 'ENT • 9031'],
  ];
  return (
    <View style={{ width, paddingHorizontal: 22, paddingTop: 10 * u }}>
      <Text style={titulo(u)}>Agende ou negocie{'\n'}<Text style={destaque}>o preço</Text></Text>
      <Text style={texto(u)}>Você escolhe o melhor horário e combina do seu jeito.</Text>

      <View style={[cartao, { padding: 14 * u, marginTop: 14 * u }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="calendar-check-outline" size={19} color={MUSGO} />
            <Text style={{ color: ESCURO, fontSize: 14.5, fontWeight: '900' }}>Agende sua corrida</Text>
          </View>
          <View style={selo}><Text style={{ color: MUSGO, fontSize: 11, fontWeight: '900' }}>Hoje</Text></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 7, marginTop: 11 * u }}>
          {dias.map(([dia, numero], i) => (
            <View key={dia} style={{ flex: 1, alignItems: 'center', borderRadius: 13, paddingVertical: 8 * u, backgroundColor: i === 2 ? MUSGO : CLARO2 }}>
              <Text style={{ color: i === 2 ? BEGE : SUAVE, fontSize: 9.5, fontWeight: '900' }}>{dia}</Text>
              <Text style={{ color: i === 2 ? BRANCO : ESCURO, fontSize: 15.5, fontWeight: '900', marginTop: 1 }}>{numero}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[cartao, { padding: 14 * u, marginTop: 10 * u }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <View style={{ width: 34 * u, height: 34 * u, borderRadius: 17 * u, backgroundColor: CLARO, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="account" size={19 * u} color={MUSGO} />
          </View>
          <View>
            <Text style={{ color: ESCURO, fontSize: 13.5, fontWeight: '900' }}>Motorista parceiro</Text>
            <Text style={{ color: MUSGO, fontSize: 11.5, fontWeight: '700' }}>online</Text>
          </View>
        </View>
        <View style={{ alignSelf: 'flex-end', backgroundColor: CLARO2, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 8 * u, marginTop: 10 * u }}>
          <Text style={{ color: TEXTO, fontSize: 13 }}>Posso fazer por R$ 11,00?</Text>
        </View>
        <View style={{ alignSelf: 'flex-start', backgroundColor: MUSGO, borderRadius: 15, paddingHorizontal: 12, paddingVertical: 8 * u, marginTop: 7 }}>
          <Text style={{ color: BRANCO, fontSize: 13, fontWeight: '800' }}>Fechado! Te espero às 14h.</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 10 * u }}>
          <View style={{ flex: 1, borderWidth: 1, borderColor: LINHA, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 * u }}>
            <Text style={{ color: SUAVE, fontSize: 12.5 }}>Negocie o preço...</Text>
          </View>
          <View style={{ width: 34 * u, height: 34 * u, borderRadius: 17 * u, backgroundColor: MUSGO, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={16 * u} color={BRANCO} />
          </View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 * u }}>
        {codigos.map(([icon, nome, detalhe, codigo]) => (
          <View key={nome} style={[cartao, { flex: 1, alignItems: 'center', padding: 11 * u }]}>
            <View style={{ width: 38 * u, height: 38 * u, borderRadius: 19 * u, backgroundColor: CLARO2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={20 * u} color={MUSGO} />
            </View>
            <Text style={{ color: ESCURO, fontSize: 12.5, fontWeight: '900', textAlign: 'center', marginTop: 6 }}>{nome}</Text>
            <Text style={{ color: SUAVE, fontSize: 10.5, textAlign: 'center', marginTop: 1 }}>{detalhe}</Text>
            <View style={{ backgroundColor: CLARO2, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, marginTop: 7 }}>
              <Text style={{ color: ESCURO, fontSize: 11, fontWeight: '900' }}>{codigo}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function Escolha({ imagem, descricao, nome, detalhe, principal, onPress, label, u }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={[cartao, { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 10 * u, marginTop: 11 * u, borderColor: principal ? MUSGO : LINHA }]}>
      <Image source={{ uri: imagem }} resizeMode="contain" accessibilityIgnoresInvertColors accessibilityLabel={descricao}
        style={{ width: 68 * u, height: 68 * u, borderRadius: 17, backgroundColor: CLARO2 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: ESCURO, fontSize: 16, fontWeight: '900' }}>{nome}</Text>
        <Text style={{ color: SUAVE, fontSize: 12.5, marginTop: 2 }}>{detalhe}</Text>
      </View>
      <View style={{ width: 36 * u, height: 36 * u, borderRadius: 18 * u, backgroundColor: principal ? MUSGO : CLARO2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="arrow-right" size={19 * u} color={principal ? BRANCO : MUSGO} />
      </View>
    </TouchableOpacity>
  );
}

function Pagina4({ width, top, u, onChoose }) {
  return (
    <View style={{ width }}>
      <View style={{ backgroundColor: MUSGO, paddingTop: top + 12 * u, paddingHorizontal: 22, paddingBottom: 20 * u, overflow: 'hidden', borderBottomRightRadius: 70 }}>
        <View style={{ position: 'absolute', top: -55, right: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: '#6b7f3e' }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={{ color: BRANCO, fontSize: 30 * u, lineHeight: 32 * u, fontWeight: '900', letterSpacing: 2 }}>AEL</Text>
            <Text style={{ color: BEGE, fontSize: 10.5, fontWeight: '800', letterSpacing: 2.2 }}>CARROS & MOTOS</Text>
          </View>
          <View style={selo}><Text style={{ color: MUSGO, fontSize: 12, fontWeight: '900' }}>04</Text></View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 22 }}>
        <Text style={[titulo(u), { textAlign: 'center', marginTop: 16 * u }]}>Escolha seu{'\n'}<Text style={destaque}>caminho</Text></Text>
        <Text style={[texto(u), { textAlign: 'center' }]}>Como você quer usar a AEL?</Text>

        <View style={{ marginTop: 10 * u }}>
          <Escolha principal u={u} imagem={ESCOLHA_PASSAGEIRO} descricao="Passageira pedindo corrida com carro verde chegando" nome="Quero pedir corrida" detalhe="Moto, carro ou entrega"
            label="Quero pedir corrida" onPress={() => onChoose('passenger')} />
          <Escolha u={u} imagem={ESCOLHA_MOTORISTA} descricao="Motorista sorrindo ao lado do carro verde" nome="Quero ser motorista" detalhe="Cadastre-se e comece a ganhar"
            label="Quero ser motorista" onPress={() => onChoose('driver')} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Já tenho conta. Entrar" onPress={() => onChoose('login')}
            style={[cartao, { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 10 * u, marginTop: 11 * u }]}>
            <Image source={{ uri: ESCOLHA_ENTRAR }} resizeMode="contain" accessibilityIgnoresInvertColors
              accessibilityLabel="Personagem simpático com celular na mão"
              style={{ width: 68 * u, height: 68 * u, borderRadius: 17, backgroundColor: CLARO2 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: ESCURO, fontSize: 16, fontWeight: '900' }}>Já tenho conta</Text>
              <Text style={{ color: SUAVE, fontSize: 12.5, marginTop: 2 }}>Acesse com seu login</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: MUSGO, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 }}>
              <Text style={{ color: BRANCO, fontSize: 13.5, fontWeight: '900' }}>Entrar</Text>
              <Icon name="arrow-right" size={15} color={BRANCO} />
            </View>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 16 * u }}>
          {[['shield-check-outline', 'Seguro'], ['clock-outline', 'Rápido'], ['heart-outline', 'Feito para você']].map(([icon, nome]) => (
            <View key={nome} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name={icon} size={15} color={MUSGO} />
              <Text style={{ color: SUAVE, fontSize: 11.5, fontWeight: '700' }}>{nome}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * Boas-vindas premium em 4 telinhas deslizando pro lado, iguais à imagem aprovada
 * e cabendo inteiras na tela do celular, sem rolar e sem cortar.
 * A última mantém a escolha de sempre: passageiro, motorista ou entrar.
 */
export default function Welcome({ onChoose }) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [pagina, setPagina] = useState(0);
  const rolagem = useRef(null);
  const irPara = (i) => { rolagem.current?.scrollTo({ x: i * width, animated: true }); setPagina(i); };
  const aoRolar = (e) => setPagina(Math.round(e.nativeEvent.contentOffset.x / width));
  const u = Math.max(0.78, Math.min(1, height / 820));

  return (
    <View style={{ flex: 1, backgroundColor: BEGE }}>
      <StatusBar style={pagina === 0 || pagina === 3 ? 'light' : 'dark'} />
      <View style={{ position: 'absolute', top: -100, right: -80, width: 240, height: 240, borderRadius: 120, backgroundColor: CLARO2 }} />
      <View style={{ position: 'absolute', bottom: -130, left: -90, width: 270, height: 270, borderRadius: 135, backgroundColor: '#e9ecd9' }} />

      {pagina === 1 || pagina === 2 ? (
        <Cabecalho pagina={pagina} top={top} u={u} aoPular={() => irPara(3)} />
      ) : null}

      <ScrollView ref={rolagem} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={aoRolar} style={{ flex: 1 }}>
        <Pagina1 width={width} height={height} top={top} u={u} aoPular={() => irPara(3)} />
        <Pagina2 width={width} u={u} />
        <Pagina3 width={width} u={u} />
        <Pagina4 width={width} top={top} u={u} onChoose={onChoose} />
      </ScrollView>

      <View style={{ paddingBottom: bottom + 14, paddingHorizontal: 22, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 7 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: pagina === i ? 28 : 8, height: 8, borderRadius: 4, backgroundColor: pagina === i ? MUSGO : '#cfd4b8' }} />
          ))}
        </View>
        {pagina < 3 ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Continuar" onPress={() => irPara(pagina + 1)}
            style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: MUSGO, borderRadius: 999, paddingVertical: 15 * u, marginTop: 14 * u }}>
            <Text style={{ color: BRANCO, fontSize: 17, fontWeight: '900' }}>Continuar</Text>
            <View style={{ position: 'absolute', right: 7, width: 36 * u, height: 36 * u, borderRadius: 18 * u, backgroundColor: ESCURO, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="arrow-right" size={19 * u} color={BRANCO} />
            </View>
          </TouchableOpacity>
        ) : (
          <Text style={{ color: SUAVE, fontSize: 12.5, textAlign: 'center', marginTop: 14 }}>Termos de uso • Privacidade</Text>
        )}
      </View>
    </View>
  );
}
