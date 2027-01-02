// Conversa em sequência: "releia", "e a garantia?", "qual o defeito dela?", "e no mês passado?".
// A memória guarda só o último assunto, na tela deste computador; some ao recarregar, ao trocar de usuário ou depois de MINUTOS parada.
import { normalizar } from '../utils/texto.js';
import { preparar, periodoFalado, numeroDaOS, osNaTela } from './entender.js';

export const MINUTOS = 5;
const clienteNaTela = () => Number(globalThis.location?.hash?.match(/^#\/clientes\/(\d+)/)?.[1]) || null;
const osDe = x => Number(x?.para?.match(/^\/ordens\/(\d+)/)?.[1]) || null;
const clienteDe = x => Number(x?.para?.match(/^\/clientes\/(\d+)/)?.[1]) || null;

// O que dá para perguntar sobre uma OS. A ordem é a da resposta.
export const TOPICOS = [
  ['status', /\b(status|situacao|como (ela |ele )?(esta|ta)( ela| ele)?|(ja )?(esta|ta) pront[oa]|(em )?que pe)\b/],
  ['telefone', /\b(telefone|whatsapp|zap|contato)\b/],
  ['cliente', /\b(nome do cliente|nome (dele|dela)|cliente|don[oa]|de quem (e|eh)|quem (e|eh) (ele|ela|essa pessoa))\b/],
  ['aparelho', /\b(aparelho|equipamento|marca|modelo|maquina)\b/],
  ['serie', /\b(numero de serie|serie|imei|serial)\b/],
  ['acessorios', /\b(acessorios?|veio com o que|(o )?que veio junto|deixou junto)\b/],
  ['defeito', /\b(defeitos?|problemas?|reclamacao|relat(o|ou|ado)|reclam(a|ou)|o que (ele|ela) tem|queixa)\b/],
  ['diagnostico', /\b(diagnosticos?|laudo|analise tecnica|causa)\b/],
  ['solucao', /\b(solucao|solucoes|o que (foi|fo) feito|o que (fizemos|fizeram|fez)|conserto|reparo)\b/],
  ['itens', /\b(servicos?|pecas?|itens|item|produtos?|materia(l|is))\b/],
  ['valor', /\b(valor(es)?|precos?|total|quanto (ficou|deu|custou|custa|e|eh|foi|vai (ficar|custar)|(ele|ela) (paga|pagou|vai pagar)))\b/],
  ['pagamento', /\b(forma de pagamento|(data d[eo] |promessa de )?pagamento|promessa|(prometeu|combinou)( de)?( pagar)?( quando)?|(ficou|marcou) de pagar|(quando|que dia) (ele |ela )?(vai pagar|paga|prometeu( pagar)?)|como (ele |ela )?pagou|(ja )?(foi pag[oa]|pagou|esta pag[oa]))\b/],
  ['entrada', /\b(data de entrada|entrada|entrou|chegou|deixou)\b/],
  ['tempo', /\b(((ha|a|faz|por) )?(quanto|muito) tempo|(ha |faz )?quant[oa]s (dias|horas|semanas)|desde quando|linha do tempo|tempo (de|da|do|na|no|em|total|que)|demor\w*|(cada|as|por) (etapas?|status)|historico)\b/],
  ['previsao', /\b(previsao|prazo|(quando|que dia) (fica|vai ficar|vai estar|entrega)( pront[oa])?|entrega)\b/],
  ['saida', /\b(data de saida|saida|saiu|retirou|levou|foi entregue|entregou)\b/],
  ['garantia', /\bgarantia\b/],
  ['aviso', /\b(avisad[oa]s?|avis(aram|ou|amos|ei)|avisos?|comunicad[oa]|informad[oa]|notificad[oa]|(ja )?sab(e|ia)|(falta|preciso|precisa|tem que|temos que|tenho que) (avisar|falar)|(falaram|falamos|falou|falei) com (ele|ela|o cliente|a cliente)|ligaram|ligamos|ligou|(mandaram|mandou|mandamos|mandei|enviaram|enviou|enviamos|enviei|enviad[oa]|mandad[oa])( (a |o )?(mensagem|orcamento|whatsapp|recado))?)\b/],
  ['aprovacao', /\b(aprovad[oa]|aprov(ou|aram)|aprovacao|autoriz(ou|ado|ada|acao|aram)|aceit(ou|o|a|aram)|concord(ou|a)|deu (o )?(ok|aval)|respond(eu|ido)|resposta)\b/],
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
  // "A solução do técnico", "o problema que o cliente relatou", "o valor do conserto": quem fez ou o que é não é a pergunta
  if (ids.length > 1 && /\b(d[oa]|pel[oa]|que [oa]|[oa]) tecnic[oa]\b/.test(t)) ids = ids.filter(id => id !== 'tecnico');
  if (ids.includes('valor')) ids = ids.filter(id => !['solucao', 'itens'].includes(id) || /\b(e|com) (os |as |a |o )?(servicos?|pecas?|solucao)\b/.test(t));
  if (ids.includes('defeito')) ids = ids.filter(id => id !== 'cliente' || /\b(nome|quem)\b/.test(t));
  if (ids.includes('valor') && /\brecibo\b/.test(t) && !ids.includes('pagamento')) ids.push('pagamento');
  // "O cliente já foi avisado do orçamento?", "já avisaram que está pronto?": a pergunta é o aviso; o resto diz de quê
  for (const x of ['aviso', 'aprovacao']) if (ids.includes(x) && !ids.includes('tempo')) ids = ids.includes('aviso') && ids.includes('aprovacao') ? ['aviso', 'aprovacao'] : [x];
  // "Há quanto tempo está nesse status?", "quanto tempo ficou esperando a peça?": é pergunta de tempo, as outras palavras só dizem de quê
  if (ids.includes('tempo')) ids = ids.includes('garantia') ? ['garantia'] : /\bfalta\w*\b/.test(t) ? ['previsao'] : ids.includes('senha') ? ['senha'] : ['tempo'];
  if (ids.includes('pagamento') && ids.includes('entrada') && !/\bentrada\b/.test(t)) ids = ids.filter(i => i !== 'entrada');
  return ids;
}
const DO_TEMPO = /\b(abert[oa]|parad[oa]|loja|assistencia|oficina|bancada|atual|lev(ou|a|amos)|fic(ou|a|ar)|esper(a|ando|ou)|aguard(ando|ou)|andamento|consert(o|ar|ado|ada)|arrumar|entregar|falta\w*|pass(ou|aram)|faz|corrid[oa]s?|total|status|etapas?|mexer|resposta|responder|orcamento|finalizad[oa]|trabalh(o|ando)|conosco|gente|nossa?|comigo|com a|estamos|estou|la|dessa vez|ate|agora|vai|deu|cada|muito|tempo)\b/g;
const sobra = t => { const ids = topicosDe(t), doAviso = ids.includes('aviso') || ids.includes('aprovacao'), doTempo = ids.join() === 'tempo' || /\bfalta\w*\b/.test(t); return TOPICOS.reduce((s, [, re]) => s.replace(new RegExp(re, 'g'), ' '), t).replace(new RegExp(RESUMO, 'g'), ' ').replace(doTempo ? DO_TEMPO : /$^/, ' ').replace(doAviso ? /\b(tinha|tinham|havia|sido|algum|alguma|foram|falaram|falamos|falou|falei|ligaram|ligou|orcamento|orcado|valor|preco|servico|conserto|reparo|pront[oa]|retirar|retirada|buscar|pegar|vir|precisa|falta|alguem|a gente|nos|mensagem|whatsapp|zap|telefone|recado|ok|ainda|nao|com|cliente|disso|estava|ficou|loja|pel[oa]|faz(er)?)\b/g : /$^/, ' ').replace(ids.includes('valor') ? /\b(orcamento|orcado|recibo|conserto|cobrad[oa]|cobrar|cobramos|proposta)\b/g : /$^/, ' ').replace(/\b(que o|pelo|do) (cliente|tecnico)\b|\b(cliente|tecnico) (disse|falou|contou|relatou|reclamou|deu|aplicou|fez|colocou|escreveu|passou)\b|\b(disse|falou|contou|deu|aplicou|fez|pel[oa]|escreveu|passou|aplicad[oa]|relatad[oa]|dad[oa])\b/g, ' ').replace(LIGACAO, ' ').replace(/\s+/g, ' ').trim(); };

// Palavras que não são de ligação nem de assunto: têm de estar na resposta mostrada ("o defeito do notebook da Maria")
const texto = x => normalizar([x?.sobre, x?.texto, x?.titulo, x?.detalhe, ...(x?.valores || []).filter(v => !v.oculto).map(v => v.valor)].filter(Boolean).join(' '));
const raiz = p => (/^pront/.test(p) ? 'finaliz' : p.replace(/(oes|aes)$/, 'ao').replace(/[oae]?s?$/, '').slice(0, 6));
const contem = (palavras, x) => { const t = texto(x).split(/[^a-z0-9]+/); return palavras.every(p => t.some(w => w === p || (raiz(p).length > 2 && w.startsWith(raiz(p))))); };
const palavrasDe = s => s.split(' ').filter(Boolean);

// { topicos } se a frase só pergunta sobre uma OS (topicos vazio = tudo); senão null
export function perguntaDeOS(t, aceitaSobra) {
  let resto = t;
  for (const p of POSICAO) resto = resto.replace(p, ' ');
  if (/^(quem|alguem|quais|(tem|temos|ha|existe) (os|alguem|algum|alguma|cliente|pagamento|promessa))\b.*\b(pag\w+|promet\w+|promessas?)\b/.test(t)) return null;   // pergunta de todas, não da OS de antes
  if (!/^(avisad[oa]|avisaram|avisou|avisamos|avisei|(mand|envi)(aram|ou|amos|ei|ad[oa]))\b/.test(t) && /^(abr|imprim|cadastr|cri|nov[oa]|mud|alter|troc|apag|exclu|cancel|marc|avis|vend|receb|entregar|finaliz|coloc|adicion|mand|envi|ir|vai)\w*\b/.test(t)) return null;
  if (/\b(quant[oa]s (?!dias|horas|semanas)|mais|outr[oa]s?|ultim[oa]s?|clientes|aparelhos|tecnicos|usuarios)\b/.test(t)) return null;
  const topicos = topicosDe(resto);
  if (!topicos.length && !RESUMO.test(resto)) return null;
  const s = sobra(resto);
  return s && !aceitaSobra ? null : { topicos, palavras: palavrasDe(s) };
}

// Depois de cada resposta: sobre o que estamos falando
export function lembrar(memoria, resposta, ficha) {
  if (ficha) memoria.ficha = ficha;
  memoria.resposta = resposta; memoria.hora = Date.now(); memoria.hash = globalThis.location?.hash;
  const itens = resposta.itens || [], os = osDe(resposta) || (itens.length === 1 ? osDe(itens[0]) : null), cliente = clienteDe(resposta);
  if (itens.length > 1 && !resposta.abrir && !resposta.escolher) memoria.lista = resposta;
  else if (itens.some(osDe) && !resposta.abrir && !resposta.escolher && !resposta.base) memoria.lista = null;
  const osAntes = memoria.assunto?.os;
  if (resposta.assunto) memoria.assunto = resposta.assunto;
  else if (os) memoria.assunto = { os };
  else if (cliente) memoria.assunto = { cliente };
  else if (itens.some(osDe)) memoria.assunto = null;   // uma lista nova: ainda não se sabe de qual
  if (os || resposta.assunto?.os) memoria.textoOS = `${memoria.assunto?.os === osAntes ? memoria.textoOS || '' : ''} ${texto(resposta)} ${itens.length === 1 ? texto(itens[0]) : ''}`.slice(-3000);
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

// Perguntas sobre o que está na resposta, seja qual for: um dos valores, um dos itens, quantos são, quais deles…
const SINONIMOS = [[/\b(lucro|lucrei|lucrou|sobrou|limpo)\b/g, 'liquido'], [/\b(faturamento|faturou|faturei|faturamos|bruto)\b/g, 'entrou'], [/\b(gastos?|gastei|despesas?|custou)\b/g, 'custos'], [/\b(aluguel|luz)\b/g, 'contas fixas']];
const SOLTAS = /\b(quant[oa]s?|valor(es)?|deu|ficou|dos|das|so|somente|apenas|qual|quais|sao|esta|estao|tem)\b/g;
function sobreResposta(t, r, lista) {
  const base = r?.base || r, itens = lista?.itens || [];
  if (base?.valores?.length && !osDe(base)) {
    const ps = palavrasDe(SINONIMOS.reduce((s, [re, por]) => s.replace(re, por), t).replace(SOLTAS, ' ').replace(LIGACAO, ' '));
    const v = ps.length && base.valores.find(x => contem(ps, { texto: x.rotulo }));
    if (v) return { valor: v, base };
  }
  if (/^quant[oa]s( (sao|tem|deles|delas|ao todo|no total|foram|itens|na lista))*$/.test(t) && r?.itens?.length) return { contar: r.itens.length };
  if (/^((e )?(quais|quem)( (sao|eram|foram))?( (eles|elas|essas|esses|essas os|esses clientes|esses produtos|essas pecas))?|(mostra|ver|le|leia) (quais|quem)( sao)?)$/.test(t)) return r?.itens?.length ? { ler: 'tudo' } : r?.para && !r.abrir ? { abrir: r.para } : null;
  if (!itens.length) return null;
  // "e o segundo?", "quem é o primeiro?", "e o último?", "qual a mais antiga?"
  const pos = t.match(/^(?:(?:e|eh|qual|quem|sobre|fala|era|foi) )*(?:o|a|do|da|no|na) (?:item |numero |cliente |produto |os )?(\w+)(?: (?:da lista|deles|delas|item|os))?$/)?.[1];
  let i = pos ? POSICAO.findIndex(re => re.test(pos)) : -1;
  if (/^ultim[oa]$/.test(pos || '') && /^(e|qual|quem)\b/.test(t)) i = itens.length - 1;
  const ordem = t.match(/\bmais (antig|velh|parad|nov|recent|tempo)\w*\b/)?.[1];
  if (ordem && itens.every(osDe) && !t.replace(/\b(mais (antig|velh|parad|nov|recent|tempo)\w*|parad[oa]|na loja|tempo|esta|ha|delas|deles|dessas|desses|da lista)\b/g, ' ').replace(LIGACAO, ' ').trim()) {
    const nums = itens.map(o => o.titulo.match(/OS-\d{4}-\d+/)?.[0] || ''), alvo = [...nums].sort()[/^(nov|recent)/.test(ordem) ? nums.length - 1 : 0];
    i = nums.indexOf(alvo);
  }
  if (i >= 0) return itens[i] ? { item: itens[i] } : { semItem: true };
  // "quais deles são notebook?", "quantas delas estão abertas?", "tem alguma do João nessa lista?"
  if (/\b(deles|delas|desses|dessas|destes|destas|dentre|entre (eles|elas)|(da|na|nessa|nesta|dessa) lista)\b/.test(t)) {
    const ps = palavrasDe(t.replace(/\b(deles|delas|desses|dessas|destes|destas|dentre|entre|eles|elas|lista|dessa|algum|alguma|alguem|tipo|status)\b/g, ' ').replace(SOLTAS, ' ').replace(/\b(pront)[oa]s?\b/g, 'finalizado').replace(LIGACAO, ' '));
    if (ps.length) return { filtrar: itens.filter(o => contem(ps, o)) };
  }
  return null;
}
// Formas de pagamento ditas na frase, com o nome que fica gravado na OS. "Cartão" sozinho = crédito e débito
export function formasFaladas(t, solto) {
  const cred = /\bcredito\b/.test(t), deb = /\bdebito\b/.test(t), cartao = /\bcart(ao|oes)\b/.test(t) && !cred && !deb;
  const f = [/\b(pix|pics|piques)\b/.test(t) && 'Pix', (cred || cartao) && 'Cartão de Crédito', (deb || cartao) && 'Cartão de Débito', /\bboletos?\b/.test(t) && 'Boleto'].filter(Boolean);
  // "quanto dinheiro entrou" é o total; "em dinheiro", "em espécie" ou junto de outra forma é a forma de pagamento
  return /\b(em|no|so) dinheiro\b|\bespecie\b|\bdinheiro vivo\b/.test(t) || ((f.length || solto) && /\bdinheiro\b/.test(t)) ? [...f, 'Dinheiro'] : f;
}
// Qual parte das promessas de pagamento: vencidas, de hoje, sem data…
export const qualPromessa = t => (/\bsem (data|promessa|prazo)|\bnao (combin|promet|marc)\w*/.test(t) ? 'semdata' : /\b(vencid|atrasad|quebrad|descumprid)[oa]s?\b|\bvenc(eu|eram)\b|\bnao (cumpri\w+|pag(ou|aram))\b.*\bpromessa|\bnao cumpri\w+|\bpromet\w+.*\bnao pag/.test(t) ? 'vencidas' : /\bhoje\b/.test(t) ? 'hoje' : /\bamanha\b/.test(t) ? 'amanha' : /\bsemana\b/.test(t) ? 'semana' : null);
// A mesma pergunta com outro alvo, conforme o que foi perguntado antes: "e o endereço?" depois do CNPJ, "e das peças?" depois do ranking
function mesmaLinha(t, m) {
  const id = m.ficha?.id, a = m.ficha?.args || {}, curto = t.replace(/^e /, '').replace(/^(?:(?:qual|quais|o|a|os|as|de|do|da|dos|das|em|no|na|nos|nas|e|eh|quanto|foi|tem|so) )+/, '');
  if (id === 'empresa' && /^(telefone|whatsapp|zap|endereco|e ?mail|razao social|nome fantasia|inscricao( estadual)?|pix|chave pix|cnpj|horario)$/.test(curto)) return { pedir: `${curto} da empresa` };
  if (id === 'ranking' && /^(pecas?|servicos?|loja|produtos?( da loja)?)$/.test(curto)) return { pedir: `ranking ${/^(loja|produto)/.test(curto) ? 'da loja' : `de ${curto}`}` };
  if (id === 'a-receber' && qualPromessa(t) && !t.replace(/\b(vencid[oa]s?|atrasad[oa]s?|venc(eu|eram)|hoje|amanha|semana|sem|data|promessas?|prazo|combinad[oa]s?|prometeu|prometeram|pagar|paga|vai|nao|pagou|cumpriu|cumpriram|pagamentos?|quant[oa]s|alguem|algum|alguma|clientes?|quem|marcad[oa]s?)\b/g, ' ').replace(LIGACAO, ' ').trim()) return { ficha: 'a-receber', args: { f: qualPromessa(t) } };
  if (id === 'ranking' && /^(marcas?|modelos?|equipamentos?|aparelhos?|tipos?)$/.test(curto)) return { ficha: 'ranking', args: { tipo: 'aparelho', por: [/^ma/.test(curto) ? 'marca' : /^mo/.test(curto) ? 'modelo' : 'tipo'], p: a.p } };
  if (['formas', 'dinheiro', 'relatorio'].includes(id) && !a.tela) {   // "e em dinheiro?", "e no cartão?", "e por forma de pagamento?"
    const todas = /^(por |cada |todas as )?formas? de pagamento$/.test(curto), f = formasFaladas(curto, true);
    if (todas || (f.length && !curto.replace(/\b(pix|pics|piques|dinheiro|vivo|especie|cart(ao|oes)|credito|debito|boletos?|recebi|recebemos|entrou|de|do|no|na|em|e|ou|o|eu)\b/g, ' ').trim())) return { ficha: 'formas', args: { f, p: a.p || null } };
  }
  if (id === 'dinheiro' && /^(loja|vendas( da loja)?)$/.test(curto)) return { ficha: 'vendas-loja', args: { p: a.p } };
  if (id === 'vendas-loja' && /^(os|servicos|assistencia)$/.test(curto)) return { ficha: 'dinheiro', args: { p: a.p } };
  if (id === 'tempo' && /\b(amanha|semana|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(t) && t.split(' ').length < 6) return { pedir: `previsao do tempo ${t}` };
  if (id === 'produto' && !/^quant[oa]s sao\b/.test(t) && !(m.resposta.itens || []).some(osDe) && !t.replace(/\b(quanto|custa|custam|precos?|valor|sai|fica|cada|quant[oa]s|estoque|ainda|unidades?|sobrou|restam|disponivel)\b/g, ' ').replace(LIGACAO, ' ').trim() && /\b(quant\w+|precos?|valor|estoque|disponivel)\b/.test(t)) return { ficha: 'produto', args: { ...a, ...(m.resposta.itens?.length === 1 && m.resposta.base ? { termo: normalizar(m.resposta.itens[0].titulo) } : {}), preco: /\b(quanto|precos?|valor)\b/.test(t) } };
  return null;
}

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

  // "abre ele", "mostra esse": o que acabou de aparecer, se não é uma OS
  if (r?.itens?.length && !r.abrir && !r.itens.some(osDe) && !r.escolher && /^(pode )?(abr(e|ir|a)|mostra(r)?|ver) (ele|ela|eles|elas|esse|essa|isso|o produto|a peca|esse produto|essa peca|na tela)$/.test(t)) return r.itens.length === 1 && r.itens[0].para ? { abrir: r.itens[0].para } : { escolherAbrir: r.itens };
  const linha = r && mesmaLinha(t, m);
  if (linha) return linha;
  // "imprime ela", "quero a etiqueta": a OS de que estamos falando
  // "De qual OS?" → "a 65"
  if (m.ficha?.id === 'imprimir' && r && !m.ficha.args.n && !m.ficha.args.id) {
    const num = numeroDaOS(t) || numeroDaOS(preparar(`os ${t.replace(/^(a|da|e|eh|numero|de|na) /, '')}`));
    if (num && t.split(' ').length < 7) return { ficha: 'imprimir', args: { doc: m.ficha.args.doc, ...num } };
  }
  // "atualizar qual OS?" → "a 65"; "atualiza ela", "atualizar a OS": a OS de que estamos falando
  if (m.ficha?.id === 'atualizar-os' && r && !m.ficha.args.n && !m.ficha.args.id) {
    const num = numeroDaOS(t) || numeroDaOS(preparar(`os ${t.replace(/^(a|da|e|eh|numero|de|na) /, '')}`));
    if (num && t.split(' ').length < 7) return { ficha: 'atualizar-os', args: { campo: m.ficha.args.campo, ...num } };
  }
  if (assunto?.os && !numeroDaOS(t) && /^(?:(?:quero|vamos|pode|vou|preciso) )*(atualiz|preench|complet|edit)\w*(?: (?:a|essa|esta|ela|dela|os|dados|informacoes|da|campos))*$/.test(t)) return { ficha: 'atualizar-os', args: { id: assunto.os, campo: null } };
  const doc = assunto?.os && !/\b(valor|quanto|precos?|total|fiscal)\b/.test(t) && !/\b(cri|cadastr|nov[oa]|ger(a|e|ar)\b|faz|faca|adicion|abr\w* (a aba|a tela|os cupons))/.test(t) && !numeroDaOS(t) && !/\b(venda|desconto|cupons)\b/.test(t) && (/\betiqueta\b/.test(t) ? 'etiqueta' : /\brecibo\b/.test(t) ? 'recibo' : /\b(folha|a4)\b|^impr\w+ (a |essa |esta )?os$/.test(t) ? 'os' : /\b(cupom|comprovante)\b/.test(t) ? 'cupom' : /^impr(im|ess)/.test(t) ? 'escolher' : null);
  if (doc) return { ficha: 'imprimir', args: { doc, id: assunto.os } };

  // De qual OS? Dita no número, escolhida numa posição da lista, ou a última de que falamos
  if (m.espera && viva && r?.pergunta) {
    const num = numeroDaOS(/^\d|^[a-z]/.test(t) && !/\bos\b/.test(t) ? `os ${t.replace(/^(a|da|e a|numero|a numero) /, '')}` : t);
    if (num && !topicosDe(t).length && !sobra(t.replace(/\d+|\bnumero\b/g, ' ')).replace(/\b[a-z]+\b/g, x => (numeroDaOS(`os ${x}`) ? '' : x)).trim()) return { ficha: 'os-detalhe', args: { ...num, topicos: m.espera } };
  }
  // "e da segunda?", "e da OS 5?": a mesma pergunta sobre outra OS; "me fala da primeira" = tudo
  const mesmos = r && m.ficha?.id === 'os-detalhe' ? m.ficha.args.topicos || [] : [], outraOS = mesmos.length && /^e (a|da|na|o|do) os [\w ]+$/.test(t) && numeroDaOS(t);
  if (outraOS) return { ficha: 'os-detalhe', args: { ...outraOS, topicos: mesmos } };
  const posicao = /^(e (a|o|da|do|na)|da|do|sobre a|sobre o) \w+$/.test(t) ? POSICAO.findIndex(re => re.test(t)) : -1, escolhida = posicao >= 0 && osDe(lista?.itens?.[posicao]);
  if (escolhida) return { ficha: 'os-detalhe', args: { id: escolhida, topicos: mesmos } };
  if (assunto?.os && /^(e )?(sobre )?(dela|dele|ela|ele|essa os|dessa os|desta os|esta os)$/.test(t)) return { ficha: 'os-detalhe', args: { id: assunto.os, topicos: [] } };
  // "O cliente já foi avisado?" logo depois de uma lista de OS: responde de cada uma
  const daLista = r?.itens?.length > 1 && r.itens.every(osDe) && !r.escolher && (/\b(ele|ela|dele|dela|essa os|esta os)\b/.test(t) ? null : perguntaDeOS(t.replace(/\b(clientes|eles|elas|deles|delas|todos|todas)\b/g, 'cliente')));
  if (daLista && daLista.topicos.length === 1 && ['aviso', 'aprovacao'].includes(daLista.topicos[0]) && POSICAO.every(re => !re.test(t))) return { ficha: 'os-avisos', args: { ids: r.itens.map(osDe), topico: daLista.topicos[0] } };
  const daResposta = r && sobreResposta(t, r, lista);
  if (daResposta?.item && osDe(daResposta.item)) return { ficha: 'os-detalhe', args: { id: osDe(daResposta.item), topicos: mesmos } };
  if (daResposta) return daResposta;
  if (numeroDaOS(t)) return null;   // com número, quem responde é a ficha normal
  if (/^(pecas?|servicos?|produtos?|itens)$/.test(t) && !/^#\/ordens\/\d/.test(globalThis.location?.hash || '') && !assunto?.os) return null;
  const p = /\b(as|outras|quais|todas) os (d?esse cliente|deste cliente|do cliente|dele|dela)$/.test(t) ? null : perguntaDeOS(t, true), linhas = (lista?.itens || []).filter(osDe), i = POSICAO.findIndex(re => re.test(t));
  // "o defeito do notebook da Maria": vale se essas palavras estão na OS de que falamos ou em linhas da lista
  if (p?.palavras.length && p.topicos.join() !== 'telefone') {   // telefone com nome é do cadastro: "telefone do cliente Fulano"
    const args = { topicos: p.topicos }, quais = linhas.filter(x => contem(p.palavras, x));
    if (assunto?.os && m.assunto?.os === assunto.os && r && contem(p.palavras, { texto: `${m.textoOS || ''}` })) return { ficha: 'os-detalhe', args: { ...args, id: assunto.os } };
    if (quais.length === 1) return { ficha: 'os-detalhe', args: { ...args, id: osDe(quais[0]) } };
    if (quais.length > 1) return { escolher: quais.map(x => ({ ...x, para: undefined, pedir: { ficha: 'os-detalhe', args: { ...args, id: osDe(x) } } })) };
  } else if (p && !p.palavras.length) {
    const args = { topicos: p.topicos };
    if (i >= 0) return osDe(linhas[i]) ? { ficha: 'os-detalhe', args: { ...args, id: osDe(linhas[i]) } } : null;
    if (assunto?.os) return { ficha: 'os-detalhe', args: { ...args, id: assunto.os } };
    const doCadastro = p.topicos.filter(x => ['telefone', 'cliente'].includes(x));
    if (assunto?.cliente && doCadastro.length === p.topicos.length) return { ficha: 'cliente-detalhe', args: { id: assunto.cliente } };
    if (assunto?.cliente && !linhas.length) return { ficha: 'cliente-detalhe', args: { id: assunto.cliente, ordens: true, topicos: p.topicos } };
    if (linhas.length > 1 && ['aviso', 'aprovacao'].includes(p.topicos.join())) return { ficha: 'os-avisos', args: { ids: linhas.map(osDe), topico: p.topicos[0] } };
    if (linhas.length) return { escolher: linhas.map(x => ({ ...x, para: undefined, pedir: { ficha: 'os-detalhe', args: { ...args, id: osDe(x) } } })) };
    if (/^(itens|valor|status|cliente|aparelho|entrada)$/.test(p.topicos.join()) || (!p.topicos.length && !/\bos\b/.test(t))) return null;   // solto demais para adivinhar que é de uma OS
    return { qualOS: p.topicos };
  }
  // "ele está devendo?", "quanto ele deve?"
  if (assunto && /\bdev(e|endo)\b/.test(t) && !t.replace(/\b(dev(e|endo)|quanto|alguma|algo|coisa|dinheiro|cliente|nao|loja|gente|pra|nos)\b/g, ' ').replace(LIGACAO, ' ').trim() && /\b(ele|ela|cliente|quanto|esta|dele|dela)\b/.test(t) && !/\bquem\b/.test(t)) return { ficha: 'cliente-detalhe', args: { ...(assunto.cliente ? { id: assunto.cliente } : { os: assunto.os }), deve: true } };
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
export const SECRETO = /R\$|\(?\d{2}\)?\s?9?\s?\d{4}[- ]?\d{4}\b|\S+@\S+/;
// Número por número, com pausa em cada grupo, para dar tempo de anotar: "1 1, 2 2 2, 3 3 3, 0 0 0 1, 8 1"
export const cnpj = v => (String(v).match(/\d+/g)?.length > 1 ? String(v).match(/\d+/g) : [String(v).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1 $2 $3 $4 $5')].flatMap(x => x.split(' '))).map(g => g.split('').join(' ')).join(', ');
export const limpo = s => String(s || '').split(' · ').filter(x => x && !SECRETO.test(x)).join(', ');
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
