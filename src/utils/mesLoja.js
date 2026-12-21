// Mês da loja: do dia 22 ao dia 21 (dia do aluguel). Leva o nome do mês em que termina:
// 22/11 a 21/12 = "Dezembro". Chave no formato AAAA-MM.
import { periodoDe, limitesPeriodo } from '../servidor/previsao.js';

const p2 = n => String(n).padStart(2, '0');
export const NOMES_MES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

// data_entrada vem do banco em UTC ("AAAA-MM-DD HH:MM:SS"); vira data local
export function dataLocal(valor) {
  if (!valor) return null;
  const s = String(valor);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); }
  const iso = s.includes('T') ? s : s.replace(' ', 'T');
  const d = new Date(/Z$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : iso + 'Z');
  return isNaN(d) ? null : d;
}

export function chaveMesLoja(data = new Date()) {
  const { ano, mes } = periodoDe(data, 'ciclo');
  return `${ano}-${p2(mes)}`;
}

export function somarMesLoja(chave, n) {
  const [a, m] = chave.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
}

// { nome: 'Dezembro 2026', inicio: '22/11', fim: '21/12' }
export function infoMesLoja(chave) {
  const [a, m] = chave.split('-').map(Number);
  const [ini, fim] = limitesPeriodo(a, m, 'ciclo');
  const dm = d => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
  return { nome: `${NOMES_MES[m - 1]} ${a}`, inicio: dm(ini), fim: dm(fim) };
}
