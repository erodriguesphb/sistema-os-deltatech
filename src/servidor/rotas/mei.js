// ============================================================
//  MEI: teto do ano, outras receitas e dados para o contador (Versão 10.1)
//  As regras da lei ficam em src/utils/mei.js.
//  - Ano de janeiro a dezembro.
//  - A receita conta no dia em que o serviço foi entregue, mesmo que o cliente pague depois.
//    Por isso "Aguardando pagamento" já entra aqui (nos outros relatórios só entra quando paga).
//  - Só conta a partir de INICIO_LOJA (22/10/2026). O que é de antes não existe para o MEI (regra do dono em 27/12/2026).
//    O teto é calculado pela abertura do CNPJ (24/10/2026). O que entrou nos 2 dias entre as datas conta, com aviso ao contador.
// ============================================================
import db from '../banco.js';
import { Router } from '../roteador.js';
import { planejar, aplicar } from '../notaPdf.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { INICIO_LOJA } from '../previsao.js';
import { lerContas } from './lembretes-contas.js';
import { sqDataRecebimento, sqRecebido, RECEBEU, PAGA, sqFatorDesconto } from './relatorios.js';
import { ABERTURA_CNPJ, situacaoMEI, declaracaoPendente, ehCNPJ, cnpjValido, formatarCNPJ } from '../../utils/mei.js';

const router = Router();
router.use(autenticar);
router.use(apenasAdmin);   // um por vez: o router daqui só aceita uma função em cada use()

const CHAVE = 'mei_config';
const centavos = v => Math.round((Number(v) || 0) * 100) / 100;
const dataValida = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(`${s}T00:00:00`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

// { conta_pix: 'cnpj'|'cpf'|'', empregado: { ano: true|false }, entregues: { ano: 'AAAA-MM-DD' } }
function lerConfig() {
  let c = {};
  try { c = JSON.parse(db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(CHAVE)?.valor || '{}') || {}; } catch (_) {}
  return { conta_pix: c.conta_pix || '', empregado: c.empregado || {}, entregues: c.entregues || {} };
}

// Dia em que o serviço foi entregue: a data de saída da OS (10.8). Sem ela: quando entrou em "Aguardando pagamento" (se depois só foi paga); senão, o dia do pagamento
// Passou por "Aguardando pagamento": o aparelho saiu quando entrou nesse status. Nas OS antigas, a data de saída foi
// trocada pela do pagamento; por isso vale a mais antiga das duas, a não ser que a saída tenha sido corrigida à mão.
const sqSaida = `(CASE WHEN COALESCE(os.data_saida, '') = '' THEN NULL WHEN os.data_saida LIKE '%Z' THEN datetime(os.data_saida, 'localtime') ELSE datetime(os.data_saida) END)`;
const sqSaiuDevendo = `(SELECT datetime(MIN(julianday(h.inicio)), 'localtime') FROM os_status_historico h
  WHERE h.ordem_id = os.id AND h.status = 'aguardando_pagamento' AND os.status IN ('entregue','aguardando_pagamento')
    AND julianday(h.inicio) > COALESCE((SELECT MAX(julianday(x.inicio)) FROM os_status_historico x
      WHERE x.ordem_id = os.id AND x.status NOT IN ('aguardando_pagamento','entregue')), 0))`;
const sqSaidaCorrigida = `EXISTS (SELECT 1 FROM os_datas_fechamento df WHERE df.ordem_id = os.id AND df.status = os.status AND df.saida = os.data_saida)`;
const sqDataServico = `(CASE WHEN ${sqSaida} IS NOT NULL AND ${sqSaidaCorrigida} THEN ${sqSaida}
  ELSE COALESCE(MIN(${sqSaida}, ${sqSaiuDevendo}), ${sqSaida}, ${sqSaiuDevendo}, ${sqDataRecebimento}) END)`;

const A_RECEBER = `os.status = 'aguardando_pagamento'`;
const COM_ITENS = `(${PAGA} OR ${A_RECEBER})`;
const somaItens = (cond, valor) => `COALESCE((SELECT SUM(${valor}) FROM itens_os i WHERE i.ordem_id = os.id AND ${cond}), 0)`;

// Todas as OS com dinheiro, já com a parte de peças (comércio) e de serviço separadas, com o desconto dividido
function lerOrdens() {
  return db.prepare(`
    SELECT os.id, os.numero, os.status, c.nome AS cliente_nome, c.cpf_cnpj AS cliente_doc, os.forma_pagamento,
           nf.empresa AS nf_empresa, nf.cnpj AS nf_cnpj, nf.numero AS nf_numero, nf.emitida_em AS nf_data,
           date(${sqDataServico}) AS data, CASE WHEN ${A_RECEBER} THEN NULL ELSE date(${sqDataRecebimento}) END AS pago_em,
           CASE WHEN ${A_RECEBER} THEN os.valor_total ELSE ${sqRecebido} END AS valor,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo = 'produto'`, 'i.valor_total')} * ${sqFatorDesconto} ELSE 0 END AS pecas,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo = 'produto'`, 'i.valor_custo * i.quantidade')} ELSE 0 END AS custo_pecas,
           CASE WHEN ${COM_ITENS} THEN ${somaItens(`i.tipo <> 'produto'`, 'i.valor_custo * i.quantidade')} + COALESCE(os.custo_mao_obra, 0) ELSE 0 END AS custo_servicos
      FROM ordens_servico os LEFT JOIN clientes c ON c.id = os.cliente_id
      LEFT JOIN os_nota_empresa nf ON nf.ordem_id = os.id
     WHERE ${RECEBEU} OR ${A_RECEBER}
     ORDER BY data, os.id
  `).all().filter(o => o.valor > 0).map(o => {
    const valor = centavos(o.valor), comercio = Math.min(valor, centavos(o.pecas));
    return { ...o, valor, comercio, servico: centavos(valor - comercio), a_receber: !o.pago_em };
  });
}
const lerReceitas = () => db.prepare('SELECT id, data, descricao, tipo, valor, forma_pagamento FROM mei_receitas ORDER BY data, id').all();

