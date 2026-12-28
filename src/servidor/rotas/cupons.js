import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import C from '../cupons.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';

const router = Router();
router.use(autenticar);

const ver     = exigirPermissao('cupons', 'visualizar');
const criar   = exigirPermissao('cupons', 'criar');
const editar  = exigirPermissao('cupons', 'editar');
const excluir = exigirPermissao('cupons', 'excluir');
const aplicar = exigirPermissao('cupons_os', 'editar');

// Lista enriquecida: usos, situação, nome do cliente, texto do desconto
function enriquecer(linhas) {
  return linhas.map(c => ({ ...c, situacao: C.situacao(c, c.usos), texto_desconto: C.textoDesconto(c) }));
}
const SQL_LISTA = `
  SELECT c.*,
         (SELECT COUNT(*) FROM cupom_usos u WHERE u.cupom_id = c.id) AS usos,
         (SELECT COALESCE(SUM(u.valor_desconto),0) FROM cupom_usos u WHERE u.cupom_id = c.id) AS total_descontado,
         cl.nome AS cliente_nome, ind.nome AS indicador_nome
  FROM cupons c
  LEFT JOIN clientes cl  ON cl.id  = c.cliente_id
  LEFT JOIN clientes ind ON ind.id = c.indicador_cliente_id
`;

// ─── Configuração das automações ─────────────────────────────────────────────
router.get('/config', ver, (req, res) => res.json(C.lerConfig()));

router.put('/config', apenasAdmin, (req, res) => {
  const b = req.body || {};
  const atual = C.lerConfig();
  const modelo = (m, base) => {
    const tipo = m?.tipo === 'fixo' ? 'fixo' : 'percentual';
    let valor = Math.max(0, parseFloat(m?.valor) || 0);
    if (tipo === 'percentual') valor = Math.min(100, valor);
    return {
      ...base, tipo, valor,
      validade_dias: Math.max(1, parseInt(m?.validade_dias, 10) || base.validade_dias),
      aplica_sobre: ['total', 'mao_obra', 'pecas', 'servicos'].includes(m?.aplica_sobre) ? m.aplica_sobre : 'total',
      desconto_maximo: parseFloat(m?.desconto_maximo) > 0 ? parseFloat(m.desconto_maximo) : null,
      valor_minimo: parseFloat(m?.valor_minimo) > 0 ? parseFloat(m.valor_minimo) : null,
    };
  };
  const nova = {
    acumular_desconto_manual: b.acumular_desconto_manual !== false,
    fidelidade:  { ...modelo(b.fidelidade, atual.fidelidade), ativo: !!b.fidelidade?.ativo },
    retorno:     modelo(b.retorno, atual.retorno),
    aniversario: modelo(b.aniversario, atual.aniversario),
    pessoal:     modelo(b.pessoal, atual.pessoal),
    indicacao: {
      ativo: !!b.indicacao?.ativo,
      tipo: b.indicacao?.tipo === 'fixo' ? 'fixo' : 'percentual',
      valor: Math.max(0, parseFloat(b.indicacao?.valor) || 0),
      recompensa_tipo: b.indicacao?.recompensa_tipo === 'percentual' ? 'percentual' : 'fixo',
      recompensa_valor: Math.max(0, parseFloat(b.indicacao?.recompensa_valor) || 0),
      validade_dias: Math.max(1, parseInt(b.indicacao?.validade_dias, 10) || atual.indicacao.validade_dias),
    },
    mensagens: { ...atual.mensagens },
  };
  // Porcentagem nunca passa de 100% (senão o serviço sairia de graça)
  if (nova.indicacao.tipo === 'percentual') nova.indicacao.valor = Math.min(100, nova.indicacao.valor);
  if (nova.indicacao.recompensa_tipo === 'percentual') nova.indicacao.recompensa_valor = Math.min(100, nova.indicacao.recompensa_valor);
  if (nova.indicacao.ativo && !(nova.indicacao.valor > 0)) return res.status(400).json({ erro: 'Informe o valor do desconto da indicação (maior que zero).' });
  if (nova.indicacao.ativo && !(nova.indicacao.recompensa_valor > 0)) return res.status(400).json({ erro: 'Informe o valor da recompensa de quem indica (maior que zero).' });
  const vazio = [['fidelidade', 'fidelidade'], ['retorno', 'cliente sumido'], ['aniversario', 'aniversário'], ['pessoal', 'cupom pessoal']].find(([k]) => !(nova[k].valor > 0) && (k !== 'fidelidade' || nova[k].ativo));
  if (vazio) return res.status(400).json({ erro: `Informe o valor do desconto: ${vazio[1]}.` });
  for (const k of Object.keys(C.CONFIG_PADRAO.mensagens)) {
    if (typeof b.mensagens?.[k] === 'string' && b.mensagens[k].trim()) nova.mensagens[k] = b.mensagens[k];
  }
  C.salvarConfig(nova);
  db.prepare("SELECT id FROM cupons WHERE origem = 'indicacao'").all().forEach(c => C.congelarUsos(c.id));
  // Códigos de indicação já criados acompanham o desconto configurado
  db.prepare("UPDATE cupons SET tipo = ?, valor = ? WHERE origem = 'indicacao'").run(nova.indicacao.tipo, nova.indicacao.valor);
  res.json(nova);
});

