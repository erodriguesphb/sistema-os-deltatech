// Selo de pagamento do cliente (só dentro do sistema).
import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Star } from 'lucide-react';
import api from '../utils/api';

export const SELOS = {
  excelente: { texto: 'Excelente pagador', Icone: Star, cls: 'bg-green-600 text-white border-green-600' },
  mau: { texto: 'Pagou com atraso', Icone: ShieldAlert, cls: 'bg-red-50 text-red-700 border-red-200' },
  bom: { texto: 'Cumpre o que promete', Icone: ShieldCheck, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export default function SeloPagador({ selo, motivo, pequeno = false }) {
  const s = SELOS[selo];
  if (!s) return null;
  const { Icone } = s;
  return (
    <span title={motivo || s.texto}
      className={`inline-flex items-center gap-1 border rounded-full font-semibold whitespace-nowrap align-middle ${s.cls} ${pequeno ? 'text-[10px] px-1.5 py-0' : 'text-xs px-2 py-0.5'}`}>
      <Icone size={pequeno ? 11 : 13} /> {s.texto}
    </span>
  );
}

// Aviso para as telas abertas: um selo mudou (ex.: o Administrador alterou na janela do cliente)
export const SELOS_MUDARAM = 'selos-mudaram';
export function avisarSelosMudaram() { window.dispatchEvent(new Event(SELOS_MUDARAM)); }

// Selos de todos os clientes: { [cliente_id]: { selo, motivo } }
// Busca de novo quando um selo muda, para a lista não ficar com o selo antigo.
export function useSelosClientes() {
  const [selos, setSelos] = useState({});
  useEffect(() => {
    const carregar = () => api.get('/clientes/selos').then(r => setSelos(r.data || {})).catch(() => {});
    carregar();
    window.addEventListener(SELOS_MUDARAM, carregar);
    return () => window.removeEventListener(SELOS_MUDARAM, carregar);
  }, []);
  return selos;
}

// Selo de um cliente (com histórico de pagamentos)
export function useSeloCliente(clienteId) {
  const [dados, setDados] = useState(null);
  const carregar = () => { if (clienteId) api.get(`/clientes/${clienteId}/selo`).then(r => setDados(r.data)).catch(() => {}); };
  useEffect(() => {
    carregar();
    window.addEventListener(SELOS_MUDARAM, carregar);
    return () => window.removeEventListener(SELOS_MUDARAM, carregar);
  }, [clienteId]);
  return [dados, carregar, setDados];
}

// Selo de um cliente buscando sozinho (para a tela da OS e a Nova OS)
export function SeloDoCliente({ clienteId, aviso = false }) {
  const [dados] = useSeloCliente(clienteId);
  if (!dados || dados.selo === 'nenhum') return null;
  return (
    <div className="mt-1 space-y-1">
      <SeloPagador selo={dados.selo} motivo={dados.motivo} />
      {aviso && dados.selo === 'mau' && (
        <p className="text-xs text-red-700">Atenção: este cliente tem histórico de atraso no pagamento ({dados.motivo}). Combine o pagamento antes de entregar.</p>
      )}
    </div>
  );
}

// Prazos de pagamento já dados nesta OS (1º, 2º...)
export function PrazosDaOS({ ordemId, versao }) {
  const [p, setP] = useState(null);
  useEffect(() => { api.get(`/ordens/${ordemId}/prazos-pagamento`).then(r => setP(r.data)).catch(() => {}); }, [ordemId, versao]);
  if (!p || !p.prazos?.length) return null;
  const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return (
    <div className="mt-3 text-xs text-slate-600 bg-white/70 rounded-lg px-3 py-2">
      <span className="font-semibold">Prazos dados: </span>
      {p.prazos.map((z, i) => (
        <span key={i} className={i === p.prazoQuebrado ? 'font-semibold text-red-600' : i === p.prazos.length - 1 ? 'font-semibold text-slate-800' : 'line-through text-slate-400'}>
          {i > 0 ? ' → ' : ''}{i + 1}º {br(z.data)}{i === p.prazoQuebrado ? ' (não cumprido)' : ''}
        </span>
      ))}
      {p.resultado === 'vencido' && p.diasParaSelo != null && (
        <span className="block text-amber-700 mt-0.5">Se não pagar, o cliente recebe o selo "Pagou com atraso" em {p.diasParaSelo} dia{p.diasParaSelo > 1 ? 's' : ''}.</span>
      )}
      {p.resultado === 'atrasado' && (
        <span className="block text-red-700 mt-0.5">Chegou a 5 dias de atraso{p.prazoQuebrado != null ? ` do ${p.prazoQuebrado + 1}º prazo, que não foi cumprido` : ' do prazo'}: cliente com o selo "Pagou com atraso".</span>
      )}
    </div>
  );
}
