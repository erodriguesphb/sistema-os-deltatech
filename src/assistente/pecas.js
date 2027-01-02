// Procura de peças e produtos pelo nome FALADO. Só contas, sem banco.
// procurar = todas as palavras estão no cadastro (resposta certa).
// parecidos = bate pelo som ou por uma letra trocada ("quingston" = Kingston): mostrar sempre dizendo que não é igual.
import { normalizar } from '../utils/texto.js';

const LIGA = /^(de|do|da|dos|das|o|a|os|as|um|uma|e|com|para|pra|algum|alguma|peca|pecas|produto|produtos)$/;
const NUMEROS = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, quinze: 15, dezesseis: 16, vinte: 20, trinta: 30 };
// Como se fala -> como costuma estar escrito
const FALAS = [[/\bgigas?(bytes?)?\b/g, 'gb'], [/\bteras?(bytes?)?\b/g, 'tb'], [/\b(vaifai|uaifai|wai ?fai|wi fi)\b/g, 'wifi'], [/\b(esse esse de|s s d|ssdi)\b/g, 'ssd'],
  [/\b(aga de|h d)\b/g, 'hd'], [/\b(h d m i|hdmi|agadmi|hdmai)\b/g, 'hdmi'], [/\bu s b\b/g, 'usb'], [/\bv g a\b/g, 'vga'], [/\b(d d r|dedeerre)\b/g, 'ddr'], [/\b(tipo ce|type c|tipo se)\b/g, 'tipo c'],
  [/\b(culer|culer|kuler)\b/g, 'cooler'], [/\b(mause|mauze)\b/g, 'mouse'], [/\b(pendraive|pen draive)\b/g, 'pen drive'], [/\b(redisete|red set|head set|redset)\b/g, 'headset'], [/\b(tachi|tati|toutch)\b/g, 'touch']];
export const ajeitar = termo => FALAS.reduce((s, [re, por]) => s.replace(re, por), normalizar(termo)).replace(/[^a-z0-9]+/g, ' ').trim();
const palavras = termo => ajeitar(termo).split(' ').filter(p => p && !LIGA.test(p)).map(p => String(NUMEROS[p] ?? p));
const textoDe = p => normalizar([p.nome, p.categoria, p.marca, p.modelo, p.codigo, p.codigo_interno].filter(Boolean).join(' ')).replace(/[^a-z0-9]+/g, ' ');

export function procurar(lista, termo) {
  const ps = palavras(termo);
  if (!ps.length) return [];
  return lista.filter(p => {
    const t = textoDe(p), junto = t.replace(/\s/g, '');
    return p.ativo !== 0 && (ps.every(w => { const r = w.length > 3 ? w.replace(/s$/, '') : w; return t.includes(r) || junto.includes(r); }) || (ps.join('').length > 3 && junto.includes(ps.join(''))));
  });
}

// Nomes que a loja e o cliente trocam um pelo outro. Entram só como parecidos.
const IGUAIS = [['fone', 'headset', 'headphone', 'earphone', 'airdots', 'airpods', 'auricular', 'earbuds'], ['carregador', 'fonte', 'charger'], ['tela', 'display', 'frontal', 'lcd', 'visor'], ['cooler', 'ventoinha', 'fan', 'ventilador'],
  ['memoria', 'ram', 'ddr3', 'ddr4', 'ddr5'], ['hd', 'hdd'], ['pendrive', 'pen'], ['capa', 'capinha', 'case'], ['controle', 'joystick', 'gamepad'], ['caixinha', 'caixa', 'speaker'], ['conector', 'jack'], ['teclado', 'keyboard'], ['microfone', 'mic']];
const grupo = w => IGUAIS.findIndex(g => g.includes(w) || g.includes(w.replace(/s$/, '')));

// Nome de peça ou acessório conhecido: se não há no cadastro, ele diz "não achei" em vez de "não entendi"
export const ehNomeDePeca = t => /^(fones?|headsets?|carregador(es)?|fontes?|cabos?|telas?|displays?|baterias?|teclados?|mouses?|memorias?|ssds?|hds?|coolers?|conector(es)?|pen ?drives?|peliculas?|capinhas?|capas?|controles?|caixas? de som|caixinhas?|chips?|placas?|adaptador(es)?|suportes?|pastas? termicas?|cartao de memoria|cartoes de memoria|roteador(es)?|antenas?|dobradicas?|webcams?|microfones?|pilhas?|toners?|cartuchos?)\b/.test(ajeitar(t)) && t.split(' ').length < 6;

// Como a palavra soa: k/c/qu, y/i, w/v, ph/f, z/s, letras dobradas, h mudo
const som = w => w.replace(/ph/g, 'f').replace(/qu(?=[ei])/g, 'k').replace(/ck|[cq]/g, 'k').replace(/sh|ch/g, 'x').replace(/k(?=[ei])/g, 'k').replace(/y|ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'u').replace(/z/g, 's').replace(/h/g, '').replace(/(.)\1+/g, '$1').replace(/[aeiou]?s?$/, '');
function distancia(a, b) {
  let ant = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const l = [i];
    for (let j = 1; j <= b.length; j++) l[j] = Math.min(ant[j] + 1, l[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = l;
  }
  return ant[b.length];
}
function soaComo(w, t) {
  if (w === t || (grupo(w) >= 0 && grupo(w) === grupo(t))) return true;
  if (/\d/.test(w) || /\d/.test(t) || w.length < 4 || t.length < 4) return false;   // 240 não é 480; palavra curta engana
  const a = som(w), b = som(t);
  if (a.length < 3 || b.length < 3) return false;
  return a === b || distancia(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0);
}
// Os que batem em todas as palavras pelo som; se nenhum, os que têm a maior parte delas. { todas, lista }
export function parecidos(lista, termo) {
  const ps = palavras(termo);
  if (!ps.length) return { todas: false, lista: [] };
  const notas = lista.filter(p => p.ativo !== 0).map(p => {
    const t = textoDe(p), ts = t.split(' ');
    return { p, n: ps.filter(w => (w.length > 2 || /\d/.test(w) ? ts.some(x => x.startsWith(w)) : ts.includes(w)) || ts.some(x => soaComo(w, x))).length };
  });
  const maior = Math.max(0, ...notas.map(x => x.n)), todas = maior === ps.length;
  // Palavra que está em muita peça ("notebook") não serve sozinha: pede pelo menos metade do que foi falado
  return { todas, lista: maior && maior * 2 >= ps.length ? notas.filter(x => x.n === maior).map(x => x.p) : [] };
}
