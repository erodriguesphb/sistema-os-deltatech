import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Edit, Trash2, Wrench, X, TrendingUp } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { Field, SelectField } from '../components/FormField';
import { usePermissoes } from '../context/PermissoesContext';
import { useAbrirNovo } from '../utils/abrirNovo';
import { useAuth } from '../context/AuthContext';
import { IconeServico, tipoDoServico } from '../utils/iconeServico';
import { normalizar } from '../utils/iconePeca';
import { RankingOS } from '../components/Ranking';
import ViewToggle, { useViewMode } from '../components/ViewToggle';

const EMPTY = { nome:'', descricao:'', preco:0, preco_custo:0, categoria:'' };
const SEM = '(sem)';
const chaveCat = s => normalizar(s.categoria).trim() || SEM;   // "Teclado" e "TECLADO" são a mesma categoria
const textoUso = s => s.usos ? `Usado em ${s.usos} OS` : 'Ainda não usado';

function Info({ rotulo, children, className = '' }) {
  return (
    <div className={`bg-slate-50 rounded-xl p-3 min-w-0 ${className}`}>
      <p className="text-xs text-slate-400 font-medium mb-1">{rotulo}</p>
      <div className="text-slate-700 font-semibold text-sm break-words">{children}</div>
    </div>
  );
}

