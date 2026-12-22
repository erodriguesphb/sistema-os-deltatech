// Retorno em garantia: a OS nova é ligada à OS original (aparelho voltou dentro dos 90 dias).
// É o principal indicador de qualidade do reparo (taxa de retorno).
// - "Em garantia" = OS Entregue ou Aguardando pagamento, com saída há até 90 dias (CDC, Art. 26, II).
// - A ligação fica na tabela os_retornos_garantia (ordem_id = OS nova, origem_id = OS original).
import db from './banco.js';

export const DIAS_GARANTIA = 90;
// Dia (local) em que o aparelho saiu. Data gravada pelo sistema vem em UTC ("...Z") e vira hora local;
// data antiga digitada no campo, sem fuso, já é hora local. Vazio cai para updated_at (UTC).
const SAIDA = `(CASE
  WHEN NULLIF(o.data_saida, '') IS NULL THEN date(o.updated_at, 'localtime')
  WHEN o.data_saida LIKE '%Z' THEN date(o.data_saida, 'localtime')
  ELSE date(o.data_saida) END)`;

export function hojeLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// OS do cliente que estavam na garantia na data de referência ('AAAA-MM-DD'), mais recentes primeiro.
// Sem cliente (clienteId = 0): todas as OS na garantia, de todos os clientes (botão "Retorno em garantia" da Nova OS).
export function osEmGarantia(clienteId, ref = hojeLocal(), excluirId = 0) {
  return db.prepare(`
    SELECT o.id, o.numero, o.status, o.equipamento_id, o.cliente_id, o.problema_descrito, o.solucao,
           c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           ${SAIDA} AS saida, date(${SAIDA}, '+${DIAS_GARANTIA} days') AS garantia_ate,
           CAST(julianday(date(${SAIDA}, '+${DIAS_GARANTIA} days')) - julianday(?) AS INTEGER) AS dias_restantes,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           u.nome AS tecnico_nome
      FROM ordens_servico o
      LEFT JOIN equipamentos e ON e.id = o.equipamento_id
      LEFT JOIN usuarios u ON u.id = o.tecnico_id
      LEFT JOIN clientes c ON c.id = o.cliente_id
     WHERE (? = 0 OR o.cliente_id = ?) AND o.id <> ?
       AND o.status IN ('entregue', 'aguardando_pagamento')
       AND ${SAIDA} <= ? AND date(${SAIDA}, '+${DIAS_GARANTIA} days') >= ?
     ORDER BY ${SAIDA} DESC, o.id DESC
  `).all(ref, clienteId || 0, clienteId || 0, excluirId || 0, ref, ref);
}

// Ligação de uma OS: de qual OS ela é retorno e quais OS voltaram depois dela
export function garantiaDaOS(ordemId) {
  const origem = db.prepare(`
    SELECT o.id, o.numero, ${SAIDA} AS saida, u.nome AS tecnico_nome, o.solucao
      FROM os_retornos_garantia r
      JOIN ordens_servico o ON o.id = r.origem_id
      LEFT JOIN usuarios u ON u.id = o.tecnico_id
     WHERE r.ordem_id = ?
  `).get(ordemId) || null;
  const retornos = db.prepare(`
    SELECT n.id, n.numero, n.status, n.data_entrada
      FROM os_retornos_garantia r
      JOIN ordens_servico n ON n.id = r.ordem_id
     WHERE r.origem_id = ?
     ORDER BY n.data_entrada
  `).all(ordemId);
  return { retorno_de: origem, retornos_garantia: retornos };
}

// Liga (ou desliga, com origemId vazio) a OS a uma OS original do mesmo cliente que estava na garantia
// na data de entrada da OS. Devolve uma mensagem de erro ou null.
export function definirRetorno(ordemId, origemId, usuarioId) {
  const os = db.prepare(`SELECT id, cliente_id, date(data_entrada, 'localtime') AS entrada FROM ordens_servico WHERE id = ?`).get(ordemId);
  if (!os) return 'OS não encontrada.';
  if (!origemId) {
    db.prepare('DELETE FROM os_retornos_garantia WHERE ordem_id = ?').run(ordemId);
    return null;
  }
  const valida = osEmGarantia(os.cliente_id, os.entrada, os.id).some(o => o.id === Number(origemId));
  if (!valida) return 'Essa OS não estava na garantia quando este aparelho deu entrada.';
  db.prepare('DELETE FROM os_retornos_garantia WHERE ordem_id = ?').run(ordemId);
  db.prepare('INSERT INTO os_retornos_garantia (ordem_id, origem_id, usuario_id) VALUES (?, ?, ?)').run(ordemId, Number(origemId), usuarioId || null);
  return null;
}

// Indicador do período ('AAAA-MM-DD' a 'AAAA-MM-DD'): retornos que deram entrada e OS entregues no período
export function retornosNoPeriodo(inicio, fim) {
  const lista = db.prepare(`
    SELECT n.id, n.numero, date(n.data_entrada, 'localtime') AS entrada, n.status, n.problema_descrito,
           o.id AS origem_id, o.numero AS origem_numero, ${SAIDA} AS origem_saida,
           COALESCE(u.nome, 'Sem técnico') AS tecnico_origem, c.nome AS cliente_nome,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
      FROM os_retornos_garantia r
      JOIN ordens_servico n ON n.id = r.ordem_id
      JOIN ordens_servico o ON o.id = r.origem_id
      LEFT JOIN usuarios u ON u.id = o.tecnico_id
      LEFT JOIN clientes c ON c.id = n.cliente_id
      LEFT JOIN equipamentos e ON e.id = n.equipamento_id
     WHERE date(n.data_entrada, 'localtime') BETWEEN ? AND ?
     ORDER BY n.data_entrada DESC
  `).all(inicio, fim);
  const entregues = db.prepare(`
    SELECT COUNT(*) AS n FROM ordens_servico o
     WHERE o.status IN ('entregue', 'aguardando_pagamento') AND ${SAIDA} BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM os_retornos_garantia rg WHERE rg.ordem_id = o.id)   -- o próprio retorno não é "entregue" da conta
  `).get(inicio, fim)?.n || 0;
  const porTecnico = {};
  for (const r of lista) porTecnico[r.tecnico_origem] = (porTecnico[r.tecnico_origem] || 0) + 1;
  return {
    quantidade: lista.length,
    entregues,
    taxa: entregues > 0 ? lista.length / entregues * 100 : null,
    por_tecnico: Object.entries(porTecnico).map(([tecnico, qtd]) => ({ tecnico, qtd })).sort((a, b) => b.qtd - a.qtd),
    lista,
  };
}
