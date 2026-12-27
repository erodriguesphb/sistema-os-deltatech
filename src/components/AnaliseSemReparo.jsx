// OS "Sem reparo": quanto foi cobrado pela análise.
// É o único dinheiro que uma OS sem reparo conta (Painel, Relatórios, Excel e recibo).
// O valor do conserto que ficou na OS é ignorado. Começa em R$ 0,00 (não cobrou nada).
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { PAGAMENTOS } from './FluxoStatus';

export default function AnaliseSemReparo({ os, podeEditar, onMudou }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setValor(os.valor_analise ? String(os.valor_analise).replace('.', ',') : ''); }, [os.valor_analise]);

  useEffect(() => { setForma(os.forma_pagamento || ''); }, [os.forma_pagamento]);

  async function salvar() {
    if (parseFloat(String(valor).replace(',', '.')) > 0 && !forma) { alert('Escolha a forma de pagamento.'); return; }
    setSalvando(true);
    try {
      await api.put(`/ordens/${os.id}/analise`, { valor: valor || 0, forma_pagamento: forma });
      setEditando(false);
      window.dispatchEvent(new Event('os-atualizada'));
      onMudou?.();
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setSalvando(false);
  }

  const cobrado = Number(os.valor_analise) || 0;
  const taxa = Number(os.taxa_bancada) || 0;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-start gap-2">
        <Search size={16} className="mt-0.5 shrink-0 text-slate-500" />
        <div>
          <p className="font-semibold text-slate-700">
            {taxa > 0 ? 'Taxa de bancada recebida' : 'Cobrado pela análise'}: <span className={cobrado > 0 ? 'text-emerald-700' : 'text-slate-500'}>{fmt.moeda(cobrado)}</span>
          </p>
          <p className="text-xs text-slate-500">
            {taxa > 0 && `Taxa combinada: ${fmt.moeda(taxa)}. `}{os.status === 'cancelado' ? 'OS cancelada' : 'OS sem reparo'}: só este valor entra no dinheiro da loja. O valor do conserto que ficou na OS não conta.
          </p>
        </div>
      </div>
      {podeEditar && (!editando ? (
        <button type="button" onClick={() => setEditando(true)} className="btn-secondary py-1.5 text-xs">Alterar</button>
      ) : (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-500">R$</span>
          <input autoFocus inputMode="decimal" value={valor} onChange={e => setValor(e.target.value.replace(/[^\d,.]/g, ''))}
            placeholder="0,00" className="input-field w-24 py-1.5 text-sm" onKeyDown={e => { if (e.key === 'Enter') salvar(); }} />
          <select className="input-field w-44 py-1.5 text-sm bg-white" aria-label="Forma de pagamento da análise" value={forma} onChange={e => setForma(e.target.value)}>
            <option value="">Como foi pago?</option>
            {forma && !PAGAMENTOS.includes(forma) && <option value={forma}>{forma}</option>}
            {PAGAMENTOS.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <button type="button" disabled={salvando} onClick={salvar} className="btn-primary py-1.5 text-xs">Salvar</button>
          <button type="button" onClick={() => { setEditando(false); setForma(os.forma_pagamento || ''); setValor(cobrado ? String(cobrado).replace('.', ',') : ''); }} className="btn-secondary py-1.5 text-xs">Cancelar</button>
        </div>
      ))}
    </div>
  );
}