function ModalVisualizacao({ servico, onFechar, onEditar, podeEditar }) {
  return (
    <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onFechar}>
      <div className="bg-white rounded-2xl w-full max-w-md md:max-w-3xl shadow-2xl overflow-y-auto max-h-[92vh]" onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-5 flex items-start justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-white/20 rounded-xl">
              <Wrench size={22} className="text-white"/>
            </div>
            <div className="min-w-0">
              <h2 className="text-white font-bold text-lg leading-tight break-words">{servico.nome}</h2>
              {servico.categoria && <p className="text-blue-100 text-xs mt-0.5">{servico.categoria}</p>}
            </div>
          </div>
          <button onClick={onFechar} className="text-white/70 hover:text-white transition-colors ml-4 mt-0.5" title="Fechar">
            <X size={20}/>
          </button>
        </div>

        {/* No computador fica na horizontal: ícone e preço à esquerda, informações à direita */}
        <div className="p-6 grid gap-4 md:grid-cols-[2fr_3fr] md:gap-6">
          <div className="min-w-0 flex flex-col gap-3">
            <IconeServico servico={servico} icone={64} className="w-full h-32 md:h-auto md:flex-1 md:min-h-[9rem] rounded-xl border border-slate-200" />
            <div className="bg-blue-50 rounded-xl px-5 py-4 text-center">
              <p className="text-blue-700 font-semibold text-sm">Valor do serviço</p>
              <p className="text-3xl font-bold text-blue-700 mt-1">{fmt.moeda(servico.preco)}</p>
            </div>
          </div>
          <div className="min-w-0 grid grid-cols-2 gap-3 content-start">
            <Info rotulo="Código interno">{servico.codigo_interno || '—'}</Info>
            <Info rotulo="Status"><span className={servico.ativo ? 'badge-ativo' : 'badge-cancelado'}>{servico.ativo ? 'Ativo' : 'Inativo'}</span></Info>
            <Info rotulo="Uso">{textoUso(servico)}</Info>
            <Info rotulo="Última vez">{servico.ultimo_uso ? fmt.data(servico.ultimo_uso) : '—'}</Info>
            <Info rotulo="Categoria" className="col-span-2">{servico.categoria || '—'}</Info>
            <Info rotulo="Descrição" className="col-span-2"><span className="font-normal leading-relaxed whitespace-pre-line">{servico.descricao || '—'}</span></Info>
          </div>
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
  const [todos, setTodos] = useState([]);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');        // chave de chaveCat; '' = todas
  const [maisUsados, setMaisUsados] = useState(false);
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [visualizando, setVisualizando] = useState(null);

  function load() { api.get('/servicos').then(r => setTodos(r.data)); }
  useEffect(() => { load(); }, []);

  // Cada palavra pode estar no nome, na categoria, na descrição ou no código
  const achados = useMemo(() => {
    const palavras = normalizar(busca).split(/\s+/).filter(Boolean);
    return todos.filter(s => { const t = normalizar([s.nome, s.categoria, s.descricao, s.codigo_interno].join(' ')); return palavras.every(p => t.includes(p)); });
  }, [todos, busca]);
  // As categorias acompanham a busca: a quantidade do botão é a que aparece ao clicar
  const categorias = useMemo(() => {
    const m = new Map();
    for (const s of achados) { const k = chaveCat(s), c = m.get(k) || { k, nome: k === SEM ? 'Sem categoria' : s.categoria.trim(), n: 0 }; c.n++; m.set(k, c); }
    return [...m.values()].sort((a, b) => (a.k === SEM) - (b.k === SEM) || b.n - a.n || a.nome.localeCompare(b.nome));
  }, [achados]);
  const filtro = categorias.some(c => c.k === categoria) ? categoria : '';   // categoria que sumiu não deixa a tela vazia
  const lista = achados.filter(s => !filtro || chaveCat(s) === filtro);
  if (maisUsados) lista.sort((a, b) => b.usos - a.usos || a.nome.localeCompare(b.nome));

  // Para o formulário: categorias dos outros serviços (sugestão) e serviço com o mesmo nome (aviso)
  const outros = todos.filter(s => s.id !== editando);
  const sugestoes = [...new Map(outros.filter(s => s.categoria?.trim()).map(s => [chaveCat(s), s.categoria.trim()])).values()].sort((a, b) => a.localeCompare(b));
  const mesmoNome = modal && form.nome?.trim() ? outros.filter(s => normalizar(s.nome).trim() === normalizar(form.nome).trim()) : [];

  function abrirNovo() { setForm(EMPTY); setEditando(null); setModal(true); }
  useAbrirNovo(() => { if (pode('servicos', 'criar') && !modal) abrirNovo(); });
  function abrirEditar(s) { setForm(s); setEditando(s.id); setModal(true); }

  async function salvar(e) {
    e.preventDefault();
    // Categoria que já existe entra com a mesma escrita
    const cat = form.categoria?.trim() || '';
    const dados = { ...form, nome: form.nome.trim(), categoria: sugestoes.find(c => normalizar(c) === normalizar(cat)) || cat };
    try {
      if (editando) await api.put(`/servicos/${editando}`, dados);
      else await api.post('/servicos', dados);
      setModal(false); load();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar o serviço.'); }
  }

  async function excluir(s) {
    const usado = s.usos ? `\n\nEle foi usado em ${s.usos} OS. Elas não mudam, mas a contagem de uso se perde. Para só parar de oferecer, edite e deixe Inativo.` : '';
    if (!confirm(`Excluir o serviço "${s.nome}"?${s.codigo_interno ? ` O código ${s.codigo_interno} sai junto e nunca será usado em outro.` : ''}${usado}`)) return;
    await api.delete(`/servicos/${s.id}`); load();
  }

  function upd(name) { return e => setForm(f => ({ ...f, [name]: e.target.value })); }

  const acoes = (s, t) => (
    <div className="flex gap-1 justify-end">
      {pode('servicos','editar')  && <button onClick={e => { e.stopPropagation(); abrirEditar(s); }} className="p-1.5 hover:bg-blue-50 rounded text-blue-600" title="Editar"><Edit size={t}/></button>}
      {pode('servicos','excluir') && <button onClick={e => { e.stopPropagation(); excluir(s); }} className="p-1.5 hover:bg-red-50 rounded text-red-500" title="Excluir"><Trash2 size={t}/></button>}
    </div>
  );
  const chip = (k, nome, n) => (
    <button key={k} type="button" onClick={() => setCategoria(k === filtro ? '' : k)} aria-pressed={filtro === k}
      className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold uppercase whitespace-nowrap transition-colors ${filtro === k ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'}`}>
      {nome} <span className={filtro === k ? 'text-blue-100' : 'text-slate-400'}>{n}</span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="titulo-metal">Serviços</h1>
        {pode('servicos','criar') && <button onClick={abrirNovo} className="btn-primary"><Plus size={16}/> Novo Serviço</button>}
      </div>

      {isAdmin && <RankingOS tipo="servico" sinal={todos}/>}

      <div className="flex gap-3 items-stretch flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input-field pl-9" placeholder="Buscar por nome, categoria ou código..." value={busca} onChange={e => setBusca(e.target.value)}/>
        </div>
        <button onClick={() => setMaisUsados(v => !v)} aria-pressed={maisUsados} className={`btn-secondary ${maisUsados ? 'border-blue-400 text-blue-700' : ''}`}>
          <TrendingUp size={15}/> {maisUsados ? 'Ordem alfabética' : 'Mais usados'}
        </button>
        <ViewToggle modo={modo} onChange={setModo}/>
      </div>

      {categorias.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {chip('', 'Todos', achados.length)}
          {categorias.map(c => chip(c.k, c.nome, c.n))}
        </div>
      )}

      {lista.length === 0 ? (
        <div className="card text-center py-12"><Wrench size={40} className="text-slate-300 mx-auto mb-3"/><p className="text-slate-400">{todos.length ? 'Nenhum serviço encontrado.' : 'Nenhum serviço cadastrado.'}</p></div>
      ) : modo === 'blocos' ? (
        /* ── MODO BLOCOS ─────────────────────────────────────────── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {lista.map(s => (
            <div
              key={s.id}
              onClick={() => setVisualizando(s)}
              className={`card flex flex-col gap-3 overflow-hidden min-w-0 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all ${s.ativo ? '' : 'opacity-60'}`}
              title="Clique para ver detalhes"
            >
              <div className="flex items-start gap-3 min-w-0">
                <IconeServico servico={s} icone={24} className="w-12 h-12 rounded-xl border border-slate-200" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-700 break-words leading-snug">{s.nome}</p>
                  <p className="text-xs text-slate-400 truncate mt-0.5">{[s.codigo_interno, s.categoria].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              {s.descricao && <p className="text-xs text-slate-500 line-clamp-2 break-words">{s.descricao}</p>}
              <div className="flex items-end justify-between gap-2 pt-3 border-t border-slate-100 mt-auto">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">{s.ativo ? textoUso(s) : <span className="badge-cancelado">Inativo</span>}</p>
                  <p className="font-bold text-blue-700 text-lg">{fmt.moeda(s.preco)}</p>
                </div>
                {acoes(s, 14)}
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
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Serviço</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden lg:table-cell">Categoria</th>
                  <th className="text-right px-4 py-3 font-semibold text-slate-600 hidden md:table-cell">Uso</th>
                  <th className="text-right px-4 py-3 font-semibold text-slate-600">Preço</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map(s => (
                  <tr
                    key={s.id}
                    onClick={() => setVisualizando(s)}
                    className={`cursor-pointer hover:bg-blue-50 transition-colors ${s.ativo ? '' : 'opacity-60'}`}
                    title="Clique para ver detalhes"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <IconeServico servico={s} icone={20} className="w-11 h-11 rounded-lg border border-slate-200" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-700">{s.nome} {!s.ativo && <span className="badge-cancelado ml-1">Inativo</span>}</p>
                          <p className="text-xs text-slate-400 line-clamp-1">{[s.codigo_interno, s.descricao].filter(Boolean).join(' · ')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs uppercase hidden lg:table-cell">{s.categoria || '—'}</td>
                    <td className="px-4 py-3 text-right text-slate-500 whitespace-nowrap hidden md:table-cell">{s.usos ? `${s.usos} OS` : '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700 whitespace-nowrap">{fmt.moeda(s.preco)}</td>
                    <td className="px-4 py-3">{acoes(s, 15)}</td>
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

      {/* Modal edição */}
      {modal && (
        <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg md:max-w-4xl my-8 md:my-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-slate-800">{editando ? 'Editar Serviço' : 'Novo Serviço'}</h2>
              <button onClick={() => setModal(false)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
            </div>
            <form onSubmit={salvar} className="p-6">
              <div className="grid gap-4 md:gap-6 md:grid-cols-[1fr_2fr]">
                <div className="min-w-0 flex md:flex-col items-center md:items-stretch gap-3">
                  <IconeServico servico={form} icone={48} className="w-20 h-20 md:w-full md:h-auto md:flex-1 md:min-h-[9rem] md:max-h-[14rem] rounded-xl border border-slate-200" />
                  <div className="bg-slate-50 rounded-xl p-3 flex-1 md:flex-none">
                    <p className="text-xs text-slate-400 font-medium">Código interno</p>
                    <p className="text-slate-700 font-semibold text-sm mt-1" title="Criado pelo sistema. Não muda e não se repete.">{form.codigo_interno || 'Criado ao salvar'}</p>
                    <p className="text-xs text-slate-400 mt-2">Ícone pelo nome: {tipoDoServico(form).nome}</p>
                  </div>
                </div>
                <div className="min-w-0 grid sm:grid-cols-2 gap-4 content-start">
                  <div className="sm:col-span-2">
                    <label className="label">Nome *</label>
                    <input required className="input-field" value={form.nome||''} onChange={upd('nome')}/>
                    {mesmoNome.length > 0 && (
                      <p className="text-xs text-orange-700 mt-1" role="status">
                        Já existe com este nome: {mesmoNome.map(s => [s.codigo_interno, fmt.moeda(s.preco)].filter(Boolean).join(', ')).join(' · ')}. Se for outro serviço, diferencie no nome.
                      </p>
                    )}
                  </div>
                  <div className={editando ? '' : 'sm:col-span-2'}>
                    <label className="label">Categoria</label>
                    <input className="input-field uppercase" list="categorias-servico" value={form.categoria||''} onChange={upd('categoria')}/>
                    <datalist id="categorias-servico">{sugestoes.map(c => <option key={c} value={c}/>)}</datalist>
                  </div>
                  {editando && (
                    <SelectField label="Status" value={form.ativo ?? 1} onChange={upd('ativo')}
                      options={[{value:1,label:'Ativo'},{value:0,label:'Inativo'}]}/>
                  )}
                  <Field label="Preço de Venda (R$)" value={form.preco} onChange={upd('preco')} type="number"/>
                  {isAdmin && (
                    <div>
                      <Field label="Preço de Custo (R$)" value={form.preco_custo} onChange={upd('preco_custo')} type="number"/>
                      <p className="text-xs text-slate-400 mt-1">Interno: não aparece nas OS nem nas impressões.</p>
                    </div>
                  )}
                  <Field label="Descrição" value={form.descricao} onChange={upd('descricao')} rows={2} span={2}/>
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6">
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
