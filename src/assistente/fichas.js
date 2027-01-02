// Tudo o que o assistente de voz sabe fazer. TODA FUNÇÃO NOVA DO SISTEMA GANHA UMA FICHA AQUI (regra do projeto).
//   exemplos  – frases mostradas na ajuda (a primeira precisa funcionar sempre: o teste confere)
//   permissao – ['modulo','acao'], 'admin' ou null. O servidor confere de novo.
//   quando(t) – recebe a frase já preparada (sem acento nem pontuação) e devolve os dados do pedido, true ou null
//   responder – usa as MESMAS rotas das telas, para os números baterem. Devolve:
//     texto (na tela) · fala (em voz alta; sem ela, fala o texto) · valores [{rotulo, valor}] (dinheiro: SÓ na tela, nunca falado)
//     itens [{ titulo, detalhe, para | pedir: { ficha, args } }] · para (link da tela) · abrir: true = já abre a tela e o painel desce para a barra
// Só consulta e abre telas: nada aqui grava. Gravar exige clique da pessoa (etapa 2).
// A ordem importa: vale a primeira ficha que reconhecer a frase.
import { fmt, parseSQLiteDate, STATUS_LABELS } from '../utils/api.js';
import { normalizar } from '../utils/texto.js';
import { tempoAtual, descrever } from '../utils/tempo.js';
import { acharClientes } from '../utils/vozOS.js';
import { chaveMesLoja, infoMesLoja } from '../utils/mesLoja.js';
import { numeroDaOS, querAbrir, pedeTela, periodoFalado, nomeApos, osNaTela } from './entender.js';
import { textoHoras } from '../utils/horarioLoja.js';
import { procurar, parecidos, ehNomeDePeca } from './pecas.js';
import { perguntaDeOS, cnpj, qualPromessa, formasFaladas } from './conversa.js';
import { dataLocal } from '../utils/mesLoja.js';
import { nomeItem } from '../utils/textosLei.js';
import { taxaDaOS } from '../utils/taxaBancada.js';
import { telaOS } from '../utils/edicaoOS.js';
import { HORARIO } from '../servidor/previsao.js';
import { VERSAO_SISTEMA } from '../versaoSistema.js';
import { estado } from '../servidor/sincronizar.js';

