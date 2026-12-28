import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Phone, Mail, MapPin, ClipboardList } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS, urlUpload } from '../utils/api';
import CuponsCliente from '../components/CuponsCliente';
import PagamentosCliente from '../components/PagamentosCliente';
import SeloPagador, { useSeloCliente } from '../components/SeloPagador';

function Avatar({ foto, nome }) {
  return foto
    ? <img src={urlUpload('fotos-clientes', foto)} alt={nome} className="w-16 h-16 rounded-full object-cover flex-shrink-0" />
    : <div className="w-16 h-16 bg-emerald-600 rounded-full flex items-center justify-center text-white font-bold text-2xl flex-shrink-0">
        {nome?.[0]?.toUpperCase() || '?'}
      </div>;
}

export default function ClienteDetalhe() {
  const { id } = useParams();
  const [cliente, setCliente] = useState(null);
  const [selo] = useSeloCliente(id);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api.get(`/clientes/${id}`).then(r => setCliente(r.data)).catch(e => setErro(e.response?.data?.erro || 'Não foi possível abrir este cliente.'));
  }, [id]);

  if (!cliente && erro) return <div className="card text-center py-12 space-y-3"><p className="text-slate-600">{erro}</p><Link to="/clientes" className="btn-secondary inline-flex"><ArrowLeft size={16}/> Voltar</Link></div>;
  if (!cliente) return <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700"/></div>;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link to="/clientes" className="text-slate-500 hover:text-slate-700"><ArrowLeft size={20}/></Link>
        <h1 className="text-xl font-bold text-slate-800">{cliente.nome}</h1>
        {selo && <SeloPagador selo={selo.selo} motivo={selo.motivo} />}
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="space-y-5">
        <div className="card space-y-3">
          <div className="flex items-center gap-4 pb-3 border-b">
            <Avatar foto={cliente.foto} nome={cliente.nome} />
            <div>
              <h2 className="font-bold text-slate-800 text-base">{cliente.nome}</h2>
              <p className="text-xs text-slate-400">Dados do Cliente</p>
            </div>
          </div>
          {cliente.telefone && <p className="flex items-center gap-2 text-sm text-slate-600"><Phone size={14}/>{cliente.telefone}</p>}
          {cliente.email && <p className="flex items-center gap-2 text-sm text-slate-600"><Mail size={14}/>{cliente.email}</p>}
          {cliente.cpf_cnpj && <p className="text-sm text-slate-600"><span className="font-medium">CPF/CNPJ:</span> {cliente.cpf_cnpj}</p>}
          {(cliente.logradouro || cliente.cidade) && (
            <p className="flex items-start gap-2 text-sm text-slate-600">
              <MapPin size={14} className="mt-0.5 flex-shrink-0"/>
              <span>{[cliente.logradouro, cliente.numero, cliente.bairro, cliente.cidade, cliente.estado].filter(Boolean).join(', ')}</span>
            </p>
          )}
          {cliente.data_nascimento && <p className="text-sm text-slate-600">🎂 Aniversário: {cliente.data_nascimento.slice(8, 10)}/{cliente.data_nascimento.slice(5, 7)}</p>}
          {cliente.observacoes && <p className="text-sm text-slate-500 italic">{cliente.observacoes}</p>}
          <p className="text-xs text-slate-400">Cadastrado em {fmt.data(cliente.created_at)}</p>
        </div>
        <PagamentosCliente clienteId={id} />
        <CuponsCliente clienteId={id} />
        </div>

        <div className="lg:col-span-2 card p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <h2 className="font-semibold text-slate-700 flex items-center gap-2"><ClipboardList size={16}/>Histórico de OS ({cliente.ordens?.length || 0})</h2>
            <div className="flex gap-2">
              <Link to={`/ordens?cliente_id=${id}&cliente_nome=${encodeURIComponent(cliente.nome)}`} className="btn-secondary text-xs py-1.5">Ver todas</Link>
              <Link to={`/ordens/nova?cliente_id=${id}`} className="btn-primary text-xs py-1.5">+ Nova OS</Link>
            </div>
          </div>
          {cliente.ordens?.length === 0
            ? <p className="text-center text-slate-400 py-10 text-sm">Nenhuma OS para este cliente.</p>
            : (
              <div className="divide-y divide-slate-100">
                {cliente.ordens?.map(os => (
                  <Link key={os.id} to={`/ordens/${os.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-mono text-xs text-slate-500">{os.numero}</span>
                        <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
                      </div>
                      <p className="text-sm text-slate-600">{os.tipo} — {os.marca} {os.modelo}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-sm">{fmt.moeda(os.valor_total)}</p>
                      <p className="text-xs text-slate-400">{fmt.data(os.data_entrada)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )
          }
        </div>
      </div>
    </div>
  );
}
