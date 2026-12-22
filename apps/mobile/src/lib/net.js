import { useEffect, useState } from 'react';

// Sabe se o app está conseguindo falar com o servidor, pelo resultado dos próprios pedidos.
let online = true, first = 0, probe = null;
const who = new Set();
const set = (v) => { if (v !== online) { online = v; who.forEach((f) => f(v)); } };
let check = async () => {};
/** `fn` faz um pedido leve ao servidor; é usado para descobrir que a internet voltou. */
export const setProbe = (fn) => { check = fn; };
const again = () => { if (!probe) probe = setTimeout(async () => { probe = null; if (first) { await check().catch(() => {}); if (first) again(); } }, 3000); };

/** fetch que anota se deu certo. Uma falha sozinha não conta: só avisa depois de 4 segundos sem resposta boa. */
export async function watchedFetch(url, options) {
  const slow = setTimeout(() => { first = first || Date.now(); set(false); again(); }, 12000); // sinal fraco: o pedido fica pendurado
  try { const r = await fetch(url, options); first = 0; set(true); return r; } catch (e) {
    if (e?.name !== 'AbortError' && !options?.signal?.aborted) { first = first || Date.now(); if (Date.now() - first > 4000) set(false); again(); }
    throw e;
  } finally { clearTimeout(slow); }
}
export function useOnline() {
  const [v, setV] = useState(online);
  useEffect(() => { who.add(setV); setV(online); return () => who.delete(setV); }, []);
  return v;
}
