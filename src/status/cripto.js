// Tranca/destranca o status de uma OS com o código secreto do link do cliente.
// Usado pelo sistema (para publicar) e pela página do cliente (para ler).
// - O código sai de uma chave secreta da loja (fica só no repositório privado) + data de criação e número da OS.
// - O nome do arquivo é um resumo do código (não dá para descobrir o código pelo nome).
// - O conteúdo vai trancado com AES-GCM; sem o código ninguém lê.

const enc = new TextEncoder();
const dec = new TextDecoder();
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 letras, sem 0/O/1/I

const paraHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const deHex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
function paraB64(bytes) {
  let s = ''; const u = new Uint8Array(bytes);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const sha256 = async txt => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(txt)));

// Código de 16 letras (80 bits), mostrado como XXXX-XXXX-XXXX-XXXX
// Vem da data de criação + número da OS (não mudam), assim todo aparelho calcula o mesmo código.
export async function gerarCodigo(segredoHex, os) {
  const chave = await crypto.subtle.importKey('raw', deHex(segredoHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, enc.encode('os:' + os.created_at + '|' + os.numero)));
  let bits = 0, valor = 0, out = '';
  for (const byte of mac.subarray(0, 10)) {
    valor = (valor << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALFABETO[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return out.match(/.{4}/g).join('-');
}

export const normalizarCodigo = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function nomeArquivo(codigo) {
  return paraHex(await sha256('arquivo:' + normalizarCodigo(codigo))).slice(0, 32) + '.json';
}

async function chaveAes(codigo, uso) {
  return crypto.subtle.importKey('raw', await sha256('chave:' + normalizarCodigo(codigo)), 'AES-GCM', false, [uso]);
}

// O mesmo conteúdo gera sempre o mesmo arquivo (não cria gravação à toa)
export async function trancar(codigo, obj) {
  const txt = JSON.stringify(obj);
  const iv = (await sha256('iv:' + normalizarCodigo(codigo) + ':' + txt)).subarray(0, 12);
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(codigo, 'encrypt'), enc.encode(txt));
  return JSON.stringify({ v: 1, iv: paraB64(iv), d: paraB64(dados) }) + '\n';
}

export async function destrancar(codigo, texto) {
  const { iv, d } = JSON.parse(texto);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await chaveAes(codigo, 'decrypt'), deB64(d));
  return JSON.parse(dec.decode(claro));
}

// Endereços públicos
export const REPO_STATUS = { dono: 'erodriguesphb', nome: 'sistema-os-status', ramo: 'main' };
export const URL_PAGINA_STATUS = 'https://erodriguesphb.github.io/sistema-os-deltatech/status.html';
