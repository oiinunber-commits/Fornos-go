import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, ride, accept } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); });
after(() => h.pool.end());
const A = [-2.9957, -47.3527], B = [-3.0157, -47.3627];
const schedule = async (p, when) => {
  const [q] = await as(p, `select * from quote_ride('moto',$1,$2,$3,$4)`, [...A, ...B]);
  const [r] = await as(p, `select * from schedule_ride('Centro','Rodoviária','moto','cash',$1,$2,$3,$4,$5,$6)`,
    [...A, ...B, q.fare, when]);
  return r;
};
const seen = async (d, id) => (await as(d, `select id from available_rides(-2.99,-47.35)`)).some((x) => x.id === id);

test('agendada fica guardada: motorista não vê nem aceita antes da hora', async () => {
  const d = await driver(adm), p = await user();
  const r = await schedule(p, new Date(Date.now() + 24 * 3600e3).toISOString());
  assert.ok(r.scheduled_for); assert.equal(r.status, 'requested');
  assert.equal(await seen(d, r.id), false);
  await assert.rejects(accept(d, r.id), /ainda não foi liberada/);
  // a limpeza automática não cancela agendamento futuro
  await sql(`select expire_stale_rides()`);
  assert.equal((await sql(`select status from rides where id=$1`, [r.id]))[0].status, 'requested');
  // dá para pedir uma corrida normal enquanto a agendada espera
  const now = await ride(p); assert.equal(now.scheduled_for, null);
  await as(p, `select cancel_ride($1,'teste')`, [now.id]);
});

test('na janela de 20 minutos o motorista vê e aceita', async () => {
  const d = await driver(adm), p = await user();
  const r = await schedule(p, new Date(Date.now() + 24 * 3600e3).toISOString());
  await sql(`update rides set scheduled_for=now()+interval '10 minutes' where id=$1`, [r.id]);
  assert.equal(await seen(d, r.id), true);
  const ok = await accept(d, r.id); assert.equal(ok.status, 'accepted'); assert.ok(ok.scheduled_for);
});

test('cancelar agendamento antes é grátis e horário inválido não agenda', async () => {
  const p = await user();
  const r = await schedule(p, new Date(Date.now() + 24 * 3600e3).toISOString());
  const [x] = await as(p, `select * from cancel_ride($1,'Agendamento cancelado pelo passageiro')`, [r.id]);
  assert.equal(x.status, 'cancelled'); assert.equal(x.cancel_fee, 0);
  await assert.rejects(schedule(p, new Date(Date.now() + 5 * 60e3).toISOString()), /25 minutos/);
  await assert.rejects(schedule(p, new Date(Date.now() + 8 * 24 * 3600e3).toISOString()), /7 dias/);
});

test('agendada sem motorista expira 15 minutos depois do horário', async () => {
  const p = await user();
  const r = await schedule(p, new Date(Date.now() + 24 * 3600e3).toISOString());
  await sql(`update rides set scheduled_for=now()-interval '16 minutes' where id=$1`, [r.id]);
  await sql(`select expire_stale_rides()`);
  const [x] = await sql(`select status, cancel_reason from rides where id=$1`, [r.id]);
  assert.equal(x.status, 'cancelled'); assert.equal(x.cancel_reason, 'Nenhum motorista disponível');
});
