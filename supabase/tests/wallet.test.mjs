import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, ride, accept, go, cancel } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); await sql(`update platform_settings set commission_percent=10`); });
after(() => h.pool.end());
const bal = async (d) => (await as(d, `select * from my_wallet()`))[0].balance;
const setBal = async (d, v) => { const x = v - await bal(d); if (x) await as(adm, `select admin_adjust_wallet($1,$2,'teste')`, [d, x]); };
const pay = (d, v, k = 'chave@pix.com') => as(d, `select * from request_payout($1,$2)`, [v, k]).then((r) => r[0]);

test('sem crédito não vê nem aceita dinheiro, mas aceita Pix', async () => {
  const d = await driver(adm), p = await user(), q = await user(); await setBal(d, 0);
  const c = await ride(p, 'cash'), x = await ride(q, 'pix');
  const ids = async () => (await as(d, `select id from available_rides(-2.99,-47.35)`)).map((r) => r.id);
  assert.deepEqual(await ids(), [x.id]); await assert.rejects(accept(d, c.id), /crédito não cobre/);
  await setBal(d, 5); assert.ok((await ids()).includes(c.id));
  await accept(d, c.id); for (const s of ['arrived', 'in_progress', 'completed']) await go(d, c.id, s);
  await go(d, c.id, 'completed');
  const [r] = await sql(`select platform_fee f, final_fare v from rides where id=$1`, [c.id]);
  assert.equal(r.f, +(r.v * 0.1).toFixed(2)); assert.equal(await bal(d), +(5 - r.f).toFixed(2)); await cancel(q, x.id);
});
test('saque: 10 toques geram um; nunca passa do saldo; recusado devolve', async () => {
  const d = await driver(adm); await setBal(d, 50);
  const out = await Promise.allSettled(Array.from({ length: 10 }, () => pay(d, 40)));
  assert.equal(out.filter((o) => o.status === 'fulfilled').length, 1); assert.equal(await bal(d), 10);
  const q = out.find((o) => o.status === 'fulfilled').value;
  await assert.rejects(as(d, `select admin_resolve_payout($1,true)`, [q.id]), /administradores/);
  const two = await Promise.allSettled([1, 2, 3].map(() => as(adm, `select admin_resolve_payout($1,false,'chave errada')`, [q.id])));
  assert.equal(two.filter((o) => o.status === 'fulfilled').length, 1); assert.equal(await bal(d), 50);
  await assert.rejects(pay(d, 51), /insuficiente/); await assert.rejects(pay(d, 5), /mínimo/); await assert.rejects(pay(d, 20, ''), /chave Pix/);
  const k = await pay(d, 50); await as(adm, `select admin_resolve_payout($1,true)`, [k.id]); assert.equal(await bal(d), 0);
});
test('ninguém mexe no saldo nem vê o dos outros', async () => {
  const d = await driver(adm), e = await driver(adm);
  await assert.rejects(as(d, `insert into wallet_entries(driver_id,kind,amount) values($1,'adjust',999)`, [d]), /permission denied/);
  await assert.rejects(as(d, `select admin_adjust_wallet($1,999,'oba')`, [d]), /administradores/);
  await assert.rejects(as(d, `select * from admin_finance()`), /administradores/);
  assert.equal((await as(e, `select * from wallet_entries where driver_id=$1`, [d])).length, 0);
  const [f] = await as(adm, `select * from admin_finance()`); assert.ok(f.fees_total > 0 && f.owed_to_drivers > 0);
});
