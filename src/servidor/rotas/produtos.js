import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';
import { codigosLoja } from '../codigos.js';
import { categoriaMaiuscula } from '../../utils/categoria.js';

const ehAdmin = req => req.usuario.perfil === 'admin';
const semCusto = req => l => { const p = { ...l, categoria: categoriaMaiuscula(l.categoria) }; if (ehAdmin(req)) return p; const { preco_custo, ...r } = p; return r; };   // custo não vai para o técnico
const negativo = b => ['preco_custo', 'preco_venda', 'estoque_minimo'].some(c => Number(b[c]) < 0) && 'Preço, custo e estoque mínimo não podem ser negativos.';

// As mesmas rotas servem Peças / Estoque e a Loja (vitrine para consulta de preço), cada uma com as suas tabelas.
// A Loja não entra em OS, relatórios, Painel nem sino. As permissões são as de Peças / Estoque.
// detalhes: tabela de marca e modelo (só a Loja). Fica à parte, e não em colunas novas, para não travar a sincronização
// dos aparelhos ainda na versão antiga. O código interno (LJ0001) é automático (codigos.js); a coluna
// "codigo" da Loja guarda o código de barras da embalagem.
function criarRotas(tabela, fotos, detalhes) {
const router = Router();
router.use(autenticar);

const detalhe = c => `(SELECT d.${c} FROM ${detalhes} d WHERE d.produto_id = ${tabela}.id ORDER BY d.id DESC LIMIT 1)`;
const colunas = detalhes ? `*, ${detalhe('marca')} AS marca, ${detalhe('modelo')} AS modelo, ${codigosLoja.sqlDoCadastro} AS codigo_interno` : '*';
const limpo = v => String(v ?? '').trim() || null;
function gravarDetalhes(id, b) {
  if (!detalhes) return;
  const atual = db.prepare(`SELECT id FROM ${detalhes} WHERE produto_id = ? ORDER BY id DESC LIMIT 1`).get(id);
  if (atual) db.prepare(`UPDATE ${detalhes} SET marca = ?, modelo = ? WHERE id = ?`).run(limpo(b.marca), limpo(b.modelo), atual.id);
  else if (limpo(b.marca) || limpo(b.modelo)) db.prepare(`INSERT INTO ${detalhes} (produto_id, marca, modelo) VALUES (?, ?, ?)`).run(id, limpo(b.marca), limpo(b.modelo));
}
// Na Loja o código é o que o leitor de mão lê: dois produtos com o mesmo código abririam o errado
function codigoRepetido(codigo, id = 0) {
  if (!detalhes || !limpo(codigo)) return null;
  if (codigosLoja.parece(codigo)) return 'Códigos que começam com LJ são os internos, criados pelo sistema. Use aqui o código de barras da embalagem.';
  const p = db.prepare(`SELECT nome FROM ${tabela} WHERE norm(codigo) = norm(?) AND id <> ?`).get(limpo(codigo), id);
  return p ? `O código de barras ${limpo(codigo)} já está no produto "${p.nome}".` : null;
}

router.get('/', (req, res) => {
  const { busca, baixo_estoque, codigo } = req.query;
  let sql = `SELECT ${colunas} FROM ${tabela} WHERE 1=1`;
  const params = [];
  if (codigo) {
    sql += ` AND (norm(codigo) = norm(?)${detalhes ? ` OR id IN (SELECT c.produto_id FROM loja_codigos c WHERE norm(${codigosLoja.sqlCodigo}) = norm(?))` : ''})`;
    params.push(...Array(detalhes ? 2 : 1).fill(codigo.trim()));
  }   // leitor de mão: código inteiro
  if (busca && detalhes) {   // Loja: cada palavra pode estar no nome, na marca, no modelo, na categoria ou no código
    for (const palavra of busca.trim().split(/\s+/)) {
      sql += ` AND norm(nome || ' ' || COALESCE(codigo, '') || ' ' || COALESCE(${codigosLoja.sqlDoCadastro}, '') || ' ' || COALESCE(categoria, '') || ' ' || COALESCE(${detalhe('marca')}, '') || ' ' || COALESCE(${detalhe('modelo')}, '')) LIKE norm(?)`;
      params.push(`%${palavra}%`);
    }
  } else if (busca) { sql += ' AND (norm(nome) LIKE norm(?) OR norm(codigo) LIKE norm(?))'; params.push(`%${busca}%`, `%${busca}%`); }
  if (baixo_estoque === '1') { sql += ' AND estoque <= estoque_minimo AND ativo = 1'; }
  sql += ' ORDER BY nome';
  res.json(db.prepare(sql).all(...params).map(semCusto(req)));
});

// Fotos das peças: { id da peça: imagem }. Separadas da lista, que várias telas pedem o tempo todo.
// Se dois aparelhos gravaram a foto da mesma peça, vale a mais recente.
router.get('/fotos', (req, res) => {
  res.json(Object.fromEntries(db.prepare(`SELECT produto_id, foto FROM ${fotos} ORDER BY criado_em, id`).all().map(f => [f.produto_id, f.foto])));
});

// PUT /api/produtos/:id/foto { foto } — imagem já reduzida pela tela; null tira a foto
router.put('/:id/foto', exigirPermissao('produtos', 'editar', 'criar'), (req, res) => {
  const foto = req.body?.foto || null;
  if (!db.prepare(`SELECT 1 FROM ${tabela} WHERE id = ?`).get(req.params.id)) return res.status(404).json({ erro: 'Produto não encontrado.' });
  if (foto && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(foto)) return res.status(400).json({ erro: 'Imagem inválida.' });
  if (foto && foto.length > 500 * 1024) return res.status(400).json({ erro: 'Imagem grande demais.' });
  db.prepare(`DELETE FROM ${fotos} WHERE produto_id = ?`).run(req.params.id);
  if (foto) db.prepare(`INSERT INTO ${fotos} (produto_id, foto, usuario_id) VALUES (?, ?, ?)`).run(req.params.id, foto, req.usuario.id);
  res.json({ foto });
});

router.get('/:id', (req, res) => {
  const p = db.prepare(`SELECT ${colunas} FROM ${tabela} WHERE id = ?`).get(req.params.id);
  if (!p) return res.status(404).json({ erro: 'Produto não encontrado.' });
  res.json(semCusto(req)(p));
});

router.post('/', exigirPermissao('produtos','criar'), (req, res) => {
  const { nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_minimo, unidade } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  if (negativo(req.body)) return res.status(400).json({ erro: negativo(req.body) });
  if (codigoRepetido(codigo)) return res.status(400).json({ erro: codigoRepetido(codigo) });
  const r = db.prepare(`
    INSERT INTO ${tabela} (nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_minimo, unidade)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(nome, descricao??null, limpo(codigo), categoriaMaiuscula(categoria), preco_custo||0, preco_venda||0, estoque||0, estoque_minimo||0, unidade||'un');
  if (detalhes) codigosLoja.dar(r.lastInsertRowid);
  gravarDetalhes(r.lastInsertRowid, req.body);
  res.status(201).json({ id: r.lastInsertRowid });
});

router.put('/:id', exigirPermissao('produtos','editar'), (req, res) => {
  const { nome, descricao, codigo, categoria, preco_custo, preco_venda, estoque, estoque_lido, estoque_minimo, unidade, ativo } = req.body;
  const atual = db.prepare(`SELECT estoque, preco_custo FROM ${tabela} WHERE id = ?`).get(req.params.id);
  if (!atual) return res.status(404).json({ erro: 'Produto não encontrado.' });
  if (negativo(req.body)) return res.status(400).json({ erro: negativo(req.body) });
  if (codigoRepetido(codigo, req.params.id)) return res.status(400).json({ erro: codigoRepetido(codigo, req.params.id) });
  // Só troca o estoque se a pessoa mudou o número no formulário. Senão mantém o do banco:
  // uma OS pode ter dado baixa enquanto o formulário estava aberto (antes essa baixa se perdia).
  const mudouEstoque = estoque_lido === undefined || Number(estoque) !== Number(estoque_lido);
  const estoqueFinal = mudouEstoque ? (Number(estoque) || 0) : atual.estoque;
  db.prepare(`
    UPDATE ${tabela} SET nome=?, descricao=?, codigo=?, categoria=?, preco_custo=?, preco_venda=?,
    estoque=?, estoque_minimo=?, unidade=?, ativo=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
  `).run(nome, descricao??null, limpo(codigo), categoriaMaiuscula(categoria), (ehAdmin(req) ? preco_custo : atual.preco_custo)||0, preco_venda||0, estoqueFinal, estoque_minimo||0, unidade||'un', ativo??1, req.params.id);
  gravarDetalhes(req.params.id, req.body);
  res.json({ mensagem: 'Produto atualizado.' });
});

// PATCH /api/produtos/:id/estoque — ajuste rápido de estoque
router.patch('/:id/estoque', exigirPermissao('produtos','editar'), (req, res) => {
  const { quantidade, operacao } = req.body; // operacao: 'add' | 'sub' | 'set'
  const prod = db.prepare(`SELECT estoque FROM ${tabela} WHERE id = ?`).get(req.params.id);
  if (!prod) return res.status(404).json({ erro: 'Produto não encontrado.' });

  const q = Number(quantidade);
  if (!Number.isFinite(q) || q < 0) return res.status(400).json({ erro: 'Informe uma quantidade válida (zero ou mais).' });
  let novo;
  if (operacao === 'add') novo = (prod.estoque || 0) + q;
  else if (operacao === 'sub') novo = (prod.estoque || 0) - q;
  else novo = q;

  db.prepare(`UPDATE ${tabela} SET estoque=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(novo, req.params.id);
  res.json({ estoque: novo });
});

router.delete('/:id', exigirPermissao('produtos','excluir'), (req, res) => {
  db.prepare(`DELETE FROM ${fotos} WHERE produto_id = ?`).run(req.params.id);
  if (detalhes) {
    db.prepare(`DELETE FROM ${detalhes} WHERE produto_id = ?`).run(req.params.id);
    codigosLoja.aposentar(req.params.id);
  }
  db.prepare(`DELETE FROM ${tabela} WHERE id = ?`).run(req.params.id);
  res.json({ mensagem: 'Produto excluído.' });
});

return router;
}

export default criarRotas('produtos', 'produto_fotos');
export const loja = criarRotas('loja_produtos', 'loja_fotos', 'loja_detalhes');
