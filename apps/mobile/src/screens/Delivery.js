import React, { useState } from 'react';
import { Modal, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SearchScreen from '../SearchScreen';
import { Back, Logo, Orbit, Row, Sky, StarButton, Title } from '../Space';
import { Bar, C, Choice, Input, money, s } from '../ui';

/** Pedir entrega: coleta, destino, o que vai e quem recebe. */
export default function Delivery({ from, to, near, recents, favorites, quote, error, payment, setPayment, pack, setPack, choose, busy, onRequest, onClose }) {
  const { top, bottom } = useSafeAreaInsets(), { width, height } = useWindowDimensions(), [find, setFind] = useState(null), [item, setItem] = useState(!!pack.item);
  const ready = !!quote && !!from && !!to, set = (k) => (v) => setPack({ ...pack, [k]: v });
  return (
    <Modal visible animationType="slide" onRequestClose={() => (find ? setFind(null) : onClose())} statusBarTranslucent navigationBarTranslucent>
      {find ? <SearchScreen field={find} near={near} {...{ recents, favorites }} onPick={(p) => { choose(find, p); setFind(null); }} onClose={() => setFind(null)} />
        : <View style={{ flex: 1, backgroundColor: '#000' }}><Bar /><Sky />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: top + 10, paddingBottom: bottom + 14 }}>
            <Logo /><View style={{ marginTop: 8 }}><Title>{'Envie pela\nórbita.'}</Title></View>
            <View style={{ alignItems: 'center', marginTop: 2 }}><Orbit art="box" w={Math.min(width, 480) * (height < 760 ? 0.72 : 1)} /></View>
            <View style={{ paddingHorizontal: 18 }}>
              <Row icon="map-marker-outline" title="Retirar em" detail={from ? from.text.split(',').slice(0, 2).join(',') : 'Endereço de coleta'} onPress={() => setFind('from')} />
              <Row icon="crosshairs" title="Entregar em" detail={to ? to.text.split(',').slice(0, 2).join(',') : 'Para onde vai?'} onPress={() => setFind('to')} />
              <Row icon="package-variant-closed" title="O que você vai enviar?" detail={pack.item || 'Descreva o item'} onPress={() => setItem(!item)} />
              {item && <View style={s.card}>
                <Input placeholder="Ex.: documento, chave, roupa" maxLength={80} value={pack.item} onChangeText={set('item')} />
                <Input placeholder="Nome de quem recebe" maxLength={60} value={pack.name} onChangeText={set('name')} />
                <Input placeholder="Telefone com DDD" keyboardType="phone-pad" value={pack.phone} onChangeText={set('phone')} />
                <Text style={[s.bold, { marginTop: 8 }]}>Quem paga?</Text><Choice value={pack.payer} onChange={set('payer')} options={[['sender', 'Eu, na coleta'], ['receiver', 'Quem recebe']]} />
                <Text style={[s.note, { marginTop: 4 }]}>Precisa caber na moto e pesar até 10 kg. Não pode mandar dinheiro, arma, droga nem animal.</Text></View>}
              <Choice value={payment} onChange={setPayment} options={[['pix', 'Pix'], ['cash', 'Dinheiro']]} />
              <Text style={{ color: C.white, fontSize: 17, textAlign: 'center', marginVertical: 12 }}>{error || (ready ? <>Entrega <Text style={{ fontWeight: '800' }}>{money(quote.delivery.fare)}</Text></> : to && from ? 'Calculando o preço…' : 'Escolha os endereços para ver o preço')}</Text>
            </View>
            <StarButton title={busy ? 'Pedindo…' : 'Pedir\nentrega'} label="Pedir entrega" disabled={busy || !ready} onPress={() => { if (!pack.item || !pack.name) setItem(true); onRequest(); }} />
          </ScrollView><Back top={top} onPress={onClose} />
        </View>}
    </Modal>
  );
}
