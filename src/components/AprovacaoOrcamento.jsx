// Aprovação do orçamento (CDC, arts. 39, VI e 40): quem aprovou, quando, como e qual valor.
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { CANAIS, ehUsada, textoAprovacao } from '../utils/textosLei';

const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function AprovacaoOrcamento({ os, itens, podeEditar, fechada, gravar, onMudou }) {
  const [form, setForm] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const a = os.aprovacao, usada = itens.some(ehUsada);
  const total = Number(os.valor_total) || 0;
  if (!a && (fechada || !(total > 0))) return null;
  const mudou = a && !fechada && Math.abs(total - a.valor) > 0.004;
  const faltaUsada = usada && !fechada && !a?.pecas_usadas;

  async function salvar() {
    setOcupado(true);
    try {
      await gravar();   // a aprovação vale para o que está gravado na OS
      const { data } = await api.put(`/ordens/${os.id}/aprovacao`, form);
      setForm(null); onMudou(data);
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível registrar.'); }
    finally { setOcupado(false); }
  }
  const upd = c => e => setForm(f => ({ ...f, [c]: e.target.value }));

  return (
    <div className="mt-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
      {a && <p className="text-emerald-700 flex gap-1.5"><CheckCircle2 size={16} className="shrink-0 mt-0.5"/>{textoAprovacao(a)}</p>}
      {mudou && <p className="text-amber-700 text-xs mt-1">O total mudou para {fmt.moeda(total)} depois da aprovação. Peça a aprovação do novo valor.</p>}
      {faltaUsada && <p className="text-amber-700 text-xs mt-1">Há peça usada nesta OS. O cliente precisa autorizar.</p>}
      {podeEditar && !fechada && !form && (
        <button type="button" className="text-sm font-semibold text-blue-700 hover:underline mt-1"
          onClick={() => setForm({ nome: os.cliente_nome || '', dia: hoje(), canal: 'WhatsApp' })}>
          {a ? 'Registrar nova aprovação' : 'Registrar aprovação do cliente'}
        </button>
      )}
      {form && (
        <div className="grid sm:grid-cols-3 gap-2 mt-2">
          <label className="text-xs text-slate-500">Quem aprovou<input className="input-field" value={form.nome} onChange={upd('nome')}/></label>
          <label className="text-xs text-slate-500">Dia<input type="date" className="input-field" max={hoje()} value={form.dia} onChange={upd('dia')}/></label>
          <label className="text-xs text-slate-500">Como<select className="input-field" value={form.canal} onChange={upd('canal')}>{CANAIS.map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="sm:col-span-3 flex gap-2">
            <button type="button" className="btn-primary" disabled={ocupado} onClick={salvar}>{ocupado ? 'Gravando...' : `Aprovou ${fmt.moeda(total)}${usada ? ' com peça usada' : ''}`}</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Voltar</button>
          </div>
        </div>
      )}
    </div>
  );
}
