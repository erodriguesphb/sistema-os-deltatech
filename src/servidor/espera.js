// Trechos de SQL da espera do cliente (as contas ficam em utils/esperaCliente.js).
// Data informada pela loja para uma linha `h` do histórico de status (null se não informou)
export const sqDesde = `(SELECT ew.desde FROM os_espera_cliente ew WHERE ew.ordem_id = h.ordem_id AND ew.inicio_status = h.inicio
  AND h.status = 'aguardando_cliente' ORDER BY ew.criado_em DESC, ew.id DESC LIMIT 1)`;
// Histórico da OS `os` em um texto só, para as funções dias_reparo e dias_loja_sem_espera
export const sqHistorico = `(SELECT group_concat(h.status || '|' || h.inicio || '|' || COALESCE(${sqDesde}, '') || '|' || h.id, ';')
  FROM os_status_historico h WHERE h.ordem_id = os.id)`;
