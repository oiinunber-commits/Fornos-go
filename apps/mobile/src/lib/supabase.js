import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as ImageManipulator from 'expo-image-manipulator';
import { createClient } from '@supabase/supabase-js';
import { setProbe, watchedFetch } from './net';
import { contaGoogle } from './googleNativo';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = url && key
  ? createClient(url, key, {
      global: { fetch: watchedFetch },
      auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
    })
  : null;

/** Sem internet e com o login vencido, o Supabase não devolve a sessão; ela continua guardada no celular. */
export async function savedSession() {
  const { data, error } = await supabase.auth.getSession();
  if (data.session || error?.name !== 'AuthRetryableFetchError') return data.session;
  const v = JSON.parse((await AsyncStorage.getItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`)) || 'null');
  return v?.user ? v : null;
}
if (supabase) {
  setProbe(() => watchedFetch(`${url}/auth/v1/health`, { headers: { apikey: key } }));
  AppState.addEventListener('change', (s) =>
    s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh());
}

/** O botão do Google só aparece depois que o login for ligado no Supabase. */
export async function googleEnabled() {
  if (Platform.OS === 'web') return false; // no iPhone, por enquanto, só e-mail e senha
  const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  return !!(await r.json()).external?.google;
}

/** Entra com o Google dentro do app. Se o celular não deixar, usa o navegador. Falso se a pessoa desistiu. */
export async function signInWithGoogle() {
  try {
    const token = await contaGoogle();
    if (!token) return false;
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
    if (!error) return true;
  } catch { /* sem Google Play ou app sem a chave certa: segue pelo navegador */ }
  return googleNoNavegador();
}

async function googleNoNavegador() {
  const back = 'fornosgo://login', fail = 'Não foi possível entrar com o Google. Tente de novo';
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google',
    options: { redirectTo: back, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
  if (error) throw new Error(fail);
  const r = await WebBrowser.openAuthSessionAsync(data.url, back);
  if (r.type !== 'success') return false;
  const code = r.url.match(/[?&]code=([^&#]+)/)?.[1];
  if (!code) throw new Error(fail);
  const done = await supabase.auth.exchangeCodeForSession(decodeURIComponent(code));
  if (done.error) throw new Error(fail);
  return true;
}

/** Chama uma função do banco. As regras ficam lá; o app só mostra o resultado. */
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

/** Igual ao rpc, mas ainda funciona se o banco não tiver os campos novos. */
export async function rpcPlus(name, args, extra) {
  try { return await rpc(name, { ...args, ...extra }); } catch (e) { if (!/could not find the function/i.test(e.message)) throw e; return rpc(name, args); }
}

/** { ride_id } paga uma corrida; { topup } recarrega a carteira do motorista. */
export const createPix = (body) => callFunction('pix-create', body);

async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data;
  const answer = await error.context?.json?.().catch(() => null);
  throw new Error(answer?.error || 'Sem conexão. Tente de novo');
}

/** Link temporário da foto do motorista: ela não fica pública. */
export async function photoUrl(path) {
  const { data, error } = await supabase.storage.from('driver-documents').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

/** Apaga os documentos e a conta. As corridas ficam sem nome no servidor. */
export async function deleteAccount() {
  const files = await rpc('close_account');
  if (files?.length) { const { error } = await supabase.storage.from('driver-documents').remove(files); if (error) throw new Error('Não foi possível apagar seus documentos. Tente de novo'); }
  await rpc('delete_my_account');
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}
/** O administrador apaga a conta de outra pessoa: documentos primeiro, depois a conta. */
export async function adminDeleteAccount(id) {
  const files = await rpc('admin_close_account', { p_user: id });
  if (files?.length) { const { error } = await supabase.storage.from('driver-documents').remove(files); if (error) throw new Error('Não foi possível apagar os documentos. Tente de novo'); }
  await rpc('admin_delete_account', { p_user: id });
}

function base64ToBytes(b64) {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const bin = globalThis.atob ? globalThis.atob(clean) : null;
  if (bin !== null) {
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const len = clean.length;
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((len * 3) / 4 - pad);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = chars.indexOf(clean[i + 2]);
    const d = chars.indexOf(clean[i + 3]);
    out[p++] = (a << 2) | (b >> 4);
    if (c >= 0) out[p++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[p++] = ((c & 3) << 6) | d;
  }
  return out;
}

export async function uploadDocument(userId, kind, file) {
  const rawMime = String(file.mimeType || 'image/jpeg').split(';')[0].trim().toLowerCase();
  let mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  // Alguns celulares salvam a foto em WEBP/HEIC e o servidor recusava
  // ("mime type image/webp is not supported"). Converte para JPG aqui no
  // aparelho, antes de enviar: JPG o servidor sempre aceitou.
  if (['image/webp', 'image/heic', 'image/heif'].includes(mime) && file.uri) {
    try {
      const jpg = await ImageManipulator.manipulateAsync(file.uri, [],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      file = { ...file, uri: jpg.uri, base64: jpg.base64 || null };
      mime = 'image/jpeg';
    } catch {
      throw new Error('Não foi possível preparar essa foto. Tire a foto de novo ou escolha outra da galeria.');
    }
  }
  const ext = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'application/pdf': 'pdf',
  }[mime];
  if (!ext) throw new Error('Esse formato de arquivo não serve. Envie uma foto ou um PDF.');

  const path = `${userId}/${kind}-${Date.now()}.${ext}`;
  const bytes = file.base64
    ? base64ToBytes(file.base64)
    : await (await fetch(file.uri)).arrayBuffer();

  const { error } = await supabase.storage
    .from('driver-documents')
    .upload(path, bytes, { contentType: mime });

  if (error) {
    if (/mime type|not supported/i.test(error.message || ''))
      throw new Error('Não foi possível enviar essa foto. Tire a foto de novo ou escolha outra da galeria.');
    throw new Error('Falha ao enviar o documento. Confira sua internet e tente de novo.');
  }
  return path;
}
