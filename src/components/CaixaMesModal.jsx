// Janela "Líquido do mês": as OS pagas que formam o valor do card do Painel, agrupadas por dia.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import api, { fmt, STATUS_LABELS } from '../utils/api';

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function mesAtual() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function somarMes(m, n) { const [a, b] = m.split('-').map(Number); const d = new Date(a, b - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function nomeDia(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  const sem = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')} · ${sem}`;
}

export default function CaixaMesModal({ onFechar }) {
  const [mes, setMes] = useState(mesAtual());
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    setDados(null); setErro('');
    api.get(`/relatorios/caixa-mes?mes=${mes}`).then(r => setDados(r.data)).catch(e => setErro(e.response?.data?.erro || 'Não foi possível carregar.'));
  }, [mes]);
  useEffect(() => {
    const esc = e => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const dias = {};
  for (const o of dados?.ordens || []) (dias[String(o.pago_em || '').slice(0, 10)] ||= []).push(o);
  const [ano, m] = mes.split('-').map(Number);
  const ehAtual = mes === mesAtual();

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onFechar}>
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-xl shadow-xl flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMes(somarMes(mes, -1))} className="p-1 rounded hover:bg-slate-100 text-slate-500" title="Mês anterior"><ChevronLeft size={18} /></button>
            <h2 className="font-bold text-slate-800 capitalize">Líquido de {NOMES_MES[m - 1]} {ano}</h2>
            <button type="button" onClick={() => setMes(somarMes(mes, 1))} disabled={ehAtual} className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30" title="Próximo mês"><ChevronRight size={18} /></button>
          </div>
          <button type="button" onClick={onFechar} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>

        {dados && (
          <div className="grid grid-cols-3 gap-2 px-5 py-3 border-b bg-slate-50 text-center">
            <div><p className="text-[11px] text-slate-500">Bruto</p><p className="font-bold text-slate-700">{fmt.moeda(dados.bruto)}</p></div>
            <div><p className="text-[11px] text-slate-500">Custos</p><p className="font-bold text-red-600">− {fmt.moeda(dados.custos)}</p></div>
            <div><p className="text-[11px] text-slate-500">Líquido</p><p className={`font-bold ${dados.liquido < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmt.moeda(dados.liquido)}</p></div>
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {!dados && !erro && <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-7 w-7 border-b-2 border-blue-700" /></div>}
          {erro && <p className="text-center text-red-600 py-10 text-sm">{erro}</p>}
          {dados && dados.ordens.length === 0 && <p className="text-center text-slate-400 py-10 text-sm">Nenhuma OS paga neste mês.</p>}
          {Object.entries(dias).map(([dia, lista]) => {
            const totDia = lista.reduce((t, o) => t + o.liquido, 0);
            return (
              <div key={dia}>
                <div className="sticky top-0 bg-white/95 backdrop-blur flex items-center justify-between px-5 py-2 border-b text-xs font-semibold text-slate-500">
                  <span className="capitalize">{nomeDia(dia)}</span>
                  <span>{lista.length} OS · líquido {fmt.moeda(totDia)}</span>
                </div>
                {lista.map(o => (
                  <Link key={o.id} to={`/ordens/${o.id}`} onClick={onFechar} className="flex items-center gap-3 px-5 py-2.5 border-b border-slate-100 hover:bg-blue-50">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-blue-700">{o.numero}</span>
                        {o.status === 'sem_reparo' && <span className="text-[10px] px-1.5 rounded bg-slate-100 text-slate-500">{STATUS_LABELS[o.status]}</span>}
                        {o.forma_pagamento && <span className="text-[10px] text-slate-400">{o.forma_pagamento}</span>}
                      </div>
                      <p className="text-sm text-slate-700 truncate">{o.cliente_nome || '—'}</p>
                      <p className="text-xs text-slate-400 truncate">{[o.equip_tipo, [o.equip_marca, o.equip_modelo].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="text-right text-xs whitespace-nowrap">
                      <p className="text-slate-500">Bruto {fmt.moeda(o.valor_total)}</p>
                      {o.custo_total > 0 && <p className="text-red-500">Custo − {fmt.moeda(o.custo_total)}</p>}
                      <p className={`font-bold text-sm ${o.liquido < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmt.moeda(o.liquido)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
        <div className="px-5 py-3 border-t flex items-center justify-between text-xs text-slate-500">
          <span>Conta só OS pagas (Entregue / Sem reparo), no dia do pagamento.</span>
          <Link to="/relatorios" onClick={onFechar} className="text-blue-600 hover:underline whitespace-nowrap">Abrir relatórios →</Link>
        </div>
      </div>
    </div>
  );
}
