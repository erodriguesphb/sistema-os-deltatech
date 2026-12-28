// Datas do fechamento da OS (Versão 10.8). Tabela os_datas_fechamento: uma linha por OS.
// - Data do pagamento: quando é diferente do dia em que alguém mudou o status (ex.: pagou dia 30 e foi lançado dia 2).
//   Sem linha, vale o histórico de status, como antes.
// - Reabrir a OS guarda aqui as datas originais. Ao fechar de novo com o mesmo status, elas voltam:
//   corrigir um texto não muda o dinheiro de mês nem o ano do MEI.
import db from './banco.js';

export const sqPagoGuardado = (a = 'os') => `(SELECT df.pago_em FROM os_datas_fechamento df WHERE df.ordem_id = ${a}.id AND df.status = ${a}.status)`;
const FECHADOS = ['entregue', 'sem_reparo', 'cancelado'];
const doisD = n => String(n).padStart(2, '0');
export const diaLocal = d => `${d.getFullYear()}-${doisD(d.getMonth() + 1)}-${doisD(d.getDate())}`;
const instante = v => { const t = String(v || ''); return new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(t) || t.includes('T') ? t : t.replace(' ', 'T') + 'Z'); };
const dataValida = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && diaLocal(new Date(`${s}T12:00:00`)) === s;

export const lerDatas = id => db.prepare('SELECT status, pago_em, saida FROM os_datas_fechamento WHERE ordem_id = ?').get(id) || null;
export function guardarDatas(id, { status, pago_em, saida }, usuarioId) {
  db.prepare('DELETE FROM os_datas_fechamento WHERE ordem_id = ?').run(id);
  db.prepare('INSERT INTO os_datas_fechamento (ordem_id, status, pago_em, saida, usuario_id) VALUES (?, ?, ?, ?, ?)').run(id, status, pago_em || null, saida || null, usuarioId || null);
}
// Status mudou para um de fechamento: vale a data informada; sem ela, a original de antes da reabertura; senão, hoje
export function aoFechar(id, status, pagoEm, usuarioId) {
  if (!FECHADOS.includes(status)) return;
  const antes = lerDatas(id);
  const d = pagoEm || (antes?.status === status ? antes.pago_em : null);
  if (d && d !== diaLocal(new Date())) guardarDatas(id, { status, pago_em: d, saida: antes?.saida }, usuarioId);
  else db.prepare('DELETE FROM os_datas_fechamento WHERE ordem_id = ?').run(id);
}

// Devolvem o texto do erro, ou null
export function erroNaSaida(saida, entrada) {
  const s = instante(saida);
  if (isNaN(s)) return 'Data de saída inválida.';
  if (s > new Date(Date.now() + 10 * 60000)) return 'A data de saída não pode ser no futuro.';
  if (entrada && diaLocal(s) < diaLocal(instante(entrada))) return 'A data de saída não pode ser antes da entrada do aparelho. Confira o dia, o mês e o ano.';
  return null;
}
export function erroNoPagamento(pagoEm, entrada) {
  if (!dataValida(pagoEm)) return 'Data do pagamento inválida.';
  if (pagoEm > diaLocal(new Date())) return 'A data do pagamento não pode ser no futuro.';
  if (entrada && pagoEm < diaLocal(instante(entrada))) return 'A data do pagamento não pode ser antes da entrada do aparelho. Confira o dia, o mês e o ano.';
  return null;
}
