import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Check, ChevronDown, ChevronUp, Clock, MessageCircle, Phone, Undo2 } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { normalizarTelefone } from '../utils/telefone';
import { textoProntoWhatsApp } from '../utils/avisoRetirada';
import { linkDaOS } from '../servidor/linkStatus';
import { useEmpresa } from '../context/EmpresaContext';

// Alerta "Equipamento pronto": OS Finalizada, de qualquer mês, esperando a loja avisar o cliente.
// Aparece no cartão "OS por Status" (Painel) e no sino. "Já avisei" vale para os dois e para todos os aparelhos.
// A regra (quem precisa de aviso) fica no servidor: GET /ordens/prontas, campo `situacao`.

export function useProntos() {
  const [prontos, setProntos] = useState([]);
  useEffect(() => {
    let vivo = true;
    const carregar = () => api.get('/ordens/prontas').then(r => vivo && setProntos(r.data || [])).catch(() => {});
    const aoVer = () => { if (document.visibilityState === 'visible') carregar(); };
    carregar();
    const t = setInterval(aoVer, 30000);   // o dia pode virar com a tela aberta
    window.addEventListener('os-atualizada', carregar);
    document.addEventListener('visibilitychange', aoVer);
    return () => { vivo = false; clearInterval(t); window.removeEventListener('os-atualizada', carregar); document.removeEventListener('visibilitychange', aoVer); };
  }, []);
  return prontos;
}
export const semAviso = prontos => prontos.filter(p => p.situacao !== 'avisado');

const COR = {
  avisar:  { borda: 'border-cyan-300',  topo: 'bg-cyan-50 text-cyan-800',   selo: 'bg-cyan-100 text-cyan-800' },
  lembrar: { borda: 'border-amber-300', topo: 'bg-amber-50 text-amber-800', selo: 'bg-amber-100 text-amber-800' },
};
const dias = n => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const textoTempo = o => o.situacao === 'avisar'
  ? (o.dias_pronto ? `pronto há ${dias(o.dias_pronto)}` : 'pronto hoje')
  : (o.dias_aviso ? `avisado há ${dias(o.dias_aviso)}` : 'avisado hoje');

export async function abrirWhatsApp(o, empresa) {
  const link = await linkDaOS(o).then(i => i?.url || '').catch(() => '');
  window.open(`https://wa.me/${normalizarTelefone(o.cliente_telefone)}?text=${encodeURIComponent(textoProntoWhatsApp(o, empresa, link))}`, '_blank', 'noopener,noreferrer');
}

