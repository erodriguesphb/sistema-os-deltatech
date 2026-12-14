import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';

const router = Router();
router.use(autenticar);

// Pasta onde as notas fiscais ficam salvas (incluída no backup)
const NF_DIR = path.join(__dirname, '..', '..', 'data', 'notas-fiscais');
if (!fs.existsSync(NF_DIR)) fs.mkdirSync(NF_DIR, { recursive: true });

const EXT_PERMITIDAS = ['.pdf', '.xml', '.jpg', '.jpeg', '.png', '.webp'];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, NF_DIR),
  filename:    (_req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const nome = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    cb(null, nome);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB por arquivo
  fileFilter: (_req, file, cb) => {
    const ok = EXT_PERMITIDAS.includes(path.extname(file.originalname).toLowerCase());
    cb(ok ? null : new Error('Envie a NF em PDF, XML ou imagem (JPG/PNG/WEBP).'), ok);
  }
});

// GET /api/ordens/:id/notas-fiscais
router.get('/:id/notas-fiscais', (req, res) => {
  const notas = db.prepare(
    'SELECT id, nome, arquivo, tamanho, criado_em FROM os_notas_fiscais WHERE ordem_id = ? ORDER BY id'
  ).all(req.params.id);
  res.json(notas);
});

// POST /api/ordens/:id/notas-fiscais/numero  { numero }  — versão GitHub: guarda só o número da NF
router.post('/:id/notas-fiscais/numero', exigirPermissao('ordens','editar'), (req, res) => {
  const numero = String(req.body?.numero || '').trim();
  if (!numero) return res.status(400).json({ erro: 'Digite o número da nota fiscal.' });
  if (numero.length > 60) return res.status(400).json({ erro: 'Número da nota muito grande.' });
  const repetida = db.prepare('SELECT 1 FROM os_notas_fiscais WHERE ordem_id = ? AND nome = ?').get(req.params.id, numero);
  if (repetida) return res.status(400).json({ erro: 'Essa nota já está nesta OS.' });
  const r = db.prepare("INSERT INTO os_notas_fiscais (ordem_id, nome, arquivo, tamanho) VALUES (?, ?, '', NULL)").run(req.params.id, numero);
  db.prepare('UPDATE ordens_servico SET nf_pj = 1 WHERE id = ?').run(req.params.id);
  res.status(201).json({ id: r.lastInsertRowid, nome: numero });
});

// POST /api/ordens/:id/notas-fiscais  (antigo: anexar arquivo — não usado na versão GitHub)
router.post('/:id/notas-fiscais', exigirPermissao('ordens','editar'), (req, res) => {
  upload.array('notas', 10)(req, res, (err) => {
    if (err) return res.status(400).json({ erro: err.message });
    if (!req.files || req.files.length === 0)
      return res.status(400).json({ erro: 'Nenhum arquivo enviado.' });

    const inserir = db.prepare(
      'INSERT INTO os_notas_fiscais (ordem_id, nome, arquivo, tamanho) VALUES (?, ?, ?, ?)'
    );

    const inseridas = req.files.map(f => {
      const r = inserir.run(req.params.id, f.originalname, f.filename, f.size);
      return { id: r.lastInsertRowid, nome: f.originalname, arquivo: f.filename, tamanho: f.size };
    });

    // Anexou NF → marca a OS como "tem NF PJ" mesmo que ainda não tenha clicado em Salvar
    db.prepare('UPDATE ordens_servico SET nf_pj = 1 WHERE id = ?').run(req.params.id);

    res.status(201).json(inseridas);
  });
});

// DELETE /api/ordens/:id/notas-fiscais/:nfId
router.delete('/:id/notas-fiscais/:nfId', exigirPermissao('ordens','editar'), (req, res) => {
  const nf = db.prepare('SELECT * FROM os_notas_fiscais WHERE id = ? AND ordem_id = ?')
    .get(req.params.nfId, req.params.id);

  if (!nf) return res.status(404).json({ erro: 'Nota fiscal não encontrada.' });

  if (nf.arquivo) { const filePath = path.join(NF_DIR, nf.arquivo); if (fs.existsSync(filePath)) fs.unlinkSync(filePath); }

  db.prepare('DELETE FROM os_notas_fiscais WHERE id = ?').run(nf.id);
  res.json({ mensagem: 'Nota fiscal excluída.' });
});

export default router;
