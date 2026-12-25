import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Text } from '../Texto';
import * as DocumentPicker from 'expo-document-picker';
import { rpc, uploadDocument } from '../lib/supabase';
import { Btn, C, Input, PlaceRow, s, Sheet, useAction } from '../ui';
import { mask } from './Details';

const br = (iso) => iso.split('-').reverse().join('/');
/** Vale até o fim do dia escrito no comprovante. */
export const expired = (iso) => new Date(`${iso}T23:59:59`) < new Date();
/** Situação do seguro em uma linha, para o motorista e para o administrador. */
export const insuranceState = (d) => (!d.insurance_path ? ['Falta o seguro de passageiros', C.amber] : expired(d.insurance_until) ? [`Seguro vencido em ${br(d.insurance_until)}`, C.danger] : [`Seguro ${d.insurance_company}, vale até ${br(d.insurance_until)}`, C.green]);

function until(text) {
  const [d, m, y] = text.split('/').map(Number), t = new Date(y, m - 1, d);
  if (!/^\d\d\/\d\d\/\d{4}$/.test(text) || t.getDate() !== d || t.getMonth() !== m - 1) throw new Error('Confira a validade. Exemplo: 30/11/2027');
  const iso = text.split('/').reverse().join('-');
  if (expired(iso)) throw new Error('Este seguro já venceu. Envie um que esteja valendo');
  return iso;
}

/** Linha que abre o envio do seguro. Não impede o motorista de trabalhar: quem decide é o administrador. */
export default function Insurance({ userId, driver, reload }) {
  const [open, setOpen] = useState(false), [f, setF] = useState({ company: '', until: '', file: null }), [busy, run] = useAction();
  const [title, color] = insuranceState(driver);
  const show = () => { setF({ company: driver.insurance_company || '', until: '', file: null }); setOpen(true); };
  const pick = () => run(async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'application/pdf'], copyToCacheDirectory: true });
    if (r.canceled) return;
    if (r.assets[0].size > 10 * 1024 * 1024) throw new Error('O arquivo deve ter até 10 MB');
    setF((x) => ({ ...x, file: r.assets[0] }));
  });
  const send = () => run(async () => {
    if (f.company.trim().length < 2) throw new Error('Informe qual é o seguro');
    const p_until = until(f.until);
    if (!f.file) throw new Error('Anexe o comprovante do seguro');
    await rpc('set_driver_insurance', { p_company: f.company, p_until, p_path: await uploadDocument(userId, 'seguro', f.file) });
    await reload(); setOpen(false); Alert.alert('Seguro enviado');
  });
  return (
    <>
      <PlaceRow icon="shield-car" color={color} title={title} detail={driver.insurance_path ? 'Toque para trocar' : 'Toque para dizer qual é e enviar o comprovante'} onPress={show} />
      {open && <Sheet title="Seguro de passageiros" onClose={() => setOpen(false)}>
        <Text style={s.muted}>É o seguro APP: cobre acidente com quem vai na corrida. Peça a um corretor e avise que é para transporte por aplicativo.</Text>
        <Input placeholder="Qual é o seguro? (nome da seguradora)" maxLength={80} value={f.company} onChangeText={(v) => setF({ ...f, company: v })} />
        <Input placeholder="Vale até (dia/mês/ano)" keyboardType="number-pad" maxLength={10} value={f.until} onChangeText={(v) => setF({ ...f, until: mask(v) })} />
        <Btn title={f.file ? 'Comprovante anexado ✓' : 'Anexar comprovante (foto ou PDF)'} secondary disabled={busy} onPress={pick} />
        <Btn title={busy ? 'Enviando…' : 'Enviar seguro'} disabled={busy} onPress={send} />
      </Sheet>}
    </>
  );
}
