// OS entregue com item lançado como peça por engano: vira serviço sem reabrir (Versão 10.6).
// Reabrir mudaria a data do pagamento. É só para corrigir erro de lançamento: peça vendida continua peça, com ou sem nota de compra.
import { useState } from 'react';
import api, { fmt } from '../utils/api';

export default function CorrigirItem({ osId, itens, onMudou }) {
  const pecas = itens.filter(i => i.tipo === 'produto' && i.id);
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState({ id: '', descricao: '', motivo: '' });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');
  if (!pecas.length) return msg ? <p role="status" className="text-sm text-green-700">{msg}</p> : null;
  const mudar = k => e => setF(a => ({ ...a, [k]: e.target.value }));
  async function salvar(e) {
    e.preventDefault();
    setSalvando(true);
    try {
      await api.put(`/ordens/${osId}/itens/${f.id}/servico`, f);
      setMsg('Item corrigido. O valor e a data do pagamento não mudaram.');
      setAberto(false); setF({ id: '', descricao: '', motivo: '' });
      onMudou();
    } catch (err) { alert(err.response?.data?.erro || 'Não foi possível corrigir.'); }
    setSalvando(false);
  }
  return (
    <div className="card space-y-3 print:hidden">
      {msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      {!aberto ? <button type="button" className="text-sm text-blue-700 hover:underline" onClick={() => setAberto(true)}>Um serviço foi lançado como peça por engano?</button> : (
        <form onSubmit={salvar} className="space-y-3">
          <p className="text-sm text-slate-600">Use só se não foi venda de peça. A OS não reabre, e o valor, a data do pagamento e o estoque não mudam.</p>
          <div><label className="label" htmlFor="ci-item">Item</label>
            <select id="ci-item" required className="input-field" value={f.id} onChange={mudar('id')}><option value="">Escolha</option>{pecas.map(i => <option key={i.id} value={i.id}>{i.descricao} · {fmt.moeda(i.valor_total)}</option>)}</select></div>
          <div><label className="label" htmlFor="ci-desc">Qual foi o serviço</label><input id="ci-desc" required maxLength={200} className="input-field" value={f.descricao} onChange={mudar('descricao')} /></div>
          <div><label className="label" htmlFor="ci-motivo">Motivo da correção</label><input id="ci-motivo" required minLength={5} maxLength={200} className="input-field" value={f.motivo} onChange={mudar('motivo')} /></div>
          <div className="flex gap-2"><button className="btn-primary" disabled={salvando}>Corrigir para serviço</button><button type="button" className="btn-secondary" onClick={() => setAberto(false)}>Cancelar</button></div>
        </form>
      )}
    </div>
  );
}
