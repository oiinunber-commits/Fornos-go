import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, ride, accept, go } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); await sql(`update platform_settings set commission_percent=10, cash_requires_credit=true`); });
after(() => h.pool.end());
const bal = async (d) => (await as(d, `select * from my_wallet()`))[0].balance;
const quote = async (p) => (await as(p, `select * from quote_ride('moto',-2.9957,-47.3527,-3.0157,-47.3627)`))[0];
const drop = (u, r, why = 'Passageiro: Desisti da corrida') => as(u, `select * from cancel_ride($1,$2)`, [r, why]).then((x) => x[0]);
const late = (r, m = 5) => sql(`update rides set accepted_at=now()-make_interval(mins=>$2) where id=$1`, [r, m]);
const all = async (d, r) => { await accept(d, r); for (const s of ['arrived', 'in_progress', 'completed']) await go(d, r, s); };

test('desligada: cancelar continua grátis', async () => {
  const d = await driver(adm), p = await user(), r = await ride(p); await accept(d, r.id); await late(r.id);
  assert.equal((await drop(p, r.id)).cancel_fee, 0); assert.equal((await quote(p)).debt, 0);
});
test('só o administrador liga, até R$ 10', async () => {
  const p = await user();
  await as(p, `update platform_settings set cancel_fee=5 where id=1`).catch(() => {});
  assert.equal((await sql(`select cancel_fee f from platform_settings`))[0].f, 0);
  await assert.rejects(as(adm, `update platform_settings set cancel_fee=11 where id=1`), /check/);
  await as(adm, `update platform_settings set cancel_fee=3 where id=1`);
});
test('quando é grátis: antes do aceite, até 2 min, motorista atrasado, culpa do motorista', async () => {
  const d = await driver(adm), p = await user(); let r = await ride(p); assert.equal((await drop(p, r.id)).cancel_fee, 0);
  r = await ride(p); await accept(d, r.id); assert.equal((await drop(p, r.id)).cancel_fee, 0);
  const q = await user(); r = await ride(q); await accept(d, r.id); await late(r.id, 16); assert.equal((await drop(q, r.id)).cancel_fee, 0);
  r = await ride(q); await accept(d, r.id); await late(r.id); assert.equal((await drop(q, r.id, 'Passageiro: O motorista pediu para cancelar')).cancel_fee, 0);
  const z = await user(); r = await ride(z); await accept(d, r.id); await late(r.id); assert.equal((await drop(d, r.id, 'Cancelada pelo motorista')).cancel_fee, 0);
  assert.equal((await quote(z)).debt, 0);
});
for (const pay of ['cash', 'pix']) test(`cobra uma vez na próxima corrida e vai para quem foi à toa (${pay})`, async () => {
  const a = await driver(adm), b = await driver(adm), p = await user(), base = (await quote(p)).fare;
  await as(b, `select set_pix_key('email','b@b.com')`);
  let r = await ride(p); await accept(a, r.id); await late(r.id); assert.equal((await drop(p, r.id)).cancel_fee, 3);
  const q = await quote(p); assert.equal(q.debt, 3); assert.equal(q.fare, +(base + 3).toFixed(2));
  r = await ride(p, pay); assert.equal(r.debt_fee, 3); assert.equal((await quote(p)).debt, 0);
  await drop(p, r.id); assert.equal((await quote(p)).debt, 3); // pediu e desistiu: continua devendo, sem dobrar
  r = await ride(p, pay); const a0 = await bal(a), b0 = await bal(b); await all(b, r.id); await go(b, r.id, 'completed');
  const [x] = await sql(`select * from rides where id=$1`, [r.id]);
  assert.equal(x.final_fare, +(base + 3).toFixed(2)); assert.equal(x.platform_fee, +(base * 0.1).toFixed(2)); assert.equal(x.driver_net, +(base - x.platform_fee).toFixed(2));
  assert.equal(await bal(a), +(a0 + 3).toFixed(2)); assert.equal(await bal(b), +(b0 - 3 - x.platform_fee).toFixed(2));
  assert.equal((await quote(p)).debt, 0);
});
test('passageiro não apareceu: só cobra se o GPS estava no local', async () => {
  for (const [lat, fee] of [[-2.9957, 3], [-3.05, 0]]) {
    const d = await driver(adm), p = await user(), r = await ride(p); await accept(d, r.id); await go(d, r.id, 'arrived');
    await sql(`update rides set arrived_at=now()-interval '6 minutes' where id=$1`, [r.id]); await sql(`update drivers set current_lat=$2, current_lng=-47.3527 where user_id=$1`, [d, lat]);
    await as(d, `select passenger_no_show($1)`, [r.id]); assert.equal((await quote(p)).debt, fee);
  }
});
test('crédito precisa cobrir comissão e taxa', async () => {
  const a = await driver(adm), b = await driver(adm), p = await user(); let r = await ride(p); await accept(a, r.id); await late(r.id); await drop(p, r.id);
  r = await ride(p); const v = 2 - await bal(b); await as(adm, `select admin_adjust_wallet($1,$2,'teste')`, [b, v]);
  assert.ok(!(await as(b, `select id from available_rides(-2.99,-47.35)`)).some((x) => x.id === r.id)); await assert.rejects(accept(b, r.id), /crédito não cobre/);
  await as(adm, `select admin_adjust_wallet($1,3,'teste')`, [b]); await accept(b, r.id);
  const n = (await as(p, `select ask_new_destination($1,'Outro',-3.03,-47.37)`, [r.id]))[0].ask_new_destination; assert.ok(n > r.estimated_fare);
});
test('preço por cidade: vale onde começa; fora dela, o geral; só administrador mexe', async () => {
  const p = await user(), g = await quote(p);
  const add = (u, n, lat, lng) => as(u, `insert into city_prices(name,lat,lng,radius_km,moto_base,per_km,car_base,car_per_km) values($1,$2,$3,30,10,2,20,4)`, [n, lat, lng]);
  await assert.rejects(add(p, 'X1', -2.99, -47.35), /row-level security/);
  await add(adm, 'Ulianópolis', -3.75, -47.49); assert.equal((await quote(p)).fare, g.fare);
  await assert.rejects(add(adm, 'ulianópolis ', -3.75, -47.49), /duplicate/);
  const [u] = await as(p, `select * from quote_ride('moto',-3.75,-47.49,-3.77,-47.49)`); assert.equal(u.fare, +(10 + 2 * u.distance_km).toFixed(2));
  assert.equal((await as(p, `select * from price_at(-3.75,-47.49)`))[0].city, 'Ulianópolis'); assert.equal((await as(p, `select * from price_at(-2.99,-47.35)`))[0].city, null);
  assert.deepEqual(Object.keys((await as(p, `select * from service_cities()`)).find((c) => c.name === 'Ulianópolis')), ['name', 'lat', 'lng']);
  assert.equal((await as(p, `select * from city_prices`)).length, 0); assert.equal((await as(p, `select * from price_at(null,null)`))[0].moto_base, (await sql(`select moto_base m from platform_settings`))[0].m);
});
test('sem foto não fica online; ficar offline continua livre', async () => {
  const d = await driver(adm); await as(d, `select set_driver_online(false)`); await sql(`update drivers set photo_path=null where user_id=$1`, [d]);
  await assert.rejects(as(d, `select set_driver_online(true)`), /Coloque sua foto/); await as(d, `select set_driver_online(false)`);
  await sql(`update drivers set photo_path='x/foto-1.jpg' where user_id=$1`, [d]); await as(d, `select set_driver_online(true)`);
});
test('administrador exclui conta de teste, com crédito e documentos; ninguém mais pode; e-mail fica livre', async () => {
  const d = await driver(adm), z = await user(), boss = await user('admin'), p = await user(); const [{ email }] = await sql(`select email from auth.users where id=$1`, [d]);
  const close = (u) => as(u, `select admin_close_account($1) f`, [d]), kill = (u, t = d) => as(u, `select admin_delete_account($1)`, [t]);
  await assert.rejects(kill(z), /administradores/); await assert.rejects(close(d), /administradores/); await assert.rejects(kill(null), /permission denied/); await assert.rejects(kill(adm, boss), /administrador/);
  const r = await ride(p); await accept(d, r.id); await assert.rejects(kill(adm), /em uma corrida/); await as(p, `select cancel_ride($1,'x')`, [r.id]);
  await as(z, `delete from storage.objects where name like $1`, [`${d}/%`]);
  await assert.rejects(kill(adm), /documentos/);
  await as(adm, `delete from storage.objects where name like $1`, [`${d}/%`]); assert.equal((await sql(`select 1 from storage.objects where name like $1`, [`${d}/%`])).length, 2);
  assert.equal((await close(adm)).length, 2); await as(adm, `delete from storage.objects where name like $1`, [`${d}/%`]); await kill(adm);
  const [x] = await sql(`select p.full_name n, p.is_blocked b, d.photo_path f, d.approved a, u.email e, (select sum(amount) from wallet_entries where driver_id=p.id) s from profiles p join drivers d on d.user_id=p.id join auth.users u on u.id=p.id where p.id=$1`, [d]);
  assert.deepEqual([x.n, x.b, x.f, x.a, Number(x.s)], ['Conta excluída', true, null, false, 0]); assert.notEqual(x.e, email);
  await sql(`insert into auth.users(email,raw_user_meta_data) values($1,'{}')`, [email]);
});
test('dados do cliente: privados, nascimento uma vez só, menor não pede, foto só para o motorista da corrida', async () => {
  const p = await user(), z = await user(), d = await driver(adm), foto = `${p}/cliente-1.jpg`;
  const save = (u, b, a = 'Rua A, 10', n = 'Mãe', t = '(91) 98888-7777') => as(u, `select save_my_details($1,$2,$3,$4)`, [b, a, n, t]);
  const see = (u, id = p) => as(u, `select *, birth_date::text b from client_details where user_id=$1`, [id]);
  await assert.rejects(save(null, null), /permission denied/); await assert.rejects(save(p, null, '', 'Mãe', ''), /nome e o telefone/); await assert.rejects(save(p, null, '', 'Mãe', '123'), /DDD/); await assert.rejects(save(p, '2999-01-01'), /nascimento/);
  await assert.rejects(as(p, `insert into client_details(user_id) values($1)`, [p]), /permission denied/);
  await save(p, '2015-05-05'); await save(p, '1990-05-05'); assert.equal((await see(p))[0].b, '2015-05-05'); assert.equal((await see(p))[0].emergency_phone, '91988887777');
  assert.equal((await see(z)).length, 0); assert.equal((await see(d)).length, 0); assert.equal((await see(adm)).length, 1);
  await assert.rejects(ride(p), /maiores de 18/); await sql(`update client_details set birth_date=current_date - interval '18 years' where user_id=$1`, [p]);
  await assert.rejects(as(p, `select set_client_photo($1)`, [foto]), /JPG/); await as(p, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [foto]);
  await assert.rejects(as(z, `select set_client_photo($1)`, [foto]), /JPG/); await as(p, `select set_client_photo($1)`, [foto]); assert.equal((await see(p))[0].address, 'Rua A, 10');
  const pic = (u) => as(u, `select 1 from storage.objects where name=$1`, [foto]).then((x) => x.length);
  const r = await ride(p); assert.equal(await pic(d), 0); await accept(d, r.id);
  assert.equal(await pic(d), 1); assert.equal(await pic(z), 0); assert.equal((await as(d, `select * from ride_contact($1)`, [r.id]))[0].photo_path, foto); assert.equal((await as(p, `select * from ride_contact($1)`, [r.id]))[0].photo_path, `${d}/foto-1.jpg`);
  await sql(`update rides set rider_name='Outra' where id=$1`, [r.id]); assert.equal(await pic(d), 0); assert.equal((await as(d, `select * from ride_contact($1)`, [r.id]))[0].photo_path, null);
  await as(p, `select cancel_ride($1,'x')`, [r.id]); assert.equal(await pic(d), 0);
  assert.equal((await as(p, `select close_account() f`)).length, 1); await as(p, `delete from storage.objects where name=$1`, [foto]); await as(p, `select delete_my_account()`);
  const [g] = await sql(`select * from client_details where user_id=$1`, [p]); assert.deepEqual([g.birth_date, g.address, g.emergency_name, g.emergency_phone, g.photo_path], [null, null, null, null, null]);
  const mk = (b) => sql(`insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id`, [`n${b}@x.com`, { full_name: 'Novo', birth_date: b }]).then((x) => sql(`select birth_date::text b from client_details where user_id=$1`, [x[0].id]));
  assert.equal((await mk('1999-12-31'))[0].b, '1999-12-31'); assert.equal((await mk('2020-99-99')).length, 0); assert.equal((await mk('lixo')).length, 0);
});
test('seguro do motorista: só o próprio arquivo, com validade, e some com a conta', async () => {
  const d = await driver(adm), p = await user(), f = `${d}/seguro-1.pdf`, set = (u, c, dt, x = f) => as(u, `select set_driver_insurance($1,$2,$3)`, [c, dt, x]);
  await assert.rejects(set(d, 'Seguradora X', '2099-01-01'), /validade/); await assert.rejects(set(d, 'Seguradora X', '2020-01-01'), /venceu/); await assert.rejects(set(d, '', null), /qual é o seguro/);
  const ok = (await sql(`select (current_date + 200)::text d`))[0].d; await assert.rejects(set(d, 'Seguradora X', ok), /comprovante/);
  await as(d, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [f]); await assert.rejects(set(p, 'Seguradora X', ok), /comprovante/); await assert.rejects(set(null, 'X1', ok), /permission denied/);
  await set(d, ' Seguradora X ', ok); const g = async () => (await sql(`select insurance_company c, insurance_until::text u, insurance_path p from drivers where user_id=$1`, [d]))[0];
  assert.deepEqual(await g(), { c: 'Seguradora X', u: ok, p: f }); assert.equal((await as(p, `select * from drivers where user_id=$1`, [d])).length, 0);
  await sql(`update profiles set full_name='Conta excluída', email=null where id=$1`, [d]); assert.deepEqual(await g(), { c: null, u: null, p: null });
});
