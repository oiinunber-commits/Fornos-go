import { env, rpc, safeEqual } from "./db.ts";

// MP_API_URL existe só para os testes apontarem para um servidor simulado.
const base = Deno.env.get("MP_API_URL") ?? "https://api.mercadopago.com";

export class MpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export interface MpPayment {
  id: number | string;
  status: string;
  transaction_amount: number;
  currency_id?: string;
  external_reference?: string | null;
  point_of_interaction?: {
    transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string };
  };
}

export async function mp<T>(method: string, path: string, opts: { key?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Render-In-Process-Refunds": "true",
  };
  // token vazio = chamada sem login (OAuth); ausente = conta da plataforma
  const token = opts.token ?? env("MP_ACCESS_TOKEN");
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.key) headers["X-Idempotency-Key"] = opts.key;
  const res = await fetch(base + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(12_000),
  });
  const text = await res.text();
  if (!res.ok) throw new MpError(res.status, `Mercado Pago ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

export const getPayment = (id: string, token?: string) =>
  mp<MpPayment>("GET", `/v1/payments/${encodeURIComponent(id)}`, { token });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Grava no banco o status que veio da API do provedor. */
export async function applyPayment(p: MpPayment): Promise<string> {
  if (!p.external_reference || !UUID.test(p.external_reference)) return "not_ours";
  if (p.currency_id && p.currency_id !== "BRL") return "currency_mismatch";
  return await rpc<string>("pix_apply", {
    p_payment: p.external_reference,
    p_provider_id: String(p.id),
    p_status: p.status,
    p_amount: p.transaction_amount,
  });
}

export async function validSignature(req: Request, dataId: string): Promise<boolean> {
  const parts = Object.fromEntries(
    (req.headers.get("x-signature") ?? "").split(",").map((s) => s.trim().split("=", 2)),
  );
  if (!parts.ts || !parts.v1) return false;
  const requestId = req.headers.get("x-request-id");
  const manifest = `id:${dataId.toLowerCase()};` + (requestId ? `request-id:${requestId};` : "") + `ts:${parts.ts};`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env("MP_WEBHOOK_SECRET")),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(manifest)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return safeEqual(hex, parts.v1);
}
