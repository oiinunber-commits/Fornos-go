import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, accept, go } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); });
after(() => h.pool.end());
const A = [-2.9957, -47.3527], B = [-3.0157, -47.3627];
const quote = async (p) => (await as(p, `select * from quote_ride('moto',$1,$2,$3,$4)`, [...A, ...B]))[0];
const offer = async (p, value) => {
  const q = await quote(p);
  const [r] = await as(p, `select * from request_ride('Centro','Rodoviária','moto','cash',$1,$2,$3,$4,$5,null,null,null,null,$6)`,
    [...A, ...B, q.fare, value]);
  return { q, r };
};

test('negocia dentro da faixa: preço final é a oferta, taxa continua dentro', async () => {
  const d = await driver(adm), p = await user(), q = await quote(p);
  const value = Math.ceil(q.fare * 0.8);
  const { r } = await offer(p, value);
  assert.equal(r.estimated_fare, value); assert.equal(r.normal_fare, q.fare);
  const seen = (await as(d, `select * from available_rides(-2.99,-47.35)`)).find((x) => x.id === r.id);
  assert.equal(seen.estimated_fare, value); assert.equal(seen.normal_fare, q.fare);
  await accept(d, r.id);
  for (const s of ['arrived', 'in_progress', 'completed']) await go(d, r.id, s);
  const [x] = await sql(`select * from rides where id=$1`, [r.id]);
  assert.equal(x.platform_fee, x.app_fee);
  assert.equal(x.driver_net, +(value - x.app_fee - x.debt_fee).toFixed(2));
});

test('negocia fora da faixa ou desligado não pede', async () => {
  const p = await user(), q = await quote(p);
  await assert.rejects(offer(p, Math.floor(q.fare * 0.5)), /Ofereça entre/);
  await assert.rejects(offer(p, Math.ceil(q.fare * 2)), /Ofereça entre/);
  await as(adm, `update platform_settings set negotiate_on=false where id=1`);
  await assert.rejects(offer(p, Math.ceil(q.fare * 0.9)), /desligada/);
  await as(adm, `update platform_settings set negotiate_on=true where id=1`);
});

test('entrega média cobra o acréscimo e só finaliza com o código', async () => {
  const d = await driver(adm), p = await user(), q = await quote(p);
  const [r] = await as(p, `select * from request_delivery('Centro','Rodoviária','cash',$1,$2,$3,$4,$5,'documento','Maria','91999998888','sender',null,null,'medium')`,
    [...A, ...B, +(q.fare + 2).toFixed(2)]);
  assert.equal(r.estimated_fare, +(q.fare + 2).toFixed(2));
  const code = (await as(p, `select delivery_code($1) c`, [r.id]))[0].c;
  assert.match(code, /^\d{4}$/);
  await assert.rejects(as(d, `select confirm_code from ride_deliveries where ride_id=$1`, [r.id]), /permission denied/);
  await accept(d, r.id); await go(d, r.id, 'arrived'); await go(d, r.id, 'in_progress');
  await assert.rejects(go(d, r.id, 'completed'), /código de 4 números/);
  await assert.rejects(as(d, `select confirm_delivery($1,'0000')`, [r.id]).catch((e) => { if (code === '0000') return as(d, `select confirm_delivery($1,'1111')`, [r.id]); throw e; }), /Código errado/);
  assert.equal((await as(d, `select confirm_delivery($1,$2) ok`, [r.id, code]))[0].ok, true);
  await go(d, r.id, 'completed');
});

test('foto do pacote: motorista guarda e quem enviou vê o caminho', async () => {
  const d = await driver(adm), p = await user(), q = await quote(p);
  const [r] = await as(p, `select * from request_delivery('Centro','Rodoviária','cash',$1,$2,$3,$4,$5,'chave','Maria','91999998888','sender')`,
    [...A, ...B, q.fare]);
  await accept(d, r.id);
  const path = `${d}/pacote-1.jpg`;
  await as(d, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [path]);
  assert.equal((await as(d, `select set_delivery_photo($1,'pickup',$2) ok`, [r.id, path]))[0].ok, true);
  const [e] = await as(p, `select pickup_photo_path from ride_deliveries where ride_id=$1`, [r.id]);
  assert.equal(e.pickup_photo_path, path);
});