// ─── Desempenho (relatório) ──────────────────────────────────────────────────
router.get('/relatorio', apenasAdmin, (req, res) => {
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(req.query.inicio || '') ? req.query.inicio : '0000-01-01';
  const fim    = /^\d{4}-\d{2}-\d{2}$/.test(req.query.fim || '')    ? req.query.fim    : '9999-12-31';
  const linhas = db.prepare(`
    SELECT c.id, c.codigo, c.descricao, c.origem, c.tipo, c.valor, c.aplica_sobre, c.desconto_maximo, c.valor_minimo,
           COUNT(u.id) AS usos,
           COALESCE(SUM(CASE WHEN os.status = 'entregue' THEN u.valor_desconto ELSE 0 END), 0) AS total_desconto,
           COALESCE(SUM(CASE WHEN os.status = 'entregue' THEN os.valor_total ELSE 0 END), 0) AS faturamento,
           SUM(CASE WHEN os.status = 'entregue' THEN 1 ELSE 0 END) AS concluidas,
           COUNT(DISTINCT u.cliente_id) AS clientes
    FROM cupom_usos u
    JOIN cupons c ON c.id = u.cupom_id
    JOIN ordens_servico os ON os.id = u.ordem_id
    WHERE date(u.usado_em, 'localtime') BETWEEN ? AND ?
    GROUP BY c.id
    ORDER BY faturamento DESC, usos DESC
  `).all(inicio, fim).map(l => ({ ...l, texto_desconto: C.textoDesconto(l) }));

  const porOrigem = {};
  for (const l of linhas) {
    const o = porOrigem[l.origem] ||= { origem: l.origem, usos: 0, total_desconto: 0, faturamento: 0 };
    o.usos += l.usos; o.total_desconto += l.total_desconto; o.faturamento += l.faturamento;
  }
  const totais = linhas.reduce((t, l) => ({
    usos: t.usos + l.usos, total_desconto: t.total_desconto + l.total_desconto,
    faturamento: t.faturamento + l.faturamento, concluidas: t.concluidas + l.concluidas,
  }), { usos: 0, total_desconto: 0, faturamento: 0, concluidas: 0 });
  const gerados = db.prepare("SELECT origem, COUNT(*) n FROM cupons WHERE date(created_at, 'localtime') BETWEEN ? AND ? GROUP BY origem").all(inicio, fim);
  res.json({ linhas, por_origem: Object.values(porOrigem), totais, gerados });
});

// Um presente por aniversário: vale o gerado até 90 dias antes (a lista mostra até 60), mesmo que o ano tenha virado
const DIAS_ANIVERSARIO = 90;
// ─── Aniversariantes ─────────────────────────────────────────────────────────
router.get('/aniversariantes', ver, (req, res) => {
  const n = parseInt(req.query.dias, 10);
  const dias = Math.min(60, Math.max(0, Number.isFinite(n) ? n : 7)); // 0 = só hoje
  const ano = new Date().getFullYear();
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const clientes = db.prepare("SELECT id, nome, telefone, data_nascimento FROM clientes WHERE data_nascimento IS NOT NULL AND data_nascimento <> ''").all();
  const lista = [];
  for (const c of clientes) {
    const [, m, d] = String(c.data_nascimento).slice(0, 10).split('-').map(Number);
    if (!m || !d) continue;
    let prox = new Date(ano, m - 1, d);
    if (prox < hoje) prox = new Date(ano + 1, m - 1, d);
    const faltam = Math.round((prox - hoje) / 86400000);
    if (faltam > dias) continue;
    const cupom = db.prepare(`SELECT codigo, data_fim FROM cupons WHERE origem = 'aniversario' AND cliente_id = ?
                              AND date(created_at, 'localtime') >= ? ORDER BY id DESC LIMIT 1`).get(c.id, C.somarDias(-DIAS_ANIVERSARIO, prox));
    lista.push({ ...c, faltam, data_aniversario: C.hojeISO(prox), cupom_codigo: cupom?.codigo || null });
  }
  lista.sort((a, b) => a.faltam - b.faltam || a.nome.localeCompare(b.nome));
  res.json(lista);
});

