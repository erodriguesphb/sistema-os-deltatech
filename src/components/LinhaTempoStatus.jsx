import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';

function duracao(dias) {
  if (dias == null) return '';
  const horas = dias * 24;
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (dias < 1) return `${Math.round(horas)} h`;
  const d = Math.floor(dias);
  const h = Math.round((dias - d) * 24);
  return h ? `${d} d ${h} h` : `${d} d`;
}

// Linha do tempo da OS: quanto tempo ficou em cada status (histórico gravado a cada troca)
export default function LinhaTempoStatus({ ordemId }) {
  const [linhas, setLinhas] = useState([]);

  useEffect(() => {
    api.get(`/ordens/${ordemId}/historico-status`).then(r => setLinhas(r.data)).catch(() => {});
  }, [ordemId]);

  if (linhas.length === 0) return null;

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold text-slate-700 flex items-center gap-2">
        <History size={16}/> Linha do tempo
      </h2>
      <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3">
        {linhas.map(l => (
          <li key={l.id} className="ml-4">
            <span className={`absolute -left-[7px] mt-1.5 w-3 h-3 rounded-full border-2 border-white ${l.em_curso ? 'bg-blue-500' : 'bg-slate-400'}`}/>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={STATUS_COLORS[l.status]}>{STATUS_LABELS[l.status] || l.status}</span>
              {l.dias != null && (
                <span className={`text-sm font-semibold ${l.em_curso ? 'text-blue-700' : 'text-slate-700'}`}>
                  {l.parcial ? '≥ ' : ''}{duracao(l.dias)}{l.em_curso ? ' (até agora)' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {l.parcial ? 'Histórico começou em ' : ''}{fmt.dataHora(l.inicio)}
              {l.usuario_nome && <> · {l.usuario_nome}</>}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
