import { useEffect, useState } from 'react';
import { Link, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { Plus, Search, ChevronRight, FileText } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';
import { usePermissoes } from '../context/PermissoesContext';
import { useAuth } from '../context/AuthContext';
import GarantiaBadge from '../components/GarantiaBadge';
import { CartaoAbertas, RankingAparelhos } from '../components/OSAbertas';
import { COR } from '../components/OSCartao';
import ViewToggle, { useViewMode } from '../components/ViewToggle';

const STATUSES = ['orcamento', 'aberto', 'em_andamento', 'aguardando_peca', 'aguardando_cliente', 'finalizado', 'aguardando_pagamento', 'entregue', 'sem_reparo', 'cancelado'];

// "Em aberto" = o mesmo número do Painel (sem as prontas)
const FORA_DE_ABERTO = ['finalizado', 'entregue', 'sem_reparo', 'cancelado'];
const passa = (os, status) => !status || (status === 'ativas' ? !FORA_DE_ABERTO.includes(os.status) : os.status === status);

// Versão GitHub: nota fiscal retirada do sistema — etiqueta "NF PJ" não aparece mais
function NfPjBadge() {
  return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 whitespace-nowrap" title="Possui Nota Fiscal PJ">
      <FileText size={11}/> NF PJ
    </span>
  );
}