// ─── Cupons de um cliente ────────────────────────────────────────────────────
router.get('/cliente/:clienteId', (req, res) => {
  const id = req.params.clienteId;
  const cupons = enriquecer(db.prepare(`${SQL_LISTA} WHERE c.cliente_id = ? ORDER BY c.id DESC`).all(id));
  const ind = C.codigoIndicacao(id);
  const usados = db.prepare(`
    SELECT u.usado_em, u.valor_desconto, c.codigo, c.origem, os.id AS ordem_id, os.numero
    FROM cupom_usos u JOIN cupons c ON c.id = u.cupom_id JOIN ordens_servico os ON os.id = u.ordem_id
    WHERE u.cliente_id = ? ORDER BY u.usado_em DESC`).all(id);
  const indicacoes = ind ? db.prepare(`
    SELECT cl.nome, os.numero, os.status, u.usado_em, u.recompensa_cupom_id
    FROM cupom_usos u JOIN ordens_servico os ON os.id = u.ordem_id LEFT JOIN clientes cl ON cl.id = u.cliente_id
    WHERE u.cupom_id = ? ORDER BY u.usado_em DESC`).all(ind.id) : [];
  res.json({
    cupons, usados, indicacoes,
    indicacao: ind ? { ...ind, texto_desconto: C.textoDesconto(ind) } : null,
    indicacao_ativa: !!C.lerConfig().indicacao.ativo,
  });
});

// Gera cupom pessoal (pessoal | retorno | aniversario) e devolve a mensagem pronta para o WhatsApp
router.post('/cliente/:clienteId/gerar', criar, (req, res) => {
  const cli = db.prepare('SELECT id, nome, telefone FROM clientes WHERE id = ?').get(req.params.clienteId);
  if (!cli) return res.status(404).json({ erro: 'Cliente não encontrado.' });
  const origem = ['pessoal', 'retorno', 'aniversario'].includes(req.body?.origem) ? req.body.origem : 'pessoal';
  if (origem === 'aniversario') {
    const ja = db.prepare("SELECT codigo FROM cupons WHERE origem = 'aniversario' AND cliente_id = ? AND date(created_at, 'localtime') >= ? ORDER BY id DESC LIMIT 1").get(cli.id, C.somarDias(-DIAS_ANIVERSARIO));
    if (ja) return res.status(409).json({ erro: `O presente deste aniversário já foi gerado: cupom ${ja.codigo}.` });
  }
  const sobrescrever = {};
  if (req.body?.tipo) sobrescrever.tipo = req.body.tipo;
  if (parseFloat(req.body?.valor) > 0) sobrescrever.valor = parseFloat(req.body.valor);
  if (parseInt(req.body?.validade_dias, 10) > 0) sobrescrever.validade_dias = parseInt(req.body.validade_dias, 10);
  if (db.prepare('SELECT aceita FROM cliente_promocoes WHERE cliente_id = ? ORDER BY criado_em DESC, id DESC LIMIT 1').get(cli.id)?.aceita === 0) {
    return res.status(409).json({ erro: 'Este cliente pediu para não receber promoções.' });
  }
  // Campo de valor apagado na tela: não usa o valor do modelo calado (podia ser R$ 150 virando 150%)
  if (req.body?.valor !== undefined && !sobrescrever.valor) return res.status(400).json({ erro: 'Informe o valor do desconto.' });
  let cupom;
  try { cupom = C.criarPessoal(cli.id, origem, { usuarioId: req.usuario.id, sobrescrever }); }
  catch (e) { if (e.regra) return res.status(400).json({ erro: e.message }); throw e; }
  res.status(201).json({ cupom: { ...cupom, texto_desconto: C.textoDesconto(cupom) }, mensagem: C.montarMensagem(origem, cupom, cli), telefone: cli.telefone });
});

