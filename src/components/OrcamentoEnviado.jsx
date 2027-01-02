// "Enviei o orçamento": quem mandou e quando. Em Orçamento é o mesmo passo do alto da OS (vai para Aguardando cliente). Abrir o WhatsApp não marca sozinho, porque a mensagem pode não ter sido enviada.
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import api, { fmt } from '../utils/api';

export default function OrcamentoEnviado({ os, podeEditar, abriuWhats, emOrcamento, onEnviei, gravar, onMudou }) {
  const [ocupado, setOcupado] = useState(false);
  const e = os.orcamento_enviado, total = Number(os.valor_total) || 0;
  if (!e && (!podeEditar || !(total > 0))) return null;
  const mudou = e && Math.abs(total - e.valor) > 0.004;

  async function mudar(acao) {
    setOcupado(true);
    try { await acao(); onMudou(); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível gravar.'); }
    finally { setOcupado(false); }
  }
  const marcar = () => emOrcamento ? onEnviei().catch(err => alert(err.response?.data?.erro || 'Não foi possível gravar.')) : mudar(async () => { await gravar(); await api.put(`/ordens/${os.id}/orcamento-enviado`); });   // vale o valor que está gravado
  const desfazer = () => mudar(() => api.delete(`/ordens/${os.id}/orcamento-enviado`));

  return (
    <div className="mt-2 text-sm">
      {e && (
        <p className="text-emerald-700 flex gap-1.5"><CheckCircle2 size={16} className="shrink-0 mt-0.5"/>
          <span>Orçamento de {fmt.moeda(e.valor)} enviado em {fmt.data(e.enviado_em)}{e.enviado_por ? `, por ${e.enviado_por}` : ''}.
            {podeEditar && <button type="button" disabled={ocupado} onClick={desfazer} className="ml-2 text-xs text-slate-500 hover:underline">Desfazer</button>}</span>
        </p>
      )}
      {mudou && <p className="text-amber-700 text-xs mt-1">O total mudou para {fmt.moeda(total)} depois do envio. Envie o novo valor.</p>}
      {podeEditar && total > 0 && (!e || mudou) && (
        <button type="button" disabled={ocupado} onClick={marcar}
          className={`mt-1 w-full rounded-lg border px-3 py-2 font-semibold ${abriuWhats ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
          {ocupado ? 'Gravando...' : mudou ? 'Enviei o novo valor' : 'Enviei o orçamento'}
        </button>
      )}
    </div>
  );
}