export default function OrdensServico() {
  const navigate = useNavigate();
  const { pode } = usePermissoes();
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const [modo, setModo] = useViewMode('ordens');
  const [todas, setTodas] = useState([]);   // já com a busca; o status é filtrado na tela, para os botões terem a quantidade
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const { key } = useLocation();
  // Link com ?status= clicado com a tela já aberta (assistente de voz)
  useEffect(() => { const s = searchParams.get('status'); if (s) { setStatus(s); setBusca(''); } }, [key]);
  const [nfPj, setNfPj] = useState('');
  const clienteId   = searchParams.get('cliente_id') || '';
  const clienteNome = searchParams.get('cliente_nome') || '';
  const [carregando, setCarregando] = useState(true);

  function limparFiltroCliente() {
    setSearchParams({});
  }

  function load() {
    setCarregando(true);
    const params = new URLSearchParams();
    if (busca) params.set('busca', busca);
    if (clienteId) params.set('cliente_id', clienteId);
    if (nfPj) params.set('nf_pj', nfPj);
    api.get(`/ordens?${params}`)
      .then(r => setTodas(r.data))
      .finally(() => setCarregando(false));
  }

  useEffect(() => { load(); }, [busca, clienteId, nfPj]);

  const ordens = todas.filter(os => passa(os, status));
  const chip = (k, nome) => {
    const n = todas.filter(os => passa(os, k)).length, ativo = status === k;
    if (!n && k && !ativo) return null;
    return (
      <button key={k} type="button" onClick={() => setStatus(ativo ? '' : k)} aria-pressed={ativo}
        className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${ativo ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'}`}>
        {COR[k] && <span className={`w-2 h-2 rounded-full ring-1 ring-white ${COR[k].ponto}`}/>}
        {nome} <span className={ativo ? 'text-blue-100' : 'text-slate-400'}>{n}</span>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="titulo-metal">Ordens de Serviço</h1>
        {pode('ordens','criar') && <Link to="/ordens/nova" className="btn-primary"><Plus size={16}/> Nova OS</Link>}
      </div>

      {!clienteId && <div className="flex gap-3 flex-wrap"><CartaoAbertas sinal={todas}/>{isAdmin && <RankingAparelhos sinal={todas}/>}</div>}

      {clienteId && (
        <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm text-blue-700">
          <Search size={14}/>
          <span>Filtrando OS de: <strong>{clienteNome || `Cliente #${clienteId}`}</strong></span>
          <button onClick={limparFiltroCliente} className="ml-auto text-blue-400 hover:text-blue-600 font-medium">✕ Limpar filtro</button>
        </div>
      )}

      {/* Filtros */}
      <div className="flex gap-3 flex-wrap items-stretch">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input-field pl-9" placeholder="Buscar número, cliente, modelo..." value={busca} onChange={e => setBusca(e.target.value)}/>
        </div>
        <ViewToggle modo={modo} onChange={setModo}/>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {chip('', 'Todas')}
        {chip('ativas', 'Em aberto')}
        {STATUSES.map(s => chip(s, STATUS_LABELS[s]))}
      </div>

      {/* Lista */}
      {carregando ? (
        <div className="card flex justify-center py-12"><div className="animate-spin rounded-full h-7 w-7 border-b-2 border-blue-700"/></div>
      ) : ordens.length === 0 ? (
        <div className="card"><p className="text-center text-slate-400 py-12 text-sm">Nenhuma OS encontrada.</p></div>
      ) : modo === 'blocos' ? (
        /* ── MODO BLOCOS ─────────────────────────────────────────── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {ordens.map(os => (
            <div
              key={os.id}
              onClick={() => navigate(`/ordens/${os.id}`)}
              className="card flex flex-col gap-3 overflow-hidden min-w-0 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all"
              title="Clique para abrir a OS"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs font-bold text-blue-700 truncate">{os.numero}</p>
                  <p className="font-semibold text-slate-700 truncate mt-0.5">{os.cliente_nome}</p>
                </div>
                <span className="text-xs text-slate-400 flex-shrink-0 whitespace-nowrap">{fmt.data(os.data_entrada)}</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
                <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} mini />
                <NfPjBadge ativo={os.nf_pj}/>
              </div>
              <p className="text-xs text-slate-500 truncate break-words">
                {[os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ') || '—'}
              </p>
              <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100 mt-auto">
                <div className="min-w-0 text-xs text-slate-400 truncate">
                  {os.tecnico_nome && <span>👷 {os.tecnico_nome}</span>}
                </div>
                <span className="font-bold text-slate-800 whitespace-nowrap">{fmt.moeda(os.valor_total)}</span>
              </div>
              {isAdmin && os.criado_por_nome && (
                <p className="text-xs text-slate-400 truncate -mt-1">Aberta por: {os.criado_por_nome}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        /* ── MODO LISTA ──────────────────────────────────────────── */
        <div className="card p-0 overflow-hidden">
          {/* Desktop table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Número</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Cliente</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Equipamento</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Status</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Garantia</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Entrada</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Valor</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Responsável</th>
                  {isAdmin && <th className="text-left px-4 py-3 font-semibold text-slate-600">Aberta por</th>}
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ordens.map(os => (
                  <tr
                    key={os.id}
                    onClick={() => navigate(`/ordens/${os.id}`)}
                    className="hover:bg-blue-50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-blue-700 font-medium">{os.numero}</span>
                        <NfPjBadge ativo={os.nf_pj}/>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">{os.cliente_nome}</td>
                    <td className="px-4 py-3 text-slate-500">{os.equip_tipo} {os.equip_marca} {os.equip_modelo}</td>
                    <td className="px-4 py-3"><span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span></td>
                    <td className="px-4 py-3">
                      <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} mini />
                    </td>
                    <td className="px-4 py-3 text-slate-500">{fmt.data(os.data_entrada)}</td>
                    <td className="px-4 py-3 font-semibold">{fmt.moeda(os.valor_total)}</td>
                    <td className="px-4 py-3 text-slate-500">{os.tecnico_nome || '—'}</td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-slate-500">{os.criado_por_nome || '—'}</td>
                    )}
                    <td className="px-4 py-3 text-blue-400"><ChevronRight size={16}/></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="lg:hidden divide-y divide-slate-100">
            {ordens.map(os => (
              <Link key={os.id} to={`/ordens/${os.id}`} className="flex items-start gap-3 px-4 py-4 hover:bg-slate-50">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-700">{os.numero}</span>
                    <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
                    <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} mini />
                    <NfPjBadge ativo={os.nf_pj}/>
                  </div>
                  <p className="font-medium text-slate-700 truncate">{os.cliente_nome}</p>
                  <p className="text-xs text-slate-400">{os.equip_tipo} {os.equip_modelo} · {fmt.data(os.data_entrada)}</p>
                  {isAdmin && os.criado_por_nome && (
                    <p className="text-xs text-slate-400 mt-0.5">Aberta por: {os.criado_por_nome}</p>
                  )}
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="font-semibold text-slate-700">{fmt.moeda(os.valor_total)}</p>
                  <ChevronRight size={14} className="text-slate-400 ml-auto mt-1"/>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
