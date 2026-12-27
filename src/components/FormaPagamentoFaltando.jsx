// OS já paga e fechada sem a forma de pagamento (Versão 9.8, regra do dono em 27/12/2026).
// Dá para completar sem reabrir a OS: reabrir mudaria a data do pagamento e tiraria o valor do caixa.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { PAGAMENTOS } from './FluxoStatus';

function Escolher({ osId, numero, onSalvo }) {
  const [forma, setForma] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    try {
      await api.put(`/ordens/${osId}/forma-pagamento`, { forma_pagamento: forma });
      window.dispatchEvent(new Event('os-atualizada'));
      onSalvo?.();
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setSalvando(false);
  }
  return (
    <div className="flex items-center gap-2">
      <select className="input-field py-1.5 text-sm bg-white w-48" value={forma} aria-label={`Forma de pagamento da ${numero}`} onChange={e => setForma(e.target.value)}>
        <option value="">Como foi pago?</option>
        {PAGAMENTOS.map(p => <option key={p} value={p}>{p}</option>)}
      </select>
      <button type="button" className="btn-primary py-1.5 text-xs" disabled={!forma || salvando} onClick={salvar}>Salvar</button>
    </div>
  );
}

// Aviso na tela da OS
export function FormaPagamentoDaOS({ os, podeEditar, onMudou }) {
  const recebido = os.status === 'entregue' ? Number(os.valor_total) || 0
    : ['sem_reparo', 'cancelado'].includes(os.status) ? Number(os.valor_analise) || 0 : 0;
  if (recebido <= 0 || String(os.forma_pagamento || '').trim()) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm flex items-center justify-between gap-3 flex-wrap">
      <p className="text-red-800 flex items-center gap-2"><CreditCard size={16} className="shrink-0" /> <span><strong>Falta a forma de pagamento</strong> desta OS ({fmt.moeda(recebido)}).</span></p>
      {podeEditar && <Escolher osId={os.id} numero={os.numero} onSalvo={onMudou} />}
    </div>
  );
}

// Lista em Relatórios → Resumo: todas as OS pagas sem a forma, de qualquer período
export default function FormaPagamentoFaltando({ onMudou }) {
  const [lista, setLista] = useState([]);
  const carregar = () => api.get('/relatorios/sem-forma-pagamento').then(r => setLista(r.data || [])).catch(() => {});
  useEffect(() => { carregar(); }, []);
  if (!lista.length) return null;
  return (
    <div className="card border-red-200 print:hidden">
      <h3 className="font-semibold text-red-700 text-sm flex items-center gap-2">
        <CreditCard size={15} /> Falta a forma de pagamento ({lista.length} OS)
      </h3>
      <p className="text-xs text-slate-500 mb-2">OS já pagas, de qualquer período. Escolha como cada uma foi paga: a data e o valor não mudam.</p>
      <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
        {lista.map(o => (
          <div key={o.id} className="flex items-center justify-between gap-3 flex-wrap py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-slate-700 truncate">{o.cliente_nome || '—'} · {fmt.moeda(o.recebido)}</p>
              <p className="text-xs text-slate-400">
                <Link to={`/ordens/${o.id}`} className="font-mono text-blue-600 hover:underline">{o.numero}</Link> · pago em {String(o.pago_em || '').slice(0, 10).split('-').reverse().join('/')}
              </p>
            </div>
            <Escolher osId={o.id} numero={o.numero} onSalvo={() => { carregar(); onMudou?.(); }} />
          </div>
        ))}
      </div>
    </div>
  );
}
