import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const sb = url && key ? createClient(url, key) : null;
const money = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const when = (d) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const APPLICATION = { pending: 'Pendente', approved: 'Aprovado', rejected: 'Reprovado' };
const RIDE = { requested: 'Solicitada', accepted: 'Aceita', arrived: 'No local', in_progress: 'Em viagem', completed: 'Concluída', cancelled: 'Cancelada' };
const PAY = { creating: 'Gerando', pending: 'Aguardando', approved: 'Pago', rejected: 'Recusado', cancelled: 'Cancelado', expired: 'Expirado',
  cancel_pending: 'Cancelando', refund_pending: 'Estorno em andamento', refunded: 'Estornado', charged_back: 'Contestado' };
const RATES = [['moto_base', 'Base moto (R$)'], ['car_base', 'Base carro (R$)'], ['per_km', 'Por km (R$)'], ['commission_percent', 'Comissão %'],
  ['route_factor', 'Fator de rota'], ['max_ride_km', 'Distância máxima (km)'], ['driver_radius_km', 'Raio do motorista (km)']];

function App() {
  const [session, setSession] = useState(null), [profile, setProfile] = useState(null);
  const [data, setData] = useState({ drivers: [], rides: [], payments: [] }), [rates, setRates] = useState(null);
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const userId = session?.user.id;

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => { setProfile(null); if (userId) run(load); }, [userId]);

  async function run(fn, ok) {
    setBusy(true); setMsg('');
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setMsg('Erro: ' + e.message); } finally { setBusy(false); }
  }
  const q = async (p) => { const { data, error } = await p; if (error) throw error; return data; };
  async function load() {
    const p = await q(sb.from('profiles').select('*').eq('id', userId).single());
    setProfile(p);
    if (p.role !== 'admin') return;
    const [drivers, rides, payments, settings] = await Promise.all([
      q(sb.from('drivers').select('*,profile:profiles!drivers_user_id_fkey(full_name,email,phone,is_blocked)').order('submitted_at', { ascending: false }).limit(200)),
      q(sb.from('rides').select('*,passenger:profiles!rides_passenger_id_fkey(full_name),driver:profiles!rides_driver_id_fkey(full_name)').order('created_at', { ascending: false }).limit(100)),
      q(sb.from('payment_records').select('*').eq('method', 'pix').order('created_at', { ascending: false }).limit(100)),
      q(sb.from('platform_settings').select('*').single())]);
    setData({ drivers, rides, payments }); setRates(settings);
  }
  const call = (fn, args, ok) => run(async () => { await q(sb.rpc(fn, args)); await load(); }, ok);
  const ask = (text) => { const v = window.prompt(text); return v && v.trim().length >= 3 ? v.trim() : null; };

  const login = (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    run(async () => { const { error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') }); if (error) throw error; });
  };
  // Link temporário: o bucket continua privado. A aba abre antes para não ser barrada como pop-up.
  const openDoc = (path) => {
    const tab = window.open('', '_blank'); if (tab) tab.opener = null;
    run(async () => {
      try { const d = await q(sb.storage.from('driver-documents').createSignedUrl(path, 60)); if (tab) tab.location = d.signedUrl; }
      catch (e) { tab?.close(); throw e; }
    });
  };
  const saveRates = () => run(async () => {
    const values = Object.fromEntries(RATES.map(([k]) => [k, Number(rates[k])]));
    if (RATES.some(([k]) => rates[k] === '' || !Number.isFinite(values[k]))) throw new Error('Preencha todas as tarifas com números');
    await q(sb.from('platform_settings').update({ ...values, pix_required_before_start: rates.pix_required_before_start }).eq('id', 1).select().single());
    await load();
  }, 'Tarifas salvas');

  const logo = <h1>FORNOS <b>GO</b></h1>;
  if (!sb) return <div className="wrap">{logo}<p>Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.</p></div>;
  if (!session) return <div className="login">{logo}<p>Painel administrativo</p><form onSubmit={login}>
    <input name="email" type="email" placeholder="E-mail" required /><input name="password" type="password" placeholder="Senha" required />
    <button disabled={busy}>Entrar</button></form><p>{msg}</p></div>;
  if (profile?.role !== 'admin' || !rates) return <div className="wrap"><h2>{!profile || profile.role === 'admin' ? 'Carregando…' : 'Acesso restrito'}</h2>
    <p>{msg || (profile && profile.role !== 'admin' ? 'Esta conta não é de administrador.' : '')}</p><button onClick={() => sb.auth.signOut()}>Sair</button></div>;

  const done = data.rides.filter((r) => r.status === 'completed');
  const pending = data.drivers.filter((d) => d.application_status === 'pending').length;
  const rideOf = (id) => data.rides.find((r) => r.id === id);
  return <div className="layout">
    <aside>{logo}<p>ADMINISTRAÇÃO</p><a href="#motoristas">Motoristas</a><a href="#pagamentos">Pagamentos</a><a href="#tarifas">Tarifas</a><a href="#corridas">Corridas</a>
      <button onClick={() => sb.auth.signOut()}>Sair</button></aside>
    <main>
      <header><div><h2>Painel de operações</h2><p>Todas as cidades</p></div><button className="dark" disabled={busy} onClick={() => run(load)}>Atualizar</button></header>
      {msg && <p className="message" role="status">{msg}</p>}
      <div className="stats">
        <article><small>Motoristas aguardando análise</small><strong>{pending}</strong></article>
        <article><small>Valor das corridas concluídas*</small><strong>{money(done.reduce((a, r) => a + Number(r.final_fare), 0))}</strong></article>
        <article><small>Comissão da plataforma*</small><strong>{money(done.reduce((a, r) => a + Number(r.platform_fee), 0))}</strong></article>
      </div><small>* Nas 100 corridas mais recentes.</small>

      <section id="motoristas"><h3>Motoristas</h3>{!data.drivers.length && <p>Nenhum cadastro enviado.</p>}
        {data.drivers.map((d) => <div className="item" key={d.user_id}>
          <div><strong>{d.profile?.full_name || d.profile?.email}</strong>{d.profile?.is_blocked && ' · BLOQUEADO'}
            <p>{d.vehicle_type === 'moto' ? 'Moto' : 'Carro'} · {d.vehicle_model} · {d.plate} · {d.profile?.phone || 'sem telefone'}</p>
            <p>{APPLICATION[d.application_status]}{d.rejection_reason && `: ${d.rejection_reason}`} · enviado em {when(d.submitted_at)}</p></div>
          <div className="actions">
            {d.document_storage_path && <button className="dark" onClick={() => openDoc(d.document_storage_path)}>Ver CNH</button>}
            {d.vehicle_document_path && <button className="dark" onClick={() => openDoc(d.vehicle_document_path)}>Ver CRLV</button>}
            {!d.approved && <button disabled={busy} onClick={() => call('admin_review_driver', { p_driver: d.user_id, p_approve: true, p_submitted_at: d.submitted_at }, 'Motorista aprovado')}>Aprovar</button>}
            {d.application_status !== 'rejected' && <button className="dark" disabled={busy} onClick={() => { const r = ask('Motivo da reprovação (o motorista verá):');
              if (r) call('admin_review_driver', { p_driver: d.user_id, p_approve: false, p_submitted_at: d.submitted_at, p_reason: r }, 'Cadastro reprovado'); }}>Reprovar</button>}
            <button className="dark" disabled={busy} onClick={() => { const b = !d.profile?.is_blocked; const r = ask(b ? 'Motivo do bloqueio:' : 'Motivo do desbloqueio:');
              if (r) call('admin_set_blocked', { p_user: d.user_id, p_blocked: b, p_reason: r }, b ? 'Conta bloqueada' : 'Conta desbloqueada'); }}>{d.profile?.is_blocked ? 'Desbloquear' : 'Bloquear'}</button>
          </div></div>)}</section>

      <section id="pagamentos"><h3>Pagamentos Pix</h3><div className="table"><table><thead><tr><th>Data</th><th>Valor</th><th>Status</th><th>Alerta</th><th></th></tr></thead><tbody>
        {data.payments.map((p) => <tr key={p.id}><td>{when(p.created_at)}</td><td>{money(p.amount)}</td><td>{PAY[p.status]}</td><td>{p.last_error || '—'}</td>
          <td>{p.status === 'approved' && ['completed', 'cancelled'].includes(rideOf(p.ride_id)?.status) && <button className="dark" disabled={busy} onClick={() => { const r = ask(`Estornar ${money(p.amount)} ao passageiro? Informe o motivo:`);
            if (r) call('admin_refund_payment', { p_payment: p.id, p_reason: r }, 'Estorno solicitado'); }}>Estornar</button>}</td></tr>)}</tbody></table></div></section>

      <section id="tarifas"><h3>Tarifas da plataforma</h3><div className="rates">{RATES.map(([k, l]) => <label key={k}>{l}
        <input type="number" step="0.01" min="0" value={rates[k] ?? ''} onChange={(e) => setRates({ ...rates, [k]: e.target.value })} /></label>)}</div>
        <label className="check"><input type="checkbox" checked={rates.pix_required_before_start} onChange={(e) => setRates({ ...rates, pix_required_before_start: e.target.checked })} /> Exigir Pix pago antes de iniciar a viagem</label>
        <button disabled={busy} onClick={saveRates}>Salvar tarifas</button></section>

      <section id="corridas"><h3>Corridas recentes</h3><div className="table"><table><thead><tr><th>Data</th><th>Passageiro</th><th>Motorista</th><th>Trajeto</th><th>Valor</th><th>Status</th><th></th></tr></thead><tbody>
        {data.rides.map((r) => <tr key={r.id}><td>{when(r.created_at)}</td><td>{r.passenger?.full_name || '—'}</td><td>{r.driver?.full_name || '—'}</td><td>{r.origin_text} → {r.destination_text}</td>
          <td>{money(r.final_fare ?? r.estimated_fare)}</td><td>{RIDE[r.status]}</td>
          <td>{!['completed', 'cancelled'].includes(r.status) && <button className="dark" disabled={busy} onClick={() => { const m = ask('Motivo do cancelamento:');
            if (m) call('cancel_ride', { p_ride: r.id, p_reason: m }, 'Corrida cancelada'); }}>Cancelar</button>}</td></tr>)}</tbody></table></div></section>
    </main></div>;
}
createRoot(document.getElementById('root')).render(<App />);
