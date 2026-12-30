import { Link } from 'react-router-dom';
import { STATUS_LABELS, STATUS_COLORS } from '../utils/api';
import { COR } from './OSCartao';
import EquipamentoPronto, { useProntos } from './EquipamentoPronto';

// Cartão "OS por Status" do Painel: progresso geral no topo e uma barra de nível em cada status.
// Concluída = Entregue ou Sem reparo (o aparelho voltou para o cliente). Cancelada fica fora da conta (regra do dono, 29/12/2026):
// aparece na lista só com a quantidade.

// Lista: ordem do trabalho, da proposta até a entrega
const ORDEM = ['orcamento', 'aguardando_cliente', 'aberto', 'em_andamento', 'aguardando_peca', 'finalizado', 'aguardando_pagamento', 'entregue', 'sem_reparo'];
const posicao = s => (ORDEM.indexOf(s) + 1) || ORDEM.length + 1;

// Barra do topo: as concluídas primeiro, para encher da esquerda para a direita
const CONCLUIDAS = ['entregue', 'sem_reparo'];
const posicaoTopo = s => (CONCLUIDAS.includes(s) ? CONCLUIDAS.indexOf(s) - CONCLUIDAS.length : posicao(s));

const corBarra = s => COR[s]?.barra || 'bg-slate-400';

// Não arredonda para 0% o que existe, nem para 100% o que ainda falta
function porcento(parte, total) {
  if (!total || !parte) return '0%';
  const p = Math.round((parte / total) * 100);
  if (p === 0) return '<1%';
  return `${p === 100 && parte < total ? 99 : p}%`;
}

export default function OSPorStatus({ porStatus, className = '' }) {
  const prontos = useProntos();
  const lista = porStatus.filter(s => s.quantidade > 0).sort((a, b) => posicao(a.status) - posicao(b.status));
  const somar = f => lista.filter(f).reduce((t, s) => t + s.quantidade, 0);
  const total = somar(s => s.status !== 'cancelado');   // sem as canceladas
  const concluidas = somar(s => CONCLUIDAS.includes(s.status));
  const canceladas = somar(s => s.status === 'cancelado');
  const emAberto = total - concluidas;

  return (
    <div className={`card ${className}`}>
      <h2 className="font-semibold text-slate-700 mb-3 text-sm">OS por Status</h2>

      {lista.length === 0 ? <p className="text-sm text-slate-400">Nenhuma OS ainda.</p> : (
        <>
          <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
            <span><strong className="text-xl text-green-700">{porcento(concluidas, total)}</strong> concluídas</span>
            <span>{concluidas} de {total} OS</span>
          </div>
          <div className="flex gap-0.5 h-3 rounded-full overflow-hidden my-1.5" aria-hidden="true">
            {lista.filter(s => s.status !== 'cancelado').sort((a, b) => posicaoTopo(a.status) - posicaoTopo(b.status)).map(({ status, quantidade }) => (
              <div key={status} className={corBarra(status)} style={{ flex: `${quantidade} 1 0`, minWidth: 3 }}
                title={`${STATUS_LABELS[status]}: ${quantidade}`} />
            ))}
          </div>
          <div className="flex justify-between gap-2 text-xs text-slate-500">
            <span>{emAberto} em aberto</span>
            {canceladas > 0 && <span>{canceladas} {canceladas === 1 ? 'cancelada' : 'canceladas'} fora da conta</span>}
          </div>

          <EquipamentoPronto prontos={prontos} className="mt-3" />

          <div className="space-y-0.5 pt-2 mt-3 border-t border-slate-100">
            {lista.map(({ status, quantidade }) => (
              <Link key={status} to={`/ordens?status=${status}`}
                className="grid grid-cols-[9.5rem_minmax(0,1fr)_1.75rem_2rem] items-center gap-2 py-0.5 hover:bg-slate-50 rounded px-1 -mx-1 transition-colors">
                <span className={`${STATUS_COLORS[status]} justify-self-start whitespace-nowrap`}>{STATUS_LABELS[status]}</span>
                <span className="h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                  <span className={`block h-full rounded-full ${corBarra(status)}`} style={{ width: `${Math.min(100, (quantidade / (total || 1)) * 100)}%`, minWidth: 5 }} />
                </span>
                <span className="font-bold text-slate-700 text-right">{quantidade}</span>
                <span className="text-[11px] text-slate-500 text-right">{status === 'cancelado' ? '—' : porcento(quantidade, total)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
