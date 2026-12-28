import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { selosDeTodos, seloDoCliente } from '../selosClientes.js';
import { exigirPermissao } from '../middleware.js';
import { normalizarTelefone, digitosDaBusca } from '../../utils/telefone.js';

// Tira os espaços das pontas de tudo o que foi digitado
const TEXTOS = ['nome', 'telefone', 'email', 'cpf_cnpj', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado', 'observacoes'];
const aparar = b => TEXTOS.forEach(c => { if (typeof b[c] === 'string') b[c] = b[c].trim(); });
// Já existe cadastro com o mesmo telefone ou documento?
function parecido(b) {
  const tel = normalizarTelefone(b.telefone), doc = String(b.cpf_cnpj || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return db.prepare('SELECT id, nome, telefone, cpf_cnpj FROM clientes').all().find(c =>
    (tel && normalizarTelefone(c.telefone) === tel) || (doc.length >= 11 && String(c.cpf_cnpj || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase() === doc));
}

const router = Router();
router.use(autenticar);

// ── Foto de cliente: setup do upload ─────────────────────────
const FOTOS_CLIENTES_DIR = path.join(__dirname, '..', '..', 'data', 'fotos-clientes');
if (!fs.existsSync(FOTOS_CLIENTES_DIR)) fs.mkdirSync(FOTOS_CLIENTES_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, FOTOS_CLIENTES_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `cliente-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, file.mimetype.startsWith('image/'));
  }
});

// Data de nascimento: só aceita YYYY-MM-DD (vazio = sem data)
const dataNasc = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;

// Aceita receber promoções? 1 = sim, 0 = não, null = não informado (vale a última resposta)
const PROMO = '(SELECT p.aceita FROM cliente_promocoes p WHERE p.cliente_id = clientes.id ORDER BY p.criado_em DESC, p.id DESC LIMIT 1) AS aceita_promocoes';
function gravarPromocoes(id, v, usuarioId) {
  if (v === undefined || v === null || v === '') return;
  const nova = Number(v) ? 1 : 0;
  if (db.prepare('SELECT aceita FROM cliente_promocoes WHERE cliente_id = ? ORDER BY criado_em DESC, id DESC LIMIT 1').get(id)?.aceita === nova) return;
  db.prepare('INSERT INTO cliente_promocoes (cliente_id, aceita, usuario_id) VALUES (?, ?, ?)').run(id, nova, usuarioId ?? null);
}

// GET /api/clientes?busca=texto
router.get('/', (req, res) => {
  const { busca } = req.query;
  let clientes;
  if (busca) {
    const like = `%${String(busca).trim()}%`, num = digitosDaBusca(busca);
    clientes = db.prepare(`
      SELECT clientes.*, ${PROMO} FROM clientes
      WHERE norm(nome) LIKE norm(?) OR telefone LIKE ? OR cpf_cnpj LIKE ? OR norm(email) LIKE norm(?)
         OR (? <> '' AND (digitos(telefone) LIKE ? OR digitos(cpf_cnpj) LIKE ?))
      ORDER BY nome
    `).all(like, like, like, like, num, `%${num}%`, `%${num}%`);
  } else {
    clientes = db.prepare(`SELECT clientes.*, ${PROMO} FROM clientes ORDER BY nome`).all();
  }
  res.json(clientes);
});

// GET /api/clientes/:id
// GET /api/clientes/selos — selo de pagamento de todos os clientes que têm selo
router.get('/selos', (req, res) => { res.json(selosDeTodos()); });

// GET /api/clientes/:id/selo — selo + histórico de pagamentos e prazos
router.get('/:id/selo', (req, res) => { res.json(seloDoCliente(Number(req.params.id))); });

// POST /api/clientes/:id/selo — Administrador coloca/tira o selo na mão
router.post('/:id/selo', apenasAdmin, (req, res) => {
  const selo = String(req.body?.selo || '');
  if (!['mau', 'bom', 'excelente', 'nenhum'].includes(selo)) return res.status(400).json({ erro: 'Selo inválido.' });
  const motivo = String(req.body?.motivo || '').trim().slice(0, 200) || null;
  db.prepare('INSERT INTO cliente_selos (cliente_id, selo, motivo, usuario_id) VALUES (?, ?, ?, ?)').run(Number(req.params.id), selo, motivo, req.usuario.id);
  res.json(seloDoCliente(Number(req.params.id)));
});

router.get('/:id', (req, res) => {
  const cliente = db.prepare(`SELECT clientes.*, ${PROMO} FROM clientes WHERE id = ?`).get(req.params.id);
  if (!cliente) return res.status(404).json({ erro: 'Cliente não encontrado.' });

  // Histórico de OS do cliente
  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.status, os.data_entrada, os.valor_total,
           os.equipamento_id, e.tipo, e.marca, e.modelo,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
    FROM ordens_servico os
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    WHERE os.cliente_id = ?
    ORDER BY os.data_entrada DESC
  `).all(req.params.id);

  res.json({ ...cliente, ordens });
});

// POST /api/clientes
router.post('/', exigirPermissao('clientes','criar'), (req, res) => {
  aparar(req.body);
  const { nome, telefone, email, cpf_cnpj, cep, logradouro, numero, complemento, bairro, cidade, estado, observacoes } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });
  const igual = !req.body.mesmo_assim && parecido(req.body);
  if (igual) return res.status(409).json({ erro: `${igual.nome} já está cadastrado com este telefone ou documento.`, repetido: igual.id });

  const result = db.prepare(`
    INSERT INTO clientes (nome, telefone, email, cpf_cnpj, cep, logradouro, numero, complemento, bairro, cidade, estado, observacoes, data_nascimento)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nome, telefone, email, cpf_cnpj, cep, logradouro, numero, complemento, bairro, cidade, estado, observacoes, dataNasc(req.body.data_nascimento));

  gravarPromocoes(result.lastInsertRowid, req.body.aceita_promocoes, req.usuario.id);
  res.status(201).json({ id: result.lastInsertRowid, mensagem: 'Cliente criado com sucesso.' });
});

// PUT /api/clientes/:id
const NOMES_CAMPOS = { nome: 'Nome', telefone: 'Telefone', email: 'E-mail', cpf_cnpj: 'CPF/CNPJ', cep: 'CEP', logradouro: 'Logradouro', numero: 'Número',
  complemento: 'Complemento', bairro: 'Bairro', cidade: 'Cidade', estado: 'Estado', observacoes: 'Observações', data_nascimento: 'Aniversário' };
router.put('/:id', exigirPermissao('clientes','editar'), (req, res) => {
  aparar(req.body);
  // _base = como o cadastro estava ao abrir. O que só outro aparelho mudou fica; o mesmo campo mudado nos dois avisa.
  const base = req.body._base;
  if (base) {
    const banco = db.prepare('SELECT * FROM clientes WHERE id = ?').get(req.params.id);
    if (!banco) return res.status(404).json({ erro: 'Este cliente foi excluído.' });
    const t = v => String(v ?? '').trim();
    const briga = [];
    for (const c of Object.keys(NOMES_CAMPOS)) {
      if (!(c in req.body) || t(banco[c]) === t(base[c])) continue;
      if (t(req.body[c]) === t(base[c])) req.body[c] = banco[c];
      else if (t(req.body[c]) !== t(banco[c])) briga.push(`${NOMES_CAMPOS[c]} (agora está "${t(banco[c]) || 'vazio'}")`);
    }
    if (briga.length) return res.status(409).json({ erro: `Não foi salvo: outro aparelho mudou ${briga.join(', ')}. Feche e abra o cadastro de novo.` });
  }
  const { nome, telefone, email, cpf_cnpj, cep, logradouro, numero, complemento, bairro, cidade, estado, observacoes } = req.body;
  if (!nome) return res.status(400).json({ erro: 'Nome é obrigatório.' });

  db.prepare(`
    UPDATE clientes SET nome=?, telefone=?, email=?, cpf_cnpj=?, cep=?, logradouro=?, numero=?,
    complemento=?, bairro=?, cidade=?, estado=?, observacoes=?, updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(nome, telefone, email, cpf_cnpj, cep, logradouro, numero, complemento, bairro, cidade, estado, observacoes, req.params.id);
  // Só mexe na data de nascimento quando ela vem no pedido
  if ('data_nascimento' in req.body) {
    db.prepare('UPDATE clientes SET data_nascimento = ? WHERE id = ?').run(dataNasc(req.body.data_nascimento), req.params.id);
  }

  gravarPromocoes(req.params.id, req.body.aceita_promocoes, req.usuario.id);
  res.json({ mensagem: 'Cliente atualizado.' });
});