// Código de indicação do cliente (cria se ainda não existir)
router.post('/cliente/:clienteId/indicacao', criar, (req, res) => {
  if (!C.lerConfig().indicacao.ativo) return res.status(400).json({ erro: 'Ative o programa de indicação em Cupons → Automações.' });
  const cli = db.prepare('SELECT id, nome, telefone FROM clientes WHERE id = ?').get(req.params.clienteId);
  if (!cli) return res.status(404).json({ erro: 'Cliente não encontrado.' });
  const cupom = C.codigoIndicacao(cli.id, { criar: true, usuarioId: req.usuario.id });
  res.json({ cupom: { ...cupom, texto_desconto: C.textoDesconto(cupom) }, mensagem: C.montarMensagem('indicacao', cupom, cli), telefone: cli.telefone });
});

// Mensagem pronta de um cupom já existente (reenviar pelo WhatsApp)
router.get('/:id/mensagem', exigirPermissao('cupons', 'visualizar', 'criar'), (req, res) => {
  const cupom = db.prepare('SELECT * FROM cupons WHERE id = ?').get(req.params.id);
  if (!cupom) return res.status(404).json({ erro: 'Cupom não encontrado.' });
  const cli = db.prepare('SELECT id, nome, telefone FROM clientes WHERE id = ?').get(cupom.cliente_id || cupom.indicador_cliente_id);
  const origem = Object.keys(C.CONFIG_PADRAO.mensagens).includes(cupom.origem) ? cupom.origem : 'pessoal';
  res.json({ mensagem: C.montarMensagem(origem, cupom, cli), telefone: cli?.telefone || null });
});

// ─── Aplicar / remover cupom na OS ───────────────────────────────────────────
router.post('/aplicar/:ordemId', aplicar, (req, res) => {
  const r = C.aplicarNaOS(req.params.ordemId, req.body?.codigo, req.usuario.id);
  if (r.erro) return res.status(r.status).json({ erro: r.erro });
  res.json(r);
});

router.delete('/aplicar/:ordemId', aplicar, (req, res) => {
  if (C.FECHADOS.includes(db.prepare('SELECT status FROM ordens_servico WHERE id = ?').get(req.params.ordemId)?.status)) return res.status(400).json({ erro: C.FECHADA });
  C.removerDaOS(req.params.ordemId);
  res.json({ mensagem: 'Cupom removido da OS.' });
});

// ─── CRUD ────────────────────────────────────────────────────────────────────
router.get('/', ver, (req, res) => {
  const { busca, origem } = req.query;
  let sql = `${SQL_LISTA} WHERE 1=1`;
  const params = [];
  if (busca) {
    sql += ' AND (norm(c.codigo) LIKE norm(?) OR norm(c.descricao) LIKE norm(?) OR norm(c.lote) LIKE norm(?) OR norm(cl.nome) LIKE norm(?) OR norm(ind.nome) LIKE norm(?))';
    const like = `%${busca}%`; params.push(like, like, like, like, like);
  }
  if (origem) { sql += ' AND c.origem = ?'; params.push(origem); }
  sql += ' ORDER BY c.id DESC LIMIT 2000';
  let lista = enriquecer(db.prepare(sql).all(...params));
  if (req.query.situacao) lista = lista.filter(c => c.situacao === req.query.situacao);
  res.json(lista);
});

router.get('/:id/usos', ver, (req, res) => {
  res.json(db.prepare(`
    SELECT u.*, os.numero, os.status, os.valor_total, cl.nome AS cliente_nome, us.nome AS usuario_nome
    FROM cupom_usos u
    JOIN ordens_servico os ON os.id = u.ordem_id
    LEFT JOIN clientes cl ON cl.id = u.cliente_id
    LEFT JOIN usuarios us ON us.id = u.usuario_id
    WHERE u.cupom_id = ? ORDER BY u.usado_em DESC`).all(req.params.id));
});

router.post('/gerar-codigo', criar, (req, res) => {
  res.json({ codigo: C.gerarCodigo(req.body?.prefixo || 'DT') });
});

