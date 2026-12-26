// Tempo de loja aberta (regra do dono em 26/12/2026): o tempo das OS só corre no horário de atendimento.
// Domingo, feriado, noite e almoço não contam. O horário e os feriados ficam em servidor/previsao.js.
// Garantia, prazo de pagamento e selos continuam em dias corridos.
import { HORARIO, horasAberta, fatorCalendario } from '../servidor/previsao.js';

export const HORAS_DIA = horasAberta(1);   // 1 dia de trabalho = expediente de segunda a sexta (7h30)

const amanha = d => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const zero = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const abre = d => horasAberta(d.getDay()) * fatorCalendario(d) > 0;

// Horas de loja aberta entre dois momentos (Date). Véspera de feriado conta só a 1ª metade do expediente.
export function horasDeLoja(de, ate) {
  if (!de || !ate || isNaN(de) || isNaN(ate) || ate <= de) return 0;
  let total = 0;
  for (let d = zero(de); d < ate; d = amanha(d)) {
    let resta = horasAberta(d.getDay()) * fatorCalendario(d);
    for (const [a, b] of HORARIO[d.getDay()]) {
      const dura = Math.min(b - a, resta);
      if (dura <= 0) break;
      resta -= dura;
      const ini = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, a * 60);
      const fim = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, (a + dura) * 60);
      total += Math.max(0, Math.min(fim, ate) - Math.max(ini, de)) / 3600000;
    }
  }
  return total;
}

// Quantos dias a loja abriu depois do dia `de`, até o dia `ate` (inclusive). Mesmo dia = 0.
export function diasDeLoja(de, ate) {
  if (!de || !ate || isNaN(de) || isNaN(ate)) return null;
  let n = 0;
  for (let d = amanha(zero(de)), f = zero(ate); d <= f; d = amanha(d)) if (abre(d)) n++;
  return n;
}

// Para o SQL: textos "AAAA-MM-DD HH:MM:SS" já em hora local
const local = s => (s == null ? null : new Date(String(s).replace(' ', 'T')));
export const sqlDiasTrabalho = (a, b) => (a == null || b == null ? null : horasDeLoja(local(a), local(b)) / HORAS_DIA);
export const sqlDiasLoja = (a, b) => diasDeLoja(local(a), local(b));

// 0.5 → "30 min" · 5 → "5 h" · 17 → "2 d 2 h" (1 d = 7h30 de loja aberta)
export function textoHoras(h) {
  const min = Math.round(h * 60), dia = HORAS_DIA * 60;
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  if (min < dia) { const m = min % 60; return `${Math.floor(min / 60)} h${m ? ` ${m} min` : ''}`; }
  const d = Math.floor(min / dia), r = Math.floor((min % dia) / 60);
  return r ? `${d} d ${r} h` : `${d} d`;
}
