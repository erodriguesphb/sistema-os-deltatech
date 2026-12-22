import { useEffect, useState } from 'react';
import { Plus, Search, Edit, Trash2, Wrench, X, Tag, DollarSign } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { Field, SelectField } from '../components/FormField';
import { usePermissoes } from '../context/PermissoesContext';
import { useAuth } from '../context/AuthContext';
import ViewToggle, { useViewMode } from '../components/ViewToggle';

const EMPTY = { nome:'', descricao:'', preco:0, preco_custo:0, categoria:'' };

function ModalVisualizacao({ servico, onFechar, onEditar, podeEditar }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onFechar}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-5 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl">
              <Wrench size={22} className="text-white"/>
            </div>
            <div>
              <h2 className="text-white font-bold text-lg leading-tight">{servico.nome}</h2>
              {servico.categoria && <p className="text-blue-100 text-xs mt-0.5">{servico.categoria}</p>}
            </div>
          </div>
          <button onClick={onFechar} className="text-white/70 hover:text-white transition-colors ml-4 mt-0.5">
            <X size={20}/>
          </button>
        </div>

        {/* Corpo */}
        <div className="p-6 space-y-4">
          {/* Preço em destaque */}
          <div className="flex items-center justify-between bg-blue-50 rounded-xl px-5 py-4">
            <div className="flex items-center gap-2 text-blue-700">
              <DollarSign size={18}/>
              <span className="font-semibold text-sm">Valor do Serviço</span>
            </div>
            <span className="text-2xl font-bold text-blue-700">{fmt.moeda(servico.preco)}</span>
          </div>

          {/* Informações */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 font-medium mb-1">Categoria</p>
              <p className="text-slate-700 font-semibold text-sm">{servico.categoria || '—'}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 font-medium mb-1">Status</p>
              <span className={servico.ativo ? 'badge-finalizado' : 'badge-cancelado'}>
                {servico.ativo ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          </div>

          {servico.descricao && (
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium mb-2">Descrição</p>
              <p className="text-slate-700 text-sm leading-relaxed">{servico.descricao}</p>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-6 pb-5 flex gap-3">
          <button onClick={onFechar} className="btn-secondary flex-1 justify-center">Fechar</button>
          {podeEditar && onEditar && (
            <button onClick={onEditar} className="btn-primary flex-1 justify-center">
              <Edit size={14}/> Editar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Servicos() {
  const { pode } = usePermissoes();
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';
  const [modo, setModo] = useViewMode('servicos');
  const [lista, setLista] = useState([]);
  const [busca, setBusca] = useState('');
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [visualizando, setVisualizando] = useState(null);

  function load() { api.get(`/servicos${busca ? `?busca=${encodeURIComponent(busca)}` : ''}`).then(r => setLista(r.data)); }
  useEffect(() => { load(); }, [busca]);

  function abrirNovo() { setForm(EMPTY); setEditando(null); setModal(true); }
  function abrirEditar(s) { setForm(s); setEditando(s.id); setModal(true); }

  // Clicar na linha sempre abre o modal de informações (admin e técnico)
  function handleRowClick(s) {
    setVisualizando(s);
  }

  async function salvar(e) {
    e.preventDefault();
    try {
      if (editando) await api.put(`/servicos/${editando}`, form);
      else await api.post('/servicos', form);
      setModal(false); load();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar o serviço.'); }
  }

  async function excluir(id) {
    if (!confirm('Excluir este serviço?')) return;
    await api.delete(`/servicos/${id}`); load();
  }

  function upd(name) { return e => setForm(f => ({ ...f, [name]: e.target.value })); }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Serviços</h1>
        {pode('servicos','criar') && <button onClick={abrirNovo} className="btn-primary"><Plus size={16}/> Novo Serviço</button>}
      </div>

      <div className="flex gap-3 items-stretch flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input-field pl-9" placeholder="Buscar serviço..." value={busca} onChange={e => setBusca(e.target.value)}/>
        </div>
        <ViewToggle modo={modo} onChange={setModo}/>
      </div>

      {lista.length === 0 ? (
        <div className="card text-center py-12"><Wrench size={40} className="text-slate-300 mx-auto mb-3"/><p className="text-slate-400">Nenhum serviço cadastrado.</p></div>
      ) : modo === 'blocos' ? (
        /* ── MODO BLOCOS ─────────────────────────────────────────── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {lista.map(s => (
            <div
              key={s.id}
              onClick={() => handleRowClick(s)}
              className="card flex flex-col gap-3 overflow-hidden min-w-0 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all"
              title="Clique para ver detalhes"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 bg-blue-50 rounded-xl flex-shrink-0">
                  <Wrench size={18} className="text-blue-600"/>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-700 break-words">{s.nome}</p>
                  {s.categoria && <p className="text-xs text-slate-400 truncate">{s.categoria}</p>}
                </div>
              </div>
              {s.descricao && <p className="text-xs text-slate-500 line-clamp-2 break-words">{s.descricao}</p>}
              <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100 mt-auto">
                <span className={s.ativo ? 'badge-finalizado' : 'badge-cancelado'}>{s.ativo ? 'Ativo' : 'Inativo'}</span>
                <span className="font-bold text-blue-700 text-lg">{fmt.moeda(s.preco)}</span>
              </div>
              <div className="flex justify-end gap-1">
                {pode('servicos','editar')  && <button onClick={e => { e.stopPropagation(); abrirEditar(s); }} className="p-1.5 hover:bg-blue-50 rounded text-blue-600" title="Editar"><Edit size={14}/></button>}
                {pode('servicos','excluir') && <button onClick={e => { e.stopPropagation(); excluir(s.id); }} className="p-1.5 hover:bg-red-50 rounded text-red-500" title="Excluir"><Trash2 size={14}/></button>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ── MODO LISTA ──────────────────────────────────────────── */
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Nome</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden md:table-cell">Categoria</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Preço</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map(s => (
                  <tr
                    key={s.id}
                    onClick={() => handleRowClick(s)}
                    className="cursor-pointer hover:bg-blue-50 transition-colors"
                    title="Clique para ver detalhes"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-700">{s.nome}</p>
                      {s.descricao && <p className="text-xs text-slate-400">{s.descricao}</p>}
                    </td>
                    <td className="px-4 py-3 text-slate-500 hidden md:table-cell">{s.categoria || '—'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{fmt.moeda(s.preco)}</td>
                    <td className="px-4 py-3">
                      <span className={s.ativo ? 'badge-finalizado' : 'badge-cancelado'}>{s.ativo ? 'Ativo' : 'Inativo'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1 justify-end">
                        {pode('servicos','editar')  && <button onClick={e => { e.stopPropagation(); abrirEditar(s); }} className="p-1.5 hover:bg-blue-50 rounded text-blue-600"><Edit size={15}/></button>}
                        {pode('servicos','excluir') && <button onClick={e => { e.stopPropagation(); excluir(s.id); }} className="p-1.5 hover:bg-red-50 rounded text-red-500"><Trash2 size={15}/></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal visualização (todos os usuários) */}
      {visualizando && (
        <ModalVisualizacao
          servico={visualizando}
          onFechar={() => setVisualizando(null)}
          podeEditar={isAdmin && pode('servicos','editar')}
          onEditar={() => { const s = visualizando; setVisualizando(null); abrirEditar(s); }}
        />
      )}

      {/* Modal edição (admin) */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-slate-800">{editando ? 'Editar Serviço' : 'Novo Serviço'}</h2>
              <button onClick={() => setModal(false)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
            </div>
            <form onSubmit={salvar} className="p-6 space-y-4">
              <div>
                <label className="label">Nome *</label>
                <input required className="input-field" value={form.nome||''} onChange={upd('nome')}/>
              </div>
              <Field label="Descrição" value={form.descricao} onChange={upd('descricao')} rows={2} span={2}/>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Preço de Venda (R$)" value={form.preco} onChange={upd('preco')} type="number"/>
                <Field label="Preço de Custo (R$)" value={form.preco_custo} onChange={upd('preco_custo')} type="number"/>
              </div>
              <div>
                <Field label="Categoria" value={form.categoria} onChange={upd('categoria')}/>
                <p className="text-xs text-slate-400 mt-1">💡 O Preço de Custo é interno — não aparece nas OS ou impressões.</p>
              </div>
              {editando && (
                <SelectField label="Status" value={form.ativo ?? 1} onChange={upd('ativo')}
                  options={[{value:1,label:'Ativo'},{value:0,label:'Inativo'}]}/>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary">Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
