import { GoogleSignin } from '@react-native-google-signin/google-signin';

// Identificador público do login do Google (o mesmo que está no Supabase)
const WEB = '357312028405-gldk55ipn0o7o1a1vsnq3u64ne98t1dr.apps.googleusercontent.com';

/** Lista de contas do próprio Android, sem abrir o navegador. Devolve a prova da conta, ou nulo se a pessoa desistiu. */
export async function contaGoogle() {
  GoogleSignin.configure({ webClientId: WEB });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: false });
  await GoogleSignin.signOut().catch(() => {}); // sempre deixa escolher a conta
  const r = await GoogleSignin.signIn();
  if (r.type !== 'success') return null;
  if (!r.data?.idToken) throw new Error('sem prova da conta');
  return r.data.idToken;
}
