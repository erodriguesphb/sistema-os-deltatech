import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';

const router = Router();
router.use(autenticar);
const ehAdmin = req => req.usuario.perfil === 'admin';
const semCusto = req => p => { if (ehAdmin(req)) return p; const { preco_custo, ...r } = p; return r; };   // custo não vai para o técnico
const negativo = b => Number(b.preco) < 0 || Number(b.preco_custo) < 0;

router.get('/', (req, res) => {
  const { busca, ativo } = req.query;
  let sql = 'SELECT * FROM servicos WHERE 1=1';
  const params = [];
  if (busca) { sql += ' AND norm(nome) LIKE norm(?)'; params.push(`%${busca}%`); }
  if (ativo !== undefined) { sql += ' AND ativo = ?'; params.push(ativo); }
  sql += ' ORDER BY nome';
  res.json(db.prepare(sql).all(...params).map(semCusto(req)));
});

router.get('/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM servicos WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ erro: 'Serviço não encontrado.' });
  res.json(semCusto(req)(s));
});

router.post('/', exigirPermissao('servicos','criar'), (req, res) => {
  const { nome, descricao, preco, preco_custo, categoria } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  if (negativo(req.body)) return res.status(400).json({ erro: 'Preço e custo não podem ser negativos.' });
  const r = db.prepare('INSERT INTO servicos (nome, descricao, preco, preco_custo, categoria) VALUES (?,?,?,?,?)').run(nome, descricao, preco||0, preco_custo||0, categoria);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/:id', exigirPermissao('servicos','editar'), (req, res) => {
  const { nome, descricao, preco, preco_custo, categoria, ativo } = req.body;
  if (negativo(req.body)) return res.status(400).json({ erro: 'Preço e custo não podem ser negativos.' });
  const custo = ehAdmin(req) ? preco_custo : db.prepare('SELECT preco_custo FROM servicos WHERE id = ?').get(req.params.id)?.preco_custo;
  db.prepare('UPDATE servicos SET nome=?, descricao=?, preco=?, preco_custo=?, categoria=?, ativo=? WHERE id=?')
    .run(nome, descricao, preco||0, custo||0, categoria, ativo??1, req.params.id);
  res.json({ mensagem: 'Serviço atualizado.' });
});

router.delete('/:id', exigirPermissao('servicos','excluir'), (req, res) => {
  db.prepare('DELETE FROM servicos WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'Serviço excluído.' });
});

export default router;
