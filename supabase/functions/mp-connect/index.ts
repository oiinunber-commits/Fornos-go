import { admin, cors, env, json, rpc, RpcError } from "../_shared/db.ts";
import { expiry, oauthToken, seal } from "../_shared/seller.ts";

const redirect = () => `${env("SUPABASE_URL")}/functions/v1/mp-connect`;
const page = (text: string, status = 200) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });

// POST: o motorista logado pede o link. GET: o Mercado Pago devolve a autorização.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "POST") {
    try {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: { user } } = await admin.auth.getUser(token);
      if (!user) return json({ error: "Faça login para continuar" }, 401);
      const client = Deno.env.get("MP_CLIENT_ID");
      if (!client || !Deno.env.get("MP_CLIENT_SECRET")) return json({ error: "O recebimento automático ainda não foi ligado" }, 409);
      const state = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
      await rpc("mp_connect_begin", { p_user: user.id, p_state: state });
      return json({
        url: "https://auth.mercadopago.com.br/authorization?" + new URLSearchParams({
          client_id: client, response_type: "code", platform_id: "mp", state, redirect_uri: redirect(),
        }),
      });
    } catch (e) {
      if (e instanceof RpcError && (e.code === "P0001" || e.code === "42501")) return json({ error: e.message }, 409);
      console.error("mp-connect", e);
      return json({ error: "Não foi possível conectar agora. Tente de novo" }, 502);
    }
  }
  if (req.method !== "GET") return json({ error: "Método não permitido" }, 405);

  const q = new URL(req.url).searchParams, code = q.get("code"), state = q.get("state");
  if (!code || !state) return page("A conexão não foi autorizada. Volte para o app FORNOS GO e tente de novo.", 400);
  try {
    const driver = await rpc<string | null>("mp_connect_claim", { p_state: state });
    if (!driver) return page("Este link venceu. Volte para o app FORNOS GO e toque em Conectar de novo.", 400);
    const t = await oauthToken({ grant_type: "authorization_code", code, redirect_uri: redirect() });
    const seller = String(t.user_id);
    // o token de produção termina com o número da conta dona
    if (env("MP_ACCESS_TOKEN").split("-").pop() === seller) {
      return page("Esta é a conta da própria plataforma. Saia dela no navegador e entre com a conta do motorista.", 409);
    }
    await rpc("mp_connect_save", {
      p_driver: driver, p_mp_user: seller, p_access: await seal(t.access_token), p_refresh: await seal(t.refresh_token), p_expires: expiry(t),
    });
    return page("Tudo certo! Sua conta do Mercado Pago foi conectada. Pode voltar para o app FORNOS GO.");
  } catch (e) {
    if (e instanceof RpcError && e.code === "P0001") return page(e.message, 409);
    console.error("mp-connect", e);
    return page("Não foi possível conectar agora. Volte para o app FORNOS GO e tente de novo.", 502);
  }
});
