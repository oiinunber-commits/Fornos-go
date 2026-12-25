import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, accept, go } = h;
let adm; before(async () => { await h.setup(); adm = await user('admin'); }); after(() => h.pool.end());
const P = [-2.9957, -47.3527, -3.0157, -47.3627];
const mark = async (p, mins = 60, cat = 'moto', pack = null, fare) => { const [q] = await as(p, `select * from quote_ride($1,$2,$3,$4,$5)`, [cat === 'car' ? 'car' : 'moto', ...P]);
  return (await as(p, `select * from schedule_ride(now()+make_interval(mins=>$1),$2,'Centro','Rodoviária','cash',$3,$4,$5,$6,$7,null,$8)`, [mins, cat, ...P, fare ?? q.fare - q.debt, pack]))[0]; };
const run = () => sql(`select run_schedules() n`).then((r) => r[0].n), near = (id, m = 9) => sql(`update scheduled_rides set when_at=now()+make_interval(mins=>$2), last_try=null where id=$1`, [id, m]);
const see = async (id) => (await sql(`select * from scheduled_rides where id=$1`, [id]))[0], ride = async (id) => (await sql(`select * from rides where id=$1`, [id]))[0];
test('regras do horário, preço e limite', async () => {
  const p = await user(); await assert.rejects(mark(p, 10), /30 minutos/); await assert.rejects(mark(p, 60 * 24 * 8), /7 dias/); await assert.rejects(mark(p, 60, 'moto', null, 1), /valor da corrida mudou/);
  await mark(p, 60); await assert.rejects(mark(p, 70), /perto desse horário/); await mark(p, 120); await mark(p, 180); await assert.rejects(mark(p, 240), /3 corridas/);
});
test('ninguém vê, cria direto nem cancela o do outro', async () => {
  const p = await user(), q = await user(), m = await mark(p); assert.equal((await as(q, `select * from scheduled_rides`)).length, 0); assert.equal((await as(p, `select * from scheduled_rides`)).length, 1);
  await assert.rejects(as(q, `select cancel_schedule($1)`, [m.id]), /não pode mais/); await assert.rejects(as(p, `update scheduled_rides set fare=1`), /permission/); await assert.rejects(as(p, `select run_schedules()`), /permission/);
  await as(p, `select cancel_schedule($1)`, [m.id]); await near(m.id); assert.equal(await run(), 0);
});
test('chama só perto da hora, pelo preço combinado, e termina', async () => {
  const d = await driver(adm), p = await user(), m = await mark(p); assert.equal(await run(), 0);
  await sql(`update platform_settings set surge_on=true, surge_percent=50`); await near(m.id); assert.equal(await run(), 1); await sql(`update platform_settings set surge_on=false`);
  let s = await see(m.id); assert.equal(s.status, 'called'); assert.equal((await ride(s.ride_id)).estimated_fare, m.fare); assert.equal(await run(), 0);
  await accept(d, s.ride_id); for (const x of ['arrived', 'in_progress', 'completed']) await go(d, s.ride_id, x); await run(); assert.equal((await see(m.id)).status, 'done');
});
test('sem motorista insiste e depois desiste; passageiro que cancela não é chamado de novo', async () => {
  const p = await user(), m = await mark(p); await near(m.id); await run(); const a = (await see(m.id)).ride_id;
  await as(p, `select cancel_ride($1,'Nenhum motorista disponível')`, [a]); assert.equal(await run(), 0); await near(m.id); assert.equal(await run(), 1); const b = (await see(m.id)).ride_id; assert.notEqual(a, b);
  await as(p, `select cancel_ride($1,'Nenhum motorista disponível')`, [b]); await near(m.id, -11); await run(); assert.equal((await see(m.id)).status, 'failed');
  const n = await mark(p); await near(n.id); await run(); await as(p, `select cancel_ride($1,'Passageiro: Mudei de ideia')`, [(await see(n.id)).ride_id]); await near(n.id); assert.equal(await run(), 0); assert.equal((await see(n.id)).status, 'cancelled');
});
test('entrega marcada e um com problema não atrapalha os outros', async () => {
  const p = await user(), q = await user(), pack = { item: 'Chave', name: 'Dona Ana', phone: '91988887777', payer: 'sender' };
  await assert.rejects(mark(p, 60, 'delivery', { ...pack, phone: '1' }), /telefone/); const m = await mark(p, 60, 'delivery', pack), n = await mark(q);
  await as(p, `select * from request_ride('Centro','Rodoviária','moto','cash',$1,$2,$3,$4,$5)`, [...P, m.fare]); await near(m.id); await near(n.id); assert.equal(await run(), 1); assert.match((await see(m.id)).note, /corrida em andamento/);
  await sql(`update rides set status='cancelled' where passenger_id=$1`, [p]); await near(m.id); assert.equal(await run(), 1); assert.equal((await sql(`select item from ride_deliveries where ride_id=$1`, [(await see(m.id)).ride_id]))[0].item, 'Chave');
  await sql(`update profiles set is_blocked=true where id=$1`, [p]); assert.equal(await see(m.id), undefined);
});