const noAno = (l, ano) => l.data && Number(l.data.slice(0, 4)) === ano && l.data >= INICIO_LOJA;
function porMes(ano, ordens, receitas) {
  const m = Array(12).fill(0);
  [...ordens, ...receitas].filter(l => noAno(l, ano)).forEach(l => { m[Number(l.data.slice(5, 7)) - 1] += l.valor; });
  return m.map(centavos);
}

// GET /api/mei/resumo — só a situação do ano atual e a declaração pendente (aviso do Painel e dos Relatórios)
router.get('/resumo', (req, res) => {
  const cfg = lerConfig(), ano = new Date().getFullYear(), ordens = lerOrdens(), receitas = lerReceitas();
  const atual = situacaoMEI(ano, ABERTURA_CNPJ, porMes(ano, ordens, receitas));
  // No começo do ano, o excesso do ano que terminou ainda precisa ser comunicado
  const declaracao = declaracaoPendente(ABERTURA_CNPJ, cfg.entregues);
  const anterior = declaracao ? situacaoMEI(ano - 1, ABERTURA_CNPJ, porMes(ano - 1, ordens, receitas)) : null;
  res.json({ atual, declaracao, anterior: anterior?.nivel.startsWith('passou') ? anterior : null });
});

// GET /api/mei?ano=2026 — tudo do ano, para a tela e para o documento do contador
router.get('/', (req, res) => {
  const cfg = lerConfig(), hoje = new Date().getFullYear();
  const primeiro = Math.min(hoje, Number(INICIO_LOJA.slice(0, 4)));
  const ano = Math.min(hoje, Math.max(primeiro, parseInt(req.query.ano, 10) || hoje));
  const todas = lerOrdens(), receitasTodas = lerReceitas();
  const ordens = todas.filter(o => noAno(o, ano)), receitas = receitasTodas.filter(r => noAno(r, ano));

  const meses = Array.from({ length: 12 }, () => ({ servico: 0, comercio: 0, total: 0, servico_nota: 0, pix_valor: 0, pix_qtd: 0 }));
  const formas = {};
  const somar = (l, serv, com, forma) => {
    const m = meses[Number(l.data.slice(5, 7)) - 1];
    m.servico = centavos(m.servico + serv); m.comercio = centavos(m.comercio + com); m.total = centavos(m.total + l.valor);
    const f = (formas[forma] ||= { forma, qtd: 0, total: 0 });
    f.qtd++; f.total = centavos(f.total + l.valor);
  };
  const nomeForma = f => String(f || '').trim() || 'Não informado';
  ordens.forEach(o => somar(o, o.servico, o.comercio, o.a_receber ? 'Ainda não recebido' : nomeForma(o.forma_pagamento)));
  // A nota registrada na OS é de serviço (NFS-e): a parte de peças continua como "sem documento fiscal"
  ordens.filter(o => o.nf_empresa).forEach(o => { const m = meses[Number(o.data.slice(5, 7)) - 1]; m.servico_nota = centavos(m.servico_nota + o.servico); });
  receitas.forEach(r => somar(r, r.tipo === 'servico' ? r.valor : 0, r.tipo === 'comercio' ? r.valor : 0, nomeForma(r.forma_pagamento)));
  // Pix: conta no mês em que o dinheiro caiu
  [...todas.map(o => ({ d: o.pago_em, f: o.forma_pagamento, v: o.valor })), ...receitasTodas.map(r => ({ d: r.data, f: r.forma_pagamento, v: r.valor }))]
    .filter(p => noAno({ data: p.d }, ano) && /^pix$/i.test(String(p.f || '').trim()))
    .forEach(p => { const m = meses[Number(p.d.slice(5, 7)) - 1]; m.pix_valor = centavos(m.pix_valor + p.v); m.pix_qtd++; });

  const soma = (l, k) => centavos(l.reduce((s, x) => s + (x[k] || 0), 0));
  const antes = [...ordens, ...receitas].filter(l => l.data < ABERTURA_CNPJ);
  res.json({
    ano, anos: Array.from({ length: hoje - primeiro + 1 }, (_, i) => hoje - i),
    config: cfg, abertura: ABERTURA_CNPJ,
    situacao: situacaoMEI(ano, ABERTURA_CNPJ, meses.map(m => m.total)),
    meses, servico: soma(meses, 'servico'), comercio: soma(meses, 'comercio'), total: soma(meses, 'total'),
    formas: Object.values(formas).sort((a, b) => b.total - a.total),
    a_receber: soma(ordens.filter(o => o.a_receber), 'valor'),
    antes_cnpj: { qtd: antes.length, total: soma(antes, 'valor') },
    ordens, receitas,
    clientes_cnpj: ordens.filter(o => o.nf_empresa || ehCNPJ(o.cliente_doc)),
    custos: { pecas: soma(ordens, 'custo_pecas'), servicos: soma(ordens, 'custo_servicos') },
    contas_fixas: lerContas().filter(c => (parseFloat(c.valor) || 0) > 0).map(c => ({ nome: c.nome, valor: parseFloat(c.valor) })),
  });
});

