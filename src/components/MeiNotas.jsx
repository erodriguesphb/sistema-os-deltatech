// Notas fiscais emitidas para empresas (Relatórios → MEI e contador).
// A OS pode estar no nome da pessoa que trouxe o aparelho e a nota sair para a empresa:
// o cliente da OS não muda, e o documento do contador mostra a empresa.
import { useState } from 'react';
import { Trash2, Pencil } from 'lucide-react';
import MeiNotaPdf from './MeiNotaPdf';
import api, { fmt } from '../utils/api';
import { cnpjValido, formatarCNPJ, ehCNPJ } from '../utils/mei';

const dataBR = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
const VAZIO = { ordem_id: '', empresa: '', cnpj: '', numero: '', emitida_em: '' };

export default function MeiNotas({ dados, onMudou }) {
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const mudar = k => e => setF(a => ({ ...a, [k]: e.target.value }));

  function escolher(id) {
    const o = dados.ordens.find(x => String(x.id) === String(id));
    if (!o) return setF(VAZIO);
    const doc = ehCNPJ(o.cliente_doc);
    setF({ ordem_id: String(o.id), empresa: o.nf_empresa || (doc ? o.cliente_nome : '') || '', cnpj: o.nf_cnpj || (doc ? o.cliente_doc : '') || '', numero: o.nf_numero || '', emitida_em: o.nf_data || '' });
  }
  async function salvar(e) {
    e.preventDefault();
    if (f.cnpj && !cnpjValido(f.cnpj)) { alert('Esse CNPJ não confere. Veja os números na nota.'); return; }
    setSalvando(true);
    try { await api.put(`/mei/notas/${f.ordem_id}`, f); setF(VAZIO); onMudou(dados.ano); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível salvar.'); }
    setSalvando(false);
  }
  async function apagar(o) {
    if (!confirm(`Tirar a nota da ${o.numero}? A OS não muda.`)) return;
    try { await api.delete(`/mei/notas/${o.id}`); onMudou(dados.ano); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível tirar.'); }
  }

  return (
    <div className="card space-y-3">
      <div>
        <h3 className="font-semibold text-slate-700 text-sm">Emitiu nota fiscal para uma empresa?</h3>
        <p className="text-xs text-slate-500">Escolha o PDF da nota e o sistema preenche tudo. Sem o PDF, informe os dados abaixo.</p>
      </div>
      <MeiNotaPdf dados={dados} onMudou={onMudou} />
      <form onSubmit={salvar} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
        <div className="sm:col-span-2"><label className="label" htmlFor="nf-os">OS</label>
          <select id="nf-os" required className="input-field" value={f.ordem_id} onChange={e => escolher(e.target.value)}>
            <option value="">Escolha</option>
            {[...dados.ordens].reverse().map(o => <option key={o.id} value={o.id}>{o.numero} · {o.cliente_nome || '—'} · {fmt.moeda(o.valor)}</option>)}
          </select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="nf-empresa">Empresa</label><input id="nf-empresa" required maxLength={150} className="input-field" value={f.empresa} onChange={mudar('empresa')} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="nf-cnpj">CNPJ da empresa</label><input id="nf-cnpj" maxLength={18} className="input-field" placeholder="00.000.000/0000-00" value={f.cnpj} onChange={mudar('cnpj')} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="nf-numero">Número da nota</label><input id="nf-numero" maxLength={60} className="input-field" value={f.numero} onChange={mudar('numero')} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="nf-data">Data da nota</label><input id="nf-data" type="date" className="input-field" value={f.emitida_em} onChange={mudar('emitida_em')} /></div>
        <button className="btn-primary justify-center sm:col-span-2" disabled={salvando || !f.ordem_id}>Salvar nota</button>
      </form>
      {dados.clientes_cnpj.length > 0 && (
        <div className="divide-y divide-slate-100">
          {dados.clientes_cnpj.map(o => (
            <div key={o.id} className="flex items-center gap-3 py-2 text-sm">
              <div className="flex-1 min-w-0">
                <p className="text-slate-700"><strong>{o.nf_empresa || o.cliente_nome}</strong>{o.nf_empresa && o.nf_empresa !== o.cliente_nome ? ` (OS em nome de ${o.cliente_nome || '—'})` : ''}</p>
                <p className="text-xs text-slate-500">{o.numero} · {formatarCNPJ(o.nf_cnpj || o.cliente_doc) || <span className="text-amber-700">falta o CNPJ</span>} · {!o.nf_empresa ? <span className="text-red-600">nota não informada</span> : o.nf_numero ? `nota ${o.nf_numero}${o.nf_data ? ` de ${dataBR(o.nf_data)}` : ''}` : <span className="text-amber-700">falta o número da nota</span>}</p>
              </div>
              <strong className="text-slate-700">{fmt.moeda(o.valor)}</strong>
              <button type="button" onClick={() => { escolher(o.id); document.getElementById('nf-os')?.focus(); }} aria-label={`Editar a nota da ${o.numero}`} className="text-slate-400 hover:text-blue-700"><Pencil size={15} /></button>
              {o.nf_empresa && <button type="button" onClick={() => apagar(o)} aria-label={`Tirar a nota da ${o.numero}`} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
