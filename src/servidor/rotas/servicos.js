import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';
import { codigosServico } from '../codigos.js';
import { categoriaMaiuscula } from '../../utils/categoria.js';

const router = Router();
router.use(autenticar);
const ehAdmin = req => req.usuario.perfil === 'admin';
const semCusto = req => l => { const p = { ...l, categoria: categoriaMaiuscula(l.categoria) }; if (ehAdmin(req)) return p; const { preco_custo, ...r } = p; return r; };   // custo não vai para o técnico
const negativo = b => Number(b.preco) < 0 || Number(b.preco_custo) < 0;

// Em quantas OS o serviço foi feito (orçamento, cancelada e sem reparo não contam) e a última entrada
const uso = c => `(SELECT ${c} FROM itens_os i JOIN ordens_servico o ON o.id = i.ordem_id
  WHERE i.tipo = 'servico' AND i.item_id = servicos.id AND o.status NOT IN ('orcamento', 'cancelado', 'sem_reparo'))`;
const COLUNAS = `*, ${codigosServico.sqlDoCadastro} AS codigo_interno, ${uso('COUNT(DISTINCT o.id)')} AS usos, ${uso('MAX(o.data_entrada)')} AS ultimo_uso`;

router.get('/', (req, res) => {
  const { busca, ativo } = req.query;
  let sql = `SELECT ${COLUNAS} FROM servicos WHERE 1=1`;
  const params = [];
  if (busca) { sql += ' AND norm(nome) LIKE norm(?)'; params.push(`%${busca}%`); }
  if (ativo !== undefined) { sql += ' AND ativo = ?'; params.push(ativo); }
  sql += ' ORDER BY nome';
  res.json(db.prepare(sql).all(...params).map(semCusto(req)));
});

router.get('/:id', (req, res) => {
  const s = db.prepare(`SELECT ${COLUNAS} FROM servicos WHERE id = ?`).get(req.params.id);
  if (!s) return res.status(404).json({ erro: 'Serviço não encontrado.' });
  res.json(semCusto(req)(s));
});

router.post('/', exigirPermissao('servicos','criar'), (req, res) => {
  const { nome, descricao, preco, preco_custo, categoria } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  if (negativo(req.body)) return res.status(400).json({ erro: 'Preço e custo não podem ser negativos.' });
  const r = db.prepare('INSERT INTO servicos (nome, descricao, preco, preco_custo, categoria) VALUES (?,?,?,?,?)').run(nome, descricao, preco||0, preco_custo||0, categoriaMaiuscula(categoria));
  codigosServico.dar(r.lastInsertRowid);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/:id', exigirPermissao('servicos','editar'), (req, res) => {
  const { nome, descricao, preco, preco_custo, categoria, ativo } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  if (negativo(req.body)) return res.status(400).json({ erro: 'Preço e custo não podem ser negativos.' });
  const custo = ehAdmin(req) ? preco_custo : db.prepare('SELECT preco_custo FROM servicos WHERE id = ?').get(req.params.id)?.preco_custo;
  db.prepare('UPDATE servicos SET nome=?, descricao=?, preco=?, preco_custo=?, categoria=?, ativo=? WHERE id=?')
    .run(nome, descricao, preco||0, custo||0, categoriaMaiuscula(categoria), ativo??1, req.params.id);
  res.json({ mensagem: 'Serviço atualizado.' });
});

router.delete('/:id', exigirPermissao('servicos','excluir'), (req, res) => {
  codigosServico.aposentar(req.params.id);
  db.prepare('DELETE FROM servicos WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'Serviço excluído.' });
});

export default router;