// DELETE /api/clientes/:id
router.delete('/:id', exigirPermissao('clientes','excluir'), (req, res) => {
  const osVinculada = db.prepare('SELECT id FROM ordens_servico WHERE cliente_id = ? LIMIT 1').get(req.params.id);
  if (osVinculada) return res.status(409).json({ erro: 'Cliente possui OS vinculadas e não pode ser excluído.' });

  // O código de indicação (ou cupom) dele já deu desconto na OS de outra pessoa: apagar mudaria aquela OS
  const usado = db.prepare(`SELECT os.numero FROM cupom_usos u JOIN cupons c ON c.id = u.cupom_id JOIN ordens_servico os ON os.id = u.ordem_id
    WHERE c.cliente_id = ? OR c.indicador_cliente_id = ? LIMIT 1`).get(req.params.id, req.params.id);
  if (usado) return res.status(409).json({ erro: `Um cupom deste cliente foi usado na ${usado.numero}. O cadastro não pode ser excluído.` });

  // Remove foto do disco se existir
  const atual = db.prepare('SELECT foto FROM clientes WHERE id = ?').get(req.params.id);
  if (atual?.foto) {
    const fotoPath = path.join(FOTOS_CLIENTES_DIR, atual.foto);
    if (fs.existsSync(fotoPath)) fs.unlinkSync(fotoPath);
  }

  db.prepare('DELETE FROM clientes WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'Cliente excluído.' });
});

// ── POST /api/clientes/:id/foto ───────────────────────────────
router.post('/:id/foto', exigirPermissao('clientes','criar','editar'), upload.single('foto'), (req, res) => {
  if (!req.file) return res.status(400).json({ erro: 'Nenhuma imagem enviada.' });

  // Remove foto antiga do disco se existir
  const atual = db.prepare('SELECT foto FROM clientes WHERE id = ?').get(req.params.id);
  if (atual?.foto) {
    const fotoAntigaPath = path.join(FOTOS_CLIENTES_DIR, atual.foto);
    if (fs.existsSync(fotoAntigaPath)) fs.unlinkSync(fotoAntigaPath);
  }

  db.prepare('UPDATE clientes SET foto = ? WHERE id = ?').run(req.file.filename, req.params.id);
  res.json({ foto: req.file.filename });
});

// ── DELETE /api/clientes/:id/foto ────────────────────────────
router.delete('/:id/foto', exigirPermissao('clientes','editar'), (req, res) => {
  const atual = db.prepare('SELECT foto FROM clientes WHERE id = ?').get(req.params.id);
  if (atual?.foto) {
    const fotoPath = path.join(FOTOS_CLIENTES_DIR, atual.foto);
    if (fs.existsSync(fotoPath)) fs.unlinkSync(fotoPath);
    db.prepare('UPDATE clientes SET foto = NULL WHERE id = ?').run(req.params.id);
  }
  res.json({ mensagem: 'Foto removida.' });
});

export default router;
