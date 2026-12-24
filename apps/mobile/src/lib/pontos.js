// Pontos conhecidos e nomes certos de rua. Vale antes de qualquer serviço externo e funciona sem internet.
// A coordenada manda; o nome é só o que aparece escrito. `outros` são jeitos diferentes de escrever.
export const PONTOS_PARAGOMINAS = [
  { icon: 'hospital-building', name: 'Hospital Municipal de Paragominas', detail: 'Avenida Presidente Vargas, 345, Centro', lat: -2.992606, lng: -47.358116, outros: ['hospital municipal', 'hmp', 'hospital da presidente vargas'] },
  { icon: 'hospital-building', name: 'UPA 24h', detail: 'Avenida Manoel Dias Corrêa', lat: -2.994864, lng: -47.365361, outros: ['upa', 'pronto atendimento', 'pronto socorro'] },
  { icon: 'hospital-building', name: 'Hospital Regional do Leste', detail: 'Rua Adelaide Bernardes', lat: -2.993421, lng: -47.371265, outros: ['hospital regional', 'regional'] },
  { icon: 'city', name: 'Centro (Praça Célio Miranda)', detail: 'Célio Miranda', lat: -2.99558, lng: -47.3549, outros: ['centro', 'praca celio miranda', 'praca do centro'] },
  { icon: 'bus', name: 'Rodoviária', detail: 'Avenida Presidente Vargas, 3832', lat: -2.989976, lng: -47.375552, outros: ['terminal rodoviario'] },
  { icon: 'store', name: 'Mercado Municipal', detail: 'Rua São José', lat: -2.998484, lng: -47.350861, outros: ['mercado', 'feira'] },
  { icon: 'shopping', name: 'Shopping Diamond', detail: 'Praça Célio Miranda, 2', lat: -2.995182, lng: -47.355574, outros: ['shopping', 'diamond'] },
  { icon: 'tree', name: 'Praça do Angelim', detail: 'Rua Afonso Pena', lat: -2.990848, lng: -47.359298, outros: ['angelim'] },
  { icon: 'tree', name: 'Lago Verde', detail: 'Paragominas', lat: -2.998372, lng: -47.346493, outros: ['lago'] },
  { icon: 'town-hall', name: 'Prefeitura', detail: 'Rua Vitória da Conquista, 708', lat: -3.000275, lng: -47.358049, outros: ['prefeitura municipal'] },
  { icon: 'basketball', name: 'Ginásio (Praça Cleodoval)', detail: 'Célio Miranda', lat: -3.003119, lng: -47.35365, outros: ['ginasio', 'praca cleodoval', 'poliesportivo'] },
  { icon: 'home-group', name: 'Nagibão (Praça do Nagibão)', detail: 'Bairro Nagibão', lat: -3.03166, lng: -47.46081, outros: ['nagibao', 'praca do nagibao', 'bairro nagibao'] },
  { icon: 'airplane', name: 'Aeroporto', detail: 'Rua do Aeroporto', lat: -3.018099, lng: -47.321288, outros: ['aeroporto de paragominas'] },
].map((p) => ({ ...p, text: `${p.name}, ${p.detail}` }));
const perto = (near) => near && Math.abs(near.lat + 2.9956) < 0.27 && Math.abs(near.lng + 47.3549) < 0.27;
/** Grafias erradas de ruas de Paragominas. Só valem lá: em outra cidade o nome pode estar certo. */
const LOCAIS = [[/\bnatal( per+eira)/gi, 'Natan$1'], [/\bnatan perreira/gi, 'Natan Pereira'], [/\bpaulo iv\b/gi, 'Paulo VI'], [/\bBernades\b/g, 'Bernardes'], [/\bScaramuss\b/g, 'Scaramussa']];
/** Acentos que faltam: valem no Brasil inteiro. */
const RUAS = [
  [/\bPa[ -](\d{3})\b/g, 'PA-$1'],
  // nomes que ficaram sem acento no histórico de corridas antigas
  ...Object.entries({ Rodoviario: 'Rodoviário', Rodoviaria: 'Rodoviária', Colonia: 'Colônia', Sitio: 'Sítio', Camboata: 'Camboatá', Juparana: 'Juparanã', Tiao: 'Tião', Barao: 'Barão', Laercio: 'Laércio', Cicero: 'Cícero', Magalhaes: 'Magalhães', Jaderlandia: 'Jaderlândia', Florianopolis: 'Florianópolis', Nazare: 'Nazaré', Goncalves: 'Gonçalves', Espaco: 'Espaço', Clinica: 'Clínica', Farmacia: 'Farmácia', Missoes: 'Missões', Evangelica: 'Evangélica', Mecanica: 'Mecânica' }).map(([a, b]) => [new RegExp(`\\b${a}\\b`, 'g'), b])];
/** `onde`: ponto do lugar, para saber se as correções da cidade se aplicam. */
export const nomeCerto = (texto, onde) => [...(perto(onde) ? LOCAIS : []), ...RUAS].reduce((t, [errado, certo]) => t.replace(errado, certo), texto || '');

const plain = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Lista rápida, só para quem está em Paragominas. */
export const landmarks = (near) => (perto(near) ? PONTOS_PARAGOMINAS : []);
/** Pontos que começam com o que a pessoa digitou. */
export function acharPonto(texto, near) {
  const q = plain(nomeCerto(texto, near));
  return q.length < 3 ? [] : landmarks(near).filter((p) => [p.name, ...p.outros].some((n) => plain(n).startsWith(q)));
}
/** Embarque da corrida, ou o destino quando o embarque não vem. */
export const startOf = (r) => { const lat = r.pickup_lat ?? r.destination_lat, lng = r.pickup_lng ?? r.destination_lng; return lat == null ? null : { lat, lng }; };
