import React, { useEffect, useState } from 'react';
import { Alert, Modal, Text, TouchableOpacity as Base, View } from 'react-native';
import { TouchableOpacity } from './Toque';
import { C, Icon } from './ui';

const queue = []; let wake = () => {};
// O aviso cinza do Android dá lugar a um com a cara do app. Quem chama continua usando Alert.alert.
Alert.alert = (title, text, buttons) => { queue.push({ title, text, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }); wake(); };

const ICON = [[/cancel/i, 'close-circle-outline', 'ink'], [/excluir|bloque|certeza/i, 'alert-outline', 'danger'], [/ligar|ajuda/i, 'phone-outline', 'ink'], [/foto|cnh|documento|antecedente/i, 'camera-outline', 'ink'], [/localiza/i, 'map-marker-outline', 'ink'],
  [/recebeu|valor|crédito|saque|pix/i, 'cash', 'green'], [/confirmad|salvo|pronto|enviad/i, 'check', 'green'], [/não foi|errad|falta/i, 'alert-circle-outline', 'danger']];

/** Mostra um aviso por vez, na ordem em que foram pedidos. */
export default function Dialogs() {
  const [now, setNow] = useState(null);
  const next = () => setNow(queue[0] || null);
  useEffect(() => { wake = () => setNow((x) => x || queue[0]); wake(); return () => { wake = () => {}; }; }, []);
  if (!now) return null;
  const { title, text, buttons } = now;
  const press = (b) => { if (queue[0] !== now) return; queue.shift(); next(); setTimeout(() => b?.onPress?.(), 60); };
  const leave = buttons.length === 1 ? buttons[0] : buttons.find((b) => b.style === 'cancel' || /^(voltar|agora não|não)$/i.test(b.text));
  const main = buttons[buttons.length - 1], [, icon, tone] = ICON.find(([re]) => re.test(title || '')) || [null, 'bell-outline', 'ink'];
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => leave && press(leave)}>
      <View style={{ flex: 1, backgroundColor: '#000c', justifyContent: 'center', padding: 24 }}>
        <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 400, alignSelf: 'center', backgroundColor: C.panel, borderRadius: 28, borderWidth: 1, borderColor: C.line, padding: 22, elevation: 24 }}>
          <View style={{ alignSelf: 'center', width: 64, height: 64, borderRadius: 32, backgroundColor: tone === 'danger' ? C[tone] + '26' : '#e6e9da', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}><Icon name={icon} size={32} color={C[tone]} /></View>
          <Text style={{ color: C.white, fontSize: 21, fontWeight: '800', textAlign: 'center' }}>{title}</Text>
          {!!text && <Text style={{ color: C.muted, fontSize: 16, lineHeight: 23, textAlign: 'center', marginTop: 8 }}>{text}</Text>}
          <View style={{ marginTop: 20, gap: 10 }}>{[...buttons].reverse().map((b) => { const danger = b.style === 'destructive', on = danger ? false : (buttons.some((x) => x.style === 'destructive') ? b === leave : b === main), Tap = on ? TouchableOpacity : Base; return (
            <Tap key={b.text} accessibilityRole="button" onPress={() => press(b)} style={{ backgroundColor: on ? C.red : C.second, borderWidth: 1, borderColor: on ? C.red : C.secondLine, borderRadius: 999, paddingVertical: 15, alignItems: 'center' }}>
              <Text style={{ color: on ? C.on : danger ? C.danger : C.white, fontSize: 16, fontWeight: '800', textAlign: 'center' }}>{b.text || 'OK'}</Text></Tap>); })}</View>
        </View>
      </View>
    </Modal>
  );
}