// PUT /api/mei/config — { conta_pix?, ano?, empregado?, entregue? } (só muda o que vier)
router.put('/config', (req, res) => {
  const b = req.body || {}, c = lerConfig();
  const hoje = new Date(), hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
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

function gravarNota(ordemId, n, usuarioId) {
  db.prepare(`INSERT INTO os_nota_empresa (ordem_id, empresa, cnpj, numero, emitida_em, usuario_id, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ordem_id) DO UPDATE SET empresa = excluded.empresa, cnpj = excluded.cnpj, numero = excluded.numero,
      emitida_em = excluded.emitida_em, usuario_id = excluded.usuario_id, criado_em = excluded.criado_em`)
    .run(ordemId, n.empresa, n.cnpj ? formatarCNPJ(n.cnpj) : null, n.numero || null, n.emitida_em || null, usuarioId ?? null, new Date().toISOString());
}

// Nota lida do PDF { nota, ordem_id, todas }: a prévia mostra o que vai mudar, e a outra grava (src/servidor/notaPdf.js)
router.post('/nota-pdf/previa', (req, res) => {
  const r = planejar(req.body?.nota, req.body?.ordem_id, req.body?.todas);
  if (r.erro) return res.status(400).json(r);
  res.json(r);
});
router.post('/nota-pdf', (req, res) => {
  const r = aplicar(req.body?.nota, req.body?.ordem_id, req.body?.todas, req.usuario?.id, gravarNota);
  if (r.erro) return res.status(400).json(r);
  res.json(r);
});

// Nota fiscal emitida para empresa. Preenchida à mão, não muda o cliente da OS (caso da OS-2026-0017: OS no nome da pessoa, nota para a empresa).
router.put('/notas/:ordemId', (req, res) => {
  const b = req.body || {}, texto = (v, n) => String(v || '').trim().slice(0, n);
  const empresa = texto(b.empresa, 150), numero = texto(b.numero, 60);
  if (!db.prepare('SELECT 1 FROM ordens_servico WHERE id = ?').get(req.params.ordemId)) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (!empresa) return res.status(400).json({ erro: 'Informe o nome da empresa.' });
  if (b.cnpj && !cnpjValido(b.cnpj)) return res.status(400).json({ erro: 'Esse CNPJ não confere. Veja os números na nota.' });
  if (b.emitida_em && !dataValida(b.emitida_em)) return res.status(400).json({ erro: 'Confira a data da nota.' });
  gravarNota(req.params.ordemId, { empresa, cnpj: b.cnpj, numero, emitida_em: b.emitida_em }, req.usuario?.id);
  res.json({ ok: true });
});
router.delete('/notas/:ordemId', (req, res) => {
  const r = db.prepare('DELETE FROM os_nota_empresa WHERE ordem_id = ?').run(req.params.ordemId);
  if (!r.changes) return res.status(404).json({ erro: 'Nota não encontrada.' });
  res.json({ ok: true });
});

const diaDeHoje = () => { const h = new Date(); return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`; };
// Outras receitas: venda ou serviço da loja sem OS
router.post('/receitas', (req, res) => {
  const { data, descricao, tipo, valor, forma_pagamento } = req.body || {};
  const v = centavos(valor), d = String(descricao || '').trim();
  if (!dataValida(data)) return res.status(400).json({ erro: 'Informe a data.' });
  if (data < INICIO_LOJA) return res.status(400).json({ erro: 'A loja abriu em 22/10/2026. Antes disso não conta.' });
  if (data > diaDeHoje()) return res.status(400).json({ erro: 'A data não pode ser no futuro.' });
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
export { sqDataServico };
