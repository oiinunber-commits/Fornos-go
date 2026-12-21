import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, ride, accept, go, cancel } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); });
after(() => h.pool.end());
const pt = (o = {}) => ({ at: Date.now(), lat: -2.99, lng: -47.35, acc: 8, hdg: 90, mock: false, ...o });
const push = async (u, ...p) => (await as(u, `select push_location($1::jsonb) ok`, [JSON.stringify(p)]))[0].ok;
const live = (u) => as(u, `select * from ride_live_location`);

test('GPS: passageiro vê o motorista só durante a corrida', async () => {
  const p = await user(), q = await user(), d = await driver(adm), d2 = await driver(adm);
  const r = await ride(p); await accept(d, r.id);
  assert.equal(await push(d, pt()), true);
  assert.equal((await live(p)).length, 1); assert.equal((await live(q)).length, 0); assert.equal((await live(d2)).length, 0);
  await push(d2, pt({ lat: 10 })); assert.equal((await live(p))[0].lat, -2.99);
  assert.equal((await as(p, `select * from ride_track_points`)).length, 0);
  assert.equal((await as(adm, `select * from ride_track_points`)).length, 1);
  for (const s of ['arrived', 'in_progress', 'completed']) await go(d, r.id, s);
  assert.equal((await live(p)).length, 0); assert.equal((await sql(`select 1 from ride_live_location`)).length, 0);
});
test('GPS: descarta falso, impossível, futuro; lote atrasado e repetido não volta o carro', async () => {
  const p = await user(), d = await driver(adm); const r = await ride(p); await accept(d, r.id);
  const now = Date.now();
  await push(d, pt({ mock: true }), pt({ lat: 95 }), pt({ at: now + 36e5 }), pt({ acc: 5000 }), pt({ at: now - 86400e3 }));
  assert.equal((await live(p)).length, 0);
  await sql(`update rides set accepted_at=now()-interval '10 minutes' where id=$1`, [r.id]);
  await push(d, pt({ at: now, lat: -2.95 }));
  const late = [pt({ at: now - 60e3, lat: -2.91 }), pt({ at: now - 30e3, lat: -2.92 })];
  await push(d, ...late); await push(d, ...late);
  assert.equal((await live(p))[0].lat, -2.95);
  assert.equal((await as(adm, `select * from ride_track_points where ride_id=$1`, [r.id])).length, 3);
  await cancel(p, r.id);
});
test('GPS: offline manda parar e apaga posição; passageiro e anônimo não enviam', async () => {
  const d = await driver(adm), p = await user(); await push(d, pt());
  await as(d, `select set_driver_online(false)`);
  assert.equal(await push(d, pt()), false); assert.equal(await push(p, pt()), false);
  assert.equal((await sql(`select current_lat from drivers where user_id=$1`, [d]))[0].current_lat, null);
  await assert.rejects(push(null, pt()), /permission denied/);
  await assert.rejects(as(d, `insert into ride_live_location values(gen_random_uuid(),1,1,1,1,now())`), /permission denied/);
  await assert.rejects(as(d, `select push_location('{}')`), /inválido/);
});
test('Várias cidades: motorista só vê corridas por perto, e nenhuma sem GPS', async () => {
  const p = await user(), d = await driver(adm); const r = await ride(p);
  const list = async (...a) => (await as(d, `select * from available_rides($1,$2)`, a)).map((x) => x.id);
  assert.ok((await list(-2.99, -47.35)).includes(r.id));
  assert.deepEqual(await list(-1.4558, -48.4902), []); // Belém
  assert.deepEqual(await list(null, null), []);
  await push(d, pt()); assert.ok((await list(null, null)).includes(r.id));
  await cancel(p, r.id);
});
