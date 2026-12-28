import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';

const router = Router();
router.use(autenticar);
const ehAdmin = req => req.usuario.perfil === 'admin';
const semCusto = req => p => { if (ehAdmin(req)) return p; const { preco_custo, ...r } = p; return r; };   // custo não vai para o técnico
const negativo = b => ['preco_custo', 'preco_venda', 'estoque_minimo'].some(c => Number(b[c]) < 0) && 'Preço, custo e estoque mínimo não podem ser negativos.';

router.get('/', (req, res) => {
  const { busca, baixo_estoque } = req.query;
  let sql = 'SELECT * FROM produtos WHERE 1=1';
  const params = [];
  if (busca) { sql += ' AND (norm(nome) LIKE norm(?) OR norm(codigo) LIKE norm(?))'; params.push(`%${busca}%`, `%${busca}%`); }
  if (baixo_estoque === '1') { sql += ' AND estoque <= estoque_minimo AND ativo = 1'; }
  sql += ' ORDER BY nome';
  res.json(db.prepare(sql).all(...params).map(semCusto(req)));
});

router.get('/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM produtos WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).json({ erro: 'Produto não encontrado.' });
  res.json(semCusto(req)(p));
});

router.post('/', exigirPermissao('produtos','criar'), (req, res) => {
  const { nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_minimo, unidade } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  if (negativo(req.body)) return res.status(400).json({ erro: negativo(req.body) });
  const r = db.prepare(`
    INSERT INTO produtos (nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_minimo, unidade)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(nome, descricao??null, codigo??null, categoria??null, preco_custo||0, preco_venda||0, estoque||0, estoque_minimo||0, unidade||'un');
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/:id', exigirPermissao('produtos','editar'), (req, res) => {
  const { nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_lido, estoque_minimo, unidade, ativo } = req.body;
  const atual = db.prepare('SELECT estoque, preco_custo FROM produtos WHERE id = ?').get(req.params.id);
  if (!atual) return res.status(404).json({ erro: 'Produto não encontrado.' });
  if (negativo(req.body)) return res.status(400).json({ erro: negativo(req.body) });
  // Só troca o estoque se a pessoa mudou o número no formulário. Senão mantém o do banco:
  // uma OS pode ter dado baixa enquanto o formulário estava aberto (antes essa baixa se perdia).
  const mudouEstoque = estoque_lido === undefined || Number(estoque) !== Number(estoque_lido);
  const estoqueFinal = mudouEstoque ? (Number(estoque) || 0) : atual.estoque;
  db.prepare(`
    UPDATE produtos SET nome=?, descricao=?, codigo=?, categoria=?, preco_custo=?, preco_venda=?,
    estoque=?, estoque_minimo=?, unidade=?, ativo=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
  `).run(nome, descricao??null, codigo??null, categoria??null, (ehAdmin(req) ? preco_custo : atual.preco_custo)||0, preco_venda||0, estoqueFinal, estoque_minimo||0, unidade||'un', ativo??1, req.params.id);
  res.json({ mensagem: 'Produto atualizado.' });
});

// PATCH /api/produtos/:id/estoque — ajuste rápido de estoque
router.patch('/:id/estoque', exigirPermissao('produtos','editar'), (req, res) => {
  const { quantidade, operacao } = req.body; // operacao: 'add' | 'sub' | 'set'
  const prod = db.prepare('SELECT estoque FROM produtos WHERE id = ?').get(req.params.id);
  if (!prod) return res.status(404).json({ erro: 'Produto não encontrado.' });

  const q = Number(quantidade);
  if (!Number.isFinite(q) || q < 0) return res.status(400).json({ erro: 'Informe uma quantidade válida (zero ou mais).' });
  let novo;
  if (operacao === 'add') novo = (prod.estoque || 0) + q;
  else if (operacao === 'sub') novo = (prod.estoque || 0) - q;
  else novo = q;

  db.prepare('UPDATE produtos SET estoque=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(novo, req.params.id);
  res.json({ estoque: novo });
});

router.delete('/:id', exigirPermissao('produtos','excluir'), (req, res) => {
  db.prepare('DELETE FROM produtos WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'Produto excluído.' });
});

export default router;