function Item({ o, empresa, aoAbrir }) {
  const [salvando, setSalvando] = useState(false);
  const tel = normalizarTelefone(o.cliente_telefone);
  const equip = [o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ');
  const avisado = o.situacao === 'avisado';

  async function marcar(desfazer) {
    setSalvando(true);
    try {
      await (desfazer ? api.delete(`/ordens/${o.id}/aviso-retirada`) : api.put(`/ordens/${o.id}/aviso-retirada`));
      window.dispatchEvent(new Event('os-atualizada'));
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível gravar o aviso.'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="px-3 py-2.5 bg-white">
      <Link to={`/ordens/${o.id}`} onClick={aoAbrir} className="block hover:opacity-80">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-700 truncate">OS {String(o.numero || '').split('-').pop()} · {o.cliente_nome || 'Sem cliente'}</span>
          <span className="font-semibold text-slate-700 whitespace-nowrap">{o.valor_total > 0 ? fmt.moeda(o.valor_total) : 'sem valor'}</span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <span className="text-xs text-slate-500 truncate">{equip || 'Aparelho'}</span>
          {!avisado && <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${COR[o.situacao].selo}`}>{textoTempo(o)}</span>}
        </div>
      </Link>
      {o.avisado_em && (
        <p className="text-xs text-slate-500 mt-1">Avisado{o.avisado_por ? ` por ${o.avisado_por}` : ''} em {fmt.dataHora(o.avisado_em).replace(/:\d\d$/, '')}</p>
      )}
      {tel
        ? <a href={`tel:+${tel}`} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-700 mt-1"><Phone size={11} /> {o.cliente_telefone}</a>
        : <p className="text-xs text-red-600 mt-1">Cliente sem telefone no cadastro</p>}
      {avisado ? (
        <button type="button" disabled={salvando} onClick={() => marcar(true)} className="flex items-center gap-1 mt-1.5 text-xs text-blue-600 hover:underline"><Undo2 size={12} /> Desfazer aviso</button>
      ) : (
        <div className="flex flex-wrap gap-2 mt-2">
          {tel && (
            <button type="button" onClick={() => abrirWhatsApp(o, empresa)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-green-700 hover:bg-green-800 text-white text-xs font-semibold px-2 py-2 rounded-lg whitespace-nowrap transition-colors">
              <MessageCircle size={13} /> {o.situacao === 'lembrar' ? 'Lembrar' : 'Avisar'} no WhatsApp
            </button>
          )}
          <button type="button" disabled={salvando} onClick={() => marcar(false)} title="O cliente já foi avisado, por ligação ou mensagem"
            className="flex-1 inline-flex items-center justify-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold px-2 py-2 rounded-lg whitespace-nowrap transition-colors">
            <Check size={13} /> {salvando ? 'Gravando…' : 'Já avisei'}
          </button>
        </div>
      )}
    </div>
  );
}

const MOSTRAR = 2;   // o resto fica em "ver mais", para o cartão não crescer demais

function Grupo({ lista, tipo, empresa, aoAbrir }) {
  const [todos, setTodos] = useState(false);
  if (!lista.length) return null;
  const n = lista.length, cor = COR[tipo], Icone = tipo === 'avisar' ? BellRing : Clock;
  const titulo = tipo === 'avisar'
    ? (n === 1 ? 'Equipamento pronto' : `${n} equipamentos prontos`)
    : (n === 1 ? 'Equipamento sem retirada' : `${n} equipamentos sem retirada`);
  return (
    <div className={`rounded-xl border overflow-hidden ${cor.borda}`}>
      <div className={`flex items-center gap-2 px-3 py-2 text-sm font-semibold ${cor.topo}`}>
        <Icone size={15} className={tipo === 'avisar' ? 'pronto-sino' : ''} />
        <span>{titulo}</span>
        <span className="ml-auto text-xs font-normal whitespace-nowrap">{tipo === 'avisar' ? 'avisar cliente' : 'lembrar cliente'}</span>
      </div>
      <div className="divide-y divide-slate-100">
        {(todos ? lista : lista.slice(0, MOSTRAR)).map(o => <Item key={o.id} o={o} empresa={empresa} aoAbrir={aoAbrir} />)}
      </div>
      {n > MOSTRAR && (
        <button type="button" onClick={() => setTodos(t => !t)} className="w-full py-2 text-xs font-semibold text-blue-600 bg-white border-t border-slate-100 hover:bg-slate-50">
          {todos ? 'Mostrar menos' : `Ver mais ${n - MOSTRAR}`}
        </button>
      )}
    </div>
  );
}

export default function EquipamentoPronto({ prontos, aoAbrir, className = '' }) {
  const { empresa } = useEmpresa();
  const [verAvisados, setVerAvisados] = useState(false);
  if (!prontos.length) return null;
  const de = s => prontos.filter(p => p.situacao === s);
  const avisados = de('avisado');
  return (
    <div className={`space-y-2 ${className}`}>
      <Grupo tipo="avisar" lista={de('avisar')} empresa={empresa} aoAbrir={aoAbrir} />
      <Grupo tipo="lembrar" lista={de('lembrar')} empresa={empresa} aoAbrir={aoAbrir} />
      {avisados.length > 0 && (
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <button type="button" onClick={() => setVerAvisados(v => !v)} aria-expanded={verAvisados}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-600 bg-slate-50 hover:bg-slate-100 text-left">
            <Check size={14} className="text-green-700 flex-shrink-0" />
            <span className="flex-1 min-w-0 truncate">{avisados.length === 1
              ? `OS ${String(avisados[0].numero).split('-').pop()} pronta · cliente ${textoTempo(avisados[0])}`
              : `${avisados.length} clientes avisados, esperando retirada`}</span>
            {verAvisados ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {verAvisados && <div className="divide-y divide-slate-100 border-t border-slate-100">{avisados.map(o => <Item key={o.id} o={o} empresa={empresa} aoAbrir={aoAbrir} />)}</div>}
        </div>
      )}
    </div>
  );
}
