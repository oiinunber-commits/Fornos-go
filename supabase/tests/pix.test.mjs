// Edge Functions reais (Deno) + Postgres real + Mercado Pago simulado.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as h from './helpers.mjs';
const { sql, user, driver, ride, accept, go, cancel } = h;
const SECRET = 'segredo-webhook', CRON = 'segredo-cron'.repeat(4);
const kids = []; let adm, gw, mpSrv;
const PORT = { gw: 54901, mp: 54902, 'pix-create': 54911, 'pix-webhook': 54912, 'pix-worker': 54913 };
const mp = { pays: new Map(), keys: new Map(), refundPosts: 0, fail: 0, next: 1000, inProcess: false };

const body = async (q) => { let s = ''; for await (const c of q) s += c; return s ? JSON.parse(s) : {}; };
const send = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

before(async () => {
  await h.setup(); await sql(`insert into vault.decrypted_secrets values('fornos_cron_secret',$1)`, [CRON]); adm = await user('admin');
  gw = http.createServer(async (q, res) => { // Supabase mínimo: auth + rpc como service_role
    if (q.url.startsWith('/auth/v1/user')) {
      const [u] = await sql(`select id,email from auth.users where id::text=$1`, [q.headers.authorization.slice(7)]);
      return u ? send(res, 200, u) : send(res, 401, { msg: 'invalid' });
    }
    const fn = q.url.match(/^\/rest\/v1\/rpc\/(\w+)/)[1]; const a = await body(q); const k = Object.keys(a);
    try {
      const rows = await h.as(null, `select * from ${fn}(${k.map((x, i) => `${x} => $${i + 1}`)})`, Object.values(a), 'service_role');
      send(res, 200, fn === 'pix_claim_work' ? rows : ['pix_apply', 'valid_cron_secret'].includes(fn) ? rows[0][fn] : fn === 'pix_fail' ? null : rows[0]);
    } catch (e) { send(res, 400, { message: e.message, code: e.code }); }
  }).listen(PORT.gw);
  mpSrv = http.createServer(async (q, res) => {
    const b = await body(q); const key = q.headers['x-idempotency-key'];
    if (mp.fail) { const f = mp.fail; mp.fail = 0; return send(res, f, { message: 'erro' }); }
    const [, , , id, sub] = q.url.split('/');
    if (q.method === 'POST' && !id) {
      if (!key) return send(res, 400, {});
      if (!mp.keys.has(key)) {
        const min = (new Date(b.date_of_expiration) - Date.now()) / 6e4;
        if (!(min >= 30) || !b.payer?.email) return send(res, 400, { message: 'invalid' });
        const p = { id: mp.next++, status: 'pending', currency_id: 'BRL', transaction_amount: b.transaction_amount, external_reference: b.external_reference,
          point_of_interaction: { transaction_data: { qr_code: 'pix' + key, qr_code_base64: 'AAAA', ticket_url: 'https://x' } } };
        mp.pays.set(String(p.id), p); mp.keys.set(key, p);
      }
      return send(res, 201, mp.keys.get(key));
    }
    const p = mp.pays.get(id); if (!p) return send(res, 404, {});
    if (sub === 'refunds') { mp.refundPosts++; if (!mp.inProcess) p.status = 'refunded'; return send(res, 201, { status: mp.inProcess ? 'in_process' : 'approved' }); }
    if (q.method === 'PUT') { if (p.status !== 'pending') return send(res, 400, {}); p.status = b.status; }
    send(res, 200, p);
  }).listen(PORT.mp);
  const deno = fileURLToPath(new URL('node_modules/.bin/deno', import.meta.url));
  for (const f of ['pix-create', 'pix-webhook', 'pix-worker']) {
    const c = spawn(deno, ['run', '--no-check', '--node-modules-dir=none', '-A', fileURLToPath(new URL(`../functions/${f}/index.ts`, import.meta.url))], {
      stdio: 'ignore', env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${PORT.gw}`, SUPABASE_SECRET_KEYS: '{"default":"srv"}', MP_ACCESS_TOKEN: 't',
        MP_WEBHOOK_SECRET: SECRET, MP_API_URL: `http://127.0.0.1:${PORT.mp}`, NO_PROXY: '127.0.0.1', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORT[f]}` } });
    kids.push(c);
  }
  for (const f of ['pix-create', 'pix-webhook', 'pix-worker'])
    for (let i = 0; ; i++) { try { await fetch(`http://127.0.0.1:${PORT[f]}`); break; } catch { if (i > 100) throw Error(f + ' não subiu'); await new Promise((r) => setTimeout(r, 200)); } }
});
after(() => { kids.forEach((k) => k.kill()); gw.close(); mpSrv.close(); gw.closeAllConnections(); mpSrv.closeAllConnections(); return h.pool.end(); });

const create = async (u, r) => { const x = await fetch(`http://127.0.0.1:${PORT['pix-create']}`, { method: 'POST', headers: { authorization: 'Bearer ' + u }, body: JSON.stringify({ ride_id: r }) }); return { code: x.status, ...(await x.json()) }; };
const topup = async (u, v) => { const x = await fetch(`http://127.0.0.1:${PORT['pix-create']}`, { method: 'POST', headers: { authorization: 'Bearer ' + u }, body: JSON.stringify({ topup: v }) }); return { code: x.status, ...(await x.json()) }; };
const bal = async (d) => (await sql(`select wallet_balance($1) b`, [d]))[0].b;
const hook = async (id, { secret = SECRET } = {}) => {
  const ts = Date.now(), rid = randomUUID();
  const v1 = createHmac('sha256', secret).update(`id:${id};request-id:${rid};ts:${ts};`).digest('hex');
  const x = await fetch(`http://127.0.0.1:${PORT['pix-webhook']}/?data.id=${id}&type=payment`, { method: 'POST', body: '{"status":"approved"}', headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': rid } });
  return { code: x.status, ...(await x.json()) };
};
const work = async () => { await sql(`update payment_records set next_attempt_at=now()`); return (await fetch(`http://127.0.0.1:${PORT['pix-worker']}`, { method: 'POST', headers: { 'x-cron-secret': CRON } })).json(); };
const rec = async (id) => (await sql(`select * from payment_records where id=$1`, [id]))[0];
const remote = (id) => mp.keys.get(id);
const start = async () => { const p = await user(), d = await driver(adm), r = await ride(p, 'pix'); await accept(d, r.id); await go(d, r.id, 'arrived'); return { p, d, r }; };

test('Pix: cobra, libera a corrida só depois de pagar, repete webhook sem efeito', async () => {
  const p = await user(), d = await driver(adm), r = await ride(p, 'pix');
  assert.equal((await create(p, r.id)).code, 409); await accept(d, r.id);
  assert.match((await create(p, r.id)).error, /motorista chega/); await go(d, r.id, 'arrived');
  assert.equal((await create(d, r.id)).code, 409); assert.equal((await create('zzz', r.id)).code, 401);
  const c = await create(p, r.id); assert.equal(c.code, 200); assert.ok(c.qr_code); assert.equal(c.amount, r.estimated_fare);
  await assert.rejects(go(d, r.id, 'in_progress'), /Aguardando o pagamento/);
  assert.equal((await hook(remote(c.id).id)).result, 'pending'); // corpo dizia approved: ignorado
  remote(c.id).status = 'approved';
  assert.equal((await hook(remote(c.id).id, { secret: 'errado' })).code, 401);
  assert.equal((await rec(c.id)).status, 'pending');
  await Promise.all(Array.from({ length: 8 }, () => hook(remote(c.id).id)));
  assert.equal((await sql(`select 1 from ride_events where ride_id=$1 and event='payment_approved'`, [r.id])).length, 1);
  await go(d, r.id, 'in_progress'); await go(d, r.id, 'completed');
});
test('Pix: 10 toques simultâneos geram uma cobrança', async () => {
  const { p, r } = await start(); const n = mp.pays.size;
  const cs = await Promise.all(Array.from({ length: 10 }, () => create(p, r.id)));
  assert.equal(new Set(cs.map((c) => c.qr_code)).size, 1); assert.equal(mp.pays.size, n + 1);
});
test('Pix: queda do provedor não duplica; recusa libera nova tentativa', async () => {
  const { p, r } = await start(); mp.fail = 500;
  assert.equal((await create(p, r.id)).code, 502); assert.equal((await create(p, r.id)).code, 200);
  assert.equal((await sql(`select 1 from payment_records where ride_id=$1`, [r.id])).length, 1);
  const b = await start(); mp.fail = 400;
  assert.equal((await create(b.p, b.r.id)).code, 502); assert.equal((await create(b.p, b.r.id)).code, 200);
});
test('Pix: cancelar corrida paga devolve o dinheiro uma vez', async () => {
  const { p, r } = await start(); const c = await create(p, r.id);
  remote(c.id).status = 'approved'; await hook(remote(c.id).id); await cancel(p, r.id);
  assert.equal((await rec(c.id)).status, 'refund_pending'); const n = mp.refundPosts;
  await Promise.all([work(), work()]); await work();
  assert.equal((await rec(c.id)).status, 'refunded'); assert.equal(mp.refundPosts, n + 1);
});
test('Pix: estorno em processamento só vira estornado quando o provedor confirma', async () => {
  const { p, r } = await start(); const c = await create(p, r.id);
  remote(c.id).status = 'approved'; await hook(remote(c.id).id); await cancel(p, r.id);
  mp.inProcess = true; await work(); assert.equal((await rec(c.id)).status, 'refund_pending');
  mp.inProcess = false; remote(c.id).status = 'refunded'; await work(); assert.equal((await rec(c.id)).status, 'refunded');
});
test('Pix: cancelar corrida sem pagar encerra a cobrança; pagamento tardio é devolvido', async () => {
  const a = await start(); const c = await create(a.p, a.r.id); await cancel(a.p, a.r.id); await work();
  assert.equal(remote(c.id).status, 'cancelled'); assert.equal((await rec(c.id)).status, 'cancelled');
  const b = await start(); const e = await create(b.p, b.r.id); await cancel(b.p, b.r.id);
  remote(e.id).status = 'approved'; await hook(remote(e.id).id); await work();
  assert.equal((await rec(e.id)).status, 'refunded');
});
test('Pix: pagar x cancelar ao mesmo tempo nunca retém o dinheiro', async () => {
  for (let i = 0; i < 20; i++) {
    const { p, r } = await start(); const c = await create(p, r.id); remote(c.id).status = 'approved';
    await Promise.all([hook(remote(c.id).id), cancel(p, r.id)]); await work();
    assert.equal((await rec(c.id)).status, 'refunded');
  }
});
test('Pix: valor divergente não é aceito; webhook perdido é recuperado pelo worker', async () => {
  const { p, r } = await start(); const c = await create(p, r.id); const m = remote(c.id);
  m.status = 'approved'; m.transaction_amount = 0.01;
  assert.equal((await hook(m.id)).result, 'amount_mismatch'); assert.equal((await rec(c.id)).status, 'pending');
  m.transaction_amount = c.amount; await work(); assert.equal((await rec(c.id)).status, 'approved');
});
test('Carteira: recarga por Pix credita uma vez; estorno retira; limites', async () => {
  const d = await driver(adm), p = await user(); const b = await bal(d);
  assert.equal((await topup(d, 5)).code, 409); assert.equal((await topup(d, 501)).code, 409); assert.equal((await topup(p, 20)).code, 409);
  const cs = await Promise.all(Array.from({ length: 5 }, () => topup(d, 20))); assert.equal(new Set(cs.map((c) => c.id)).size, 1);
  const c = cs[0]; assert.equal(c.amount, 20); assert.equal(await bal(d), b);
  remote(c.id).status = 'approved'; await Promise.all(Array.from({ length: 6 }, () => hook(remote(c.id).id)));
  assert.equal(await bal(d), b + 20);
  remote(c.id).status = 'refunded'; await hook(remote(c.id).id); await hook(remote(c.id).id); assert.equal(await bal(d), b);
});
test('Carteira: corrida em Pix vira saldo e pode ser sacada', async () => {
  const { p, d, r } = await start(); const b = await bal(d); const c = await create(p, r.id);
  remote(c.id).status = 'approved'; await hook(remote(c.id).id); await go(d, r.id, 'in_progress');
  const f = await go(d, r.id, 'completed'); assert.equal(await bal(d), +(b + f.driver_net).toFixed(2));
});
test('Pix: worker exige o segredo', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${PORT['pix-worker']}`, { method: 'POST', headers: { 'x-cron-secret': 'errado'.repeat(8) } })).status, 401);
});
