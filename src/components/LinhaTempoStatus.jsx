import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { textoHoras } from '../utils/horarioLoja';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';

// Linha do tempo da OS: quanto tempo ficou em cada status (histórico gravado a cada troca)
export default function LinhaTempoStatus({ ordemId, status, podeEditar }) {
  const [linhas, setLinhas] = useState([]);
  const [data, setData] = useState(null);   // data em edição ("esperando desde"); null = fechado
  const [erro, setErro] = useState('');

  const carregar = () => api.get(`/ordens/${ordemId}/historico-status`).then(r => setLinhas(r.data)).catch(() => {});
  useEffect(() => { setData(null); setErro(''); carregar(); }, [ordemId, status]);

  async function salvarDesde() {
    try {
      await api.put(`/ordens/${ordemId}/espera-cliente`, { desde: data });
      setData(null); setErro(''); carregar();
    } catch (e) { setErro(e.response?.data?.erro || 'Não foi possível salvar.'); }
  }

  if (linhas.length === 0) return null;

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold text-slate-700 flex items-center gap-2">
        <History size={16}/> Linha do tempo
        <span className="text-xs font-normal text-slate-400">só o horário da loja</span>
      </h2>
      <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3">
        {linhas.map(l => (
          <li key={l.id} className="ml-4">
            <span className={`absolute -left-[7px] mt-1.5 w-3 h-3 rounded-full border-2 border-white ${l.em_curso ? 'bg-blue-500' : 'bg-slate-400'}`}/>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={STATUS_COLORS[l.status]}>{STATUS_LABELS[l.status] || l.status}</span>
              {l.horas != null && (
                <span className={`text-sm font-semibold ${l.em_curso ? 'text-blue-700' : 'text-slate-700'}`}>
                  {l.parcial ? '≥ ' : ''}{textoHoras(l.horas)}{l.em_curso ? ' (até agora)' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {l.parcial ? 'Histórico começou em ' : ''}{fmt.dataHora(l.inicio)}
              {l.usuario_nome && <> · {l.usuario_nome}</>}
            </p>
            {l.status === 'aguardando_cliente' && (l.desde || (l.em_curso && podeEditar)) && (
              <div className="text-xs mt-1 flex items-center gap-2 flex-wrap">
                {l.desde && <span className="text-pink-700 font-medium">Esperando desde {l.desde.split('-').reverse().join('/')}</span>}
                {l.em_curso && podeEditar && (data === null ? (
                  <button type="button" className="text-blue-700 hover:underline" onClick={() => { setErro(''); setData(l.desde || ''); }}>
                    {l.desde ? 'Corrigir data' : 'A espera começou antes? Informar a data'}
                  </button>
                ) : (
                  <>
                    <input type="date" aria-label="Esperando o cliente desde" className="input-field" style={{ width: 'auto' }} value={data} onChange={e => setData(e.target.value)}/>
                    <button type="button" className="text-blue-700 font-semibold hover:underline" onClick={salvarDesde}>Salvar data</button>
                    <button type="button" className="text-slate-500 hover:underline" onClick={() => { setData(null); setErro(''); }}>Voltar</button>
                  </>
                ))}
                {l.em_curso && erro && <span className="text-red-600">{erro}</span>}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
