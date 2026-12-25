import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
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

function base64ToBuffer(b64) {
  const raw = String(b64).replace(/^data:[^;]+;base64,/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const clean = raw + '='.repeat((4 - (raw.length % 4)) % 4);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((clean.length * 3) / 4 - pad);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = chars.indexOf(clean[i + 2]);
    const d = chars.indexOf(clean[i + 3]);
    bytes[p++] = (a << 2) | (b >> 4);
    if (c !== -1) bytes[p++] = ((b & 15) << 4) | (c >> 2);
    if (d !== -1) bytes[p++] = ((c & 3) << 6) | d;
  }
  return bytes.buffer;
}

function readUriAsBuffer(uri) {
  if (Platform.OS === 'web') return fetch(uri).then((r) => r.arrayBuffer());
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error('Não foi possível ler o arquivo no celular'));
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

export async function uploadDocument(userId, kind, file) {
  const mime = file.mimeType === 'image/jpg' ? 'image/jpeg' : (file.mimeType || 'image/jpeg');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf' }[mime];
  if (!ext) throw new Error('Envie uma foto JPG/PNG ou um PDF');
  const path = `${userId}/${kind}-${Date.now()}.${ext}`;
  const bytes = file.base64 ? base64ToBuffer(file.base64) : await readUriAsBuffer(file.uri);
  if (!bytes || bytes.byteLength === 0) throw new Error('A foto veio vazia. Tente escolher outra imagem.');
  const { error } = await supabase.storage.from('driver-documents')
    .upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new Error('Falha ao enviar o documento: ' + error.message);
  return path;
}
