// Vendas da Loja: dá baixa no estoque e guarda o que saiu, por quanto, quem vendeu e quando.
// Não entra em OS, relatórios, Painel nem MEI (pedido do dono em 01/01/2027).
// Cada linha é um produto; "grupo" junta os itens da mesma venda. Desfazer não apaga a linha: marca e devolve ao estoque.
import db from '../banco.js';
import { Router } from '../roteador.js';
import { autenticar, temPermissao } from '../middleware.js';
import { codigosLoja } from '../codigos.js';

const router = Router();
router.use(autenticar);
const ehAdmin = req => req.usuario.perfil === 'admin';
const mudaPreco = req => temPermissao(req.usuario, 'produtos', 'editar');
// "Vender na Loja" é uma permissão à parte: dá para vender sem poder mexer no cadastro. Quem edita produto também vende.
router.use((req, res, next) => (temPermissao(req.usuario, 'vendas_loja', 'criar') || mudaPreco(req)) ? next()
  : res.status(403).json({ erro: 'Você não tem permissão para vender na Loja.' }));

const cent = n => Math.round(n * 100) / 100;
const emTransacao = fn => {
  db.exec('BEGIN');
  try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
};
const mexerEstoque = (id, qtd) => db.prepare('UPDATE loja_produtos SET estoque = COALESCE(estoque, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(qtd, id);

// POST /api/loja/vendas { itens: [{ produto_id, quantidade, valor_unitario? }], forcar }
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
    const p = db.prepare(`SELECT id, nome, estoque, unidade, preco_venda, ${codigosLoja.sqlDoCadastro} AS codigo FROM loja_produtos WHERE id = ?`).get(id);
    if (!p) return res.status(404).json({ erro: 'Um dos produtos foi excluído. Feche e abra a venda de novo.' });
    const valor = mudaPreco(req) && v !== undefined && v !== null && v !== '' ? Number(v) : (p.preco_venda || 0);
    if (!Number.isFinite(valor) || valor < 0) return res.status(400).json({ erro: `Valor inválido em "${p.nome}".` });
    if ((p.estoque || 0) < q) faltas.push({ nome: p.nome, estoque: p.estoque || 0, unidade: p.unidade || 'un' });
    itens.push({ p, q, valor: cent(valor) });
  }
  if (faltas.length && !req.body.forcar) return res.status(409).json({ erro: 'Estoque insuficiente.', faltas });

  const grupo = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  emTransacao(() => itens.forEach(({ p, q, valor }) => {
    db.prepare('INSERT INTO loja_vendas (grupo, produto_id, nome, codigo, quantidade, unidade, valor_unitario, usuario_id) VALUES (?,?,?,?,?,?,?,?)')
      .run(grupo, p.id, p.nome, p.codigo, q, p.unidade || 'un', valor, req.usuario.id);
    mexerEstoque(p.id, -q);
  }));
  res.status(201).json({ grupo, total: cent(itens.reduce((s, i) => s + i.q * i.valor, 0)), itens: itens.length });
});

// GET /api/loja/vendas?dias=1|7|30 — o técnico vê só as próprias vendas
router.get('/', (req, res) => {
  const dias = Math.min(366, Math.max(1, parseInt(req.query.dias, 10) || 1));
  const meu = ehAdmin(req) ? '' : ' AND v.usuario_id = ?';
  res.json(db.prepare(`SELECT v.*, u.nome AS usuario FROM loja_vendas v LEFT JOIN usuarios u ON u.id = v.usuario_id
    WHERE date(v.criado_em, 'localtime') >= date('now', 'localtime', ?)${meu} ORDER BY v.criado_em DESC, v.id DESC`)
    .all(`-${dias - 1} days`, ...(ehAdmin(req) ? [] : [req.usuario.id])));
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
