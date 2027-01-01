import db from '../banco.js';
import { juntarTipos, padronizarTipo } from '../../utils/tiposEquipamento.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';

const FRONTEND_PUBLIC = path.join(__dirname, '..', '..', '..', 'frontend', 'public');
const FRONTEND_DIST   = path.join(__dirname, '..', '..', '..', 'frontend', 'dist');

function salvarLogoArquivo(base64DataUrl) {
  if (!base64DataUrl || !base64DataUrl.startsWith('data:')) return;
  try {
    // Tudo depois da vírgula do data URL (o regex antigo falhava em tipos como image/svg+xml)
    const base64 = base64DataUrl.slice(base64DataUrl.indexOf(',') + 1);
    const buffer = Buffer.from(base64, 'base64');
    fs.writeFileSync(path.join(FRONTEND_PUBLIC, 'logo.png'), buffer);
    if (fs.existsSync(FRONTEND_DIST)) {
      fs.writeFileSync(path.join(FRONTEND_DIST, 'logo.png'), buffer);
    }
  } catch (_) {}
}

// Grava empresa-meta.js estático — lido sincronamente pelo index.html
// antes do React renderizar, garantindo título/segmento corretos no loading screen
function salvarEmpresaMeta(campos) {
  const meta = {
    nome_sistema:  campos.nome_sistema  || '',
    nome_fantasia: campos.nome_fantasia || '',
    razao_social:  campos.razao_social  || '',
    segmento:      campos.segmento      || '',
  };
  const conteudo = `window.__EMPRESA_META__=${JSON.stringify(meta)};`;
  try {
    fs.writeFileSync(path.join(FRONTEND_PUBLIC, 'empresa-meta.js'), conteudo, 'utf8');
    if (fs.existsSync(FRONTEND_DIST)) {
      fs.writeFileSync(path.join(FRONTEND_DIST, 'empresa-meta.js'), conteudo, 'utf8');
    }
  } catch (_) {}
}

export { salvarEmpresaMeta };

const router = Router();

// GET /api/configuracoes/permissoes — qualquer usuário autenticado pode ler
router.get('/permissoes', autenticar, (req, res) => {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'permissoes_tecnico'").get();
  res.json(JSON.parse(row.valor));
});

// PUT /api/configuracoes/permissoes — somente admin pode salvar
router.put('/permissoes', autenticar, apenasAdmin, (req, res) => {
  const perms = req.body;
  db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'permissoes_tecnico'")
    .run(JSON.stringify(perms));
  // Força checkpoint WAL → permissões gravadas no .db principal imediatamente
  try { db.exec('PRAGMA wal_checkpoint(PASSIVE)'); } catch (_) {}
  res.json({ mensagem: 'Permissões salvas com sucesso.' });
});

// GET /api/configuracoes/empresa — público (necessário para tela de login exibir logo)
router.get('/empresa', (req, res) => {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'dados_empresa'").get();
  if (!row) return res.json({});
  try { res.json(JSON.parse(row.valor)); } catch (_) { res.json({}); }
});

// PUT /api/configuracoes/empresa — somente admin pode salvar
router.put('/empresa', autenticar, apenasAdmin, (req, res) => {
  const dados = req.body;
  // Sem limite de tamanho para a logo (a tela já reduz a imagem antes de enviar).
  const campos = {
    razao_social:       dados.razao_social       || '',
    nome_fantasia:      dados.nome_fantasia       || '',
    nome_sistema:       dados.nome_sistema        || '',
    cnpj:               dados.cnpj               || '',
    inscricao_estadual: dados.inscricao_estadual  || '',
    endereco:           dados.endereco            || '',
    telefone:           dados.telefone            || '',
    email:              dados.email               || '',
    segmento:           dados.segmento           || '',
    logo:               dados.logo               ?? null,
  };
  db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'dados_empresa'")
    .run(JSON.stringify(campos));
  try { db.exec('PRAGMA wal_checkpoint(PASSIVE)'); } catch (_) {}

  // Atualiza arquivos estáticos (logo.png e empresa-meta.js)
  if (campos.logo) salvarLogoArquivo(campos.logo);
  salvarEmpresaMeta(campos);

  res.json({ mensagem: 'Dados da empresa salvos com sucesso.' });
});

