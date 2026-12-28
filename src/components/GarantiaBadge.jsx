import { ShieldCheck, ShieldOff } from 'lucide-react';
import { parseSQLiteDate } from '../utils/api';

/**
 * Badge de garantia CDC — 90 dias a partir da data de saída.
 * Exibe só depois que o aparelho saiu da loja: 'entregue' ou 'aguardando_pagamento'.
 *
 * Props:
 *   status     — status da OS
 *   dataSaida  — string ISO da data de saída (data_saida)
 *   updatedAt  — string ISO do updated_at (fallback quando data_saida é null)
 *   mini       — boolean: versão compacta para lista (padrão: false)
 */
export default function GarantiaBadge({ status, dataSaida, updatedAt, mini = false }) {
  if (!['entregue', 'aguardando_pagamento'].includes(status)) return null;

  // Usa data_saida; se nula, cai para updated_at como aproximação
  const dataRef = dataSaida || updatedAt;
  if (!dataRef) return null;

  const DIAS_GARANTIA = 90;
  // Conta por dia, no horário local: o 90º dia ainda está na garantia
  const saida = parseSQLiteDate(dataRef);
  const agora = new Date();
  const dia = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  const diasRestantes = DIAS_GARANTIA - (dia(agora) - dia(saida));

  if (diasRestantes < 0) {
    // Garantia expirada — mostra discretamente
    if (mini) {
      return (
        <span title="Garantia expirada (CDC 90 dias)"
          className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 font-medium">
          <ShieldOff size={10} />
          Exp.
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-400 font-medium border border-slate-200">
        <ShieldOff size={13} />
        Garantia expirada
      </span>
    );
  }

  // Define cor conforme dias restantes
  let colorClass;
  if (diasRestantes > 30) {
    colorClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (diasRestantes > 10) {
    colorClass = 'bg-yellow-50 text-yellow-700 border-yellow-200';
  } else {
    colorClass = 'bg-red-50 text-red-600 border-red-200';
  }

  const label = diasRestantes === 0 ? 'último dia' : diasRestantes === 1 ? '1 dia' : `${diasRestantes} dias`;
  const title = `Garantia CDC: ${label}${diasRestantes === 0 ? '' : diasRestantes === 1 ? ' restante' : ' restantes'} (vence em ${new Date(saida.getTime() + DIAS_GARANTIA * 86400000).toLocaleDateString('pt-BR')})`;

  if (mini) {
    return (
      <span title={title}
        className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full border font-semibold ${colorClass}`}>
        <ShieldCheck size={10} />
        {label}
      </span>
    );
  }

  return (
    <span title={title}
      className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border font-semibold ${colorClass}`}>
      <ShieldCheck size={13} />
      Garantia: {label}{diasRestantes === 0 ? '' : diasRestantes === 1 ? ' restante' : ' restantes'}
    </span>
  );
}
