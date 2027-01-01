// Vendas da Loja: dá baixa no estoque e guarda o que saiu, por quanto, quem vendeu e quando.
// O preço cheio, o desconto e o custo do dia ficam em loja_venda_valores; em loja_vendas, valor_unitario já é com desconto.
// Não entra em OS, relatórios, Painel nem MEI (pedido do dono em 01/01/2027).
// Cada linha é um produto; "grupo" junta os itens da mesma venda. Desfazer não apaga a linha: marca e devolve ao estoque.
import db from '../banco.js';
import { Router } from '../roteador.js';
import { autenticar, temPermissao } from '../middleware.js';
import { codigosLoja } from '../codigos.js';
import { limitesPeriodo, periodoDe } from '../previsao.js';

const router = Router();
router.use(autenticar);
const ehAdmin = req => req.usuario.perfil === 'admin';
const mudaPreco = req => temPermissao(req.usuario, 'produtos', 'editar');
// "Vender na Loja" é uma permissão à parte: dá para vender sem poder mexer no cadastro. Quem edita produto também vende.
router.use((req, res, next) => (temPermissao(req.usuario, 'vendas_loja', 'criar') || mudaPreco(req)) ? next()
  : res.status(403).json({ erro: 'Você não tem permissão para vender na Loja.' }));

