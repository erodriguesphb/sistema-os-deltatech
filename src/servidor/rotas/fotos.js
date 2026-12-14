import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';

const router = Router();
router.use(autenticar);

// Pasta onde as fotos ficam salvas
const FOTOS_DIR = path.join(__dirname, '..', '..', 'data', 'fotos');
if (!fs.existsSync(FOTOS_DIR)) fs.mkdirSync(FOTOS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, FOTOS_DIR),
  filename:    (_req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const nome = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    cb(null, nome);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB por foto
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|jpg|png|webp|gif)$/.test(file.mimetype);
    cb(ok ? null : new Error('Somente imagens são permitidas.'), ok);
  }
});

// GET /api/ordens/:id/fotos
router.get('/:id/fotos', (req, res) => {
  const fotos = db.prepare(
    'SELECT id, nome, arquivo, tamanho, criado_em FROM os_fotos WHERE ordem_id = ? ORDER BY id'
  ).all(req.params.id);
  res.json(fotos);
});

// POST /api/ordens/:id/fotos  (campo "fotos", até 10 arquivos)
router.post('/:id/fotos', exigirPermissao('ordens','criar','editar'), upload.array('fotos', 10), (req, res) => {
  if (!req.files || req.files.length === 0)
    return res.status(400).json({ erro: 'Nenhuma imagem enviada.' });

  // Versão GitHub: no máximo 3 fotos por OS (as fotos já chegam reduzidas)
  const MAX_FOTOS = 3;
  const jaTem = db.prepare('SELECT COUNT(*) AS n FROM os_fotos WHERE ordem_id = ?').get(req.params.id).n;
  if (jaTem + req.files.length > MAX_FOTOS) {
    const resta = Math.max(0, MAX_FOTOS - jaTem);
    return res.status(400).json({ erro: resta === 0
      ? `Esta OS já tem ${MAX_FOTOS} fotos (o máximo). Apague uma para enviar outra.`
      : `Cada OS pode ter no máximo ${MAX_FOTOS} fotos. Você ainda pode enviar ${resta}.` });
  }

  const inserir = db.prepare(
    'INSERT INTO os_fotos (ordem_id, nome, arquivo, tamanho) VALUES (?, ?, ?, ?)'
  );

  const inseridas = req.files.map(f => {
    const r = inserir.run(req.params.id, f.originalname, f.filename, f.size);
    return { id: r.lastInsertRowid, nome: f.originalname, arquivo: f.filename, tamanho: f.size };
  });

  res.status(201).json(inseridas);
});

// DELETE /api/ordens/:id/fotos/:fotoId
router.delete('/:id/fotos/:fotoId', exigirPermissao('ordens','editar'), (req, res) => {
  const foto = db.prepare('SELECT * FROM os_fotos WHERE id = ? AND ordem_id = ?')
    .get(req.params.fotoId, req.params.id);

  if (!foto) return res.status(404).json({ erro: 'Foto não encontrada.' });

  const filePath = path.join(FOTOS_DIR, foto.arquivo);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  db.prepare('DELETE FROM os_fotos WHERE id = ?').run(foto.id);
  res.json({ mensagem: 'Foto excluída.' });
});

export default router;
