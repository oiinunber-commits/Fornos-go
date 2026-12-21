import { json, rpc } from "../_shared/db.ts";
import { applyPayment, getPayment, MpError, validSignature } from "../_shared/mercadopago.ts";
import { sellerToken } from "../_shared/seller.ts";

// O corpo da notificação nunca é usado como verdade: ele só diz qual pagamento consultar.
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  const q = new URL(req.url).searchParams;
  const id = q.get("data.id") ?? "";
  try {
    if (!id || !(await validSignature(req, id))) return json({ error: "Assinatura inválida" }, 401);
    if (q.get("type") !== "payment") return json({ ignored: true });
    const seller = await rpc<string | null>("mp_payment_seller", { p_provider_id: id });
    const result = await applyPayment(await getPayment(id, await sellerToken(seller)));
    if (result.endsWith("mismatch")) console.error("pix-webhook", id, result);
    return json({ result });
  } catch (e) {
    // o simulador do painel envia ids que não existem
    if (e instanceof MpError && e.status === 404) return json({ ignored: true });
    console.error("pix-webhook", id, e);
    return json({ error: "Falha temporária" }, 500); // o Mercado Pago tenta de novo
  }
});
