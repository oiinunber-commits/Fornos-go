// Monta o "Pix copia e cola" da chave do motorista já com o valor (padrão BR Code do Banco Central).
const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
const plain = (t, max) => (t || '').normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, max).trim();

function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function pixCode({ key, name, city = 'BRASIL', amount }) {
  const body = f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', key)) + f('52', '0000') + f('53', '986')
    + (amount ? f('54', Number(amount).toFixed(2)) : '') + f('58', 'BR') + f('59', plain(name, 25) || 'Motorista')
    + f('60', plain(city, 15)) + f('62', f('05', '***')) + '6304';
  return body + crc16(body);
}
