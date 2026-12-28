// Cartão "Pagamentos e prazos" na tela do cliente: selo, prazos dados em cada OS e ajuste manual (admin).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import SeloPagador, { useSeloCliente, avisarSelosMudaram } from './SeloPagador';

const dataBR = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—');
const RESULTADO = {
  em_dia:       { t: 'Pagou em dia',            c: 'text-emerald-700 bg-emerald-50' },
  pouco_atraso: { t: 'Pagou com pouco atraso',  c: 'text-amber-700 bg-amber-50' },
  atrasou:      { t: 'Pagou atrasado',          c: 'text-red-700 bg-red-50' },
  atrasado:     { t: 'Atrasado, sem pagar',     c: 'text-red-700 bg-red-50' },
  vencido:      { t: 'Vencido',                 c: 'text-amber-700 bg-amber-50' },
  no_prazo:     { t: 'Dentro do prazo',         c: 'text-blue-700 bg-blue-50' },
  sem_info:     { t: 'Sem registro do pagamento', c: 'text-slate-500 bg-slate-100' },
};
const ordinal = n => `${n}º prazo`;

export default function PagamentosCliente({ clienteId }) {
  const { usuario } = useAuth();
  const ehAdmin = usuario?.perfil === 'admin';
  const [dados, , setDados] = useSeloCliente(clienteId);
  const [editando, setEditando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  if (!dados) return null;
  const temAlgo = dados.pagamentos.length || dados.manuais.length || dados.selo !== 'nenhum';

  const definir = async selo => {
    setSalvando(true);
    try {
      const r = await api.post(`/clientes/${clienteId}/selo`, { selo, motivo });
      setDados(r.data); setEditando(false); setMotivo('');
      avisarSelosMudaram(); // a lista de clientes (e outras telas abertas) atualiza o selo na hora
    } catch (e) { alert(e.response?.data?.erro || 'Não foi possível salvar.'); }
    setSalvando(false);
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between border-b pb-2">
        <h2 className="font-semibold text-slate-700 flex items-center gap-2"><Wallet size={16} /> Pagamentos e prazos</h2>
        {ehAdmin && !editando && (
          <button type="button" onClick={() => setEditando(true)} className="text-xs text-blue-600 hover:underline">Alterar selo</button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {dados.selo !== 'nenhum'
          ? <SeloPagador selo={dados.selo} motivo={dados.motivo} />
          : <span className="text-xs text-slate-400">Sem selo</span>}
      </div>
      {dados.motivo && <p className="text-xs text-slate-500">{dados.motivo}</p>}
      {dados.selo === 'mau' && dados.dividaAberta && (
        <p className="text-xs text-red-700">Para tirar o selo: primeiro quitar a {dados.dividaAberta} e depois pagar em dia {dados.pagamentosEmDiaParaLimpar} vezes seguidas.</p>
      )}
      {dados.selo === 'mau' && !dados.dividaAberta && dados.pagamentosEmDiaParaLimpar > 0 && (
        <p className="text-xs text-slate-500">Para tirar o selo: pagar em dia mais {dados.pagamentosEmDiaParaLimpar} {dados.pagamentosEmDiaParaLimpar === 1 ? 'vez' : 'vezes'} seguidas.</p>
      )}

      {editando && (
        <div className="bg-slate-50 border rounded-lg p-3 space-y-2">
          <input className="input-field text-sm" placeholder="Motivo (opcional)" value={motivo} maxLength={200} onChange={e => setMotivo(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={salvando} onClick={() => definir('mau')} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700">Pagou com atraso</button>
            <button type="button" disabled={salvando} onClick={() => definir('excelente')} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-700 text-white hover:bg-green-800">Excelente pagador</button>
            <button type="button" disabled={salvando} onClick={() => definir('bom')} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">Cumpre o que promete</button>
            <button type="button" disabled={salvando} onClick={() => definir('nenhum')} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-white">Tirar selo</button>
            <button type="button" onClick={() => { setEditando(false); setMotivo(''); }} className="text-xs px-2 text-slate-500 hover:underline">Cancelar</button>
          </div>
          <p className="text-[11px] text-slate-400">Os próximos pagamentos continuam mudando o selo normalmente.</p>
        </div>
      )}

      {!temAlgo && <p className="text-xs text-slate-400">Nenhuma OS com data de pagamento combinada.</p>}

      {dados.pagamentos.length > 0 && (
        <div className="divide-y divide-slate-100 border-t">
          {dados.pagamentos.map(p => {
            const r = RESULTADO[p.resultado] || RESULTADO.sem_info;
            return (
              <div key={p.ordem_id} className="py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link to={`/ordens/${p.ordem_id}`} className="font-mono text-xs text-blue-600 hover:underline">{p.numero}</Link>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${r.c}`}>
                    {r.t}{['atrasou', 'atrasado', 'vencido', 'pouco_atraso'].includes(p.resultado) && p.diasAtraso ? ` · ${p.diasAtraso} dia${p.diasAtraso > 1 ? 's' : ''}` : ''}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  {p.prazos.map((z, i) => (
                    <span key={i} className={i === p.prazoQuebrado ? 'text-red-600 font-medium' : i === p.prazos.length - 1 ? 'text-slate-700 font-medium' : 'line-through decoration-slate-300'}
                      title={i === p.prazoQuebrado ? 'Venceu sem pagamento: o atraso conta a partir desta data' : undefined}>
                      {ordinal(i + 1)}: {dataBR(z.data)}{i === p.prazoQuebrado ? ' · não cumprido' : ''}
                    </span>
                  ))}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {fmt.moeda(p.valor)}{p.pagoEm ? ` · pago em ${dataBR(p.pagoEm)}` : ''}
                  {p.resultado === 'vencido' && p.diasParaSelo != null ? ` · recebe o selo "Pagou com atraso" em ${p.diasParaSelo} dia${p.diasParaSelo > 1 ? 's' : ''}` : ''}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {dados.manuais.length > 0 && (
        <div className="border-t pt-2 space-y-1">
          <p className="text-[11px] font-semibold text-slate-400 uppercase">Alterações do Administrador</p>
          {dados.manuais.slice().reverse().map(m => (
            <p key={m.id} className="text-xs text-slate-500">
              {fmt.data(m.criado_em)} · {m.selo === 'mau' ? 'Pagou com atraso' : m.selo === 'bom' ? 'Cumpre o que promete' : m.selo === 'excelente' ? 'Excelente pagador' : 'Selo retirado'}
              {m.motivo ? ` — ${m.motivo}` : ''}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
