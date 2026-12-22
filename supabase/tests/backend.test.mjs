import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as h from './helpers.mjs';
const { as, sql, user, driver, ride, accept, go, cancel } = h;
let adm;
before(async () => { await h.setup(); adm = await user('admin'); });
after(() => h.pool.end());
const no = (p, re) => assert.rejects(p, re);

test('segurança: ninguém se promove, se aprova nem mexe em preço', async () => {
  const p = await user(), d = await user('driver'); await h.apply(d);
  await no(as(p, `update profiles set role='admin' where id=$1`, [p]), /permission denied/);
  await no(as(d, `update profiles set driver_approved=true where id=$1`, [d]), /permission denied/);
  await no(as(d, `update drivers set approved=true where user_id=$1`, [d]), /permission denied/);
  await no(as(d, `select set_driver_online(true)`), /não foi aprovado/);
  const r = await ride(p);
  await no(as(p, `update rides set estimated_fare=1 where id=$1`, [r.id]), /permission denied/);
  await no(as(p, `insert into rides(passenger_id,origin_text,destination_text,category,payment_method,estimated_fare) values($1,'a','b','moto','cash',1)`, [p]), /permission denied/);
  await no(as(p, `insert into ride_events(ride_id,actor_id,event) values($1,$2,'x')`, [r.id, p]), /permission denied/);
  await no(as(p, `select * from request_ride('Aa','Bb','moto','cash',-2.99,-47.35,-3.01,-47.36,1)`), /valor da corrida mudou/);
  await no(as(p, `update platform_settings set per_km=0 where id=1 returning 1`).then((x) => { if (!x.length) throw Error('sem efeito'); }), /sem efeito/);
  await no(as(p, `select admin_review_driver($1,true,now())`, [d]), /administradores/);
  await no(as(p, `select admin_set_blocked($1,true,'x')`, [d]), /administradores/);
  await as(p, `update profiles set full_name='Novo', phone='91999990000' where id=$1`, [p]);
  await cancel(p, r.id);
});

test('segurança: funções internas do Pix e anônimos ficam de fora', async () => {
  const p = await user();
  for (const f of [`pix_apply('${p}','1','approved',1)`, `pix_prepare('${p}','${p}')`, `pix_attach('${p}','1','','','')`,
    `pix_claim_work(1)`, `topup_prepare('${p}',10)`, `topup_apply('${p}','1','approved',1)`, `wallet_balance('${p}')`, `pix_fail('${p}','x')`, `expire_stale_rides()`])
    await no(as(p, `select ${f}`), /permission denied/);
  const pub = await sql(`select p.proname from pg_proc p where pronamespace='public'::regnamespace and has_function_privilege('anon',p.oid,'execute')`);
  assert.deepEqual(pub, [{ proname: 'shared_ride' }]); // só o link de acompanhar é público
  for (const t of ['profiles', 'drivers', 'rides', 'payment_records', 'platform_settings', 'admin_actions'])
    await no(as(null, `select * from ${t}`), /permission denied/);
});

test('segurança: cada um lê só o que é seu', async () => {
  const [p, q] = [await user(), await user()]; const d = await driver(adm), d2 = await driver(adm);
  const r = await ride(p); await accept(d, r.id);
  const see = async (u, t) => (await as(u, `select * from ${t}`)).length;
  assert.equal(await see(q, 'rides'), 0); assert.equal(await see(d2, 'rides'), 0);
  assert.equal(await see(q, 'profiles'), 1); assert.equal(await see(q, 'drivers'), 0);
  assert.equal((await as(q, `select * from storage.objects`)).length, 0);
  assert.equal((await as(q, `select * from ride_contact($1)`, [r.id])).length, 0);
  assert.equal((await as(p, `select * from ride_contact($1)`, [r.id]))[0].plate, 'ABC1D23');
  await no(as(d2, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [`${d}/x.jpg`]), /row-level security/);
  await no(go(d2, r.id, 'arrived'), /não encontrada/); await no(cancel(q, r.id), /não encontrada/);
  await cancel(p, r.id);
  assert.equal((await as(p, `select * from ride_contact($1)`, [r.id])).length, 0);
});

test('aprovação: documentos obrigatórios, motivo, versão revisada e bloqueio', async () => {
  const d = await user('driver');
  await no(as(d, `select submit_driver_application('moto','CG','ABC1234','x/a','x/b')`), /Envie a CNH/);
  await h.apply(d);
  const [old] = await as(adm, `select submitted_at::text s from drivers where user_id=$1`, [d]);
  await no(as(adm, `select admin_review_driver($1,false,$2,'')`, [d, old.s]), /motivo/);
  await h.apply(d); // reenvio troca a versão
  await no(as(adm, `select admin_review_driver($1,true,$2)`, [d, old.s]), /reenviou/);
  await h.review(adm, d); await as(d, `select set_driver_online(true)`);
  const p = await user(); const r = await ride(p);
  await as(adm, `select admin_set_blocked($1,true,'teste')`, [d]);
  await no(accept(d, r.id), /bloqueada/);
  await as(adm, `select admin_set_blocked($1,false,'teste')`, [d]);
  await no(accept(d, r.id), /Fique online/);
  await cancel(p, r.id);
  assert.ok((await as(adm, `select * from admin_actions where target_id=$1`, [d])).length >= 3);
});