router.post('/', criar, (req, res) => {
  const { campos, erro } = C.lerCampos(req.body || {});
  if (erro) return res.status(400).json({ erro });
  if (C.codigoExiste(campos.codigo)) return res.status(409).json({ erro: `Já existe um cupom com o código ${campos.codigo}.` });
  const cupom = C.inserir({ ...campos, origem: 'manual', ativo: req.body.ativo === false ? 0 : 1, criado_por_id: req.usuario.id });
  res.status(201).json(cupom);
});

// Lote: N códigos únicos com as mesmas regras (ex.: panfletos). Cada código vale 1 uso por padrão.
router.post('/lote', criar, (req, res) => {
  const qtd = parseInt(req.body?.quantidade, 10);
  if (!(qtd >= 1 && qtd <= 500)) return res.status(400).json({ erro: 'Quantidade deve ser entre 1 e 500.' });
  const { campos, erro } = C.lerCampos({ ...req.body, limite_total: req.body.limite_total ?? 1 }, { exigirCodigo: false });
  if (erro) return res.status(400).json({ erro });
  const lote = String(req.body.lote || '').trim().slice(0, 60) || `Lote ${C.dataBR(C.hojeISO())}`;
  const criados = [];
  db.exec('BEGIN');
  try {
    for (let i = 0; i < qtd; i++) {
      criados.push(C.inserir({ ...campos, codigo: C.gerarCodigo(req.body.prefixo || 'DT'), origem: 'lote', lote, criado_por_id: req.usuario.id }));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); return res.status(500).json({ erro: e.message }); }
  res.status(201).json({ lote, quantidade: criados.length, codigos: criados.map(c => c.codigo) });
});

router.put('/:id', editar, (req, res) => {
  const atual = db.prepare('SELECT * FROM cupons WHERE id = ?').get(req.params.id);
  if (!atual) return res.status(404).json({ erro: 'Cupom não encontrado.' });
  const { campos, erro } = C.lerCampos(req.body || {});
  if (erro) return res.status(400).json({ erro });
  if (campos.codigo !== atual.codigo.toUpperCase()) {
    if (C.usosDoCupom(atual.id) > 0) return res.status(409).json({ erro: 'Cupom já usado: o código não pode mais mudar.' });
    if (C.codigoExiste(campos.codigo)) return res.status(409).json({ erro: `Já existe um cupom com o código ${campos.codigo}.` });
  }
  // Código de indicação mantém dono e regra de "clientes novos"
  if (atual.origem === 'indicacao') { campos.restricao = 'novos'; campos.cliente_id = null; }
  C.congelarUsos(atual.id);   // quem já usa fica com a regra do dia em que aplicou
  db.prepare(`
    UPDATE cupons SET codigo=?, descricao=?, tipo=?, valor=?, aplica_sobre=?, desconto_maximo=?, valor_minimo=?,
      data_inicio=?, data_fim=?, limite_total=?, limite_por_cliente=?, restricao=?, cliente_id=?, ativo=?
    WHERE id=?
  `).run(campos.codigo, campos.descricao, campos.tipo, campos.valor, campos.aplica_sobre, campos.desconto_maximo, campos.valor_minimo,
    campos.data_inicio, campos.data_fim, campos.limite_total, campos.limite_por_cliente, campos.restricao, campos.cliente_id,
    req.body.ativo === false ? 0 : 1, atual.id);
  res.json({ mensagem: 'Cupom atualizado. As OS que já usam o cupom ficam com a regra antiga.' });
});

router.patch('/:id/ativo', editar, (req, res) => {
  const r = db.prepare('UPDATE cupons SET ativo = ? WHERE id = ?').run(req.body?.ativo ? 1 : 0, req.params.id);
  if (!r.changes) return res.status(404).json({ erro: 'Cupom não encontrado.' });
  res.json({ mensagem: req.body?.ativo ? 'Cupom ativado.' : 'Cupom pausado.' });
});

router.delete('/:id', excluir, (req, res) => {
  if (C.usosDoCupom(req.params.id) > 0) {
    return res.status(409).json({ erro: 'Este cupom já foi usado em OS e não pode ser excluído. Pause-o para impedir novos usos.' });
  }
  db.prepare('DELETE FROM cupons WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'Cupom excluído.' });
});

export default router;
