// Versão GitHub: um usuário só (admin). Login e permissões sempre liberados.
export function autenticar(req, res, next) { next(); }
export function apenasAdmin(req, res, next) { next(); }
export function temPermissao() { return true; }
export function exigirPermissao() { return (req, res, next) => next(); }
