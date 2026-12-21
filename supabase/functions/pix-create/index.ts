import { admin, cors, env, json, rpc, RpcError } from "../_shared/db.ts";
import { mp, MpError, type MpPayment } from "../_shared/mercadopago.ts";
import { sellerToken } from "../_shared/seller.ts";

interface Payment {
  id: string; status: string; amount: number; expires_at: string;
  qr_code: string | null; qr_code_base64: string | null; ticket_url: string | null;
  mp_seller: string | null; application_fee: number | null;
}
const view = (p: Payment) => ({
  id: p.id, status: p.status, amount: p.amount, expires_at: p.expires_at,
  qr_code: p.qr_code, qr_code_base64: p.qr_code_base64, ticket_url: p.ticket_url,
});

// O provedor disse não de forma definitiva; queda e excesso de chamadas não contam.
const refused = (e: unknown) => e instanceof MpError && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 409;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  let payment: Payment | undefined;
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user?.email) return json({ error: "Faça login para continuar" }, 401);
    const { ride_id, topup } = await req.json().catch(() => ({}));
    if (typeof ride_id !== "string" && typeof topup !== "number") return json({ error: "Corrida não informada" }, 400);

    payment = typeof topup === "number"
      ? await rpc<Payment>("topup_prepare", { p_user: user.id, p_amount: topup })
      : await rpc<Payment>("pix_prepare", { p_ride: ride_id, p_user: user.id });
    if (payment.status !== "creating") return json(view(payment));

    const p = payment;
    // O id da cobrança é a chave de idempotência: repetir não gera cobrança dupla.
    const charge = async (x: Payment) =>
      await mp<MpPayment>("POST", "/v1/payments", {
        key: x.id,
        token: await sellerToken(x.mp_seller),
        body: {
          transaction_amount: Number(x.amount),
          ...(Number(x.application_fee) > 0 ? { application_fee: Number(x.application_fee) } : {}),
          description: typeof topup === "number" ? "Crédito FORNOS GO" : "Corrida FORNOS GO",
          payment_method_id: "pix",
          external_reference: x.id,
          date_of_expiration: new Date(x.expires_at).toISOString().replace("Z", "+00:00"),
          notification_url: `${env("SUPABASE_URL")}/functions/v1/pix-webhook?source_news=webhooks`,
          payer: { email: user.email },
        },
      });
    let created: MpPayment;
    try {
      created = await charge(p);
      if (p.mp_seller) await rpc("mp_seller_problem", { p_mp_user: p.mp_seller, p_problem: null });
    } catch (e) {
      // A conta do motorista recusou: cobra pela plataforma para não travar a corrida.
      if (!p.mp_seller || !refused(e)) throw e;
      console.error("pix-create divisão recusada", p.id, e);
      await rpc("mp_seller_problem", { p_mp_user: p.mp_seller, p_problem: (e as MpError).status === 401
        ? "Conecte sua conta de novo" : "Sua conta recusou o Pix. Confira se ela tem uma chave Pix cadastrada" });
      await rpc("pix_fail", { p_payment: p.id, p_error: String(e), p_final: true });
      payment = await rpc<Payment>("pix_prepare", { p_ride: ride_id, p_user: user.id, p_split: false });
      if (payment.status !== "creating") return json(view(payment));
      created = await charge(payment);
    }
    const t = created.point_of_interaction?.transaction_data;
    if (!t?.qr_code) throw new MpError(422, `Mercado Pago não gerou o QR Code (status ${created.status})`);
    return json(view(await rpc<Payment>("pix_attach", {
      p_payment: payment.id, p_provider_id: String(created.id), p_qr: t.qr_code,
      p_qr_base64: t.qr_code_base64 ?? null, p_ticket_url: t.ticket_url ?? null,
    })));
  } catch (e) {
    if (e instanceof RpcError) {
      // P0001 e 42501 são mensagens escritas para o usuário
      if (e.code === "P0001" || e.code === "42501") return json({ error: e.message }, 409);
    }
    console.error("pix-create", e);
    if (payment?.status === "creating") {
      await rpc("pix_fail", { p_payment: payment.id, p_error: String(e), p_final: refused(e) }).catch(console.error);
    }
    return json({ error: "Não foi possível gerar o Pix agora. Tente de novo em instantes" }, 502);
  }
});
