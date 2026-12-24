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
const PORT = { gw: 54901, mp: 54902, 'pix-create': 54911, 'pix-webhook': 54912, 'pix-worker': 54913, 'mp-connect': 54914 };
const mp = { pays: new Map(), keys: new Map(), refundPosts: 0, fail: 0, next: 1000, inProcess: false, noKey: false, refreshes: 0, ttl: 15552000 };

const body = async (q) => { let s = ''; for await (const c of q) s += c; return s ? JSON.parse(s) : {}; };
const send = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

before(async () => {
  await h.setup(); await sql(`insert into vault.decrypted_secrets values('fornos_cron_secret',$1)`, [CRON]); adm = await user('admin'); await sql(`update platform_settings set pix_direct=false`);
  gw = http.createServer(async (q, res) => { // Supabase mínimo: auth + rpc como service_role
    if (q.url.startsWith('/auth/v1/user')) {
      const [u] = await sql(`select id,email from auth.users where id::text=$1`, [q.headers.authorization.slice(7)]);
      return u ? send(res, 200, u) : send(res, 401, { msg: 'invalid' });
    }
    const fn = q.url.match(/^\/rest\/v1\/rpc\/(\w+)/)[1]; const a = await body(q); const k = Object.keys(a);
    try {
      const rows = await h.as(null, `select * from ${fn}(${k.map((x, i) => `${x} => $${i + 1}`)})`, Object.values(a), 'service_role');
      send(res, 200, fn === 'pix_claim_work' ? rows : ['pix_apply', 'valid_cron_secret', 'mp_connect_claim', 'mp_payment_seller'].includes(fn) ? rows[0][fn] : ['pix_fail', 'mp_connect_begin', 'mp_connect_save', 'mp_seller_refresh', 'mp_seller_problem'].includes(fn) ? null : rows[0]);
    } catch (e) { send(res, 400, { message: e.message, code: e.code }); }
  }).listen(PORT.gw);
  mpSrv = http.createServer(async (q, res) => {
    const b = await body(q); const key = q.headers['x-idempotency-key'];
    if (mp.fail) { const f = mp.fail; mp.fail = 0; return send(res, f, { message: 'erro' }); }
    if (q.url === '/oauth/token') { // code 'c-<conta>' ou refresh 'r-<conta>-<n>'
      if (b.client_id !== 'app' || b.client_secret !== 'cs' || q.headers.authorization) return send(res, 401, {});
      const u = (b.code ?? b.refresh_token).split('-')[1]; if (b.grant_type === 'refresh_token') mp.refreshes++;
      return send(res, 200, { access_token: `s-${u}`, refresh_token: `r-${u}-${mp.next++}`, expires_in: b.grant_type === 'refresh_token' ? 15552000 : mp.ttl, user_id: +u });
    }
    const owner = q.headers.authorization?.slice(7);
    const [, , , id, sub] = q.url.split('/');
    if (q.method === 'POST' && !id) {
      if (!key) return send(res, 400, {});
      if (!mp.keys.has(key)) {
        if (owner !== 't-999' && mp.noKey) return send(res, 400, { message: 'Collector user without key enabled for QR' });
        const min = (new Date(b.date_of_expiration) - Date.now()) / 6e4;
        if (!(min >= 30) || !b.payer?.email) return send(res, 400, { message: 'invalid' });
        const p = { id: mp.next++, owner, application_fee: b.application_fee, status: 'pending', currency_id: 'BRL', transaction_amount: b.transaction_amount, external_reference: b.external_reference,
          point_of_interaction: { transaction_data: { qr_code: 'pix' + key, qr_code_base64: 'AAAA', ticket_url: 'https://x' } } };
        mp.pays.set(String(p.id), p); mp.keys.set(key, p);
      }
      return send(res, 201, mp.keys.get(key));
    }
    const p = mp.pays.get(id); if (!p || p.owner !== owner) return send(res, 404, {});
    if (sub === 'refunds') { mp.refundPosts++; if (!mp.inProcess) p.status = 'refunded'; return send(res, 201, { status: mp.inProcess ? 'in_process' : 'approved' }); }
    if (q.method === 'PUT') { if (p.status !== 'pending') return send(res, 400, {}); p.status = b.status; }
    send(res, 200, p);
  }).listen(PORT.mp);
  const deno = fileURLToPath(new URL('node_modules/.bin/deno', import.meta.url));
  for (const f of ['pix-create', 'pix-webhook', 'pix-worker', 'mp-connect']) {
    const c = spawn(deno, ['run', '--no-check', '--node-modules-dir=none', '-A', fileURLToPath(new URL(`../functions/${f}/index.ts`, import.meta.url))], {
      stdio: 'ignore', env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${PORT.gw}`, SUPABASE_SECRET_KEYS: '{"default":"srv"}', MP_ACCESS_TOKEN: 't-999', MP_CLIENT_ID: 'app', MP_CLIENT_SECRET: 'cs',
        MP_WEBHOOK_SECRET: SECRET, MP_API_URL: `http://127.0.0.1:${PORT.mp}`, NO_PROXY: '127.0.0.1', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORT[f]}` } });
    kids.push(c);
  }
  for (const f of ['pix-create', 'pix-webhook', 'pix-worker', 'mp-connect'])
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
  assert.equal((await topup(d, 4)).code, 409); assert.equal((await topup(d, 501)).code, 409); assert.equal((await topup(p, 20)).code, 409);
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

const link = async (u) => { const x = await fetch(`http://127.0.0.1:${PORT['mp-connect']}`, { method: 'POST', headers: { authorization: 'Bearer ' + u } }); return { code: x.status, ...(await x.json()) }; };
const back = async (state, acc) => { const x = await fetch(`http://127.0.0.1:${PORT['mp-connect']}/?code=c-${acc}&state=${state}`); return { code: x.status, text: await x.text() }; };
let acc = 5000;
const connect = async (d, a = ++acc) => { const l = await link(d); assert.equal(l.code, 200); const r = await back(new URL(l.url).searchParams.get('state'), a); return { ...r, acc: a }; };
const mine = async (d) => (await h.as(d, `select * from my_mp_account()`))[0];

test('Divisão: conectar exige motorista e link de uso único; conta não serve a dois', async () => {
  const p = await user(), d = await driver(adm), e = await driver(adm);
  assert.equal((await link(p)).code, 409); assert.equal((await link('zzz')).code, 401);
  assert.equal((await mine(d)).connected, false);
  const l = await link(d), st = new URL(l.url).searchParams.get('state'); assert.equal((await back('x'.repeat(64), 1)).code, 400);
  assert.equal((await back(st, 999)).code, 409); assert.equal((await mine(d)).connected, false); // conta da plataforma
  assert.equal((await back(st, 77)).code, 400); // já usado
  const c = await connect(d); assert.equal(c.code, 200); assert.equal((await mine(d)).connected, true);
  assert.equal((await connect(e, c.acc)).code, 409); assert.equal((await mine(e)).connected, false);
  const [row] = await sql(`select * from mp_sellers where driver_id=$1`, [d]);
  assert.ok(!row.access_token.includes(`s-${c.acc}`)); // cifrado
  for (const u of [d, null]) for (const t of ['mp_sellers', 'mp_oauth_states']) await assert.rejects(h.as(u, `select * from ${t}`), /permission denied/);
  await assert.rejects(h.as(d, `select mp_seller_get('1')`), /permission denied/);
  await assert.rejects(h.as(d, `select mp_connect_save($1,'1','a','b',now())`, [d]), /permission denied/);
});
test('Divisão: Pix cai na conta do motorista com 10% separados e não entra na carteira', async () => {
  await sql(`update platform_settings set commission_percent=10`);
  const { p, d, r } = await start(); const { acc: a } = await connect(d); const b = await bal(d);
  const c = await create(p, r.id); const m = remote(c.id);
  assert.equal(m.owner, `s-${a}`); assert.equal(m.application_fee, +(r.estimated_fare * 0.1).toFixed(2));
  m.status = 'approved'; assert.equal((await hook(m.id)).result, 'approved');
  await go(d, r.id, 'in_progress'); const f = await go(d, r.id, 'completed');
  assert.equal(f.platform_fee, m.application_fee); assert.equal(await bal(d), b);
  const t = await topup(d, 30); assert.equal(remote(t.id).owner, 't-999'); assert.equal(remote(t.id).application_fee, undefined);
});
test('Divisão: cancelar devolve pela conta do motorista, mesmo depois de desconectar', async () => {
  const { p, d, r } = await start(); await connect(d); const c = await create(p, r.id), m = remote(c.id);
  m.status = 'approved'; await hook(m.id); await h.as(d, `select mp_disconnect()`); assert.equal((await mine(d)).connected, false);
  await cancel(p, r.id); await work(); assert.equal(m.status, 'refunded'); assert.equal((await rec(c.id)).status, 'refunded');
});
test('Divisão: conta sem chave Pix não trava a corrida; vai pela plataforma e avisa', async () => {
  const { p, d, r } = await start(); await connect(d); const b = await bal(d); mp.noKey = true;
  const c = await create(p, r.id); mp.noKey = false; assert.equal(c.code, 200);
  const m = remote(c.id); assert.equal(m.owner, 't-999'); assert.match((await mine(d)).problem, /chave Pix/);
  m.status = 'approved'; await hook(m.id); await go(d, r.id, 'in_progress'); const f = await go(d, r.id, 'completed');
  assert.equal(await bal(d), +(b + f.driver_net).toFixed(2));
});
test('Divisão: queda do provedor não troca de conta nem duplica', async () => {
  const { p, d, r } = await start(); const { acc: a } = await connect(d); mp.fail = 500;
  assert.equal((await create(p, r.id)).code, 502); const c = await create(p, r.id); assert.equal(remote(c.id).owner, `s-${a}`);
  assert.equal((await sql(`select 1 from payment_records where ride_id=$1`, [r.id])).length, 1);
});
test('Divisão: token perto de vencer é renovado antes de cobrar', async () => {
  const { p, d, r } = await start(); mp.ttl = 86400; await connect(d); mp.ttl = 15552000; const n = mp.refreshes;
  assert.equal((await create(p, r.id)).code, 200); assert.equal(mp.refreshes, n + 1);
  assert.ok((await sql(`select expires_at > now()+interval '170 days' ok from mp_sellers where driver_id=$1`, [d]))[0].ok);
});