const cent = n => Math.round(n * 100) / 100;
// Desconto da venda inteira, em centavos: { tipo: 'real' | 'porcento', valor }. Devolve null se for inválido.
function descontoEmCentavos(d, bruto) {
  const v = Number(d?.valor) || 0;
  if (!d || !v) return 0;
  const c = d.tipo === 'porcento' ? Math.round(bruto * v / 100) : Math.round(v * 100);
  return v < 0 || c > bruto ? null : c;
}
const emTransacao = fn => {
  db.exec('BEGIN');
  try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
};
const mexerEstoque = (id, qtd) => db.prepare('UPDATE loja_produtos SET estoque = COALESCE(estoque, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(qtd, id);

// POST /api/loja/vendas { itens: [{ produto_id, quantidade, valor_unitario? }], desconto?: { tipo, valor }, forcar }
// Sem estoque suficiente responde 409 com a lista; "forcar" vende assim mesmo e o estoque fica negativo (mostra a falta).
router.post('/', (req, res) => {
  const pedidos = new Map();   // o mesmo produto duas vezes vira uma linha só
  for (const i of req.body.itens || []) {
    const q = Number(i.quantidade);
    if (!Number.isFinite(q) || q <= 0) return res.status(400).json({ erro: 'Informe uma quantidade maior que zero.' });
    const a = pedidos.get(Number(i.produto_id));
    pedidos.set(Number(i.produto_id), { q: (a?.q || 0) + q, v: i.valor_unitario });
  }
  if (!pedidos.size) return res.status(400).json({ erro: 'Escolha pelo menos um produto.' });

  const itens = [], faltas = [];
  for (const [id, { q, v }] of pedidos) {
    const p = db.prepare(`SELECT id, nome, estoque, unidade, preco_venda, preco_custo, ${codigosLoja.sqlDoCadastro} AS codigo FROM loja_produtos WHERE id = ?`).get(id);
    if (!p) return res.status(404).json({ erro: 'Um dos produtos foi excluído. Feche e abra a venda de novo.' });
    const valor = mudaPreco(req) && v !== undefined && v !== null && v !== '' ? Number(v) : (p.preco_venda || 0);
    if (!Number.isFinite(valor) || valor < 0) return res.status(400).json({ erro: `Valor inválido em "${p.nome}".` });
    if ((p.estoque || 0) < q) faltas.push({ nome: p.nome, estoque: p.estoque || 0, unidade: p.unidade || 'un' });
    itens.push({ p, q, bruto: Math.round(q * cent(valor) * 100) });   // centavos
  }
  const bruto = itens.reduce((s, i) => s + i.bruto, 0);
  if (Number(req.body.desconto?.valor) && !mudaPreco(req)) return res.status(403).json({ erro: 'Você não tem permissão para dar desconto.' });
  const desconto = descontoEmCentavos(req.body.desconto, bruto);
  if (desconto === null) return res.status(400).json({ erro: 'O desconto não pode ser maior que o total da venda.' });
  // Divide o desconto entre os itens, na proporção do valor, sem sobrar nem faltar centavo
  let soma = 0, dado = 0;
  for (const i of itens) { soma += i.bruto; const ate = bruto ? Math.round(desconto * soma / bruto) : 0; i.desconto = ate - dado; dado = ate; }

  if (faltas.length && !req.body.forcar) return res.status(409).json({ erro: 'Estoque insuficiente.', faltas });

  const grupo = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  emTransacao(() => itens.forEach(({ p, q, bruto: b, desconto: d }) => {
    const r = db.prepare('INSERT INTO loja_vendas (grupo, produto_id, nome, codigo, quantidade, unidade, valor_unitario, usuario_id) VALUES (?,?,?,?,?,?,?,?)')
      .run(grupo, p.id, p.nome, p.codigo, q, p.unidade || 'un', (b - d) / 100 / q, req.usuario.id);
    db.prepare('INSERT INTO loja_venda_valores (venda_id, grupo, bruto, desconto, custo) VALUES (?,?,?,?,?)')
      .run(r.lastInsertRowid, grupo, b / 100, d / 100, cent(q * (p.preco_custo || 0)));
    mexerEstoque(p.id, -q);
  }));
  res.status(201).json({ grupo, total: (bruto - desconto) / 100, desconto: desconto / 100, itens: itens.length });
});

// GET /api/loja/vendas?dias=1|7|30 ou ?periodo=mes (mês da loja, 22 a 21) ou ?periodo=tudo — o técnico vê só as próprias vendas
router.get('/', (req, res) => {
  const inicioMes = () => { const p = periodoDe(new Date(), 'ciclo'), d = limitesPeriodo(p.ano, p.mes, 'ciclo')[0]; return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dias = Math.min(366, Math.max(1, parseInt(req.query.dias, 10) || 1));
  const meu = ehAdmin(req) ? '' : ' AND v.usuario_id = ?';
  // Venda feita antes da 14.2 não tem linha de valores: sem desconto, e com o custo de hoje do produto
  const linhas = db.prepare(`SELECT v.*, u.nome AS usuario, x.bruto, x.desconto, COALESCE(x.custo, v.quantidade * p.preco_custo) AS custo
    FROM loja_vendas v LEFT JOIN usuarios u ON u.id = v.usuario_id
    LEFT JOIN loja_venda_valores x ON x.venda_id = v.id LEFT JOIN loja_produtos p ON p.id = v.produto_id
    WHERE date(v.criado_em, 'localtime') >= date(?, ?)${meu} ORDER BY v.criado_em DESC, v.id DESC`)
    .all(...(req.query.periodo === 'tudo' ? ['2000-01-01', '+0 days'] : req.query.periodo === 'mes' ? [inicioMes(), '+0 days'] : [db.prepare("SELECT date('now', 'localtime') d").get().d, `-${dias - 1} days`]), ...(ehAdmin(req) ? [] : [req.usuario.id]));
  res.json(linhas.map(({ custo, ...l }) => {
    const entrou = cent(l.quantidade * l.valor_unitario);
    const v = { ...l, bruto: l.bruto ?? entrou, desconto: l.desconto || 0, entrou };
    return ehAdmin(req) ? { ...v, custo: cent(custo || 0) } : v;   // custo não vai para o técnico
  }));
});

// Comprovante de venda: os itens que valem (os desfeitos ficam de fora) e o que foi informado no comprovante.
// O número sai da data e do "grupo", que já é único: dois aparelhos vendendo juntos nunca repetem.
function lerComprovante(req, res) {
  const grupo = String(req.params.grupo || '');
  const todas = db.prepare(`SELECT v.*, u.nome AS usuario, x.bruto, x.desconto, date(v.criado_em, 'localtime') AS dia
    FROM loja_vendas v LEFT JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN loja_venda_valores x ON x.venda_id = v.id WHERE v.grupo = ? ORDER BY v.id`).all(grupo);
  if (!todas.length) { res.status(404).json({ erro: 'Venda não encontrada.' }); return null; }
  if (!ehAdmin(req) && todas.some(l => l.usuario_id !== req.usuario.id)) { res.status(403).json({ erro: 'Só o Administrador vê a venda de outra pessoa.' }); return null; }
  const validas = todas.filter(l => !l.desfeita_em);
  if (!validas.length) { res.status(400).json({ erro: 'Esta venda foi desfeita e não tem comprovante.' }); return null; }
  const itens = validas.map(l => {
    const total = cent(l.quantidade * l.valor_unitario), bruto = l.bruto ?? total;
    return { codigo: l.codigo, nome: l.nome, quantidade: l.quantidade, unidade: l.unidade || 'un', unitario: cent(bruto / l.quantidade), bruto, desconto: l.desconto || 0 };
  });
  const soma = c => cent(itens.reduce((s, i) => s + i[c], 0));
  const extra = db.prepare('SELECT forma_pagamento, recebido, cliente, documento FROM loja_venda_comprovante WHERE grupo = ? ORDER BY id DESC LIMIT 1').get(grupo);
  return { forma_pagamento: null, recebido: null, cliente: null, documento: null, ...extra, grupo, itens, bruto: soma('bruto'), desconto: soma('desconto'), total: cent(soma('bruto') - soma('desconto')),
    numero: `VD-${todas[0].dia.slice(2).replace(/-/g, '')}-${grupo.replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase()}`, criado_em: todas[0].criado_em, vendedor: todas[0].usuario };
}
router.get('/comprovante/:grupo', (req, res) => { const c = lerComprovante(req, res); if (c) res.json(c); });

// PUT /api/loja/vendas/comprovante/:grupo { forma_pagamento, recebido, cliente, documento } — só o que sai impresso; não muda a venda
router.put('/comprovante/:grupo', (req, res) => {
  if (!lerComprovante(req, res)) return;
  const texto = (v, n) => String(v || '').trim().slice(0, n) || null;
  const recebido = Number(req.body.recebido) > 0 ? cent(Number(req.body.recebido)) : null;
  const valores = [texto(req.body.forma_pagamento, 40), recebido, texto(req.body.cliente, 120), texto(req.body.documento, 20)];
  const ja = db.prepare('SELECT id FROM loja_venda_comprovante WHERE grupo = ? ORDER BY id DESC LIMIT 1').get(req.params.grupo);
  if (ja) db.prepare('UPDATE loja_venda_comprovante SET forma_pagamento = ?, recebido = ?, cliente = ?, documento = ? WHERE id = ?').run(...valores, ja.id);
  else db.prepare('INSERT INTO loja_venda_comprovante (forma_pagamento, recebido, cliente, documento, grupo, usuario_id) VALUES (?,?,?,?,?,?)').run(...valores, req.params.grupo, req.usuario.id);
  res.json(lerComprovante(req, res));
});

// PUT /api/loja/vendas/desfazer { grupo } (venda inteira) ou { id } (um item)
router.put('/desfazer', (req, res) => {
  const { grupo, id } = req.body;
  const linhas = db.prepare(`SELECT * FROM loja_vendas WHERE ${id ? 'id' : 'grupo'} = ?`).all(id || grupo || '');
  if (!linhas.length) return res.status(404).json({ erro: 'Venda não encontrada.' });
  if (!ehAdmin(req) && linhas.some(l => l.usuario_id !== req.usuario.id)) return res.status(403).json({ erro: 'Só o Administrador desfaz a venda de outra pessoa.' });
  const ativas = linhas.filter(l => !l.desfeita_em);
  if (!ativas.length) return res.status(400).json({ erro: 'Esta venda já foi desfeita.' });
  let semProduto = 0;
  emTransacao(() => ativas.forEach(l => {
    db.prepare('UPDATE loja_vendas SET desfeita_em = CURRENT_TIMESTAMP, desfeita_por = ? WHERE id = ?').run(req.usuario.id, l.id);
    if (!l.produto_id || !mexerEstoque(l.produto_id, l.quantidade).changes) semProduto++;
  }));
  res.json({ semProduto });
});

export default router;
