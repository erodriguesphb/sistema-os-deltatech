// Assistente de voz: prepara o que foi falado e acha a ficha certa. Sem IA: só compara com o que as fichas ensinam.
import { normalizar } from '../utils/texto.js';
import { periodoDe, limitesPeriodo } from '../servidor/previsao.js';
import { NOMES_MES, chaveMesLoja, somarMesLoja, infoMesLoja } from '../utils/mesLoja.js';

// Minúsculo, sem acento nem pontuação. "Ordem de serviço", "O.S." e "O S" viram "os".
export function preparar(texto) {
  return normalizar(texto).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\b(orde(?:m|ns)( de servicos?)?|o s|o esse|oesse|ios)\b/g, 'os').replace(/\baos (?=\d)/g, 'os ')   // "iOS 001", "aos 001": é assim que o navegador ouve "a OS 001"
    .replace(/^(?:(?:oi|ola|ei|jarvis|assistente|por favor|bom dia|boa tarde|boa noite|vamos|eu quero|quero|eu queria|queria|gostaria de)\s+)+(?=.)/, '').replace(/ por favor$/, '').trim();
}

const ACAO = '(?:abr\\w*|mostr\\w*|me mostr\\w*|ver|quero ver|vai|va|ir|entr\\w*|acess\\w*|me lev\\w*)';
export const querAbrir = t => new RegExp(`^(?:pode )?${ACAO}\\b`).test(t);
// "abre a tela de relatórios" → true para o nome "relatorios"
export const pedeTela = (t, nomes) => new RegExp(`^(?:(?:pode )?${ACAO} )?(?:(?:para|pra|em) )?(?:a |o |as |os )?(?:(?:tela|aba|pagina|menu) )?(?:de |do |da |dos |das )?(?:${nomes})$`).test(t);

// ---------- Números ----------
const UNIDADES = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quinhentos: 500 };
function numeroFalado(t) {
  const p = t.split(' ').filter(x => x && x !== 'e' && x !== 'zero');
  return p.length && p.every(x => UNIDADES[x]) ? p.reduce((s, x) => s + UNIDADES[x], 0) : null;
}
// "os 67", "os numero sessenta e sete", "os 2026 0067" → { n: 67, ano }
export function numeroDaOS(t) {
  let m = t.match(/\bos(?: de)?(?: numero)? (20\d\d) ?(\d{1,4})\b/);
  if (m) return { n: Number(m[2]), ano: Number(m[1]) };
  m = t.match(/\bos(?: de)?(?: numero)? (\d{1,4})\b(?! dias| ultim)/) || t.match(/^(?:abr\w*|mostr\w*) a (\d{1,4})$/);
  if (m) return { n: Number(m[1]), ano: null };
  m = t.match(/\bos(?: de)?(?: numero)? ([a-z ]+)$/);
  const n = m && numeroFalado(m[1]);
  return n ? { n, ano: null } : null;
}

// A OS que está aberta na tela ("quero o cupom" sem dizer o número)
export const osNaTela = () => Number(globalThis.location?.hash?.match(/^#\/ordens\/(\d+)/)?.[1]) || null;

// ---------- Período (sempre pelo mês da loja, 22 a 21) ----------
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function periodoFalado(t, hoje = new Date()) {
  const dias = (i, f, nome, tipo) => ({ tipo, nome, inicio: iso(i), fim: iso(f) });
  const menos = n => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - n);
  const mes = chave => {
    const [a, m] = chave.split('-').map(Number), [i, f] = limitesPeriodo(a, m, 'ciclo'), info = infoMesLoja(chave);
    return { ...dias(i, f, `${info.nome} (${info.inicio} a ${info.fim})`, 'mes'), chave };
  };
  const atual = chaveMesLoja(hoje);
  if (/\bhoje\b/.test(t)) return dias(hoje, hoje, 'hoje', 'hoje');
  if (/\bontem\b/.test(t)) return dias(menos(1), menos(1), 'ontem', 'ontem');
  if (/\bsemana\b/.test(t)) { if (/passad/.test(t)) return { tipo: 'outro' }; return dias(menos((hoje.getDay() + 6) % 7), hoje, 'esta semana', 'semana'); }
  if (/\bmes (passado|anterior)\b|\bultimo mes\b/.test(t)) return mes(somarMesLoja(atual, -1));
  const nomeado = NOMES_MES.findIndex(n => new RegExp(`\\b${normalizar(n)}\\b`).test(t)) + 1;
  if (nomeado) {
    const { ano, mes: m } = periodoDe(hoje, 'ciclo');
    const dito = Number(t.match(/\b(20\d\d)\b/)?.[1]) || (nomeado > m ? ano - 1 : ano);
    return mes(`${dito}-${String(nomeado).padStart(2, '0')}`);
  }
  if (/\bano\b|\b20\d\d\b|\bdias\b|\bdia \w+|\btrimestre\b/.test(t)) {
    if (/\b(este|esse|neste|nesse|no) ano\b/.test(t)) return dias(limitesPeriodo(periodoDe(hoje, 'ciclo').ano, 1, 'ciclo')[0], hoje, 'este ano da loja', 'ano');
    return { tipo: 'outro' };   // período que o assistente não sabe: nunca responde com outro no lugar
  }
  if (/\bmes\b/.test(t)) return mes(atual);
  return null;
}

// ---------- Nome depois de "do/da" ----------
const NAO_E_NOME = /^(?:(?:a|o|as|os|este|esse|esta|essa|nosso|nossa) )?(hoje|ontem|mes|semana|ano|dia|loja|sistema|momento|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|cliente|clientes|garantia|retorno|servicos?|entrada|todos|todas)\b/;
export function nomeApos(t, antes) {
  const m = t.match(new RegExp(`\\b(?:${antes}) (?:do |da |de |o |a )?(?:cliente )?(.+)$`));
  if (!m) return null;
  const nome = m[1].replace(/\b(esta|ta|ja|ficou|tem|aqui|foi|na loja)\b.*$/, '').trim();
  return nome.length >= 2 && !NAO_E_NOME.test(nome) && !/^\d/.test(nome) ? nome : null;
}

// ---------- Escolha da ficha ----------
// textos = o que o navegador acha que ouviu, do mais provável ao menos
export function acharFicha(textos, fichas) {
  for (const bruto of textos) {
    const t = preparar(bruto);
    if (!t) continue;
    for (const ficha of fichas) {
      const args = ficha.quando(t);
      if (args) return { ficha, args: args === true ? {} : args, texto: bruto };
    }
  }
  return null;
}
// Não entendeu: os exemplos com mais palavras em comum, só do que a pessoa pode usar
const VAZIAS = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'no', 'na', 'e', 'que', 'um', 'uma', 'este', 'esta', 'tem', 'qual', 'quais', 'para', 'me']);
export function parecidas(texto, fichas) {
  const fala = new Set(preparar(texto).split(' ').filter(p => !VAZIAS.has(p)));
  return fichas.flatMap(f => f.exemplos).map(e => ({ e, n: preparar(e).split(' ').filter(p => fala.has(p)).length }))
    .sort((a, b) => b.n - a.n).slice(0, 4).map(x => x.e);
}