test('fluxo em dinheiro: estados, comissão e valor', async () => {
  const p = await user(), d = await driver(adm); const r = await ride(p);
  assert.equal((await as(d, `select * from available_rides(-2.99,-47.35)`)).length, 1);
  await no(ride(p), /corrida em andamento/);
  await accept(d, r.id); await no(go(d, r.id, 'completed'), /não permitida/);
  await go(d, r.id, 'arrived'); await go(d, r.id, 'in_progress');
  await no(cancel(p, r.id), /não pode mais/);
  const f = await go(d, r.id, 'completed'); await go(d, r.id, 'completed');
  assert.equal(f.final_fare, r.estimated_fare);
  assert.equal(+(f.platform_fee + f.driver_net).toFixed(2), f.final_fare);
  assert.equal((await sql(`select * from payment_records where ride_id=$1`, [r.id])).length, 1);
});

test('CONCORRÊNCIA: 40 motoristas x 100 corridas, sempre um único vencedor', async () => {
  const ds = await Promise.all(Array.from({ length: 40 }, () => driver(adm)));
  for (let i = 0; i < 100; i++) {
    const p = await user(); const r = await ride(p);
    const out = await Promise.allSettled(ds.map((d) => accept(d, r.id)));
    const won = out.filter((o) => o.status === 'fulfilled');
    assert.equal(won.length, 1);
    for (const o of out) if (o.status === 'rejected') assert.match(o.reason.message, /não está mais disponível/);
    const [db] = await sql(`select driver_id,status from rides where id=$1`, [r.id]);
    assert.equal(db.driver_id, won[0].value.driver_id);
    assert.equal((await sql(`select 1 from ride_events where ride_id=$1 and event='accepted'`, [r.id])).length, 1);
    await cancel(p, r.id);
  }
});

test('CONCORRÊNCIA: um motorista tentando 20 corridas ao mesmo tempo fica com uma', async () => {
  const d = await driver(adm);
  for (let k = 0; k < 10; k++) {
    const rs = [];
    for (let i = 0; i < 20; i++) { const p = await user(); rs.push([p, (await ride(p)).id]); }
    const out = await Promise.allSettled(rs.map(([, r]) => accept(d, r)));
    assert.equal(out.filter((o) => o.status === 'fulfilled').length, 1);
    await Promise.all(rs.map(([p, r]) => cancel(p, r)));
  }
});

test('CONCORRÊNCIA: todos contra todos, sem deadlock nem duplicidade', async () => {
  const ds = await Promise.all(Array.from({ length: 15 }, () => driver(adm)));
  const ps = await Promise.all(Array.from({ length: 15 }, () => user()));
  const rs = await Promise.all(ps.map((p) => ride(p)));
  const out = await Promise.allSettled(ds.flatMap((d) => rs.map((r) => accept(d, r.id))));
  for (const o of out) if (o.status === 'rejected') assert.match(o.reason.message, /disponível|em andamento/);
  const won = out.filter((o) => o.status === 'fulfilled').map((o) => o.value);
  assert.equal(new Set(won.map((r) => r.driver_id)).size, won.length);
  assert.equal(new Set(won.map((r) => r.id)).size, won.length);
  assert.equal(won.length, 15);
  await Promise.all(rs.map((r, i) => cancel(ps[i], r.id)));
});

test('CONCORRÊNCIA: aceitar x cancelar, e toque repetido', async () => {
  const d = await driver(adm);
  for (let i = 0; i < 50; i++) {
    const p = await user(); const r = await ride(p);
    const [a, c] = await Promise.allSettled([accept(d, r.id), cancel(p, r.id)]);
    assert.equal(c.status, 'fulfilled');
    if (a.status === 'rejected') assert.match(a.reason.message, /disponível/);
    assert.equal((await sql(`select status from rides where id=$1`, [r.id]))[0].status, 'cancelled');
  }
  const p = await user(); const r = await ride(p);
  const x = await Promise.all(Array.from({ length: 10 }, () => accept(d, r.id)));
  assert.ok(x.every((y) => y.driver_id === d));
  await cancel(p, r.id);
});

test('CONCORRÊNCIA: passageiro toca 10 vezes em solicitar e cria uma corrida', async () => {
  const p = await user();
  const out = await Promise.allSettled(Array.from({ length: 10 }, () => ride(p)));
  assert.equal(out.filter((o) => o.status === 'fulfilled').length, 1);
});

