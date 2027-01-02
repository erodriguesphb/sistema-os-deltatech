// Conversa em sequência: "releia", "e a garantia?", "qual o defeito dela?", "e no mês passado?".
// A memória guarda só o último assunto, na tela deste computador; some ao recarregar, ao trocar de usuário ou depois de MINUTOS parada.
import { normalizar } from '../utils/texto.js';
import { periodoFalado, numeroDaOS, osNaTela } from './entender.js';

export const MINUTOS = 5;
const clienteNaTela = () => Number(globalThis.location?.hash?.match(/^#\/clientes\/(\d+)/)?.[1]) || null;
const osDe = x => Number(x?.para?.match(/^\/ordens\/(\d+)/)?.[1]) || null;
const clienteDe = x => Number(x?.para?.match(/^\/clientes\/(\d+)/)?.[1]) || null;

// O que dá para perguntar sobre uma OS. A ordem é a da resposta.
export const TOPICOS = [
  ['status', /\b(status|situacao|como (ela |ele )?(esta|ta)( ela| ele)?|(ja )?(esta|ta) pront[oa]|(em )?que pe)\b/],
  ['telefone', /\b(telefone|whatsapp|zap|contato)\b/],
  ['cliente', /\b(nome do cliente|nome (dele|dela)|cliente|don[oa]|de quem (e|eh))\b/],
  ['aparelho', /\b(aparelho|equipamento|marca|modelo|maquina)\b/],
  ['serie', /\b(numero de serie|serie|imei|serial)\b/],
  ['acessorios', /\b(acessorios?|veio com o que|(o )?que veio junto|deixou junto)\b/],
  ['defeito', /\b(defeitos?|problemas?|reclamacao|relat(o|ou|ado)|reclam(a|ou)|o que (ele|ela) tem|queixa)\b/],
  ['diagnostico', /\b(diagnosticos?|laudo|analise tecnica|causa)\b/],
  ['solucao', /\b(solucao|solucoes|o que (foi|fo) feito|o que (fizemos|fizeram|fez)|conserto|reparo)\b/],
  ['itens', /\b(servicos?|pecas?|itens|item|produtos?|materia(l|is))\b/],
  ['valor', /\b(valor(es)?|precos?|total|quanto (ficou|deu|custou|custa|e|eh|foi|vai (ficar|custar)|(ele|ela) (paga|pagou|vai pagar)))\b/],
  ['pagamento', /\b(forma de pagamento|pagamento|como (ele |ela )?pagou|(ja )?(foi pag[oa]|pagou|esta pag[oa]))\b/],
  ['entrada', /\b(data de entrada|entrada|entrou|chegou|deixou|quanto tempo|quantos dias)\b/],
  ['previsao', /\b(previsao|prazo|(quando|que dia) (fica|vai ficar|vai estar|entrega)( pront[oa])?|entrega)\b/],
  ['saida', /\b(data de saida|saida|saiu|retirou|levou|foi entregue|entregou)\b/],
  ['garantia', /\bgarantia\b/],
  ['tecnico', /\b(tecnico|responsavel|quem (esta )?(fazendo|fez|consertou|mexendo|cuidando|arrumou))\b/],
  ['observacoes', /\b(observac(ao|oes)|obs|anotac(ao|oes))\b/],
  ['senha', /\bsenha\b/],
];
const RESUMO = /\b(le|leia|ler|conteudo|detalhes?|informac(ao|oes)|resumo|resum(e|a|ir)|dados|tudo|o que (e que )?(tem|esta|diz|consta|ta)( escrito)?( (dentro|nela|nele|ai|aqui|na|nessa|nesta|da))*|fala(r)? (sobre|dela|dele|da|dessa)|sobre)\b/;
const POSICAO = [['primeir[oa]|um|1'], ['segund[oa]|dois|2'], ['terceir[oa]|tres|3'], ['quart[oa]|quatro|4'], ['quint[oa]|cinco|5'], ['sext[oa]|seis|6']]
  .map(([p]) => new RegExp(`\\b(?:(?:numero|opcao) (?:${p})|${p.split('|')[0]})\\b`));
// Só sobra isto numa pergunta de continuação. Sobrou outra palavra ("do João", "do carregador", "hoje") = pedido novo, e segue o caminho normal.
const LIGACAO = /\b(me|ha|sao|foram|estao|e|eh|a|o|as|os|um|uma|de|do|da|dos|das|no|na|nos|nas|em|para|pra|por|com|que|qual|quais|quem|quando|como|onde|ele|ela|eles|elas|dele|dela|deles|delas|nele|nela|disso|disto|isso|isto|esse|essa|este|esta|desse|dessa|deste|desta|nesse|nessa|neste|nesta|aquele|aquela|daquele|daquela|mesm[oa]|ai|aqui|foi|era|ser|seu|sua|ja|tambem|data|dia|cadastrad[oa]|descrit[oa]|escrit[oa]|usad[oa]s?|colocad[oa]s?|feit[oa]s?|pront[oa]|tem|teve|ta|le|leia|ler|lendo|leu|mostra|mostrar|mostre|ver|explica|cliente|aparelho|equipamento|numero|dentro|dizendo|diz|dito|dizer|fala|falar|resumo|tudo|sobre|conteudo|informac(?:ao|oes)|20\d\d|\d{1,4})\b/g;

function topicosDe(t) {
  // "serviço do aparelho", "telefone do cliente": a palavra de apoio não é a pergunta
  let ids = TOPICOS.filter(([, re]) => re.test(t)).map(([id]) => id);
  if (ids.length > 1) ids = ids.filter(id => !(['cliente', 'aparelho'].includes(id) && new RegExp(`\\b(do|da|desse|deste|no|neste|nesse|esse|este|que o) (${id}|equipamento|maquina)\\b`).test(t)));
  if (ids.includes('pagamento') && ids.includes('entrada') && !/\bentrada\b/.test(t)) ids = ids.filter(i => i !== 'entrada');
  return ids;
}
const sobra = t => TOPICOS.reduce((s, [, re]) => s.replace(new RegExp(re, 'g'), ' '), t).replace(new RegExp(RESUMO, 'g'), ' ').replace(LIGACAO, ' ').replace(/\s+/g, ' ').trim();

// { topicos } se a frase só pergunta sobre uma OS (topicos vazio = tudo); senão null
export function perguntaDeOS(t) {
  let resto = t;
  for (const p of POSICAO) resto = resto.replace(p, ' ');
  if (/^(abr|imprim|cadastr|cri|nov[oa]|mud|alter|troc|apag|exclu|cancel|marc|avis|vend|receb|entregar|finaliz|coloc|adicion|mand|envi|ir|vai)\w*\b/.test(t)) return null;
  if (/\b(quant[oa]s (?!dias)|mais|outr[oa]s?|ultim[oa]s?|clientes|aparelhos|tecnicos|usuarios)\b/.test(t)) return null;
  const topicos = topicosDe(resto);
  if (!topicos.length && !RESUMO.test(resto)) return null;
  return sobra(resto) ? null : { topicos };
}

// Depois de cada resposta: sobre o que estamos falando
export function lembrar(memoria, resposta, ficha) {
  if (ficha) memoria.ficha = ficha;
  memoria.resposta = resposta; memoria.hora = Date.now(); memoria.hash = globalThis.location?.hash;
  const itens = resposta.itens || [], os = osDe(resposta) || (itens.length === 1 ? osDe(itens[0]) : null), cliente = clienteDe(resposta);
  if (itens.some(osDe) && !resposta.abrir && !resposta.escolher) memoria.lista = itens.length > 1 ? resposta : null;
  if (resposta.assunto) memoria.assunto = resposta.assunto;
  else if (os) memoria.assunto = { os };
  else if (cliente) memoria.assunto = { cliente };
  else if (itens.some(osDe)) memoria.assunto = null;   // uma lista nova: ainda não se sabe de qual
}
// A tela mudou por clique depois da última resposta: vale o que está na tela
function assuntoAtual(m) {
  const tela = osNaTela() ? { os: osNaTela() } : clienteNaTela() ? { cliente: clienteNaTela() } : null;
  return tela && (globalThis.location.hash !== m.hash || !m.assunto) ? tela : m.assunto;
}

const DE_NOVO = '(?:rele(?:ia|r|u)?|re leia|le(?:ia)? (?:de novo|novamente|outra vez|mais uma vez)|ler (?:de novo|novamente|outra vez)|repet(?:e|ir|a|iu)|repit[ao]|de novo|novamente|outra vez|mais uma vez|fala(?:r)? (?:de novo|novamente))';
const ALVO = '(?: (?:isso|isto|ai|tudo|a resposta|a informacao|o que voce (?:disse|falou)|essa? (?:parte|resposta|informacao)|o numero|os numeros|a pergunta|de novo|novamente|outra vez|mais uma vez))*';
const RELER = new RegExp(`^(?:${DE_NOVO}${ALVO}|(?:o que|que) (?:voce )?(?:disse|falou)|como (?:e|eh|assim)|nao (?:entendi|ouvi|escutei)(?: (?:direito|nada))?)$`);
const LER = /^(le|leia|ler|leitura|faz a leitura|faca a leitura)( (isso|isto|ai|aqui|tudo|pra mim|para mim|em voz alta|a resposta|o resultado|a lista|a tela|essa tela|esta tela|o que (esta|ta|tem|apareceu|diz)( escrito)?( (ai|aqui|na tela|nela))?|as informacoes|a informacao|os dados))*$|^(o que (esta|ta|tem|diz|apareceu)( escrito)?|qual o conteudo)( (ai|aqui|na|da|nessa|nesta|dessa|desta|tela|lista|resposta))+$/;
const DEVAGAR = /^((rele|le|fala|repete|repita|releia|leia|diz)\w* )?(mais )?(devagar|lento|pausado)( .*)?$/;
const ABRIR = /^(?:pode )?(?:abr(?:e|a|ir)|mostra(?:r)?|ver)(?: (?:ela|ele|essa|esse|esta|este|a|o|na tela|pra mim|os|cadastro|cliente|ficha|dela|dele|do cliente|essa os|esta os|a os|a tela))*$/;

// O que fazer com uma frase que continua a conversa. null = é um pedido novo.
export function seguir(frase, memoria) {
  const t = frase.replace(/ (por favor|por gentileza|pra mim|para mim|ai)$/, '') || frase;
  const m = memoria, viva = m.hora && Date.now() - m.hora < MINUTOS * 60000, r = viva ? m.resposta : null, lista = viva ? m.lista : null;
  const assunto = viva ? assuntoAtual(m) : osNaTela() ? { os: osNaTela() } : clienteNaTela() ? { cliente: clienteNaTela() } : null;
  const tudoDaOS = assunto?.os && (!r || r.abrir || osDe(r) !== assunto.os) ? { ficha: 'os-detalhe', args: { id: assunto.os, topicos: [] }, ler: true } : null;
  if (DEVAGAR.test(t) && r) return { ler: 'tudo', devagar: true };
  if (RELER.test(t)) return r && !(r.abrir && tudoDaOS) ? { ler: 'igual' } : tudoDaOS || (r ? { ler: 'igual' } : { nada: true });
  if (LER.test(t)) return /\btela\b/.test(t) && assunto?.os ? { ficha: 'os-detalhe', args: { id: assunto.os, topicos: [] }, ler: true } : (r?.abrir || !r) ? tudoDaOS || (r ? { semLeitura: true } : { nada: true }) : { ler: 'tudo' };
  // "repete o CNPJ", "fala de novo o telefone": tira o "de novo" e pergunta outra vez
  const outraVez = t.match(new RegExp(`^${DE_NOVO} (?:para mim |pra mim )?(.+)$`));
  if (outraVez) return { pedir: outraVez[1] };
  if (r?.itens?.length > 6 && /^((mostra|ver|le|leia|fala|quais) )?((os|as|o) )?(mais|outr[oa]s|proxim[oa]s|rest(o|ante)|continua|continue|o que falta)$/.test(t)) return { mais: true };
  if (lista && /^(volt(a|ar|e)( (para|pra) (a )?(lista|anterior))?|(mostra )?a lista)( de novo)?$/.test(t)) return { voltar: true };

  // De qual OS? Dita no número, escolhida numa posição da lista, ou a última de que falamos
  if (m.espera && viva && r?.pergunta) {
    const num = numeroDaOS(/^\d|^[a-z]/.test(t) && !/\bos\b/.test(t) ? `os ${t.replace(/^(a|da|e a|numero|a numero) /, '')}` : t);
    if (num && !sobra(t.replace(/\d+|\bnumero\b/g, ' ')).replace(/\b[a-z]+\b/g, x => (numeroDaOS(`os ${x}`) ? '' : x)).trim()) return { ficha: 'os-detalhe', args: { ...num, topicos: m.espera } };
  }
  // "e da segunda?", "e da OS 5?": a mesma pergunta sobre outra OS; "me fala da primeira" = tudo
  const mesmos = r && m.ficha?.id === 'os-detalhe' ? m.ficha.args.topicos || [] : [], outraOS = mesmos.length && /^e (a|da|na|o|do) os [\w ]+$/.test(t) && numeroDaOS(t);
  if (outraOS) return { ficha: 'os-detalhe', args: { ...outraOS, topicos: mesmos } };
  const posicao = /^(e (a|o|da|do|na)|da|do|sobre a|sobre o) \w+$/.test(t) ? POSICAO.findIndex(re => re.test(t)) : -1, escolhida = posicao >= 0 && osDe(lista?.itens?.[posicao]);
  if (escolhida) return { ficha: 'os-detalhe', args: { id: escolhida, topicos: mesmos } };
  if (assunto?.os && /^(e )?(sobre )?(dela|dele|ela|ele|essa os|dessa os|desta os|esta os)$/.test(t)) return { ficha: 'os-detalhe', args: { id: assunto.os, topicos: [] } };
  if (numeroDaOS(t)) return null;   // com número, quem responde é a ficha normal
  if (/^(pecas?|servicos?|produtos?|itens)$/.test(t) && !/^#\/ordens\/\d/.test(globalThis.location?.hash || '') && !assunto?.os) return null;
  const p = /\b(as|outras|quais|todas) os (d?esse cliente|deste cliente|do cliente|dele|dela)$/.test(t) ? null : perguntaDeOS(t), linhas = lista?.itens || [], i = POSICAO.findIndex(re => re.test(t));
  if (p) {
    const args = { topicos: p.topicos };
    if (i >= 0) return osDe(linhas[i]) ? { ficha: 'os-detalhe', args: { ...args, id: osDe(linhas[i]) } } : null;
    if (assunto?.os) return { ficha: 'os-detalhe', args: { ...args, id: assunto.os } };
    const doCadastro = p.topicos.filter(x => ['telefone', 'cliente'].includes(x));
    if (assunto?.cliente && doCadastro.length === p.topicos.length) return { ficha: 'cliente-detalhe', args: { id: assunto.cliente } };
    if (linhas.length) return { escolher: linhas.filter(osDe).map(x => ({ ...x, para: undefined, pedir: { ficha: 'os-detalhe', args: { ...args, id: osDe(x) } } })) };
    if (/^(itens|valor|status|cliente|aparelho|entrada)$/.test(p.topicos.join()) || (!p.topicos.length && !/\bos\b/.test(t))) return null;   // solto demais para adivinhar que é de uma OS
    return { qualOS: p.topicos };
  }
  // Do cliente: endereço, e-mail e as outras OS
  if (assunto && /\b(dele|dela|desse cliente|deste cliente|do cliente|ele|ela|esse cliente|este cliente)\b/.test(t)) {
    const resto = t.replace(/\b(qual|quais|o|a|as|os|e|eh|dele|dela|d?esse|d?este|do|cliente|ele|ela|tem|outr[oa]s?|ja|que|de|aparelhos?|equipamentos?|trouxe|todas|historico|quantas|quantos|endereco|e ?mail|cadastro|telefone|abr\w+|mostra|ver|ficha)\b/g, ' ').trim();
    if (!resto && /\bendereco\b|\be ?mail\b|\btelefone\b/.test(t)) return { ficha: 'cliente-detalhe', args: { ...(assunto.cliente ? { id: assunto.cliente } : { os: assunto.os }) } };
    if (!resto && /\b(cadastro|ficha|abr\w+ (o )?cliente)\b/.test(t)) return { ficha: 'cliente-detalhe', args: { ...(assunto.cliente ? { id: assunto.cliente } : { os: assunto.os }), abrir: true } };
    if (!resto && /\b(outr[oa]s?|trouxe|historico|todas|quant[oa]s|os|aparelhos|equipamentos)\b/.test(t) && !/^(abr|mostra|ver)\w* (ela|ele)$/.test(t)) return { ficha: 'cliente-detalhe', args: { ...(assunto.cliente ? { id: assunto.cliente } : { os: assunto.os }), ordens: true } };
  }
  if (assunto && ABRIR.test(t) && (r || assunto.os)) return /\b(cadastro|cliente|ficha)\b/.test(t) ? { ficha: 'cliente-detalhe', args: { ...(assunto.cliente ? { id: assunto.cliente } : { os: assunto.os }), abrir: true } }
    : /\b(ela|ele|essa|esse|esta|este|a os)\b/.test(t) ? { abrir: assunto.os ? `/ordens/${assunto.os}` : `/clientes/${assunto.cliente}` } : null;
  // "e no mês passado?", "e ontem?": a mesma pergunta em outro período
  if (r && m.ficha && 'p' in m.ficha.args) {
    const p2 = periodoFalado(t);
    if (p2 && !t.replace(/\b(e|eh|no|na|o|a|em|de|do|da|neste|nesse|deste|desse|nesta|nessa|este|esse|esta|essa|foi|quanto|como|hoje|ontem|anteontem|semana|mes|ano|passad[oa]|anterior|retrasad[oa]|atual|que passou|ultim[oa]|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d\d)\b/g, ' ').trim()) return { ficha: m.ficha.id, args: { ...m.ficha.args, p: p2 } };
  }
  return null;
}

// Depois que nenhuma ficha reconheceu: "e o do João?", "e a memória?" repetem a última pergunta com outro nome
export function trocarAlvo(t, m) {
  if (!m.hora || Date.now() - m.hora >= MINUTOS * 60000 || !m.ficha) return null;
  const novo = t.match(/^e (?:(?:o|a|os|as|do|da|de|um|uma|cliente|d[oa] cliente) )*([a-z0-9][a-z0-9 ]+)$/)?.[1], a = m.ficha.args;
  if (!novo || /\b(nao|quanto|quem|qual|quando|como|porque)\b/.test(novo) || novo.split(' ').length > 4) return null;
  if (typeof a.termo === 'string') return { ficha: m.ficha.id, args: { ...a, termo: novo } };
  return typeof a.nome === 'string' && ['os-cliente', 'telefone', 'cliente'].includes(m.ficha.id) ? { ficha: m.ficha.id, args: { nome: novo } } : null;
}

// ---------- Ler em voz alta ----------
// Dinheiro, telefone, e-mail e endereço não são falados (pode ter cliente perto): só diz que estão na tela
const SECRETO = /R\$|\(?\d{2}\)?\s?9?\s?\d{4}[- ]?\d{4}\b|\S+@\S+/;
const cnpj = v => String(v).replace(/\D/g, '').split('').join(' ');
const limpo = s => String(s || '').split(' · ').filter(x => x && !SECRETO.test(x)).join(', ');
export function leitura(r, modo = 'tudo') {
  const curta = r.fala || r.texto || '', temMais = r.valores?.length || r.itens?.length;
  if (modo === 'igual' && curta && !(temMais && /\bna tela\b/.test(curta))) return curta;
  const partes = [/\bna tela\b/.test(r.fala || '') || !r.fala ? r.texto : r.fala].map(x => (SECRETO.test(x || '') && r.fala ? r.fala : x));
  let escondeu = false;
  const jaDito = normalizar(partes[0] || '');
  for (const v of r.valores || []) {
    if (/\bCNPJ\b/.test(v.rotulo)) { if (!jaDito.includes(cnpj(v.valor))) partes.push(`${v.rotulo}: ${cnpj(v.valor)}.`); }
    else if (v.oculto || SECRETO.test(String(v.valor))) escondeu = true;
    else if (!/\bna tela\b/.test(r.fala || '') && jaDito.includes(normalizar(`${v.rotulo}: ${v.valor}`))) continue;   // a resposta falada já disse
    else partes.push(`${v.rotulo}: ${v.valor}.`);
  }
  const itens = (r.itens || []).slice(0, 6);
  if (itens.length && !(itens.length === 1 && r.fala)) itens.forEach((o, i) => partes.push(`${itens.length > 1 ? `${i + 1}: ` : ''}${[limpo(o.titulo.replace(/^OS-\d{4}-0*/, 'OS ')), limpo(o.detalhe)].filter(Boolean).join(', ')}.`));
  if (r.itens?.length > 6) partes.push(`E mais ${r.itens.length - 6}.`);
  if (escondeu) partes.push('Os outros dados estão na tela.');
  return partes.filter(Boolean).join(' ').replace(/\.\./g, '.');
}
