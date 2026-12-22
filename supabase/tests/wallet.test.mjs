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

test('sem crédito não vê nem aceita dinheiro, mas aceita Pix (modo antigo)', async () => {
  await sql(`update platform_settings set pix_direct=false`);
  const d = await driver(adm), p = await user(), q = await user(); await setBal(d, 0);
  const c = await ride(p, 'cash'), x = await ride(q, 'pix');
  const ids = async () => (await as(d, `select id from available_rides(-2.99,-47.35)`)).map((r) => r.id);
  assert.deepEqual(await ids(), [x.id]); await assert.rejects(accept(d, c.id), /crédito não cobre/);
  await setBal(d, 5); assert.ok((await ids()).includes(c.id));
  await accept(d, c.id); for (const s of ['arrived', 'in_progress', 'completed']) await go(d, c.id, s);
  await go(d, c.id, 'completed');
  const [r] = await sql(`select platform_fee f, final_fare v from rides where id=$1`, [c.id]);
  assert.equal(r.f, +(r.v * 0.1).toFixed(2)); assert.equal(await bal(d), +(5 - r.f).toFixed(2)); await cancel(q, x.id);
  await sql(`update platform_settings set pix_direct=true`);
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

const setKey = (d, t, k) => as(d, `select set_pix_key($1,$2)`, [t, k]);
const keyFor = (u, r) => as(u, `select * from ride_pix_key($1)`, [r]);
test('Pix direto: chave só para o passageiro na chegada; taxa sai do crédito; sem cobrança pela plataforma', async () => {
  const d = await driver(adm), p = await user(), z = await user(); await setBal(d, 0);
  const r = await ride(p, 'pix'); const sees = async () => (await as(d, `select id from available_rides(-2.99,-47.35)`)).some((x) => x.id === r.id);
  await assert.rejects(accept(d, r.id), /Cadastre sua chave/); assert.equal(await sees(), false);
  await setKey(d, 'phone', '(91) 98888-7777'); assert.equal((await as(d, `select * from my_pix()`))[0].pix_key, '+5591988887777');
  await assert.rejects(accept(d, r.id), /crédito não cobre/); await setBal(d, 5); assert.equal(await sees(), true); await accept(d, r.id);
  assert.equal((await keyFor(p, r.id)).length, 0); await go(d, r.id, 'arrived');
  assert.equal((await keyFor(p, r.id))[0].pix_key, '+5591988887777'); assert.equal((await keyFor(z, r.id)).length, 0);
  await assert.rejects(as(p, `select pix_prepare($1,$2)`, [r.id, p]), /permission denied/);
  await assert.rejects(sql(`select pix_prepare($1,$2)`, [r.id, p]), /direto ao motorista/);
  await assert.rejects(setKey(d, 'email', 'a@b.com'), /Termine a corrida/);
  await Promise.all(Array.from({ length: 5 }, () => go(d, r.id, 'in_progress')));
  await Promise.all(Array.from({ length: 5 }, () => go(d, r.id, 'completed')));
  const [x] = await sql(`select * from rides where id=$1`, [r.id]); assert.ok(x.paid_direct_at); assert.equal(await bal(d), +(5 - x.platform_fee).toFixed(2));
  const pays = await sql(`select method, amount, status from payment_records where ride_id=$1`, [r.id]);
  assert.deepEqual(pays, [{ method: 'pix_direct', amount: x.final_fare, status: 'approved' }]); assert.equal((await keyFor(p, r.id)).length, 0);
});
test('Pix direto: teste sem exigir crédito; chaves erradas recusadas; passageiro não tem chave', async () => {
  const d = await driver(adm), p = await user(); await setBal(d, 0);
  for (const [t, k] of [['cpf', '123'], ['phone', '98888-7777'], ['email', 'abc'], ['random', 'xyz'], ['outro', '1'], [null, 'a@b.com']]) await assert.rejects(setKey(d, t, k));
  await assert.rejects(setKey(p, 'email', 'a@b.com'), /motorista/); await setKey(d, 'cpf', '529.982.247-25');
  await sql(`update platform_settings set cash_requires_credit=false`);
  const r = await ride(p, 'pix'); await accept(d, r.id); for (const s of ['arrived', 'in_progress', 'completed']) await go(d, r.id, s);
  assert.ok(await bal(d) < 0); await sql(`update platform_settings set cash_requires_credit=true`);
  await assert.rejects(as(d, `update platform_settings set pix_direct=false returning id`).then((x) => { if (!x.length) throw Error('nada mudou'); }));
});

test('Google: completa o cadastro uma vez; não vira administrador nem troca de tipo depois', async () => {
  const c = (u, role, tel = '(91) 98888-7777', nome = 'Ana Lima') => as(u, `select complete_profile($1,$2,$3)`, [nome, tel, role]);
  const a = await user(), role = async (u) => (await sql(`select role, phone from profiles where id=$1`, [u]))[0];
  await assert.rejects(c(a, 'admin'), /Escolha/); await assert.rejects(c(a, 'driver', '123'), /DDD/); await assert.rejects(c(a, 'driver', undefined, ''), /nome/);
  await c(a, 'driver'); assert.deepEqual(await role(a), { role: 'driver', phone: '91988887777' }); await assert.rejects(c(a, 'passenger'), /completo/);
  const b = await user(); await ride(b); await assert.rejects(c(b, 'driver'), /já foi usada/); await c(b, 'passenger');
  await assert.rejects(c(adm, 'passenger'), /já foi usada/); await assert.rejects(c(null, 'driver'));
});

test('Lugares: acha comércio, rua e número; tolera erro; respeita a cidade; base só leitura', async () => {
  const a = await user(), P = (i, n, m = 'Paragominas', lat = -2.99) => ({ i, n, a: 'Centro', m, lat, lng: -47.35, q: 0.9 });
  const pad = Array.from({ length: 100 }, (_, i) => P('z' + i, 'Zebra ' + 'bcdfgjlm'[i % 8] + i)), S = (i, n, c, b = 'Centro') => ({ i, n, b, m: 'Paragominas', lat: -2.99, lng: -47.35, c });
  const streets = [S('r1', 'Rua Paulo VI', [[119, -2.991, -47.351], [180, -2.995, -47.355]]), S('r2', 'Rua 15 de Maio', [[15, -2.98, -47.34]]), ...Array.from({ length: 20 }, (_, i) => S('s' + i, `Alameda Girassol ${i}`, []))];
  const load = (p, r = streets) => h.as(null, `select import_city($1,$2)`, [JSON.stringify(p), JSON.stringify(r)], 'service_role');
  await load([...pad, P('1', 'Taika Sushi'), P('2', 'Hospital São Paulo'), P('3', 'Hospital de Fora', 'Ipixuna do Pará', -2.7), P('4', 'Loja que Fechou')]);
  await load([...pad, P('1', 'Taika Sushi'), P('2', 'Hospital São Paulo'), P('3', 'Hospital de Fora', 'Ipixuna do Pará', -2.7)]);
  const find = (u, q, city = 'Paragominas', lat = -2.99) => as(u, `select * from search_city($1,$2,-47.35,$3)`, [q, lat, city]), one = async (q) => (await find(a, q))[0]?.name;
  for (const q of ['sushi e cia', 'xuxi', 'TAIKA SÚCHI']) assert.equal(await one(q), 'Taika Sushi');
  assert.equal(await one('paulo iv'), 'Rua Paulo VI'); assert.equal(await one('rua 15 de maio'), 'Rua 15 de Maio'); assert.equal(await one('rua 15 de maio 15'), 'Rua 15 de Maio nº 15');
  const [n] = await find(a, 'rua paulo vi 120'); assert.equal(n.name, 'Rua Paulo VI nº 120'); assert.match(n.detail, /perto do nº 119/); assert.equal(n.lat, -2.991);
  assert.deepEqual((await find(a, 'hospital')).map((x) => x.name), ['Hospital São Paulo']); assert.ok(!(await find(a, 'loja que fechou')).some((x) => /Loja/.test(x.name)));
  for (const q of ['%', '', '999999999999', "'; drop"]) assert.equal((await find(a, q)).length, 0); assert.equal((await find(a, 'hospital', 'Teresina', -5.09)).length, 0);
  await assert.rejects(load(pad.slice(0, 5)), /incompleto/);
  for (const q of [`select * from city_places`, `select import_city('[]','[]')`]) await assert.rejects(as(a, q), /permission denied/); await assert.rejects(find(null, 'sushi'));
});

test('tela completa: km do carro, avaliação, endereço do ponto, mapa e lugares do administrador', async () => {
  const p = await h.user(), q = await h.user(), d = await h.driver(adm);
  const fare = async (c) => Number((await as(p, `select fare from quote_ride($1,-2.99,-47.35,-3.0,-47.36)`, [c]))[0].fare);
  const [moto, car] = [await fare('moto'), await fare('car')];
  await as(adm, `update platform_settings set car_per_km=car_per_km+1 where id=1 returning 1`);
  assert.equal(await fare('moto'), moto); assert.ok(await fare('car') > car + 1);
  await sql(`update platform_settings set car_per_km=per_km`);
  const r = await h.ride(p); await assert.rejects(as(p, `select rate_ride($1,5)`, [r.id]), /não terminou/);
  await h.accept(d, r.id); const c = (await as(p, `select * from ride_contact($1)`, [r.id]))[0]; assert.equal(c.trips, 0); assert.equal(c.rating, null);
  for (const s of ['arrived', 'in_progress', 'completed']) await h.go(d, r.id, s);
  assert.equal((await as(p, `select * from ride_to_rate()`))[0].id, r.id); assert.equal((await as(q, `select * from ride_to_rate()`)).length, 0);
  await assert.rejects(as(q, `select rate_ride($1,1)`, [r.id]), /não encontrada/); await assert.rejects(as(p, `select rate_ride($1,6)`, [r.id]), /1 a 5/);
  await as(p, `select rate_ride($1,4)`, [r.id]); await as(p, `select rate_ride($1,1)`, [r.id]);
  assert.equal((await as(p, `select * from ride_to_rate()`)).length, 0);
  const r2 = await h.ride(p); await h.accept(d, r2.id);
  const c2 = (await as(p, `select * from ride_contact($1)`, [r2.id]))[0]; assert.equal(Number(c2.rating), 4); assert.equal(c2.trips, 1);
  await h.cancel(p, r2.id); await assert.rejects(as(p, `select * from ride_ratings`), /permission denied/);
  await sql(`insert into city_streets(source_id,name,district,city,lat,lng,houses) values('t1','Rua Natan Pereira','Centro','Paragominas',-3.2,-47.5,'[[20,-3.2,-47.5]]')`);
  const at = async (la, lo) => (await as(p, `select address_at($1,$2) a`, [la, lo]))[0].a;
  assert.equal(await at(-3.2001, -47.5), 'Rua Natan Pereira, perto do nº 20, Centro, Paragominas');
  assert.equal(await at(-3.2006, -47.5), 'Rua Natan Pereira, Centro, Paragominas'); assert.equal(await at(-3.21, -47.5), null);
  await assert.rejects(as(p, `select admin_add_place('Lugar X','Rua',-3.2,-47.5)`), /administrador/);
  const id = (await as(adm, `select admin_add_place('Academia do Zé','Rua X',-3.2,-47.5,'Paragominas') k`))[0].k;
  const on = async () => (await as(p, `select map_places(-3.21,-47.51,-3.19,-47.49) m`))[0].m.map((x) => x[0]);
  assert.deepEqual(await on(), ['Academia do Zé']); assert.equal((await as(p, `select * from admin_places()`)).length, 0);
  await as(adm, `select admin_add_place('Sushi & Cia','Rua Jacarandá',-2.997,-47.346,'Paragominas')`);
  assert.equal((await as(p, `select * from search_city('sushi e cia',-3.0,-47.35,'Paragominas')`))[0].name, 'Sushi & Cia');
  await as(adm, `select admin_remove_place($1)`, [id]); assert.deepEqual(await on(), []);
});
