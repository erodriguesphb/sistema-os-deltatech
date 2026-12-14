// Login e permissões (iguais ao sistema antigo).
// req.usuario é quem fez login neste aparelho (veja roteador.js → usuarioAtual).
// Admin pode tudo; técnico segue configuracoes.permissoes_tecnico (tela Permissões).
import db from './banco.js';

export function autenticar(req, res, next) {
  if (!req.usuario) return res.status(401).json({ erro: 'Faça login para continuar.' });
  next();
}

export function apenasAdmin(req, res, next) {
  if (req.usuario?.perfil !== 'admin') return res.status(403).json({ erro: 'Acesso restrito a administradores.' });
  next();
}

function lerPermissoesTecnico() {
  try {
    const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'permissoes_tecnico'").get();
    return row ? JSON.parse(row.valor) : {};
  } catch { return {}; }
}

export function temPermissao(usuario, modulo, acao) {
  if (usuario?.perfil === 'admin') return true;
  return lerPermissoesTecnico()?.[modulo]?.[acao] === true;
}

export function exigirPermissao(modulo, ...acoes) {
  return (req, res, next) => {
    if (!req.usuario) return res.status(401).json({ erro: 'Faça login para continuar.' });
    if (acoes.some(acao => temPermissao(req.usuario, modulo, acao))) return next();
    return res.status(403).json({ erro: `Você não tem permissão para ${acoes[0]} em ${modulo}.` });
  };
}
