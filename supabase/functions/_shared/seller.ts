import { env, rpc } from "./db.ts";
import { mp, MpError } from "./mercadopago.ts";

// Conta do Mercado Pago de cada motorista. Os tokens só existem abertos aqui dentro.
interface Seller { mp_user_id: string; access_token: string; refresh_token: string; expires_at: string }
export interface OAuthToken { access_token: string; refresh_token: string; expires_in: number; user_id: number | string }

async function cipherKey() {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("fornos-mp-token:" + env("MP_CLIENT_SECRET")));
  return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function seal(text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cipherKey(), new TextEncoder().encode(text));
  return b64(iv) + "." + b64(new Uint8Array(data));
}
export async function open(sealed: string): Promise<string> {
  const [iv, data] = sealed.split(".").map(unb64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await cipherKey(), data));
}

export const oauthToken = (grant: Record<string, string>) =>
  mp<OAuthToken>("POST", "/oauth/token", {
    token: "",
    body: { client_id: env("MP_CLIENT_ID"), client_secret: env("MP_CLIENT_SECRET"), ...grant },
  });
export const expiry = (t: OAuthToken) => new Date(Date.now() + t.expires_in * 1000).toISOString();

/** Token do motorista, renovado quando falta menos de 30 dias. Sem vendedor, usa o da plataforma. */
export async function sellerToken(id: string | null | undefined): Promise<string | undefined> {
  if (!id) return undefined;
  const s = await rpc<Seller>("mp_seller_get", { p_mp_user: id });
  const left = new Date(s.expires_at).getTime() - Date.now();
  if (left < 30 * 864e5) {
    try {
      const t = await oauthToken({ grant_type: "refresh_token", refresh_token: await open(s.refresh_token) });
      await rpc("mp_seller_refresh", {
        p_mp_user: id, p_access: await seal(t.access_token), p_refresh: await seal(t.refresh_token), p_expires: expiry(t),
      });
      return t.access_token;
    } catch (e) {
      console.error("renovar token", id, e instanceof MpError ? e.status : e);
      if (left <= 0) throw new MpError(401, "Conexão do motorista expirada");
    }
  }
  return await open(s.access_token);
}
