// Retorno em garantia na tela da OS:
// - OS que é retorno: mostra a OS original (com o técnico) e deixa desmarcar.
// - OS original: avisa que o aparelho voltou em garantia.
// - OS sem ligação: se o cliente tinha OS na garantia quando o aparelho entrou, oferece "Marcar como retorno".
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Undo2, AlertTriangle, ShieldCheck } from 'lucide-react';
import api, { parseSQLiteDate } from '../utils/api';

const dataBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
function diaLocal(v) {
  const d = parseSQLiteDate(v);
  if (!d || isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const equipDe = g => [g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).join(' ');

export default function RetornoGarantia({ os, podeEditar, fechada, onMudou }) {
  const [candidatas, setCandidatas] = useState([]);
  const [escolhendo, setEscolhendo] = useState(false);
  const [escolha, setEscolha] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (os.retorno_de || !os.cliente_id) { setCandidatas([]); return; }
    const ref = diaLocal(os.data_entrada);
    api.get(`/ordens/garantias-ativas?cliente_id=${os.cliente_id}&excluir=${os.id}${ref ? `&ref=${ref}` : ''}`)
      .then(r => setCandidatas(r.data || [])).catch(() => setCandidatas([]));
  }, [os.id, os.cliente_id, os.data_entrada, os.retorno_de?.id]);

  async function definir(origem_id) {
    setOcupado(true);
    try {
      await api.put(`/ordens/${os.id}/retorno-garantia`, { origem_id });
      setEscolhendo(false); setEscolha('');
      onMudou?.();
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setOcupado(false);
  }

  return (
    <>
      {os.retorno_de && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-2 text-rose-800">
            <Undo2 size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                Retorno em garantia da <Link to={`/ordens/${os.retorno_de.id}`} className="underline font-mono">{os.retorno_de.numero}</Link>
              </p>
              <p className="text-xs text-rose-700">
                Saiu em {dataBR(os.retorno_de.saida)}{os.retorno_de.tecnico_nome ? ` · técnico ${os.retorno_de.tecnico_nome}` : ''}
                {os.retorno_de.solucao ? ` · serviço: ${os.retorno_de.solucao}` : ''}
              </p>
            </div>
          </div>
          {podeEditar && !fechada && (
            <button type="button" disabled={ocupado} onClick={() => { if (confirm('Desmarcar esta OS como retorno em garantia?')) definir(null); }}
              className="text-xs font-semibold text-rose-700 hover:underline">Desmarcar</button>
          )}
        </div>
      )}

      {os.retornos_garantia?.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm flex items-start gap-2 text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            <span className="font-semibold">Este aparelho voltou em garantia: </span>
            {os.retornos_garantia.map((r, i) => (
              <span key={r.id}>{i > 0 ? ', ' : ''}<Link to={`/ordens/${r.id}`} className="underline font-mono">{r.numero}</Link></span>
            ))}
          </p>
        </div>
      )}

      {!os.retorno_de && podeEditar && !fechada && candidatas.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm">
          {!escolhendo ? (
            <button type="button" onClick={() => { setEscolhendo(true); setEscolha(String(candidatas[0].id)); }}
              className="text-slate-600 hover:text-rose-700 flex items-center gap-1.5">
              <ShieldCheck size={15} /> Este cliente tinha aparelho na garantia quando esta OS entrou. <span className="font-semibold underline">Marcar como retorno em garantia</span>
            </button>
          ) : (
            <div className="space-y-2">
              <p className="font-semibold text-slate-700">Esta OS é retorno em garantia de qual OS?</p>
              {candidatas.map(g => (
                <label key={g.id} className="flex items-start gap-2 cursor-pointer">
                  <input type="radio" name="retorno-os" className="mt-1" checked={escolha === String(g.id)} onChange={() => setEscolha(String(g.id))} />
                  <span>
                    <b className="font-mono">{g.numero}</b>{equipDe(g) ? ` · ${equipDe(g)}` : ''} · saiu em {dataBR(g.saida)}{g.tecnico_nome ? ` · técnico ${g.tecnico_nome}` : ''}
                    {g.solucao && <span className="block text-xs text-slate-500">Serviço: {g.solucao}</span>}
                  </span>
                </label>
              ))}
              <div className="flex gap-2 pt-1">
                <button type="button" disabled={ocupado || !escolha} onClick={() => definir(Number(escolha))} className="btn-primary py-1.5 text-xs">Confirmar retorno</button>
                <button type="button" onClick={() => setEscolhendo(false)} className="btn-secondary py-1.5 text-xs">Cancelar</button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
