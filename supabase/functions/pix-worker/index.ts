import { json, rpc } from "../_shared/db.ts";
import { applyPayment, getPayment, mp } from "../_shared/mercadopago.ts";
import { sellerToken } from "../_shared/seller.ts";

interface Job { id: string; status: string; provider_payment_id: string; mp_seller: string | null }

async function run(job: Job): Promise<string> {
  // Consulta antes de agir: o pagamento pode ter mudado desde a última vez.
  const token = await sellerToken(job.mp_seller);
  let current = await getPayment(job.provider_payment_id, token);
  let state = await applyPayment(current);

  if (state === "cancel_pending" && ["pending", "in_process"].includes(current.status)) {
    current = await mp("PUT", `/v1/payments/${job.provider_payment_id}`, { token, body: { status: "cancelled" } });
    state = await applyPayment(current);
  } else if (state === "refund_pending" && current.status === "approved") {
    await mp("POST", `/v1/payments/${job.provider_payment_id}/refunds`, { token, key: `refund-${job.id}`, body: {} });
    state = await applyPayment(await getPayment(job.provider_payment_id, token));
  }
  return state;
}

Deno.serve(async (req) => {
  if (!(await rpc<boolean>("valid_cron_secret", { p_secret: req.headers.get("x-cron-secret") ?? "" }))) {
    return json({ error: "Não autorizado" }, 401);
  }
  const jobs = await rpc<Job[]>("pix_claim_work", { p_limit: 20 });
  const results = await Promise.all(jobs.map(async (job) => {
    try {
      return { id: job.id, state: await run(job) };
    } catch (e) {
      console.error("pix-worker", job.id, e);
      await rpc("pix_fail", { p_payment: job.id, p_error: String(e) }).catch(console.error);
      return { id: job.id, state: "error" };
    }
  }));
  return json({ processed: results.length, results });
});
