// ============================================================
//  MEI: teto do ano, outras receitas e dados para o contador (Versão 10.1)
//  As regras da lei ficam em src/utils/mei.js.
//  - Ano de janeiro a dezembro.
//  - A receita conta no dia em que o serviço foi entregue, mesmo que o cliente pague depois.
//    Por isso "Aguardando pagamento" já entra aqui (nos outros relatórios só entra quando paga).
//  - Dinheiro de antes da abertura do CNPJ fica fora do teto e aparece separado.
// ============================================================
import db from '../banco.js';
import { Router } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { INICIO_LOJA } from '../previsao.js';
import { lerContas } from './lembretes-contas.js';
import { sqDataRecebimento, sqRecebido, RECEBEU, PAGA, sqFatorDesconto } from './relatorios.js';
import { situacaoMEI, declaracaoPendente, ehCNPJ } from '../../utils/mei.js';

const router = Router();
router.use(autenticar);
router.use(apenasAdmin);   // um por vez: o router daqui só aceita uma função em cada use()

const CHAVE = 'mei_config';
const centavos = v => Math.round((Number(v) || 0) * 100) / 100;
const dataValida = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(`${s}T00:00:00`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

// { data_abertura, conta_pix: 'cnpj'|'cpf'|'', empregado: { ano: true|false }, entregues: { ano: 'AAAA-MM-DD' } }
function lerConfig() {
  let c = {};
  try { c = JSON.parse(db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(CHAVE)?.valor || '{}') || {}; } catch (_) {}
  return { data_abertura: c.data_abertura || '', conta_pix: c.conta_pix || '', empregado: c.empregado || {}, entregues: c.entregues || {} };
}
// Sem a data informada, usa o começo da loja no ponto: dá o teto menor, que é o mais seguro para o alerta
const aberturaDe = c => c.data_abertura || INICIO_LOJA;

// Dia em que o serviço foi entregue: quando entrou em "Aguardando pagamento" (se depois só foi paga); senão, o dia do pagamento
const sqDataServico = `COALESCE((SELECT datetime(MIN(julianday(h.inicio)), 'localtime') FROM os_status_historico h
  WHERE h.ordem_id = os.id AND h.status = 'aguardando_pagamento' AND os.status IN ('entregue','aguardando_pagamento')
    AND julianday(h.inicio) > COALESCE((SELECT MAX(julianday(x.inicio)) FROM os_status_historico x
      WHERE x.ordem_id = os.id AND x.status NOT IN ('aguardando_pagamento','entregue')), 0)), ${sqDataRecebimento})`;

const A_RECEBER = `os.status = 'aguardando_pagamento'`;
const COM_ITENS = `(${PAGA} OR ${A_RECEBER})`;
const somaItens = (cond, valor) => `COALESCE((SELECT SUM(${valor}) FROM itens_os i WHERE i.ordem_id = os.id AND ${cond}), 0)`;

// Todas as OS com dinheiro, já com a parte de peças (comércio) e de serviço separadas, com o desconto dividido
function lerOrdens() {
  return db.prepare(`
    SELECT os.id, os.numero, os.status, c.nome AS cliente_nome, c.cpf_cnpj AS cliente_doc, os.forma_pagamento,
           date(${sqDataServico}) AS data, CASE WHEN ${A_RECEBER} THEN NULL ELSE date(${sqDataRecebimento}) END AS pago_em,
           CASE WHEN ${A_RECEBER} THEN os.valor_total ELSE ${sqRecebido} END AS valor,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo = 'produto'`, 'i.valor_total')} * ${sqFatorDesconto} ELSE 0 END AS pecas,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo = 'produto'`, 'i.valor_custo * i.quantidade')} ELSE 0 END AS custo_pecas,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo <> 'produto'`, 'i.valor_custo * i.quantidade')} + COALESCE(os.custo_mao_obra, 0) ELSE 0 END AS custo_servicos
      FROM ordens_servico os LEFT JOIN clientes c ON c.id = os.cliente_id
     WHERE ${RECEBEU} OR ${A_RECEBER}
     ORDER BY data, os.id
  `).all().filter(o => o.valor > 0).map(o => {
    const valor = centavos(o.valor), comercio = Math.min(valor, centavos(o.pecas));
    return { ...o, valor, comercio, servico: centavos(valor - comercio), a_receber: !o.pago_em };
  });
}
const lerReceitas = () => db.prepare('SELECT id, data, descricao, tipo, valor, forma_pagamento FROM mei_receitas ORDER BY data, id').all();

const noAno = (l, ano, abertura) => l.data && Number(l.data.slice(0, 4)) === ano && l.data >= abertura;
function porMes(ano, abertura, ordens, receitas) {
  const m = Array(12).fill(0);
  [...ordens, ...receitas].filter(l => noAno(l, ano, abertura)).forEach(l => { m[Number(l.data.slice(5, 7)) - 1] += l.valor; });
  return m.map(centavos);
}

// GET /api/mei/resumo — só a situação do ano atual e a declaração pendente (aviso do Painel e dos Relatórios)
router.get('/resumo', (req, res) => {
  const cfg = lerConfig(), abertura = aberturaDe(cfg), ano = new Date().getFullYear();
  const atual = situacaoMEI(ano, abertura, porMes(ano, abertura, lerOrdens(), lerReceitas()));
  // No começo do ano, o excesso do ano que terminou ainda precisa ser comunicado
  const declaracao = declaracaoPendente(abertura, cfg.entregues);
  const anterior = declaracao ? situacaoMEI(ano - 1, abertura, porMes(ano - 1, abertura, lerOrdens(), lerReceitas())) : null;
  res.json({ atual, declaracao, anterior: anterior?.nivel.startsWith('passou') ? anterior : null, data_confirmada: !!cfg.data_abertura });
});

// GET /api/mei?ano=2026 — tudo do ano, para a tela e para o documento do contador
router.get('/', (req, res) => {
  const cfg = lerConfig(), abertura = aberturaDe(cfg), hoje = new Date().getFullYear();
  const primeiro = Math.min(hoje, Number(abertura.slice(0, 4)));
  const ano = Math.min(hoje, Math.max(primeiro, parseInt(req.query.ano, 10) || hoje));
  const todas = lerOrdens(), receitasTodas = lerReceitas();
  const ordens = todas.filter(o => noAno(o, ano, abertura)), receitas = receitasTodas.filter(r => noAno(r, ano, abertura));

  const meses = Array.from({ length: 12 }, () => ({ servico: 0, comercio: 0, total: 0, pix_valor: 0, pix_qtd: 0 }));
  const formas = {};
  const somar = (l, serv, com, forma) => {
    const m = meses[Number(l.data.slice(5, 7)) - 1];
    m.servico = centavos(m.servico + serv); m.comercio = centavos(m.comercio + com); m.total = centavos(m.total + l.valor);
    const f = (formas[forma] ||= { forma, qtd: 0, total: 0 });
    f.qtd++; f.total = centavos(f.total + l.valor);
  };
  const nomeForma = f => String(f || '').trim() || 'Não informado';
  ordens.forEach(o => somar(o, o.servico, o.comercio, o.a_receber ? 'Ainda não recebido' : nomeForma(o.forma_pagamento)));
  receitas.forEach(r => somar(r, r.tipo === 'servico' ? r.valor : 0, r.tipo === 'comercio' ? r.valor : 0, nomeForma(r.forma_pagamento)));
  // Pix: conta no mês em que o dinheiro caiu
  [...todas.map(o => ({ d: o.pago_em, f: o.forma_pagamento, v: o.valor })), ...receitasTodas.map(r => ({ d: r.data, f: r.forma_pagamento, v: r.valor }))]
    .filter(p => p.d && Number(p.d.slice(0, 4)) === ano && /^pix$/i.test(String(p.f || '').trim()))
    .forEach(p => { const m = meses[Number(p.d.slice(5, 7)) - 1]; m.pix_valor = centavos(m.pix_valor + p.v); m.pix_qtd++; });

  const soma = (l, k) => centavos(l.reduce((s, x) => s + (x[k] || 0), 0));
  const antes = [...todas, ...receitasTodas].filter(l => l.data && Number(l.data.slice(0, 4)) === ano && l.data < abertura);
  res.json({
    ano, anos: Array.from({ length: hoje - primeiro + 1 }, (_, i) => hoje - i),
    config: cfg, abertura, data_confirmada: !!cfg.data_abertura,
    situacao: situacaoMEI(ano, abertura, meses.map(m => m.total)),
    meses, servico: soma(meses, 'servico'), comercio: soma(meses, 'comercio'), total: soma(meses, 'total'),
    formas: Object.values(formas).sort((a, b) => b.total - a.total),
    a_receber: soma(ordens.filter(o => o.a_receber), 'valor'),
    antes_abertura: { qtd: antes.length, total: soma(antes, 'valor') },
    ordens, receitas, receitas_fora: receitasTodas.filter(r => Number(r.data.slice(0, 4)) === ano && r.data < abertura),
    clientes_cnpj: ordens.filter(o => ehCNPJ(o.cliente_doc)),
    custos: { pecas: soma(ordens, 'custo_pecas'), servicos: soma(ordens, 'custo_servicos') },
    contas_fixas: lerContas().filter(c => (parseFloat(c.valor) || 0) > 0).map(c => ({ nome: c.nome, valor: parseFloat(c.valor) })),
  });
});

// PUT /api/mei/config — { data_abertura?, conta_pix?, ano?, empregado?, entregue? } (só muda o que vier)
router.put('/config', (req, res) => {
  const b = req.body || {}, c = lerConfig();
  const hoje = new Date(), hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  if (b.data_abertura !== undefined) {
    if (!dataValida(b.data_abertura) || b.data_abertura > hojeISO || b.data_abertura < '2009-07-01') return res.status(400).json({ erro: 'Confira a data de abertura do CNPJ.' });
    c.data_abertura = b.data_abertura;
  }
  if (b.conta_pix !== undefined) c.conta_pix = ['cnpj', 'cpf'].includes(b.conta_pix) ? b.conta_pix : '';
  const ano = parseInt(b.ano, 10);
  if (ano) {
    if (b.empregado === true || b.empregado === false) c.empregado = { ...c.empregado, [ano]: b.empregado };
    if (b.entregue !== undefined) {
      c.entregues = { ...c.entregues };
      if (b.entregue) c.entregues[ano] = hojeISO; else delete c.entregues[ano];
    }
  }
  db.prepare('INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES (?, ?)').run(CHAVE, JSON.stringify(c));
  res.json(c);
});

// Outras receitas: venda ou serviço da loja sem OS
router.post('/receitas', (req, res) => {
  const { data, descricao, tipo, valor, forma_pagamento } = req.body || {};
  const v = centavos(valor), d = String(descricao || '').trim();
  if (!dataValida(data)) return res.status(400).json({ erro: 'Informe a data.' });
  if (!d) return res.status(400).json({ erro: 'Escreva o que foi vendido ou feito.' });
  if (!(v > 0)) return res.status(400).json({ erro: 'Informe o valor.' });
  const r = db.prepare('INSERT INTO mei_receitas (data, descricao, tipo, valor, forma_pagamento, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(data, d.slice(0, 200), tipo === 'comercio' ? 'comercio' : 'servico', v, forma_pagamento || null, req.usuario?.id ?? null);
  res.status(201).json({ id: r.lastInsertRowid });
});
router.delete('/receitas/:id', (req, res) => {
  const r = db.prepare('DELETE FROM mei_receitas WHERE id = ?').run(req.params.id);
  if (!r.changes) return res.status(404).json({ erro: 'Lançamento não encontrado.' });
  res.json({ ok: true });
});

export default router;