// GET /api/configuracoes/whatsapp-templates — qualquer usuário autenticado pode ler
router.get('/whatsapp-templates', autenticar, (req, res) => {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'whatsapp_templates'").get();
  if (!row) return res.json({ um_dia_antes: '', no_dia: '', atrasado: '' });
  try { res.json(JSON.parse(row.valor)); } catch (_) { res.json({ um_dia_antes: '', no_dia: '', atrasado: '' }); }
});

// PUT /api/configuracoes/whatsapp-templates — somente admin pode salvar
router.put('/whatsapp-templates', autenticar, apenasAdmin, (req, res) => {
  const { um_dia_antes, no_dia, atrasado } = req.body;
  const dados = {
    um_dia_antes: typeof um_dia_antes === 'string' ? um_dia_antes : '',
    no_dia:       typeof no_dia       === 'string' ? no_dia       : '',
    atrasado:     typeof atrasado     === 'string' ? atrasado     : '',
  };
  const existe = db.prepare("SELECT chave FROM configuracoes WHERE chave = 'whatsapp_templates'").get();
  if (existe) {
    db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'whatsapp_templates'").run(JSON.stringify(dados));
  } else {
    db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('whatsapp_templates', ?)").run(JSON.stringify(dados));
  }
  try { db.exec('PRAGMA wal_checkpoint(PASSIVE)'); } catch (_) {}
  res.json({ mensagem: 'Modelos de mensagem salvos com sucesso.' });
});

// ── Tipos de equipamento criados pelo usuário ──────────────────────────────
function lerTiposCriados() {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'tipos_equipamento'").get();
  try { const l = JSON.parse(row?.valor || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; }
}

// Ícone escolhido para cada tipo criado ({ "Nome do tipo": "chave" }, chaves de src/utils/iconeAparelho.js)
function lerIconesTipos() {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'tipos_equipamento_icones'").get();
  try { const m = JSON.parse(row?.valor || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch (_) { return {}; }
}
function gravarIconesTipos(mapa) {
  const valor = JSON.stringify(mapa);
  if (db.prepare("SELECT chave FROM configuracoes WHERE chave = 'tipos_equipamento_icones'").get()) {
    db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'tipos_equipamento_icones'").run(valor);
  } else {
    db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('tipos_equipamento_icones', ?)").run(valor);
  }
}
const chaveIconeValida = c => typeof c === 'string' && /^[a-z]{1,20}$/.test(c);

// GET /api/configuracoes/tipos-equipamento — lista completa (padrão + criados) e os ícones escolhidos
router.get('/tipos-equipamento', autenticar, (req, res) => {
  res.json({ tipos: juntarTipos(lerTiposCriados()), icones: lerIconesTipos() });
});

// POST /api/configuracoes/tipos-equipamento — cria um tipo novo (qualquer usuário logado)
router.post('/tipos-equipamento', autenticar, (req, res) => {
  const nome = padronizarTipo(String(req.body?.nome || '').trim().replace(/\s+/g, ' '));
  if (!nome) return res.status(400).json({ erro: 'Digite o nome do tipo.' });
  if (nome.length > 40) return res.status(400).json({ erro: 'Nome muito grande (máximo 40 letras).' });
  const icone = chaveIconeValida(req.body?.icone) ? req.body.icone : null;
  const atuais = juntarTipos(lerTiposCriados());
  const igual = atuais.find(t => t.toLowerCase() === nome.toLowerCase());
  if (igual) {
    if (icone) gravarIconesTipos({ ...lerIconesTipos(), [igual]: icone });
    return res.json({ tipo: igual, tipos: atuais, icones: lerIconesTipos(), jaExistia: true });
  }
  const criados = [...lerTiposCriados(), nome];
  const valor = JSON.stringify(criados);
  if (db.prepare("SELECT chave FROM configuracoes WHERE chave = 'tipos_equipamento'").get()) {
    db.prepare("UPDATE configuracoes SET valor = ? WHERE chave = 'tipos_equipamento'").run(valor);
  } else {
    db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('tipos_equipamento', ?)").run(valor);
  }
  if (icone) gravarIconesTipos({ ...lerIconesTipos(), [nome]: icone });
  res.json({ tipo: nome, tipos: juntarTipos(criados), icones: lerIconesTipos() });
});

export default router;
