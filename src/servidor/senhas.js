// Senha do aparelho: só serve enquanto ele está na loja (LGPD, arts. 15 e 16). Some quando a OS fecha.
// Se o aparelho tem outra OS aberta, a senha fica até essa fechar.
import db from './banco.js';
const FECHADAS = "('entregue', 'sem_reparo', 'cancelado')";
const ONDE = `NULLIF(senha_aparelho, '') IS NOT NULL
  AND EXISTS (SELECT 1 FROM ordens_servico o WHERE o.equipamento_id = equipamentos.id AND o.status IN ${FECHADAS})
  AND NOT EXISTS (SELECT 1 FROM ordens_servico o WHERE o.equipamento_id = equipamentos.id AND o.status NOT IN ${FECHADAS})`;
export function apagarSenhas() {
  if (!db.prepare(`SELECT 1 FROM equipamentos WHERE ${ONDE} LIMIT 1`).get()) return false;
  db.prepare(`UPDATE equipamentos SET senha_aparelho = NULL WHERE ${ONDE}`).run();
  return true;
}
