import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
const here = new URL('.', import.meta.url);
const base = process.env.TEST_PG_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres';
export const DB = 'fornos_test';
pg.types.setTypeParser(1700, Number);
export let pool;

export async function setup() {
  const root = new pg.Client(base); await root.connect();
  await root.query(`drop database if exists ${DB} with (force)`);
  await root.query(`create database ${DB}`); await root.end();
  const url = new URL(base); url.pathname = '/' + DB;
  pool = new pg.Pool({ connectionString: url.href, max: 60 });
  await pool.query(readFileSync(new URL('supabase_stub.sql', here), 'utf8'));
  const dir = new URL('../migrations/', here);
  for (const f of readdirSync(dir).sort()) await pool.query(readFileSync(new URL(f, dir), 'utf8'));
}
export const sql = async (q, p) => (await pool.query(q, p)).rows;

/** Executa como o PostgREST faria: papel + JWT dentro de uma transação. */
export async function as(uid, q, p, role = uid ? 'authenticated' : 'anon') {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: uid ?? '' })]);
    await c.query(`set local role ${role}`);
    const r = await c.query(q, p); await c.query('commit');
    return r.rows;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
let n = 0;
export async function user(role = 'passenger') {
  n++;
  const [u] = await sql(`insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id`,
    [`u${n}@teste.com`, { full_name: `Pessoa ${n}`, requested_role: role }]);
  if (role === 'admin') await sql(`update profiles set role='admin' where id=$1`, [u.id]);
  return u.id;
}
export async function apply(id, type = 'moto') {
  n++;
  const docs = [`${id}/cnh-${n}.jpg`, `${id}/crlv-${n}.jpg`];
  for (const d of docs) await as(id, `insert into storage.objects(bucket_id,name) values('driver-documents',$1)`, [d]);
  await as(id, `select submit_driver_application($1,'Honda CG','ABC1D23',$2,$3)`, [type, ...docs]);
  await sql(`update drivers set photo_path=$2 where user_id=$1`, [id, id + '/foto-1.jpg']);
}
export async function review(admin, id, ok = true, reason = null) {
  const [d] = await as(admin, `select submitted_at::text s from drivers where user_id=$1`, [id]);
  await as(admin, `select admin_review_driver($1,$2,$3,$4)`, [id, ok, d.s, reason]);
}
export async function driver(admin, type = 'moto') {
  const id = await user('driver'); await apply(id, type); await review(admin, id);
  await sql(`insert into wallet_entries(driver_id,kind,amount) values($1,'adjust',100)`, [id]);
  await as(id, `select set_driver_online(true)`); return id;
}
const A = [-2.9957, -47.3527], B = [-3.0157, -47.3627];
export async function ride(p, pay = 'cash', cat = 'moto') {
  const [q] = await as(p, `select * from quote_ride($1,$2,$3,$4,$5)`, [cat, ...A, ...B]);
  const [r] = await as(p, `select * from request_ride('Centro','Rodoviária',$1,$2,$3,$4,$5,$6,$7)`, [cat, pay, ...A, ...B, q.fare]);
  return r;
}
export const accept = (d, r) => as(d, `select * from accept_ride($1)`, [r]).then((x) => x[0]);
export const go = (d, r, s) => as(d, `select * from advance_ride($1,$2)`, [r, s]).then((x) => x[0]);
export const cancel = (u, r) => as(u, `select * from cancel_ride($1,'teste')`, [r]).then((x) => x[0]);
