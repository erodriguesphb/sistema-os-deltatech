import db from '../banco.js';
import bcrypt from 'bcryptjs';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';

const router = Router();

// ── Avatar upload setup ───────────────────────────────────────
const AVATARES_DIR = path.join(__dirname, '..', '..', 'data', 'avatares');
if (!fs.existsSync(AVATARES_DIR)) fs.mkdirSync(AVATARES_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AVATARES_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `avatar-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^image\/(jpeg|jpg|png|webp)$/.test(file.mimetype);
    cb(ok ? null : new Error('Somente imagens são permitidas.'), ok);
  }
});

// Foto de usuário: só o admin ou o próprio usuário pode trocar/remover
function adminOuProprio(req, res, next) {
  if (req.usuario?.perfil === 'admin' || String(req.usuario?.id) === String(req.params.id)) return next();
  return res.status(403).json({ erro: 'Você só pode alterar a sua própria foto.' });
}

// ── POST /api/auth/login ──────────────────────────────────────
router.post('/login', (req, res) => {
  const { email, senha } = req.body;
  if (!email || !senha) return res.status(400).json({ erro: 'Email e senha são obrigatórios.' });

  const usuario = db.prepare('SELECT * FROM usuarios WHERE lower(email) = lower(?) AND ativo = 1').get(String(email).trim());
  if (!usuario || !usuario.senha) return res.status(401).json({ erro: 'Credenciais inválidas.' });
  if (!bcrypt.compareSync(senha, usuario.senha)) return res.status(401).json({ erro: 'Credenciais inválidas.' });

  res.json({
    token: 'local',
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
      foto: usuario.foto || null
    }
  });
});

// ── GET /api/auth/me ──────────────────────────────────────────
router.get('/me', autenticar, (req, res) => {
  const usuario = db.prepare('SELECT id, nome, email, perfil, foto FROM usuarios WHERE id = ?').get(req.usuario.id);
  res.json(usuario);
});

// ── GET /api/auth/tecnicos ─────────────────────────────────────
// Acessível a qualquer usuário autenticado (para popular dropdowns de técnico)
router.get('/tecnicos', autenticar, (req, res) => {
  const tecnicos = db.prepare(
    // Versão GitHub: só os técnicos (Eduardo e Mariana) aparecem nas listas de técnico / "Aberta por"
    "SELECT id, nome, perfil, foto FROM usuarios WHERE ativo = 1 AND perfil = 'tecnico' ORDER BY nome"
  ).all();
  res.json(tecnicos);
});

// ── GET /api/auth/usuarios ────────────────────────────────────
router.get('/usuarios', autenticar, apenasAdmin, (req, res) => {
  const usuarios = db.prepare('SELECT id, nome, email, perfil, ativo, foto, created_at FROM usuarios ORDER BY nome').all();
  res.json(usuarios);
});

// ── POST /api/auth/usuarios ───────────────────────────────────
router.post('/usuarios', autenticar, apenasAdmin, (req, res) => {
  const { nome, email, senha, perfil } = req.body;
  if (!nome || !email || !senha) return res.status(400).json({ erro: 'Nome, email e senha são obrigatórios.' });

  const emailNorm = String(email).trim().toLowerCase();
  const existe = db.prepare('SELECT id FROM usuarios WHERE lower(email) = ?').get(emailNorm);
  if (existe) return res.status(409).json({ erro: 'Email já cadastrado.' });

  const senhaHash = bcrypt.hashSync(senha, 10);
  const result = db.prepare('INSERT INTO usuarios (nome, email, senha, perfil) VALUES (?, ?, ?, ?)').run(nome, emailNorm, senhaHash, perfil || 'tecnico');
  res.status(201).json({ id: result.lastInsertRowid, mensagem: 'Usuário criado com sucesso.' });
});

// ── PUT /api/auth/usuarios/:id ────────────────────────────────
router.put('/usuarios/:id', autenticar, apenasAdmin, (req, res) => {
  const { nome, senha, perfil, ativo } = req.body;
  const { id } = req.params;
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!nome || !email) return res.status(400).json({ erro: 'Nome e email são obrigatórios.' });
  if (db.prepare('SELECT id FROM usuarios WHERE lower(email) = ? AND id <> ?').get(email, id))
    return res.status(409).json({ erro: 'Email já cadastrado para outro usuário.' });
  // Nunca deixar o sistema sem administrador ativo (senão ninguém abre Usuários, Permissões e Sincronização)
  const ficaAdmin = perfil === 'admin' && Number(ativo ?? 1) === 1;
  if (!ficaAdmin) {
    const outrosAdmins = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE perfil = 'admin' AND ativo = 1 AND id <> ?").get(id).n;
    if (outrosAdmins === 0) return res.status(400).json({ erro: 'Este é o único administrador ativo. Crie ou ative outro administrador antes de mudar este.' });
  }

  if (senha) {
    const senhaHash = bcrypt.hashSync(senha, 10);
    db.prepare('UPDATE usuarios SET nome=?, email=?, senha=?, perfil=?, ativo=? WHERE id=?').run(nome, email, senhaHash, perfil, ativo ?? 1, id);
  } else {
    db.prepare('UPDATE usuarios SET nome=?, email=?, perfil=?, ativo=? WHERE id=?').run(nome, email, perfil, ativo ?? 1, id);
  }
  res.json({ mensagem: 'Usuário atualizado.' });
});

// ── POST /api/auth/usuarios/:id/foto ─────────────────────────
router.post('/usuarios/:id/foto', autenticar, adminOuProprio, upload.single('foto'), (req, res) => {
  if (!req.file) return res.status(400).json({ erro: 'Nenhuma imagem enviada.' });

  // Remove foto antiga do disco se existir
  const atual = db.prepare('SELECT foto FROM usuarios WHERE id = ?').get(req.params.id);
  if (atual?.foto) {
    const fotoAntigaPath = path.join(AVATARES_DIR, atual.foto);
    if (fs.existsSync(fotoAntigaPath)) fs.unlinkSync(fotoAntigaPath);
  }

  db.prepare('UPDATE usuarios SET foto = ? WHERE id = ?').run(req.file.filename, req.params.id);
  res.json({ foto: req.file.filename });
});

// ── DELETE /api/auth/usuarios/:id/foto ───────────────────────
router.delete('/usuarios/:id/foto', autenticar, adminOuProprio, (req, res) => {
  const atual = db.prepare('SELECT foto FROM usuarios WHERE id = ?').get(req.params.id);
  if (atual?.foto) {
    const fotoPath = path.join(AVATARES_DIR, atual.foto);
    if (fs.existsSync(fotoPath)) fs.unlinkSync(fotoPath);
    db.prepare('UPDATE usuarios SET foto = NULL WHERE id = ?').run(req.params.id);
  }
  res.json({ mensagem: 'Foto removida.' });
});

export default router;
