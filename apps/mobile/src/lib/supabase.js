import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = url && key
  ? createClient(url, key, {
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

if (supabase) {
  AppState.addEventListener('change', (s) =>
    s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh());
}

/** Chama uma função do banco. As regras ficam lá; o app só mostra o resultado. */
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

/** { ride_id } paga uma corrida; { topup } recarrega a carteira do motorista. */
export const createPix = (body) => callFunction('pix-create', body);
/** Link do Mercado Pago onde o motorista autoriza receber direto na conta dele. */
export const mpConnectUrl = async () => (await callFunction('mp-connect', {})).url;

async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data;
  const answer = await error.context?.json?.().catch(() => null);
  throw new Error(answer?.error || 'Sem conexão. Tente de novo');
}

export async function uploadDocument(userId, kind, file) {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[file.mimeType];
  if (!ext) throw new Error('Envie uma foto JPG/PNG ou um PDF');
  const path = `${userId}/${kind}-${Date.now()}.${ext}`;
  const bytes = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('driver-documents')
    .upload(path, bytes, { contentType: file.mimeType });
  if (error) throw new Error('Falha ao enviar o documento: ' + error.message);
  return path;
}