test('corridas antigas expiram', async () => {
  const p = await user(); const r = await ride(p); const d = await driver(adm);
  await sql(`update rides set created_at=now()-interval '21 minutes' where id=$1`, [r.id]);
  await no(accept(d, r.id), /expirou/);
  await sql(`select expire_stale_rides()`);
  assert.equal((await sql(`select status from rides where id=$1`, [r.id]))[0].status, 'cancelled');
});

test('compartilhar: só o passageiro cria o link, e ele não mostra telefone nem passageiro', async () => {
  const p = await user(), q = await user(), d = await driver(adm), r = await ride(p);
  await no(as(p, `select share_ride($1)`, [r.id]), /durante a corrida/);
  await accept(d, r.id);
  await no(as(q, `select share_ride($1)`, [r.id]), /durante a corrida/); await no(as(d, `select share_ride($1)`, [r.id]), /durante a corrida/);
  const [{ share_ride: t }] = await as(p, `select share_ride($1)`, [r.id]);
  assert.match(t, /^[0-9a-f]{64}$/); assert.equal((await as(p, `select share_ride($1)`, [r.id]))[0].share_ride, t);
  const [x] = await as(null, `select * from shared_ride($1)`, [t]);
  assert.equal(x.plate, 'ABC1D23'); assert.equal(x.status, 'accepted'); assert.ok(!('phone' in x) && !('passenger_id' in x));
  assert.equal((await as(null, `select * from shared_ride($1)`, ['0'.repeat(64)])).length, 0);
  await no(as(null, `select * from ride_shares`), /permission denied/); await no(as(p, `select * from ride_shares`), /permission denied/);
  await cancel(p, r.id); assert.equal((await as(null, `select * from shared_ride($1)`, [t]))[0].destination_lat, null);
  await sql(`update rides set updated_at=now()-interval '31 minutes' where id=$1`, [r.id]);
  assert.equal((await as(null, `select * from shared_ride($1)`, [t])).length, 0);
});

test('antecedentes: só o próprio arquivo', async () => {
  const d = await user('driver'), q = await user('driver'); await h.apply(d);
  await as(d, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [`${d}/antecedentes.pdf`]);
  await no(as(q, `select set_driver_record($1)`, [`${d}/antecedentes.pdf`]), /antecedentes/);
  await no(as(d, `select set_driver_record($1)`, [`${d}/outro.pdf`]), /antecedentes/);
  await as(d, `select set_driver_record($1)`, [`${d}/antecedentes.pdf`]);
  assert.equal((await sql(`select record_path from drivers where user_id=$1`, [d]))[0].record_path, `${d}/antecedentes.pdf`);
});

test('excluir conta: corrida aberta e crédito impedem; depois apaga os dados e guarda a corrida', async () => {
  const p = await user(), d = await driver(adm), r = await ride(p);
  await no(as(p, `select delete_my_account()`), /corrida atual/); await no(as(adm, `select delete_my_account()`), /administrador/); await no(as(null, `select delete_my_account()`), /permission denied/);
  await cancel(p, r.id); await sql(`insert into auth.identities(user_id) values($1)`, [p]);
  await as(p, `select delete_my_account()`);
  const [x] = await sql(`select p.full_name,p.phone,p.email,p.is_blocked,u.email ue,u.banned_until>now() ban from profiles p join auth.users u using(id) where p.id=$1`, [p]);
  assert.deepEqual([x.full_name, x.phone, x.email, x.is_blocked, x.ban], ['Conta excluída', null, null, true, true]); assert.match(x.ue, /^excluida-/);
  assert.equal((await sql(`select * from auth.identities where user_id=$1`, [p])).length, 0); assert.equal((await sql(`select * from rides where id=$1`, [r.id])).length, 1);
  await sql(`insert into wallet_entries(driver_id,kind,amount) values($1,'adjust',5)`, [d]);
  await no(as(d, `select delete_my_account()`), /R\$ .*crédito/); await sql(`insert into wallet_entries(driver_id,kind,amount) values($1,'adjust',-1000)`, [d]);
  // motorista aprovado não apaga documento por fora; no encerramento, apaga
  await as(d, `delete from storage.objects where name like $1`, [`${d}/%`]); assert.ok((await sql(`select 1 from storage.objects where name like $1`, [`${d}/%`])).length);
  assert.ok((await as(d, `select close_account()`)).length); await no(as(d, `select delete_my_account()`), /documentos/);
  await as(d, `delete from storage.objects where name like $1`, [`${d}/%`]); await as(d, `select delete_my_account()`);
  const [v] = await sql(`select plate,document_storage_path,approved from drivers where user_id=$1`, [d]); assert.deepEqual([v.plate, v.document_storage_path, v.approved], [null, null, false]);
});
