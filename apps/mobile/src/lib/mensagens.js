import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { notify } from './notify';

const SEEN = 'mensagem-avisada';
let chain = Promise.resolve();
/** Avisa com som a última mensagem da outra pessoa, uma vez só, venha da tela aberta ou do serviço com a tela apagada.
 *  O banco só mostra mensagens de corridas em andamento em que a pessoa participa. */
export const tellMessages = (me, from) => (chain = chain.then(async () => {
  const { data, error } = await supabase.from('ride_messages').select('id,body,created_at').neq('sender_id', me).order('id', { ascending: false }).limit(1);
  const m = data?.[0];
  if (error || !m || Number(await AsyncStorage.getItem(SEEN) || 0) >= m.id) return;
  await AsyncStorage.setItem(SEEN, String(m.id));
  if (Date.now() - new Date(m.created_at) < 180000) await notify(from, m.body, 'mensagem');
}).catch(() => {}));