const n = (q, um, varios) => `${q === 0 ? 'Nenhuma' : q} ${q === 0 || q === 1 ? um : varios}`;
const nm = (q, um, varios) => `${q === 0 ? 'Nenhum' : q} ${q === 0 || q === 1 ? um : varios}`;
const equip = o => [o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ') || 'aparelho não informado';
const itemOS = (o, extra) => ({ titulo: `${o.numero} · ${o.cliente_nome || 'sem cliente'}`, detalhe: [equip(o), extra || STATUS_LABELS[o.status]].filter(Boolean).join(' · '), para: `/ordens/${o.id}` });
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const SEM_PERIODO = { texto: 'Esse período eu ainda não sei calcular. Veja nos Relatórios.', para: '/relatorios', rotulo: 'Abrir Relatórios' };

const TELAS = [
  ['Painel', '/', 'painel|dashboard|inicio|tela inicial|pagina inicial', null],
  ['Ordens de Serviço', '/ordens', 'os', ['ordens', 'visualizar']],
  ['Clientes', '/clientes', 'clientes', ['clientes', 'visualizar']],
  ['Serviços', '/servicos', 'servicos', ['servicos', 'visualizar']],
  ['Peças / Estoque', '/produtos', 'pecas|estoque|pecas e estoque|pecas estoque', ['produtos', 'visualizar']],
  ['Loja', '/loja', 'loja|vitrine', ['produtos', 'visualizar']],
  ['Cupons', '/cupons', 'cupons|cupom', ['cupons', 'visualizar']],
  ['Relatórios', '/relatorios', 'relatorios?', ['relatorios', 'visualizar']],
  ['MEI e contador', () => `/relatorios?mei=${new Date().getFullYear()}`, 'relatorio (?:do mei|(?:do|para o|pro|pra o) contador)|documento do contador|mei|contador|mei e contador', 'admin'],
  ['Usuários', '/usuarios', 'usuarios', 'admin'],
  ['Permissões', '/permissoes', 'permissoes', 'admin'],
  ['Mensagens do WhatsApp', '/mensagens-whatsapp', 'whatsapp|mensagens|mensagens do whatsapp', 'admin'],
  ['Dados da Empresa', '/dados-empresa', 'dados da empresa|empresa', 'admin'],
  ['Sincronização', '/sincronizacao', 'sincronizacao', 'admin'],
  ['Uso do GitHub', '/uso-github', 'uso do github|uso do git|github|git hub|git|kit', 'admin'],
];

const SITUACOES = [
  ['aguardando_peca', /\b(aguardando|esperando|espera de) (a |as |por )?pecas?\b/],
  ['aguardando_cliente', /\b(aguardando|esperando) (o |a )?(resposta d[oe] )?clientes?\b|\bsem resposta\b/],
  ['em_andamento', /\b(em )?andamento\b|\bbancada\b/],
  ['orcamento', /\borcamentos?\b/],
  ['entregue', /\bentregues?\b/],
  ['sem_reparo', /\bsem reparo\b/],
  ['cancelado', /\bcancelad[oa]s?\b/],
];

// Um cliente só → ele; vários → lista para escolher (e o pedido continua com o escolhido)
async function escolherCliente(api, nome, ficha, args) {
  const { data } = await api.get('/clientes');
  const { certo, lista } = acharClientes(nome, data);
  if (certo || lista.length === 1) return { cliente: certo || lista[0] };
  if (!lista.length) return { resposta: { texto: `Não achei o cliente "${nome}" no cadastro.`, para: '/clientes', rotulo: 'Abrir Clientes' } };
  return { resposta: { texto: `Achei ${lista.length} clientes parecidos. Qual deles?`, escolher: true,
    itens: lista.slice(0, 6).map(c => ({ titulo: c.nome, detalhe: c.telefone || '', pedir: { ficha, args: { ...args, cliente: c } } })) } };
}

// Mais vendidos da Loja, somando como a janela "Vendas e ranking": desfeita não conta; empate, o que trouxe mais dinheiro
async function rankingLoja(api, esteMes, p) {
  const m = new Map();
  for (const v of (await api.get(`/loja/vendas?periodo=${esteMes ? 'mes' : 'tudo'}`)).data) {
    if (v.desfeita_em) continue;
    const k = v.produto_id || `excluido ${v.codigo || v.nome}`, x = m.get(k) || { nome: v.nome, unidade: v.unidade || 'un', quantidade: 0, entrou: 0 };
    x.quantidade += v.quantidade; x.entrou += v.entrou; m.set(k, x);
  }
  const l = [...m.values()].sort((a, b) => b.quantidade - a.quantidade || b.entrou - a.entrou), quando = esteMes ? p.nome : 'desde o início';
  if (!l.length) return { texto: `Nenhuma venda na Loja: ${quando}.`, para: '/loja', rotulo: 'Abrir a Loja' };
  return { texto: `${l[0].nome}: ${l[0].quantidade} ${l[0].unidade}.`, fala: `O mais vendido é ${l[0].nome}.`, nota: `Vendas da Loja, ${quando}.`,
    itens: l.map(x => ({ titulo: x.nome, detalhe: `${x.quantidade} ${x.unidade}`, para: `/loja?busca=${encodeURIComponent(x.nome)}` })), para: '/loja', rotulo: 'Abrir a Loja' };
}

// Dados da própria loja. A chave Pix é o CNPJ (informado pelo dono em 02/01/2027); não há campo de Pix no sistema.
const DADOS_LOJA = [
  ['pix', /\b(pix|pics|piques)\b/, 'Chave Pix (CNPJ)', 'cnpj'], ['cnpj', /\bcnpj\b/, 'CNPJ', 'cnpj'], ['razao', /\brazao social\b/, 'Razão social', 'razao_social'],
  ['fantasia', /\bnome (fantasia|(da|de|dessa|desta|minha|nossa) (empresa|loja))\b/, 'Nome fantasia', 'nome_fantasia'], ['inscricao', /\binscricao( estadual)?\b/, 'Inscrição estadual', 'inscricao_estadual'],
  ['telefone', /\b(telefone|whatsapp|zap|contato|celular)\b/, 'Telefone', 'telefone'], ['email', /\be ?mail\b/, 'E-mail', 'email'], ['endereco', /\bendereco\b|\bonde (fica|e|eh)\b/, 'Endereço', 'endereco'],
  ['horario', /\bhorarios?\b|\bque horas?\b.*\b(abr|fech)\w*|\bquando\b.*\b(abr|fech)\w*/, 'Horário'],
];
// Sobrou alguma palavra fora destas: o pedido é de outra pessoa ou empresa ("CNPJ do Fulano"), e a ficha não responde
const SO_LOJA = /\b(qual|quais|que|e|eh|o|a|os|as|um|de|do|da|dos|das|no|na|nos|nas|em|para|pra|por|com|meu|minha|nosso|nossa|seu|sua|dessa|desta|empresa|empresas|loja|firma|assistencia|tecnica|delta|tech|deltatech|deltatechphb|phb|chave|chaves|numero|cadastro|cadastrad[oa]|mostra|mostrar|mostre|ver|passa|passar|informa|lembra|sabe|dados|dado|gente|aqui|funcionamento|atendimento|funciona|abr\w+|fech\w+|esta|fica|hoje|horas?|quando|social|estadual|onde|ele|cliente pagar|pagar|receber|fazer)\b/g;
const horaFalada = h => `${Math.floor(h)}h${h % 1 ? String(Math.round(h % 1 * 60)).padStart(2, '0') : ''}`;
const turnos = d => HORARIO[d].map(([a, b]) => `${horaFalada(a)} às ${horaFalada(b)}`).join(' e ') || 'fechado';

// Cada informação da OS que dá para perguntar: [nome, rótulo, valor]. oculto = aparece na tela, mas não é falado.
// Tempos da OS, com a mesma conta da Linha do tempo: só loja aberta, e a espera do cliente à parte
const porExtenso = h => textoHoras(h).replace(/(\d+) d\b/, (_, n) => `${n} ${n === '1' ? 'dia' : 'dias'}`).replace(/(\d+) h\b/, (_, n) => `${n} ${n === '1' ? 'hora' : 'horas'}`).replace(/(dias?) (\d)/, '$1 e $2').replace(/(horas?) (\d+ min)/, '$1 e $2').replace(/(\d+) min$/, '$1 minutos');
const FECHADAS = ['entregue', 'sem_reparo', 'cancelado'];
function diasNaLoja(o) {
  const de = dataLocal(o.data_entrada), saida = o.data_saida && parseSQLiteDate(o.data_saida);
  const fechou = FECHADAS.includes(o.status), ate = saida || (fechou ? dataLocal(o.historico?.at(-1)?.inicio) : new Date());
  if (!de || !ate || isNaN(ate)) return '';
  const n = Math.max(0, Math.round((new Date(ate).setHours(0, 0, 0, 0) - new Date(de).setHours(0, 0, 0, 0)) / 864e5));
  return `${n === 0 ? (saida || fechou ? 'saiu no mesmo dia' : 'entrou hoje') : `${n} ${n === 1 ? 'dia' : 'dias'}`}${n && (saida || fechou) ? `, até ${fmt.data(o.data_saida || o.historico?.at(-1)?.inicio)}` : ''}`;
}
const somaHoras = (o, serve) => (o.historico || []).filter(l => l.horas != null && serve(l)).reduce((s, l) => s + l.horas, 0);
const TEMPOS = [
  ['tempo', 'Entrada', o => fmt.data(o.data_entrada)], ['tempo', 'Tempo na loja, em dias corridos', diasNaLoja],
  ['tempo', 'Tempo com a loja aberta', o => { const h = somaHoras(o, l => l.status !== 'aguardando_cliente'); return h > 0 ? `${o.historico.some(l => l.parcial) ? 'pelo menos ' : ''}${porExtenso(h)}` : ''; }],
  ['tempo', 'Status atual', o => { const l = o.historico?.find(x => x.em_curso); return l ? `${STATUS_LABELS[l.status]} há ${l.parcial ? 'pelo menos ' : ''}${porExtenso(l.horas)}` : FECHADAS.includes(o.status) ? STATUS_LABELS[o.status] : ''; }],
  ['tempo', 'Esperando o cliente', o => { const h = somaHoras(o, l => l.status === 'aguardando_cliente'); return h > 0 ? porExtenso(h) : ''; }],
];

// Aviso de retirada ("Já avisei") e aprovação do orçamento. O envio do orçamento não fica gravado: diz isso, não adivinha.
const haDias = n => (n === 0 ? 'hoje' : `há ${n} ${n === 1 ? 'dia' : 'dias'} de loja aberta`);
// Campo dito junto com "atualizar a OS": a janela já começa por ele
const CAMPO_ATUALIZAR = [['diagnostico', /\b(diagnosticos?|laudo|levantamento)\b/], ['solucao', /\bsolucao\b/], ['problema_descrito', /\b(problema|defeito)\b/], ['equip_obs', /\bobservac(ao|oes)\b/], ['status', /\b(status|situacao)\b/], ['item', /\b(pecas?|servicos?|itens)\b/], ['acessorios', /\bacessorios?\b/], ['equip_marca', /\bmarca\b/], ['equip_modelo', /\bmodelo\b/]];
// O orçamento foi enviado? Sem a marca "Já enviei", diz que não há registro (pode ter sido enviado e não marcado)
function envioDe(o) {
  const e = o.orcamento_enviado;
  return e ? `enviado em ${fmt.data(e.enviado_em)}${e.enviado_por ? `, por ${e.enviado_por}` : ''}${Math.abs((Number(o.valor_total) || 0) - (Number(e.valor) || 0)) > 0.005 ? '. O total mudou depois do envio' : ''}` : 'sem envio marcado';
}
const aprovouTexto = o => (o.aprovacao ? `aprovado por ${o.aprovacao.nome}, em ${fmt.data(o.aprovacao.dia)}` : 'sem aprovação registrada');
function avisoDe(o) {
  const a = o.pronta;
  if (a) return a.avisado_em ? `Sim, que está pronto: em ${fmt.data(a.avisado_em)}${a.avisado_por ? `, por ${a.avisado_por}` : ''}${a.situacao === 'lembrar' ? '. Ainda não retirou: vale lembrar' : ''}` : `Ainda não${a.dias_pronto == null ? '' : `. Está pronto ${haDias(a.dias_pronto).replace('hoje', 'desde hoje')}`}`;
  if (['orcamento', 'aguardando_cliente'].includes(o.status)) return o.orcamento_enviado ? `Sim, do orçamento: ${envioDe(o)}` : o.aprovacao ? 'Sim, do orçamento: o cliente já respondeu' : 'Não há envio marcado. Depois de mandar o orçamento, clique em "Enviei o orçamento" na OS';
  if (['entregue', 'aguardando_pagamento'].includes(o.status)) return 'O aparelho já saiu da loja';
  if (['sem_reparo', 'cancelado'].includes(o.status)) return `A OS está como ${STATUS_LABELS[o.status]}; não há aviso registrado`;
  return `O aparelho ainda não está pronto (${STATUS_LABELS[o.status]}). O aviso só é registrado quando a OS fica como Finalizado`;
}
const mudouTotal = o => o.aprovacao && Math.abs((Number(o.valor_total) || 0) - (Number(o.aprovacao.valor) || 0)) > 0.005;

const DETALHES = [
  ...TEMPOS,
  ['aviso', 'Cliente avisado', avisoDe],
  ['aprovacao', 'Aprovação do orçamento', o => (o.aprovacao ? `aprovado por ${o.aprovacao.nome}, em ${fmt.data(o.aprovacao.dia)}, por ${o.aprovacao.canal}${mudouTotal(o) ? '. O total mudou depois disso' : ''}` : 'nenhuma aprovação registrada')],
  ['aprovacao', 'Valor aprovado', o => (o.aprovacao ? fmt.moeda(o.aprovacao.valor) : ''), true],
  ['status', 'Status', o => STATUS_LABELS[o.status]], ['cliente', 'Cliente', o => o.cliente_nome], ['telefone', 'Telefone', o => o.cliente_telefone, true], ['aparelho', 'Aparelho', o => equip(o)],
  ['serie', 'Número de série', o => o.numero_serie], ['serie', 'IMEI', o => o.imei], ['acessorios', 'Acessórios', o => o.acessorios], ['defeito', 'Problema relatado', o => o.problema_descrito],
  ['diagnostico', 'Diagnóstico', o => o.diagnostico], ['solucao', 'Solução aplicada', o => o.solucao],
  ['itens', 'Serviços e peças', o => (o.itens || []).map(i => `${Number(i.quantidade) > 1 ? `${i.quantidade} x ` : ''}${nomeItem(i)}`).join('; ')],
  ['valor', 'Total', o => (['sem_reparo', 'cancelado'].includes(o.status) ? `${fmt.moeda(o.valor_analise)} (cobrado pela análise)` : o.valor_total > 0 ? fmt.moeda(o.valor_total) : ''), true], ['valor', 'Análise Técnica combinada', o => (taxaDaOS(o) > 0 ? fmt.moeda(taxaDaOS(o)) : ''), true],
  ['pagamento', 'Pagamento', o => (o.status === 'entregue' && o.valor_total > 0 ? `${o.forma_pagamento || 'forma não informada'}${o.pago_em ? `, em ${fmt.data(o.pago_em)}` : ''}` : o.status === 'aguardando_pagamento' ? `ainda não pagou${o.data_pagamento_prometida ? `. Prometeu pagar em ${fmt.data(o.data_pagamento_prometida)}${String(o.data_pagamento_prometida).slice(0, 10) < new Date().toLocaleDateString('sv-SE') ? ' (já venceu)' : ''}` : ', sem data combinada'}` : 'ainda não há pagamento')],
  ['pagamento', 'Observação do pagamento', o => (o.status === 'aguardando_pagamento' ? o.obs_pagamento_cliente : ''), true],
  ['entrada', 'Entrada', o => { const dias = Math.round((new Date().setHours(0, 0, 0, 0) - dataLocal(o.data_entrada)?.setHours(0, 0, 0, 0)) / 864e5); return `${fmt.data(o.data_entrada)}${['entregue', 'sem_reparo', 'cancelado'].includes(o.status) || !(dias >= 0) ? '' : dias ? `, há ${dias} ${dias === 1 ? 'dia' : 'dias'}` : ', hoje'}`; }],
  ['previsao', 'Previsão de entrega', o => o.data_previsao && fmt.data(o.data_previsao)], ['saida', 'Saída', o => o.data_saida && fmt.data(o.data_saida)],
  ['garantia', 'Garantia', o => { const d = ['entregue', 'aguardando_pagamento'].includes(o.status) && parseSQLiteDate(o.data_saida || o.updated_at); if (!d || isNaN(d)) return ''; /* mesma conta do selo da tela (GarantiaBadge) */ d.setDate(d.getDate() + 90); d.setHours(23, 59); return `${d >= new Date() ? 'vale até' : 'venceu em'} ${d.toLocaleDateString('pt-BR')}`; }],
  ['garantia', 'Retorno em garantia de', o => o.retorno_de?.numero], ['tecnico', 'Técnico', o => o.tecnico_nome], ['observacoes', 'Observações', o => o.observacoes], ['observacoes', 'Observação do aparelho', o => o.equip_obs],
];
const NO_RESUMO = ['status', 'cliente', 'aparelho', 'defeito', 'diagnostico', 'solucao', 'itens', 'valor', 'previsao', 'tecnico'];

export const FICHAS = [
  {
    id: 'ajuda', permissao: null, exemplos: ['O que você sabe fazer?'],
    quando: t => /^(ajuda|comandos|socorro)$|\b(que|quais)\b.*\bvoce\b.*\b(faz|fazer|sabe|pode|consegue)\b|^o que (posso|da para|da pra) (falar|perguntar|pedir)|^o que voce faz\b|^como (voce funciona|te uso|usar voce)|^(me ajud\w+|preciso de ajuda)$|\bquais comandos\b/.test(t) || null,
    responder: ({ liberadas }) => ({ texto: 'Você pode pedir, por exemplo:', fala: 'Veja na tela alguns exemplos do que eu sei fazer.', frases: liberadas.map(f => f.exemplos[0]).filter(Boolean).slice(1) }),
  },
  {
    id: 'novo-cliente', permissao: ['clientes', 'criar'], exemplos: ['Cadastrar um cliente'],
    quando: t => /^(?:cadastr(?:a|e|ar)|cri(?:a|e|ar)|adicion(?:a|e|ar)|abr(?:e|a|ir)|faz(?:er)?|faca|registr(?:a|e|ar)|inclu(?:i|a|ir)|inser(?:e|ir)|lanc(?:a|ar))? ?(?:o )?(?:(?:um|outro) )?(?:(?:cadastro|ficha) de )?(?:(?:um|outro) )?(?:novo )?cliente(?: novo)?$/.test(t) && !/^cliente$|^abr\w+ (o )?cliente$/.test(t) || null,
    responder: () => ({ texto: 'Abrindo o cadastro de cliente novo.', fala: 'Pode preencher o cadastro.', para: '/clientes?novo=1', abrir: true }),
  },
  {
    // Abre o formulário em branco; gravar é no clique da pessoa
    id: 'cadastro', permissao: null, exemplos: ['Cadastrar um serviço', 'Cadastrar uma peça', 'Cadastrar um produto na Loja', 'Criar um cupom'],
    quando: t => {
      const cria = /\b(cadastr(a|e|ar)|cri(a|e|ar)|adicion(a|e|ar)|registr(a|e|ar)|inclu(i|a|ir)|lanc(a|ar)|ger(a|e|ar)|faz(er)?|faca|nov[oa])\b/.test(t);
      if (cria && /\bcup(om|ons)\b/.test(t) && !/\b(os|termico|impr\w+|venda)\b/.test(t)) return { o: 'cupom' };
      if (cria && /\b(contas?( fixas?)?|lembretes?)\b/.test(t) && !/\b(os|cliente|receber)\b/.test(t)) return { o: 'conta' };
      if (cria && /\bvendas?\b/.test(t) && !/\b(os|relatorio|quant\w+|produto|peca)\b/.test(t)) return { o: 'venda' };
      if (!/\b(cadastr(a|e|ar)|cri(a|e|ar)|adicion(a|e|ar)|registr(a|e|ar)|inclu(i|a|ir)|inser(e|ir)|lanc(a|ar)|coloc(a|ar)|bota(r)?|nov[oa])\b/.test(t) || /\d|\b(os|cliente|clientes|quant\w+|versao)\b/.test(t)) return null;
      if (/\b(usuarios?|tecnicos?|funcionarios?|atendentes?)\b/.test(t)) return { o: 'usuario' };
      if (/\bservicos?\b/.test(t)) return { o: 'servico' };
      if (/\b(produtos?|itens|item|mercadorias?)\b/.test(t)) return { o: /\bloja\b|\bvitrine\b/.test(t) ? 'loja' : /\bestoque\b|\bpecas?\b/.test(t) ? 'peca' : 'produto' };
      return /\bpecas?\b/.test(t) ? { o: /\bloja\b/.test(t) ? 'loja' : 'peca' } : null;
    },
    permissaoDe: a => (a.o === 'conta' ? null : { usuario: 'admin', cupom: ['cupons', 'criar'], venda: ['produtos', 'visualizar'], servico: ['servicos', 'criar'] }[a.o] || ['produtos', 'criar']),
    responder({ args }) {
      if (args.o === 'conta') { const r = FICHAS.find(f => f.id === 'contas').responder(); return r.abrir ? { ...r, texto: 'Abrindo Contas. Cadastre a conta por lá.' } : r; }
      if (args.o === 'venda') return { texto: 'Abrindo a Loja. Clique em "Venda rápida" para lançar a venda.', para: '/loja', abrir: true };
      if (args.o === 'produto') return { texto: 'Onde cadastrar o produto?', fala: 'Nas peças ou na Loja?', escolher: true,
        itens: [{ titulo: 'Peças', detalhe: 'Estoque usado nas OS', pedir: { ficha: 'cadastro', args: { o: 'peca' } } }, { titulo: 'Loja', detalhe: 'Vitrine para venda', pedir: { ficha: 'cadastro', args: { o: 'loja' } } }] };
      const [nome, rota] = { usuario: ['usuário novo', '/usuarios'], cupom: ['cupom novo', '/cupons'], servico: ['serviço novo', '/servicos'], peca: ['peça nova', '/produtos'], loja: ['produto novo na Loja', '/loja'] }[args.o];
      return { texto: `Abrindo o cadastro: ${nome}.`, fala: 'Pode preencher o cadastro.', para: `${rota}?novo=1`, abrir: true };
    },
  },
  {
    id: 'atualizar-os', permissao: ['ordens', 'editar'], exemplos: ['Atualizar a OS 2', 'Preencher o diagnóstico da OS 2'],
    quando: t => {
      if (!/\b(atualiz|preench|complet|edit|alter|mud|troc|coloc|adicion|acrescent|lanc|inclu|anot|registr)\w*\b/.test(t) || !/\bos\b/.test(t) || /\b(quem|quando|quant\w+|ultima)\b/.test(t)) return null;
      const num = numeroDaOS(t), campo = CAMPO_ATUALIZAR.find(([, re]) => re.test(t))?.[0];
      const resto = (num ? t.replace(/\bos (?:numero |n )?(?:20\d\d )?\d+\b/, ' ') : t).replace(/\b(atualiz|preench|complet|edit|alter|mud|troc|coloc|adicion|acrescent|lanc|inclu|anot|registr)\w*\b/g, ' ').replace(campo ? CAMPO_ATUALIZAR.find(([c]) => c === campo)[1] : /$^/, ' ')
        .replace(/\b(quero|queria|vamos|vou|pode|preciso|gostaria|de|da|do|na|no|em|a|o|as|os|um|uma|essa|esta|dessa|desta|nessa|nesta|minha|dados|campos?|informac(ao|oes)|tecnic[oa]|aplicada|relatado|por voz|com|numero|aqui)\b/g, ' ').trim();
      if (resto || (!campo && !/\b(atualiz|preench|complet|edit|alter)/.test(t))) return null;
      return { ...num, id: num ? null : osNaTela(), campo: campo || null };
    },
    async responder({ api, args }) {
      if (!args.n && !args.id) return { texto: 'Atualizar qual OS? Diga o número.' };
      const achadas = (await api.get('/ordens')).data.filter(o => { const [, ano, seq] = String(o.numero).split('-'); return args.id ? o.id === args.id : Number(seq) === args.n && (!args.ano || Number(ano) === args.ano); });
      if (!achadas.length) return { texto: args.n ? `Não achei a OS ${args.n}.` : 'Não achei esta OS.' };
      if (achadas.length > 1) return { texto: `Existe a OS ${args.n} em mais de um ano. Qual delas?`, escolher: true, itens: achadas.map(o => ({ ...itemOS(o), para: undefined, pedir: { ficha: 'atualizar-os', args: { id: o.id, campo: args.campo } } })) };
      const o = achadas[0];
      if (['entregue', 'aguardando_pagamento', 'sem_reparo', 'cancelado'].includes(o.status)) return { texto: `A ${o.numero} está fechada (${STATUS_LABELS[o.status]}). Só o Administrador pode reabrir, na tela da OS.`, fala: 'Esta OS está fechada. Só o Administrador pode reabrir.', para: `/ordens/${o.id}`, rotulo: 'Abrir a OS' };
      return { texto: `Atualizando a ${o.numero}.`, fala: '', para: `/ordens/${o.id}?atualizar=${args.campo || 1}`, abrir: true };
    },
  },
  {
    id: 'alterar', permissao: null, exemplos: [],
    quando: t => /^(muda|mudar|mude|altera|alterar|altere|troca|trocar|apaga|apagar|apague|exclui|excluir|exclua|deleta|deletar|cancela|cancelar|cancele|marca|marcar|marque|avisa|avisar|avise|vende|vender|paga|pagar|recebe|receber|entrega|entregar|finaliza|finalizar|coloca|colocar|adiciona|adicionar|manda|mandar|envia|enviar)\b .+/.test(t) || null,
    responder: () => ({ texto: 'Isso eu ainda não faço pela voz, só na tela. Para preencher uma OS, diga: atualizar a OS, e o número.' }),
  },
  {
    id: 'quem', permissao: null, exemplos: ['Quem está usando o sistema?'],
    quando: t => /\bquem (sou eu|esta (usando|logado|conectado))\b|\bcom quem\b.*\bfalando\b|\bqual (o )?meu usuario\b|\busuario\b.*\b(logado|conectado|usando|entrei|entrou)\b/.test(t) || null,
    responder: ({ usuario }) => ({ texto: `O sistema está aberto com o usuário ${usuario?.nome}, ${usuario?.perfil === 'admin' ? 'Administrador' : 'técnico'}. Não reconheço a pessoa pela voz.` }),
  },
  {
    id: 'versao', permissao: null, exemplos: ['Qual a versão do programa?'],
    quando: t => /\bversao\b|\b(sistema|programa)\b.*\batualizado\b/.test(t) || null,
    responder: () => ({ texto: `Versão ${VERSAO_SISTEMA}.`, nota: 'Quando sai uma versão nova, o aviso aparece sozinho na tela.' }),
  },
  {
    id: 'online', permissao: null, exemplos: ['O programa está online?'],
    quando: t => /\b(online|on line|offline|off line|sincronizad[oa]|sincronizando)\b|\b(tem|esta (com|sem)|caiu a|conectado (na|a|com a)) internet\b|\b(sistema|programa|site)\b.*\bno ar\b|\bdados\b.*\b(salv|guardad|seguro)/.test(t) || null,
    responder() {
      const diz = { ok: 'Está online e sincronizado.', sincronizando: 'Está online, sincronizando agora.', sem_internet: 'Está sem internet. O que for feito fica neste aparelho e sobe depois.', erro: 'A sincronização deu erro. Veja na tela de Sincronização.', desligado: 'Este aparelho não está conectado ao GitHub: os dados ficam só nele.' };
      return { texto: navigator.onLine ? diz[estado.situacao] || diz.desligado : diz.sem_internet };
    },
  },
  {
    id: 'formas', permissao: 'admin', exemplos: ['Quanto recebi em Pix este mês?', 'Quanto recebi por forma de pagamento?'],
    quando: t => {
      const f = formasFaladas(t), todas = /\bformas? de pagamentos?\b/.test(t);
      if ((!f.length && !todas) || !/\b(receb\w+|entr(ou|aram|a)|ganh\w+|caiu|cairam|quanto|relatorios?|total|totais|valor(es)?|por formas?|formas de)\b/.test(t)) return null;
      // Sobrou palavra desconhecida ("do João", "da OS 5", "na loja"): não é o total do período
      const resto = t.replace(/\b(cartao|cartoes|credito|debito|pix|pics|piques|dinheiro|especie|vivo|boletos?|formas?|pagamentos?|receb\w+|entr(ou|aram|a)|ganh\w+|caiu|cairam|quanto|relatorios?|total|totais|valor(es)?|hoje|ontem|semana|mes|mensal|semanal|diario|anual|ano|passad[oa]|anterior|ultimo|atual|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d\d|a|o|as|os|e|ou|de|do|da|dos|das|em|no|na|nos|nas|n?esse|n?este|n?essa|n?esta|desse|deste|dessa|desta|eu|nos|gente|loja ja|ja|foi|foram|que|qual|quais|por|pelo|pela|com|via|cada|separad[oa]s?|um|uma|me|quero|tudo|so|tambem|deu|tive|temos|tenho|feito|pag[oa]s?)\b/g, ' ').trim();
      return resto ? null : { f, p: periodoFalado(t) };
    },
    async responder({ api, args }) {
      const p = args.p || periodoFalado('mes'), hoje = hojeISO();
      if (p.tipo === 'outro') return SEM_PERIODO;
      const fim = p.fim > hoje ? hoje : p.fim;
      const l = (await api.get(`/relatorios/periodo?inicio=${p.inicio}&fim=${fim}&tipo=custom`)).data.formas_pagamento;   // os mesmos números da tela de Relatórios
      const chave = x => ['credito', 'debito', 'pix', 'dinheiro', 'boleto'].find(k => normalizar(x).includes(k));   // OS antigas têm "pix" em minúsculo
      const linha = forma => l.filter(x => chave(x.forma) === chave(forma)).reduce((s, x) => ({ forma, qtd: s.qtd + x.qtd, total: s.total + x.total }), { forma, qtd: 0, total: 0 });
      const quais = args.f?.length ? args.f.map(linha) : l, sem = l.find(x => x.forma === 'Não informado');
      const valores = quais.map(x => ({ rotulo: `${x.forma} (${n(x.qtd, 'OS', 'OS')})`, valor: fmt.moeda(x.total), oculto: true }));
      if (quais.length > 1) valores.push({ rotulo: 'Total', valor: fmt.moeda(quais.reduce((s, x) => s + x.total, 0)), oculto: true });
      return { texto: quais.length ? `Recebido ${args.f?.length === 1 ? `em ${args.f[0]}` : 'por forma de pagamento'}, ${p.nome}:` : `Nada recebido: ${p.nome}.`, fala: quais.length ? 'Os valores estão na tela.' : 'Nada recebido nesse período.',
        valores, nota: `Só as OS, pela data do pagamento. As vendas da Loja ficam à parte.${sem && args.f?.length ? ` Há ${n(sem.qtd, 'OS paga', 'OS pagas')} sem a forma informada, fora desta conta.` : ''}`,
        para: `/relatorios?de=${p.inicio}&ate=${fim}`, rotulo: 'Abrir Relatórios' };
    },
  },
  {
    id: 'empresa', permissao: null, exemplos: ['Qual o CNPJ da empresa?', 'Qual a chave Pix?', 'Qual o horário da loja?'],
    quando: t => {
      const achados = DADOS_LOJA.filter(([, re]) => re.test(t));
      if (!achados.length || /^(abr|edit|mud|alter|troc|cadastr)/.test(t)) return null;
      if (achados.reduce((s, [, re]) => s.replace(re, ' '), t).replace(SO_LOJA, ' ').trim()) return null;
      // Telefone, e-mail e endereço também são de cliente: só responde se falou da loja
      if (achados.every(([id]) => ['telefone', 'email', 'endereco'].includes(id)) && !/\b(empresa|loja|firma|assistencia|delta\w*|noss[oa]|meu|minha)\b/.test(t)) return null;
      return { dados: achados.map(([id]) => id) };
    },
    async responder({ api, args, admin }) {
      const { data: e } = await api.get('/configuracoes/empresa'), pedidos = DADOS_LOJA.filter(([id]) => args.dados.includes(id));
      const abrir = admin ? { para: '/dados-empresa', rotulo: 'Abrir Dados da Empresa' } : {};
      if (args.dados.includes('horario')) return { texto: 'Horário da loja.', fala: `De segunda a sexta, ${turnos(1)}. Sábado, ${turnos(6)}. Domingo, ${turnos(0)}.`,
        valores: [{ rotulo: 'Segunda a sexta', valor: turnos(1) }, { rotulo: 'Sábado', valor: turnos(6) }, { rotulo: 'Domingo', valor: turnos(0) }] };
      const tem = pedidos.filter(([, , , campo]) => String(e?.[campo] || '').trim()), falta = pedidos.filter(x => !tem.includes(x)).map(x => x[2]);
      if (!tem.length) return { texto: `Não está preenchido em Dados da Empresa: ${falta.join(', ')}.`, fala: 'Esse dado não está preenchido.', ...abrir };
      const soNumero = tem.every(([, , , campo]) => campo === 'cnpj'), pix = args.dados.includes('pix');
      return { texto: pix ? 'A chave Pix da empresa é o CNPJ.' : tem.length === 1 ? `${tem[0][2]} da empresa.` : 'Dados da empresa.',
        fala: soNumero ? `${pix ? 'A chave Pix é o CNPJ' : 'O CNPJ é'}: ${cnpj(e.cnpj)}.` : 'Está na tela.',
        valores: tem.map(([, , rotulo, campo]) => ({ rotulo, valor: e[campo] })), nota: falta.length ? `Não preenchido: ${falta.join(', ')}.` : '', ...abrir };
    },
  },
  {
    id: 'hora', permissao: null, exemplos: ['Que horas são?'],
    quando: t => /\bque horas? (sao|e|eh)\b|^(qual )?(a |e a )?hora( certa)?$|\bque dia (e|eh) hoje\b|\bhoje (e|eh) que dia\b|\bdata de hoje\b|^que dia (e|eh)$/.test(t) || null,
    responder: () => { const d = new Date(); return { texto: `${d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}, ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}.` }; },
  },
  {
    id: 'tempo', permissao: null, exemplos: ['Quantos graus está fazendo?'],
    quando: t => (/\bgraus?\b|\btemperatura\b|\besta (muito )?(quente|frio|calor|fazendo (calor|frio))\b|\b(vai|esta) (chover|chovendo)\b|\bprevisao do tempo\b|\bcomo (esta|vai estar|fica) o (tempo|clima)\b|^(tempo|clima)( hoje)?$/.test(t) ? { outroDia: /\bamanha\b|\bsemana\b|\b(segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(t) } : null),
    responder({ args }) {
      const r = tempoAtual();
      if (!r) return { texto: 'A previsão do tempo não carregou agora.' };
      if (args.outroDia) return { texto: 'Eu só digo o tempo de agora. Os próximos dias aparecem ao clicar na temperatura, ao lado do relógio.' };
      const mm = Math.round(r.dias[0]?.chuva || 0);
      return { texto: `Parnaíba agora: ${Math.round(r.atual.temp)} graus, ${descrever(r.atual.codigo).toLowerCase()}. ${mm ? `Chuva prevista para hoje: ${mm} ${mm === 1 ? 'milímetro' : 'milímetros'}.` : 'Sem chuva relevante prevista para hoje.'}`, nota: 'É previsão, não medição. A dos próximos dias está ao lado do relógio.' };
    },
  },
  {
    id: 'usuarios', permissao: 'admin', exemplos: ['Quais usuários estão cadastrados?'],
    quando: t => (/\b(usuarios|tecnicos|funcionarios)\b/.test(t) && /\b(quais|quantos|quem|list\w+|cadastrad\w+|total|quantidade|temos|tenho)\b/.test(t) && !/\bmais\b/.test(t)) || /\bquem (tem|possui) (acesso|login|senha)\b/.test(t) || null,
    async responder({ api }) {
      const { data } = await api.get('/auth/usuarios'), ativos = data.filter(u => u.ativo);
      return { texto: `${nm(ativos.length, 'usuário ativo', 'usuários ativos')}${data.length > ativos.length ? ` e ${data.length - ativos.length} desativado${data.length - ativos.length > 1 ? 's' : ''}` : ''}.`,
        itens: [...ativos, ...data.filter(u => !u.ativo)].map(u => ({ titulo: u.nome, detalhe: `${u.perfil === 'admin' ? 'Administrador' : 'Técnico'}${u.ativo ? '' : ' · desativado'}`, para: '/usuarios' })), para: '/usuarios', rotulo: 'Abrir Usuários' };
    },
  },
  {
    // Resumo no meio da tela, com os mesmos números da tela de Relatórios, e o botão para o relatório completo
    id: 'relatorio', permissao: ['relatorios', 'visualizar'], exemplos: ['Relatório mensal', 'Relatório anual', 'Relatório do mês passado'],
    quando: t => {
      if (/\b(mei|contador|vendas?|os)\b/.test(t)) return null;
      const p = periodoFalado(t);
      if (/\brelatorios?\b/.test(t)) return p ? { p, abrir: querAbrir(t) } : /^(abr\w* |ver )?(o |os )?relatorios?$/.test(t) ? null : { tela: true };
      return p && /\b(resumo|fechamento|balanco)\b|\bcomo (foi|esta|vai|anda|ta) (o |a |este |esse |esta |essa )?(mes|ano|semana)\b/.test(t) ? p && { p, abrir: false } : null;
    },
    async responder({ api, args, admin }) {
      if (args.tela) return { texto: 'Abrindo Relatórios.', para: '/relatorios', abrir: true };
      const p = args.p;
      if (!p || p.tipo === 'outro') return SEM_PERIODO;
      const hoje = hojeISO(), corrente = p.fim >= hoje && ['hoje', 'mes', 'ano', 'semana'].includes(p.tipo);
      let inicio = p.inicio; const fim = p.fim > hoje ? hoje : p.fim;
      if (p.tipo === 'semana') { const d = new Date(); d.setDate(d.getDate() - d.getDay()); inicio = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }   // a semana dos Relatórios começa no domingo
      const para = corrente ? `/relatorios?tipo=${p.tipo}` : `/relatorios?de=${inicio}&ate=${fim}`;
      if (args.abrir) return { texto: `Abrindo o relatório: ${p.nome}.`, fala: 'Abrindo o relatório.', para, abrir: true };
      const { totais: x, retornos } = (await api.get(`/relatorios/periodo?inicio=${inicio}&fim=${fim}&tipo=${corrente ? p.tipo : 'custom'}`)).data;
      const contas = x.despesas_fixas > 0;
      return { texto: `Relatório: ${p.nome}.`, fala: `${n(x.total_os, 'OS nova', 'OS novas')}.${admin ? ' Os valores estão na tela.' : ''}`, para, rotulo: 'Abrir o relatório completo',
        nota: admin ? 'Só as OS. As vendas da Loja ficam à parte.' : '',
        valores: [{ rotulo: 'OS novas', valor: x.total_os }, { rotulo: 'Retornos em garantia', valor: x.retornos ?? retornos?.length ?? 0 }, ...(admin ? [{ rotulo: 'OS pagas', valor: x.pagas }, { rotulo: 'Entrou', valor: fmt.moeda(x.faturamento) }, { rotulo: 'Custos das OS', valor: fmt.moeda(x.custo_total) },
          ...(contas ? [{ rotulo: 'Contas fixas', valor: fmt.moeda(x.despesas_fixas) }] : []), { rotulo: contas ? 'Líquido, já sem as contas fixas' : 'Líquido', valor: fmt.moeda(x.lucro_liquido) }] : [])] };
    },
  },
  {
    id: 'nova-os', permissao: ['ordens', 'criar'], exemplos: ['Criar uma OS'],
    quando: t => (!/\d/.test(t) && /\b(nova|outra) os\b|\b(cri\w+|cadastr\w+|faz|fazer|registr\w+|lanc\w+) (uma |a )?(nova )?os\b|^abr\w+ (uma |um |nova )(nova )?os\b/.test(t)) || /\b(dar|da|fazer) entrada (em|de|no|na|num|numa)\b.*\b(aparelho|equipamento|notebook|celular|computador|maquina)\b|\bchegou (um |uma )?(aparelho|equipamento|cliente)\b.*\b(novo|com)\b/.test(t) || null,
    responder: () => ({ texto: 'Vamos criar a OS.', fala: '', para: '/ordens/nova?voz=1', abrir: true }),
  },
  {
    id: 'contas', permissao: null, exemplos: [],   // quem pode é o menu que diz (podeVerLembretesContas)
    quando: t => pedeTela(t, 'contas|contas fixas|contas a pagar|contas da loja|lembretes? de contas|aluguel') || /\bcontas?\b.*\b(a|para|pra) pagar\b|\bvence\b.*\b(aluguel|luz|conta)\b|\b(aluguel|luz|conta)\b.*\bvence\b/.test(t) || null,
    responder: () => (window.dispatchEvent(new CustomEvent('abrir-contas', { cancelable: true })) ? { texto: 'O seu usuário não tem permissão para isso.' } : { texto: 'Abrindo Contas.', abrir: true }),
  },
  {
    // Abre a prévia; imprimir é sempre no clique da pessoa
    id: 'imprimir', permissao: ['ordens', 'visualizar'], exemplos: ['Abrir o cupom da OS 2', 'Imprimir a OS 2'],
    quando: t => {
      if (/\b(valor|quanto|precos?|total)\b/.test(t)) return null;   // "qual o valor do recibo?" é pergunta
      const doc = /\b(cupom|nota) fiscal\b/.test(t) && /\b(cupom|impr\w+|emit\w+|tirar?)\b/.test(t) ? 'fiscal' : /\betiquetas?\b/.test(t) ? 'etiqueta' : /\brecibos?\b/.test(t) ? 'recibo' : /\b(folha|a4)\b/.test(t) || /\bimpr(im\w+|ess\w+) (a |da |de |essa |esta |uma )?os$/.test(t) ? 'os' : /\b(cupom|comprovante)\b(?! de desconto)/.test(t) ? 'cupom' : /\bimpr(im\w+|ess\w+)\b/.test(t) ? 'escolher' : null;
      if (!doc || /\b(vendas?|desconto)\b/.test(t)) return null;
      const num = numeroDaOS(t), id = num ? null : osNaTela();
      if (num || id) return { doc, ...num, id };
      return doc === 'cupom' && !/\b(impr\w+|termico|comprovante)\b/.test(t) ? null : { doc };   // "cupom" fora de uma OS é a tela de Cupons
    },
    async responder({ api, args }) {
      const fiscal = 'O sistema não emite cupom fiscal nem nota: isso depende da SEFAZ.';
      if (!args.n && !args.id) return { texto: `${args.doc === 'fiscal' ? `${fiscal} ` : ''}De qual OS? Diga o número.` };
      const achadas = (await api.get('/ordens')).data.filter(o => { const [, ano, seq] = String(o.numero).split('-'); return args.id ? o.id === args.id : Number(seq) === args.n && (!args.ano || Number(ano) === args.ano); });
      if (!achadas.length) return { texto: args.n ? `Não achei a OS ${args.n}.` : 'Não achei esta OS.' };
      if (achadas.length > 1) return { texto: `Existe a OS ${args.n} em mais de um ano. Qual delas?`, escolher: true, itens: achadas.map(o => ({ ...itemOS(o), para: undefined, pedir: { ficha: 'imprimir', args: { doc: args.doc, id: o.id } } })) };
      const o = achadas[0], q = Number(o.numero.split('-')[2]);
      if (args.doc === 'cupom' || args.doc === 'etiqueta') return { texto: `${args.doc === 'cupom' ? 'Cupom térmico' : 'Etiqueta'} da ${o.numero}.`, fala: `${args.doc === 'cupom' ? 'Cupom' : 'Etiqueta'} da OS ${q}. Confira e clique em imprimir.`, para: `/ordens/${o.id}?abrir=${args.doc}`, abrir: true };
      if (args.doc === 'fiscal') return { texto: `${fiscal} Da ${o.numero}, posso abrir:`, fala: `${fiscal} Posso abrir o cupom térmico ou o recibo. Qual?`, escolher: true, itens: [
        { titulo: 'Cupom térmico', detalhe: 'Comprovante de entrada', pedir: { ficha: 'imprimir', args: { doc: 'cupom', id: o.id } } }, { titulo: 'Recibo', detalhe: 'Comprovante de pagamento', pedir: { ficha: 'imprimir', args: { doc: 'recibo', id: o.id } } }] };
      if (args.doc === 'os') return { texto: `Folha da ${o.numero}.`, fala: `Folha da OS ${q}. Clique em abrir para imprimir.`, para: `/ordens/${o.id}?abrir=os`, abrir: true };
      if (args.doc === 'recibo' && !['entregue', 'sem_reparo', 'cancelado'].includes(o.status)) return { texto: `A ${o.numero} ainda não foi paga. O recibo sai depois que ela virar Entregue.`, fala: `A OS ${q} ainda não foi paga. O recibo sai depois que ela for entregue.`, para: `/ordens/${o.id}`, rotulo: 'Abrir a OS', assunto: { os: o.id } };
      if (args.doc === 'recibo') return { texto: `Recibo da ${o.numero}.`, fala: `Recibo da OS ${q}. Clique em abrir para imprimir.`, para: `/ordens/${o.id}?abrir=recibo`, abrir: true };
      return { texto: `O que você quer imprimir da ${o.numero}?`, fala: 'O que você quer imprimir?', escolher: true, itens: [
        { titulo: 'Cupom térmico', detalhe: 'Comprovante de entrada', pedir: { ficha: 'imprimir', args: { doc: 'cupom', id: o.id } } },
        { titulo: 'Etiqueta', detalhe: 'Para colar no aparelho', pedir: { ficha: 'imprimir', args: { doc: 'etiqueta', id: o.id } } },
        { titulo: 'Folha A4 da OS', detalhe: 'A OS completa', pedir: { ficha: 'imprimir', args: { doc: 'os', id: o.id } } },
        { titulo: 'Recibo', detalhe: 'Comprovante de pagamento', pedir: { ficha: 'imprimir', args: { doc: 'recibo', id: o.id } } }] };
    },
  },
  {
    id: 'tela', permissao: null, exemplos: ['Abrir Relatórios', 'Ir para o Painel', 'Abrir Clientes', 'Abrir Loja'],
    quando: t => { const x = TELAS.find(([, , nomes]) => pedeTela(t, nomes)); return x ? { nome: x[0], rota: typeof x[1] === 'function' ? x[1]() : x[1], exige: x[3] } : null; },
    permissaoDe: a => a.exige,
    responder: ({ args }) => ({ texto: `Abrindo ${args.nome}.`, para: args.rota, abrir: true }),
  },
  {
    // Perguntas sobre o conteúdo de uma OS. Sem número, quem diz qual é a conversa (conversa.js) ou a tela aberta.
    id: 'os-detalhe', permissao: ['ordens', 'visualizar'], exemplos: ['Qual o defeito da OS 2?', 'O que tem na OS 2?'],
    quando: t => { const a = numeroDaOS(t), p = a && perguntaDeOS(t); return p && p.topicos.join() !== 'status' ? { ...a, topicos: p.topicos } : null; },
    permissaoDe: a => (a.topicos.join() === 'telefone' ? ['clientes', 'visualizar'] : null),
    async responder({ api, args, pode }) {
      let id = args.id;
      if (!id) {
        const achadas = (await api.get('/ordens')).data.filter(o => { const [, ano, seq] = String(o.numero).split('-'); return Number(seq) === args.n && (!args.ano || Number(ano) === args.ano); });
        if (!achadas.length) return { texto: `Não achei a OS ${args.n}${args.ano ? ` de ${args.ano}` : ''}.` };
        if (achadas.length > 1) return { texto: `Existe a OS ${args.n} em mais de um ano. Qual delas?`, escolher: true, itens: achadas.map(o => ({ ...itemOS(o), para: undefined, pedir: { ficha: 'os-detalhe', args: { id: o.id, topicos: args.topicos } } })) };
        id = achadas[0].id;
      }
      const { data: o } = await api.get(`/ordens/${id}`);
      if (args.topicos.includes('aviso') && o.status === 'finalizado') o.pronta = (await api.get('/ordens/prontas')).data.find(x => x.id === o.id);
      const topicos = args.topicos.includes('aviso') && ['orcamento', 'aguardando_cliente'].includes(o.status) ? [...args.topicos, 'aprovacao'] : args.topicos;
      if (args.topicos.includes('tempo')) o.historico = (await api.get(`/ordens/${id}/historico-status`)).data;
      const q = Number(o.numero.split('-')[2]), todos = !args.topicos.length;
      const base = { para: `/ordens/${o.id}`, rotulo: 'Abrir a OS', assunto: { os: o.id }, sobre: `${o.cliente_nome || ''} ${equip(o)}`, nota: telaOS.temNaoSalvo?.() ? 'Aqui está o que já foi salvo. Há mudanças na tela que ainda não foram salvas.' : '' };
      if (args.topicos.includes('senha')) return { ...base, texto: 'A senha do aparelho eu não mostro nem falo. Veja na tela da OS.' };
      const pedidos = DETALHES.filter(([t]) => (todos ? NO_RESUMO : topicos).includes(t) && (t !== 'telefone' || pode('clientes', 'visualizar')))
        .map(([, rotulo, valor, oculto]) => ({ rotulo, valor: String(valor(o) || '').trim(), oculto })), valores = pedidos.filter(v => v.valor);
      if (!valores.length) {
        const falta = args.topicos.includes('garantia') ? (['sem_reparo', 'cancelado'].includes(o.status) ? 'sem garantia, porque não teve reparo.' : 'a garantia começa quando o aparelho é entregue.') : `nada preenchido em ${pedidos[0]?.rotulo || 'telefone'}.`;
        return { ...base, texto: `${o.numero}: ${falta}`, fala: `OS ${q}: ${falta}` };
      }
      if (args.topicos.join() === 'tempo') {
        base.nota = `Tempo com a loja aberta: sem noite, almoço, domingo e feriado${valores.some(v => v.rotulo === 'Esperando o cliente') ? ', e sem a espera do cliente' : ''}. 1 dia = 7h30.`;
        if (o.historico.length > 1) base.itens = o.historico.map(l => ({ titulo: STATUS_LABELS[l.status] || l.status, detalhe: [fmt.dataHora(l.inicio), l.horas != null && `ficou ${l.parcial ? 'pelo menos ' : ''}${porExtenso(l.horas)}${l.em_curso ? ' até agora' : ''}`].filter(Boolean).join(' · ') }));
      }
      const falados = valores.filter(v => !v.oculto);
      return { ...base, texto: todos ? `O que tem na ${o.numero}:` : `${o.numero}:`, valores,
        fala: `OS ${q}. ${falados.map(v => `${v.rotulo}: ${v.valor}.`).join(' ')}${valores.length > falados.length ? ` ${todos ? 'O valor está' : `${valores.find(v => v.oculto).rotulo} está`} na tela.` : ''}`.replace(/\.\./g, '.') };
    },
  },
  {
    // Só pela conversa, depois de uma lista de OS: "os clientes já foram avisados?", "algum aprovou?"
    id: 'os-avisos', permissao: ['ordens', 'visualizar'], exemplos: [], quando: () => null,
    async responder({ api, args }) {
      const [prontas, ...l] = await Promise.all([api.get('/ordens/prontas'), ...args.ids.map(id => api.get(`/ordens/${id}`))]);
      const os = l.map(r => ({ ...r.data, pronta: prontas.data.find(x => x.id === r.data.id) }));
      const aprovadas = os.filter(o => o.aprovacao).length, propostas = os.filter(o => ['orcamento', 'aguardando_cliente'].includes(o.status));
      if (args.topico === 'aprovacao') return { texto: `${aprovadas} de ${os.length} com aprovação registrada.`, itens: os.map(o => itemOS(o, aprovouTexto(o))) };
      const itens = os.map(o => itemOS(o, propostas.includes(o) ? `${envioDe(o)} · ${aprovouTexto(o)}` : avisoDe(o)));
      const enviados = propostas.filter(o => o.orcamento_enviado).length, doOrcamento = `${enviados} de ${propostas.length} com o envio do orçamento marcado`;
      if (propostas.length === os.length) return { texto: `${doOrcamento}, ${aprovadas} com aprovação.`, itens };
      const faltam = os.filter(o => o.pronta && !o.pronta.avisado_em).length, sim = os.filter(o => o.pronta?.avisado_em).length;
      return { texto: `${sim} com o cliente avisado${faltam ? `, ${faltam} para avisar` : ''}.`, nota: propostas.length ? `Dos orçamentos, ${doOrcamento}.` : '', itens };
    },
  },
  {
    // Só pela conversa: o cadastro do cliente de quem se está falando
    id: 'cliente-detalhe', permissao: ['clientes', 'visualizar'], exemplos: [], quando: () => null,
    async responder({ api, args, pode }) {
      const id = args.id || (await api.get(`/ordens/${args.os}`)).data.cliente_id;
      if (!id) return { texto: 'Esta OS está sem cliente.' };
      const { data: c } = await api.get(`/clientes/${id}`), para = `/clientes/${id}`;
      if (args.abrir) return { texto: `Abrindo o cadastro de ${c.nome}.`, para, abrir: true };
      if (args.ordens || args.deve) {
        if (!pode('ordens', 'visualizar')) return { texto: 'O seu usuário não tem permissão para isso.' };
        const { data } = await api.get(`/ordens?cliente_id=${id}`);
        if (args.deve) {
          const l = data.filter(o => o.status === 'aguardando_pagamento');
          return { texto: l.length ? `${c.nome}: ${l.length} OS aguardando pagamento.` : `${c.nome} não tem OS aguardando pagamento.`, para, rotulo: 'Abrir o cadastro', assunto: { cliente: id },
            valores: l.length ? [{ rotulo: 'Total a receber', valor: fmt.moeda(l.reduce((s, o) => s + (o.valor_total || 0), 0)), oculto: true }] : [], itens: l.map(o => itemOS(o, o.data_pagamento_prometida ? `combinado para ${fmt.data(o.data_pagamento_prometida)}` : 'sem data combinada')) };
        }
        if (!args.topicos || !data.length) return FICHAS.find(f => f.id === 'os-cliente').responder({ api, args: { cliente: c } });
        if (data.length === 1) return FICHAS.find(f => f.id === 'os-detalhe').responder({ api, pode, args: { id: data[0].id, topicos: args.topicos } });
        return { texto: `${c.nome} tem ${data.length} OS. De qual delas?`, fala: 'De qual delas? Diga o número.', escolher: true, itens: data.map(o => ({ ...itemOS(o), para: undefined, pedir: { ficha: 'os-detalhe', args: { id: o.id, topicos: args.topicos } } })) };
      }
      const end = [c.logradouro, c.numero, c.bairro, c.cidade].filter(Boolean).join(', ');
      return { texto: `${c.nome}:`, fala: `${c.nome}. Os dados estão na tela.`, para, rotulo: 'Abrir o cadastro', assunto: args.os ? { os: args.os } : { cliente: id },
        valores: [{ rotulo: 'Telefone', valor: c.telefone || 'não preenchido', oculto: true }, { rotulo: 'E-mail', valor: c.email || 'não preenchido', oculto: true }, { rotulo: 'Endereço', valor: end || 'não preenchido', oculto: true }] };
    },
  },
  {
    id: 'os-numero', permissao: ['ordens', 'visualizar'], exemplos: ['Como está a OS 2?', 'Abrir a OS 2'],
    quando: t => { const a = numeroDaOS(t); return a && { ...a, abrir: querAbrir(t) }; },
    async responder({ api, args }) {
      const { data } = await api.get('/ordens');
      const achadas = data.filter(o => { const [, ano, seq] = String(o.numero).split('-'); return Number(seq) === args.n && (!args.ano || Number(ano) === args.ano); });
      if (!achadas.length) return { texto: `Não achei a OS ${args.n}${args.ano ? ` de ${args.ano}` : ''}.` };
      if (achadas.length > 1) return { texto: `Existe a OS ${args.n} em mais de um ano. Qual delas?`, escolher: true, itens: achadas.map(o => itemOS(o)) };
      const o = achadas[0];
      if (args.abrir) return { texto: `Abrindo a ${o.numero}.`, fala: `Abrindo a OS ${args.n}.`, para: `/ordens/${o.id}`, abrir: true, sobre: `${o.cliente_nome || ''} ${equip(o)}` };
      return { texto: `${o.numero}: ${STATUS_LABELS[o.status]}.`, fala: `OS ${args.n}: ${STATUS_LABELS[o.status]}. ${equip(o)}.`, para: `/ordens/${o.id}`, rotulo: 'Abrir a OS',
        itens: [{ titulo: o.cliente_nome || 'sem cliente', detalhe: [equip(o), o.problema_descrito, `entrou em ${fmt.data(o.data_entrada)}`].filter(Boolean).join(' · '), para: `/ordens/${o.id}` }] };
    },
  },
  {
    id: 'ultima-os', permissao: ['ordens', 'visualizar'], exemplos: ['Qual a última OS aberta?'],
    quando: t => (/\bultim[oa]s?\b|\bmais recente\b/.test(t) && /\b(os|aparelho|equipamento)\b/.test(t) && !/\bmes\b|\bsemana\b|\bdias\b|\b(do|da) (cliente )?(?!os\b|loja\b|sistema\b)\w+$/.test(t) ? { entregue: /\bentreg|\bsaiu\b/.test(t) } : null),
    async responder({ api, args }) {
      const { data } = await api.get('/ordens');
      const l = args.entregue ? data.filter(o => o.status === 'entregue').sort((a, b) => String(b.data_saida || '').localeCompare(String(a.data_saida || ''))) : data;
      const o = l[0];
      if (!o) return { texto: 'Ainda não há nenhuma.' };
      const quando = args.entregue ? `saiu em ${fmt.data(o.data_saida)}` : `entrou em ${fmt.data(o.data_entrada)}`;
      return { texto: `A última é a ${o.numero}, ${quando}.`, fala: `É a OS ${Number(o.numero.split('-')[2])}: ${equip(o)}, ${STATUS_LABELS[o.status]}.`, itens: [itemOS(o)], para: `/ordens/${o.id}`, rotulo: 'Abrir a OS' };
    },
  },
  {
    id: 'a-receber', permissao: ['ordens', 'visualizar'], exemplos: ['Quem está devendo?', 'Quem prometeu pagar?'],
    quando: t => {
      if (/\bnao (me )?(esta|estao|deve|devem|ta)\b/.test(t) || /\b(fornecedor\w*|aluguel|luz|boletos?|contas? (a pagar|fixas?))\b/.test(t)) return null;
      const promessa = /\bpromessas?\b|\bpromet(eu|eram|ido|idos|ida|idas)\b|\b(combin(ou|aram|ado|ados)|ficou|ficaram|marc(ou|aram))\b.*\b(pagar|pagamentos?)\b|\bpagamentos? (combinad|marcad|prometid|agendad)|\bquem (vai pagar|paga)\b|\bdatas? (de|do|para o|pro) pagamento\b|\bsem data (combinada|marcada)\b/.test(t);
      return promessa || /\b(deve|devem|devendo|devedor\w*|fiado|cobrancas?|inadimplent\w+)\b|\b(a|para|pra) receber\b|\bnao pag(ou|aram)\b|\bfalta\w*\b.*\bpagar\b|\b(aguardando|esperando|espera de|aguardam|esperam) (o |os |de )?pagamentos?\b|\bpagamentos? (atrasad|pendent|vencid|em aberto)/.test(t) ? { f: qualPromessa(t) || (promessa ? 'promessas' : null) } : null;
    },
    async responder({ api, admin, args }) {
      const { data } = await api.get('/ordens/cobrancas'), f = args.f, d = o => o.dias_ate_pagamento;
      const agora = new Date(), ateDomingo = (7 - agora.getDay()) % 7;
      const FILTROS = { promessas: ['com pagamento prometido', o => d(o) != null], vencidas: ['com a promessa vencida', o => d(o) < 0 && d(o) != null], hoje: ['com pagamento prometido para hoje', o => d(o) === 0],
        amanha: ['com pagamento prometido para amanhã', o => d(o) === 1], semana: ['com pagamento prometido até domingo', o => d(o) != null && d(o) >= 0 && d(o) <= ateDomingo], semdata: ['aguardando pagamento sem data combinada', o => d(o) == null] };
      const l = f && FILTROS[f] ? data.filter(FILTROS[f][1]) : data, vencidas = l.filter(o => o.situacao === 'atrasado').length, semData = data.filter(o => d(o) == null).length;
      const quando = o => (d(o) == null ? 'sem data combinada' : `prometeu pagar em ${fmt.data(o.data_pagamento_prometida)}${d(o) < 0 ? ` (venceu há ${n(-d(o), 'dia', 'dias')})` : d(o) === 0 ? ' (hoje)' : d(o) === 1 ? ' (amanhã)' : ''}`);
      return { texto: `${l.length ? n(l.length, 'OS', 'OS') : 'Nenhuma OS'} ${f && FILTROS[f] ? FILTROS[f][0] : 'aguardando pagamento'}${vencidas && f !== 'vencidas' ? `, ${vencidas} com a data vencida` : ''}.`,
        nota: f && FILTROS[f] && data.length > l.length ? `Ao todo, ${n(data.length, 'OS', 'OS')} aguardando pagamento${f === 'promessas' && semData ? `, ${semData} sem data combinada` : ''}.` : '',
        valores: admin && l.length ? [{ rotulo: 'Total a receber', valor: fmt.moeda(l.reduce((s, o) => s + (o.valor_total || 0), 0)), oculto: true }] : [],
        itens: l.map(o => itemOS(o, `${quando(o)}${admin ? ` · ${fmt.moeda(o.valor_total)}` : ''}`)),
        para: '/ordens?status=aguardando_pagamento', rotulo: 'Ver na tela' };
    },
  },
  {
    id: 'ranking', permissao: 'admin', exemplos: ['Qual o serviço mais feito?', 'Qual a peça mais usada?', 'Qual equipamento eu mais recebi?'],
    quando: t => {
      // "Qual marca, modelo e equipamento eu mais recebi?": o "Aparelhos e ranking" das Ordens de Serviço
      const por = [['tipo', /\b(aparelhos?|equipamentos?|tipos?)\b/], ['marca', /\bmarcas?\b/], ['modelo', /\bmodelos?\b/]].filter(([, re]) => re.test(t)).map(([x]) => x);
      const CHEGA = '(receb\\w*|cheg\\w*|entr(a|am|ou|aram)|aparec\\w*|vem|veio|vieram|traz\\w*|trouxe\\w*|consert\\w*|arrum\\w*|atend\\w*|comu(m|ns)|frequentes?|pego|pegamos)';
      if (por.length && !/\b(vend\w*|usad\w*|recentes?|antig\w*|parad\w*|tempo|tecnicos?|clientes?|dias?)\b/.test(t) && (new RegExp(`\\bmais\\b.*\\b${CHEGA}\\b|\\b${CHEGA} (o )?mais\\b`).test(t) || /\b(ranking|top)\b/.test(t))) return { tipo: 'aparelho', por, produto: /\bprodutos?\b/.test(t), p: periodoFalado(t) };
      if (!/\bmais\b.*\b(feit[oa]s?|fazem|faco|fazemos|faz|vend\w+|receb(i|emos|id[oa]s?)|usad[oa]s?|us[ao]|sai|saem|saiu|procurad[oa]s?|comu(m|ns)|realizad[oa]s?)\b|\b(vend\w+|sai|saem|faz|fazemos|us[ao]) mais\b|\bcampea\w*\b|\b(ranking|top)\b/.test(t)) return null;
      if (/\bservicos?\b|\breparos?\b|\bconsertos?\b/.test(t)) return { tipo: 'servico', p: periodoFalado(t) };
      if (/\bpecas?\b/.test(t)) return { tipo: 'produto', p: periodoFalado(t) };
      return /\bvend\w+\b|\bprodutos?\b|\bloja\b/.test(t) && !/\b(tecnico|cliente|usuario)s?\b/.test(t) ? { tipo: 'loja', p: periodoFalado(t) } : null;
    },
    async responder({ api, args }) {
      const p = args.p, esteMes = p?.tipo === 'mes' && p.chave === chaveMesLoja();
      if (p && !esteMes) return { texto: 'Do ranking eu só sei desde o início e o mês atual. Os outros períodos estão na tela.', para: { servico: '/servicos', produto: '/produtos', loja: '/loja', aparelho: '/ordens' }[args.tipo], rotulo: 'Abrir a tela' };
      if (args.tipo === 'loja') return rankingLoja(api, esteMes, p);
      if (args.tipo === 'aparelho') {
        const nomes = { tipo: 'Equipamento', marca: 'Marca', modelo: 'Modelo' }, desde = esteMes ? p.nome : 'desde o início', tela = { para: '/ordens', rotulo: 'Abrir Ordens de Serviço' };
        const r = await Promise.all(args.por.map(async x => [x, (await api.get(`/ordens/ranking-aparelhos?por=${x}&periodo=${esteMes ? 'mes' : 'tudo'}`)).data]));
        const nota = `OS novas pela data de entrada, sem retornos em garantia: ${desde}.`;
        // Empate no primeiro lugar: diz todos, não escolhe um
        const primeiro = l => { const e = l.filter(x => x.quantidade === l[0]?.quantidade); return !e.length ? 'nenhum no cadastro' : e.length > 3 ? `empate entre ${e.length}, com ${e[0].quantidade} OS cada` : `${e.map(x => x.nome).join(' e ')}, ${e[0].quantidade} OS${e.length > 1 ? ' cada' : ''}`; };
        if (r.length === 1 && !args.produto) {
          const [x, d] = r[0];
          return { ...tela, texto: `${nomes[x]} mais recebido: ${primeiro(d.lista)}.`.replace('Marca mais recebido', 'Marca mais recebida'), nota: `${nota}${d.sem ? ` ${d.sem} OS sem ${x} no cadastro.` : ''}`, itens: d.lista.map(o => ({ titulo: o.nome, detalhe: `${o.quantidade} OS`, para: '/ordens' })) };
        }
        const valores = r.map(([x, d]) => ({ rotulo: nomes[x], valor: primeiro(d.lista) }));
        if (args.produto) {
          const loja = await rankingLoja(api, esteMes, p), pecas = (await api.get(`/relatorios/ranking-itens?tipo=produto&periodo=${esteMes ? 'mes' : 'tudo'}`)).data.lista;
          valores.push({ rotulo: 'Produto mais vendido na Loja', valor: loja.itens ? `${loja.itens[0].titulo}, ${loja.itens[0].detalhe}` : 'nenhuma venda' }, { rotulo: 'Peça mais usada', valor: pecas.length ? `${pecas[0].nome}, ${pecas[0].quantidade} ${pecas[0].unidade}` : 'nenhuma' });
        }
        return { ...tela, texto: 'O que você mais recebeu:', fala: valores.map(v => `${v.rotulo}: ${v.valor}.`).join(' '), valores, nota };
      }
      const { lista } = (await api.get(`/relatorios/ranking-itens?tipo=${args.tipo}&periodo=${esteMes ? 'mes' : 'tudo'}`)).data, quando = esteMes ? p.nome : 'desde o início';
      if (!lista.length) return { texto: `Nenhuma OS entregue com ${args.tipo === 'servico' ? 'serviço' : 'peça'}: ${quando}.` };
      const qtd = x => (args.tipo === 'servico' ? `${x.quantidade} OS` : `${x.quantidade} ${x.unidade}`);
      const primeiros = lista.filter(x => x.quantidade === lista[0].quantidade);
      return { texto: primeiros.length > 1 ? `Empate no primeiro lugar entre ${primeiros.length}, com ${qtd(lista[0])}.` : `${lista[0].nome}: ${qtd(lista[0])}.`, nota: `Só OS entregues, ${quando}.`,
        itens: lista.map(x => ({ titulo: x.nome || 'sem nome', detalhe: qtd(x), para: args.tipo === 'servico' ? '/servicos' : `/produtos?busca=${encodeURIComponent(x.nome || '')}` })), para: args.tipo === 'servico' ? '/servicos' : '/produtos', rotulo: 'Abrir a tela' };
    },
  },
  {
    id: 'vendas-loja', permissao: 'admin', exemplos: ['Quanto a Loja vendeu hoje?', 'Vendas da Loja no mês'],
    quando: t => (/\b(vendas?|vendeu|vendemos|vendi|vendido)\b/.test(t) ? { p: periodoFalado(t) } : null),
    async responder({ api, args }) {
      const p = args.p || periodoFalado('mes');
      if (p.tipo !== 'hoje' && !(p.tipo === 'mes' && p.chave === chaveMesLoja())) return { texto: 'Das vendas da Loja eu só sei hoje e o mês atual. O resto está na tela da Loja.', para: '/loja', rotulo: 'Abrir a Loja' };
      const { data } = await api.get(`/loja/vendas?${p.tipo === 'hoje' ? 'dias=1' : 'periodo=mes'}`);
      const ok = data.filter(v => !v.desfeita_em), soma = c => ok.reduce((s, v) => s + (v[c] || 0), 0);
      const qtd = new Set(ok.map(v => v.grupo)).size;
      return { texto: `Loja, ${p.nome}: ${n(qtd, 'venda', 'vendas').toLowerCase()}.`, fala: `${n(qtd, 'venda', 'vendas')} na Loja. Os valores estão na tela.`,
        valores: [{ rotulo: 'Entrou', valor: fmt.moeda(soma('entrou')) }, { rotulo: 'Líquido da Loja', valor: fmt.moeda(soma('entrou') - soma('custo')) }], para: '/loja', rotulo: 'Abrir a Loja' };
    },
  },
  {
    id: 'os-entradas', permissao: ['ordens', 'visualizar'], exemplos: ['Quantas OS entraram hoje?', 'Quantas OS entraram este mês?'],
    quando: t => (/\b(os|aparelhos?|equipamentos?)\b/.test(t) && (/\b(entr(ou|aram|adas?)|cheg(ou|aram)|receb(i|emos|idas?))\b/.test(t) || (/\bquant/.test(t) && periodoFalado(t) && !/\b(abert|entreg|cancel|pront|atras)/.test(t))) ? { p: periodoFalado(t) } : null),
    async responder({ api, args }) {
      const p = args.p || periodoFalado('mes');
      if (p.tipo === 'outro') return SEM_PERIODO;
      const { data } = await api.get(`/ordens?periodo_inicio=${p.inicio}&periodo_fim=${p.fim}`);
      const novas = data.filter(o => !o.retorno), ret = data.length - novas.length;   // retorno em garantia não é OS nova
      return { texto: `${n(novas.length, 'OS nova', 'OS novas')}: ${p.nome}.${ret ? ` Mais ${ret} de retorno em garantia.` : ''}`, itens: data.map(o => itemOS(o, `${STATUS_LABELS[o.status]}${o.retorno ? ' · retorno' : ''}`)) };
    },
  },
  {
    id: 'dinheiro', permissao: 'admin', exemplos: ['Quanto entrou este mês?', 'Quanto entrou hoje?', 'Qual o líquido do mês passado?'],
    quando: t => (!/\bquem\b|\bjogo\b/.test(t) && /\b(entrou|faturou|faturei|faturamos|faturamento|liquido|lucr\w+|ganhei|ganhou|ganhamos|recebi|recebemos|dinheiro|bruto)\b|^quanto (que )?(deu|fizemos|fiz|rendeu|foi)\b(?=.*\b(hoje|ontem|semana|mes|dia)\b)|\b(no|em|do) caixa\b/.test(t) ? { p: periodoFalado(t) } : null),
    async responder({ api, args }) {
      const p = args.p || periodoFalado('mes');
      if (p.tipo === 'hoje') {
        const { data } = await api.get('/relatorios/dashboard');
        return { texto: 'Dinheiro das OS, hoje:', fala: 'O valor de hoje está na tela.', valores: [{ rotulo: 'Entrou hoje', valor: fmt.moeda(data.faturamento_hoje) }], para: '/relatorios', rotulo: 'Abrir Relatórios' };
      }
      if (p.tipo === 'ontem' || p.tipo === 'semana') {   // as mesmas OS do "Líquido do mês", só dos dias pedidos (a semana pode pegar dois meses da loja)
        const dia = s => new Date(...s.split('-').map((x, i) => Number(x) - (i === 1)));
        const chaves = [...new Set([chaveMesLoja(dia(p.inicio)), chaveMesLoja(dia(p.fim))])];
        const ordens = (await Promise.all(chaves.map(c => api.get(`/relatorios/caixa-mes?mes=${c}`)))).flatMap(r => r.data.ordens)
          .filter(o => { const d = String(o.pago_em).slice(0, 10); return d >= p.inicio && d <= p.fim; });
        const soma = c => ordens.reduce((s, o) => s + (o[c] || 0), 0);
        return { texto: `Dinheiro das OS, ${p.nome}:`, fala: 'Os valores estão na tela.', nota: 'Sem a Loja e sem aluguel e luz.',
          valores: [{ rotulo: 'Entrou', valor: fmt.moeda(soma('valor_total')) }, { rotulo: 'Custos das OS', valor: fmt.moeda(soma('custo_total')) }, { rotulo: 'Líquido', valor: fmt.moeda(soma('liquido')) }], para: '/relatorios', rotulo: 'Abrir Relatórios' };
      }
      if (p.tipo === 'ano') return FICHAS.find(f => f.id === 'relatorio').responder({ api, args: { p }, admin: true });
      if (p.tipo !== 'mes') return SEM_PERIODO;
      const { data } = await api.get(`/relatorios/caixa-mes?mes=${p.chave}`);
      return { texto: `Dinheiro das OS, ${infoMesLoja(p.chave).nome}:`, fala: 'Os valores estão na tela.', nota: `Mês da loja, ${p.nome.match(/\((.+)\)/)[1]}. Sem a Loja e sem aluguel e luz.`,
        valores: [{ rotulo: 'Entrou', valor: fmt.moeda(data.bruto) }, { rotulo: 'Custos das OS', valor: fmt.moeda(data.custos) }, { rotulo: 'Líquido do mês', valor: fmt.moeda(data.liquido) }], para: '/relatorios', rotulo: 'Abrir Relatórios' };
    },
  },
  {
    id: 'estoque-baixo', permissao: ['produtos', 'visualizar'], exemplos: ['O que está em falta no estoque?'],
    quando: t => !/\b(fazer|entregar|pagar)\b/.test(t) && /\b(estoque|pecas?|produtos?)\b.*\b(baixo|em falta|faltando|acab\w+|zer\w+|minimo|critico)\b|\b(falta|faltando|acabou|acabando|comprar)\b.*\b(estoque|pecas?)\b|^o que (esta |ta )?(faltando|falta|acabou|acabando|em falta)\b|\b(repor|reposicao)\b|\blista de compras?\b|\b(preciso|precisa|tem que|devo) comprar\b/.test(t) || null,
    async responder({ api }) {
      const { data } = await api.get('/relatorios/dashboard');
      const l = data.estoque_critico, falta = l.filter(p => p.estoque <= 0).length;
      return { texto: l.length ? `${nm(falta, 'item em falta', 'itens em falta')} e ${l.length - falta} com estoque baixo.` : 'Nenhuma peça em falta ou com estoque baixo.',
        itens: l.map(p => ({ titulo: p.nome, detalhe: `${p.estoque} em estoque · mínimo ${p.estoque_minimo}`, para: `/produtos?busca=${encodeURIComponent(p.nome)}` })), para: '/produtos', rotulo: 'Abrir Peças' };
    },
  },
  {
    id: 'produto', permissao: ['produtos', 'visualizar'], exemplos: ['Tem SSD no estoque?', 'Quanto custa a formatação?'],
    quando: frase => {
      const aVenda = / (?:para|pra|a) (?:vender|venda)$/, t = frase.replace(aVenda, '').replace(/^(?:(?:voces?|a gente|nos|eu|aqui|ainda|hoje|na loja|no estoque|a loja|nao) )*(?:tem|tinha|tinham|temos|tenho|ha|existe|existem|possui|possuimos|sobrou|sobraram|resta|restam|chegou) (?:ainda |aqui |ai |algum |alguma )*(?=\S)/, 'tem ').replace(/^(tem .+?) (?:ainda|aqui|disponivel|disponiveis|sobrando|guardad[oa]s?|pra venda)$/, '$1').replace(/^(tem .+?) em estoque$/, '$1 no estoque');
      let m = t.match(/\b(?:quanto (?:custa|e|ta|esta|sai|fica|cobr\w+)|precos?|valor)\b(?: (?:de|do|da|o|a|um|uma|por|pela|pelo|para|pra))* (.+)$/);
      if (m) return { termo: m[1], preco: true };
      m = t.match(/\bestoque (?:de|do|da) (.+)$/) || t.match(/\b(?:tem|temos|tenho|existe|quantos|quantas|procur\w+|busc\w+|ach\w+)\b (?:tem |temos )?(.+?) (?:no|em|na|nas|nos) (?:estoque|loja|pecas)$/)
        || t.match(/^(?:quantos|quantas) (.+?) (?:tem|temos|tenho)$/);
      if (!m) m = /\bos\b|\bclientes?\b|\bgarantia\b|\b(fazer|entregar|receber|avisar)\b/.test(t) ? null : t.match(/^(?:tem|temos|tenho|procur\w+) (.+)$/) || (aVenda.test(frase) ? [t, t] : null);
      if (/^(alguma |mais alguma )?coisa\b|\b(vencid|atrasad|pendent|pront|parad)[oae]?s?\b|^(algum |alguma )?(consertos?|servicos?|usuarios?|pagamentos?|contas?)\b/.test(m?.[1] || '') && !/\bestoque\b/.test(t)) return null;
      const termo = m?.[1].replace(/ (tem|temos|tenho)$/, '').replace(/^(?:um|uma|uns|umas|o|a|algum|alguma) (?=.)/, '');
      return termo && !/^(os|clientes?|orcamentos?|aparelhos?|equipamentos?)\b/.test(termo) ? { termo, preco: false } : null;
    },
    async responder({ api, args, pode }) {
      const veServicos = args.preco && pode('servicos', 'visualizar');
      const [pecas, loja, servicos] = await Promise.all([api.get('/produtos'), api.get('/loja'), veServicos ? api.get('/servicos?ativo=1') : { data: [] }]);
      const de = (r, onde, rota) => procurar(r.data, args.termo).map(p => ({ p, item: { titulo: p.nome, para: rota === '/servicos' ? rota : `${rota}?busca=${encodeURIComponent(p.nome)}`,
        detalhe: `${onde} · ${fmt.moeda(p.preco_venda ?? p.preco)}${p.estoque === undefined ? '' : ` · ${p.estoque} em estoque`}` } }));
      const achados = [...de(pecas, 'Peças', '/produtos'), ...de(loja, 'Loja', '/loja'), ...de(servicos, 'Serviço', '/servicos')];
      if (!achados.length) {
        // Nenhum igual: mostra os parecidos (pelo som ou por parte do nome), dizendo que não é igual
        const perto = [[pecas, 'Peças', '/produtos'], [loja, 'Loja', '/loja']].map(([r, onde, rota]) => ({ ...parecidos(r.data, args.termo), onde, rota }));
        const quais = perto.some(x => x.todas) ? perto.filter(x => x.todas) : perto;
        const itens = quais.flatMap(({ lista, onde, rota }) => lista.map(p => ({ titulo: p.nome, para: `${rota}?busca=${encodeURIComponent(p.nome)}`, detalhe: `${onde} · ${fmt.moeda(p.preco_venda ?? p.preco)} · ${p.estoque} em estoque` })));
        if (itens.length) return { texto: `Não achei "${args.termo}" igual no cadastro. ${itens.length === 1 ? 'O mais parecido' : 'Parecidos'}:`, fala: itens.length === 1 ? `Não achei igual. O mais parecido é ${itens[0].titulo}. Veja na tela.` : `Não achei igual. Veja os ${itens.length} parecidos na tela.`, itens };
      }
      if (!achados.length) return { texto: `Não achei "${args.termo}" ${veServicos ? 'nas peças, na Loja nem nos serviços' : 'nas peças nem na Loja'}.`, para: '/produtos', rotulo: 'Abrir Peças' };
      const um = achados.length === 1 && achados[0].p;
      const fala = um ? (args.preco ? `${um.nome}: ${fmt.moeda(um.preco_venda ?? um.preco)}.` : um.estoque > 0 ? `Tem. ${um.nome}: ${um.estoque} em estoque.` : `${um.nome} está em falta.`)
        : args.preco ? `Achei ${achados.length}. Os preços estão na tela.` : `Achei ${achados.length}, ${achados.filter(a => a.p.estoque > 0).length} com estoque.`;
      return { texto: fala, itens: achados.map(a => a.item) };
    },
  },
  {
    id: 'os-cliente', permissao: ['ordens', 'visualizar'], exemplos: ['Quais as OS do cliente Maria?'],
    quando: t => { const nome = nomeApos(t, '(?:os|aparelhos?|equipamentos?|orcamentos?|conserto|notebook|celular|computador|tablet) (?:do|da|de)'); return nome && { nome }; },
    async responder({ api, args }) {
      const r = args.cliente ? { cliente: args.cliente } : await escolherCliente(api, args.nome, 'os-cliente', args);
      if (r.resposta) return r.resposta;
      const { data } = await api.get(`/ordens?cliente_id=${r.cliente.id}`);
      const abertas = data.filter(o => !['entregue', 'sem_reparo', 'cancelado'].includes(o.status));
      return { texto: `${r.cliente.nome}: ${data.length} OS, ${abertas.length} ainda na loja ou a receber.`, fala: abertas.length === 1 ? `Uma em aberto: ${equip(abertas[0])}, ${STATUS_LABELS[abertas[0].status]}.` : `${data.length} OS, ${abertas.length} em aberto.`,
        itens: [...abertas, ...data.filter(o => !abertas.includes(o))].map(o => itemOS(o)), para: `/clientes/${r.cliente.id}`, rotulo: 'Abrir o cadastro' };
    },
  },
  {
    id: 'telefone', permissao: ['clientes', 'visualizar'], exemplos: ['Qual o telefone do cliente Maria?'],
    quando: t => { const nome = nomeApos(t, 'telefone|contato|zap|whatsapp|numero'); return nome && { nome }; },
    async responder({ api, args }) {
      const r = args.cliente ? { cliente: args.cliente } : await escolherCliente(api, args.nome, 'telefone', args);
      if (r.resposta) return r.resposta;
      const c = r.cliente;
      return { texto: c.telefone ? `${c.nome}: ${c.telefone}` : `${c.nome} está sem telefone no cadastro.`, fala: c.telefone ? 'O telefone está na tela.' : undefined, para: `/clientes/${c.id}`, rotulo: 'Abrir o cadastro' };
    },
  },
  {
    id: 'cliente', permissao: ['clientes', 'visualizar'], exemplos: ['Abrir o cadastro do cliente Maria'],
    quando: t => { if (/\b(aguardando|esperando)\b/.test(t)) return null; const nome = nomeApos(t, 'cadastro|ficha|cliente'); return nome && { nome }; },
    async responder({ api, args }) {
      const r = args.cliente ? { cliente: args.cliente } : await escolherCliente(api, args.nome, 'cliente', args);
      return r.resposta || { texto: `Abrindo o cadastro de ${r.cliente.nome}.`, para: `/clientes/${r.cliente.id}`, abrir: true };
    },
  },
  {
    id: 'clientes-total', permissao: ['clientes', 'visualizar'], exemplos: ['Quantos clientes temos?'],
    quando: t => /^(quantos|(o )?numero de|(o )?total de|(a )?quantidade de) clientes( (que )?(eu|a gente|nos|ja|a loja|loja|tem|temos|tenho|possuo|cadastrad[oa]s?|estao|no cadastro|na loja|ao todo|no total))*$/.test(t) || null,
    responder: async ({ api }) => ({ texto: `${(await api.get('/relatorios/dashboard')).data.total_clientes} clientes cadastrados.`, para: '/clientes', rotulo: 'Abrir Clientes' }),
  },
  {
    id: 'prontas', permissao: ['ordens', 'visualizar'], exemplos: ['Quais aparelhos estão prontos?'],
    quando: t => /\bpront[oa]s?\b|^(o que|quais|qual|quem|aparelhos?|os|tem)\b.*\b(entregar|ser entregues?)\b|\bfinalizad[oa]s?\b|\bretirad\w*\b|\bretirar\b|\bquem\b.*\bavisar\b/.test(t) || null,
    async responder({ api }) {
      const { data } = await api.get('/ordens/prontas'), faltam = data.filter(o => o.situacao !== 'avisado').length;
      const diz = { avisar: 'falta avisar o cliente', avisado: 'cliente já avisado', lembrar: 'avisado, mas não retirou: lembrar' };
      return { texto: data.length ? `${nm(data.length, 'aparelho pronto', 'aparelhos prontos')}, ${faltam} para avisar.` : 'Nenhum aparelho pronto esperando retirada.', itens: data.map(o => itemOS(o, diz[o.situacao])), para: '/ordens?status=finalizado', rotulo: 'Ver na tela' };
    },
  },
  {
    id: 'atrasadas', permissao: ['ordens', 'visualizar'], exemplos: ['Quais OS estão atrasadas?'],
    quando: t => /\batrasad[oa]s?\b|\b(fora|passou) do prazo\b|\bvencid[oa]s?\b/.test(t) || null,
    async responder({ api }) {
      const l = (await api.get('/ordens/abertas')).data.filter(o => o.data_previsao && o.data_previsao.slice(0, 10) < hojeISO() && !['finalizado', 'aguardando_pagamento'].includes(o.status));
      return { texto: l.length ? `${l.length} OS com a previsão de entrega vencida.` : 'Nenhuma OS com a previsão de entrega vencida.', itens: l.map(o => itemOS(o, `previsão ${fmt.data(o.data_previsao)} · ${STATUS_LABELS[o.status]}`)) };
    },
  },
  {
    id: 'orcamentos-envio', permissao: ['ordens', 'visualizar'], exemplos: ['Quais orçamentos faltam enviar?'],
    quando: t => {
      if (!/\borcamentos\b|\b(algum|qual|quantos|falta|quem|cliente) .*\borcamento\b/.test(t) || !/\b(envi|mand)\w+/.test(t) || /\d/.test(t) || /\bd[oa] (?!cliente)\w+$/.test(t)) return null;
      return { falta: /\b(falta|faltam|faltando|nao|sem|enviar|mandar|pendentes?|preciso|ainda)\b/.test(t) };
    },
    async responder({ api, args }) {
      const l = (await Promise.all(['orcamento', 'aguardando_cliente'].map(s => api.get(`/ordens?status=${s}`)))).flatMap(x => x.data);
      const os = (await Promise.all(l.map(o => api.get(`/ordens/${o.id}`)))).map(x => x.data).filter(o => o.valor_total > 0);
      const quais = os.filter(o => (args.falta ? !o.orcamento_enviado && !o.aprovacao : o.orcamento_enviado));
      return { texto: `${quais.length ? n(quais.length, 'orçamento', 'orçamentos') : 'Nenhum orçamento'} ${args.falta ? 'com valor e sem envio marcado' : `com envio marcado${os.length > quais.length ? `, de ${os.length} com valor` : ''}`}.`,
        itens: quais.map(o => itemOS(o, args.falta ? `entrou em ${fmt.data(o.data_entrada)}` : `${envioDe(o)} · ${aprovouTexto(o)}`)), para: '/ordens?status=orcamento', rotulo: 'Ver na tela' };
    },
  },
  {
    id: 'situacao', permissao: ['ordens', 'visualizar'], exemplos: ['Quais OS estão aguardando peça?', 'Quantos orçamentos temos?', 'OS em andamento'],
    quando: t => { const s = SITUACOES.find(([, re]) => re.test(t)); return s ? { status: s[0], p: periodoFalado(t) } : null; },
    async responder({ api, args }) {
      const { data } = await api.get(`/ordens?status=${args.status}`);
      return { texto: `${data.length || 'Nenhuma'} OS em "${STATUS_LABELS[args.status]}"${args.p ? ', contando desde o início' : ''}.`, fala: `${STATUS_LABELS[args.status]}: ${data.length || 'nenhuma'} OS${args.p ? ', desde o início' : ''}.`,
        itens: data.map(o => itemOS(o, `entrou em ${fmt.data(o.data_entrada)}`)), para: `/ordens?status=${args.status}`, rotulo: 'Ver na tela' };
    },
  },
  {
    id: 'abertas', permissao: ['ordens', 'visualizar'], exemplos: ['Quais OS estão abertas?'],
    quando: t => /\b(os|aparelhos?|equipamentos?|servicos?|consertos?|coisa|o que)\b.*\b(abert[oa]s?|pendentes?|parad[oa]s?)\b|^(tem|temos|tenho|existe)( algum| alguma| mais)? os$|^(lista(r)? d[eao]s? |minhas |todas as )os$|^servicos (de|para|pra) hoje$|\bem aberto\b|\b(tem|tenho|temos|falta|ha)\b.*\b(pra|para|que|a) fazer\b|\bfalta fazer\b|^quantas os( (tem|temos|tenho|estao|na loja|ha))*$/.test(t) || null,
    async responder({ api }) {
      const { data } = await api.get('/ordens/abertas');
      const l = data.filter(o => o.status !== 'finalizado'), prontas = data.length - l.length;   // mesmo número do Painel
      return { texto: `${n(l.length, 'OS em aberto', 'OS em aberto')}${prontas ? `, e mais ${prontas} ${prontas === 1 ? 'pronta' : 'prontas'} para retirada` : ''}.`, nota: l.length > 1 ? 'Da mais parada para a mais nova.' : '', itens: l.map(o => itemOS(o)), para: '/ordens?status=ativas', rotulo: 'Ver na tela' };
    },
  },
];

// Falou só o nome ("chip bios"): é um produto se TODAS as palavras estão num cadastro. Usado quando nenhuma ficha entendeu.
// solta = aceita também só parte do nome ("conector de carga" mostra os conectores); use quando não há outra sugestão.
export async function produtoFalado(api, frase, solta) {
  const t = frase.replace(/^(?:(?:eu|me|quero|queria|preciso|pode|ver|veja|ve|mostra|mostrar|mostre|procura|procurar|procure|busca|buscar|busque|acha|achar|ache|encontra|encontrar|consulta|consultar|abre|abrir|de|do|da|o|a|os|as|um|uma|por|se|tem|ai|pra mim|produto|produtos|peca|pecas) )+(?=\S)/, '')
    .replace(/(?: (?:aqui|ai|ainda|pra mim|(?:na|da|no|do|nas|das|em) (?:loja|estoque|pecas|produtos)))+$/, '');
  if (t.split(' ').length > 6 || t.length < 2 || /^(loja|estoque|pecas?|produtos?)$/.test(t) && t === frase) return null;
  const listas = (await Promise.all([api.get('/produtos'), api.get('/loja')])).map(r => r.data);
  const serve = listas.some(l => procurar(l, t).length || parecidos(l, t).todas)
    || (solta && t.split(' ').length < 5 && t.split(' ')[0].length > 3 && listas.some(l => procurar(l, t.split(' ')[0]).length));
  return serve || (solta && ehNomeDePeca(t)) ? { termo: t, preco: false } : null;
}
export function temAcesso(exige, { usuario, pode }) {
  return !exige || (exige === 'admin' ? usuario?.perfil === 'admin' : pode(exige[0], exige[1]));
}
export const fichasDe = ctx => FICHAS.filter(f => temAcesso(f.permissao, ctx));
