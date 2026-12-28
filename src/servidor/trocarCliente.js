// OS que passa para outro cliente: o aparelho vai junto. Se ele tem outras OS do cliente anterior, vai uma cópia.
// Devolve o id do aparelho que a OS deve usar.
import db from './banco.js';

export function levarAparelho(ordemId, equipamentoId, clienteId) {
  if (!equipamentoId) return equipamentoId;
  const usadoEmOutras = db.prepare('SELECT COUNT(*) AS n FROM ordens_servico WHERE equipamento_id = ? AND id <> ?').get(equipamentoId, ordemId).n;
  if (!usadoEmOutras) {
    db.prepare('UPDATE equipamentos SET cliente_id = ? WHERE id = ?').run(clienteId, equipamentoId);
    return equipamentoId;
  }
  const e = db.prepare('SELECT * FROM equipamentos WHERE id = ?').get(equipamentoId);
  if (!e) return equipamentoId;
  return db.prepare(`INSERT INTO equipamentos (cliente_id, tipo, marca, modelo, numero_serie, imei, cor, senha_aparelho, acessorios, condicao_tela, condicao_carcaca, condicao_bateria, condicao_carregador, observacoes)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(clienteId, e.tipo, e.marca, e.modelo, e.numero_serie, e.imei, e.cor, e.senha_aparelho, e.acessorios, e.condicao_tela, e.condicao_carcaca, e.condicao_bateria, e.condicao_carregador, e.observacoes).lastInsertRowid;
}
