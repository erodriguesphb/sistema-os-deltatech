import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAbrirNovo } from '../utils/abrirNovo';
import { ShoppingCart, History, Plus, Search, Edit, Trash2, Package, AlertTriangle, X, Tag, DollarSign, Layers } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { Field, SelectField } from '../components/FormField';
import { usePermissoes } from '../context/PermissoesContext';
import { useAuth } from '../context/AuthContext';
import EditarFotoPeca from '../components/EditarFotoPeca';
import { FotoPeca } from '../utils/iconePeca';
import ComprovanteVenda from '../components/ComprovanteVenda';
import { BarraVendida, CartaoVendas, HistoricoVendas, RankingVendas, VendaRapida, VenderProduto } from '../components/VendaLoja';
import { RankingOS } from '../components/Ranking';
import ViewToggle, { useViewMode } from '../components/ViewToggle';

const marcaModelo = p => [p.marca, p.modelo].filter(Boolean).join(' · ');
const EMPTY = { nome:'', descricao:'', categoria:'', preco_custo:0, preco_venda:0, estoque:0, estoque_minimo:0, unidade:'un' };

function ModalVisualizacao({ produto, foto, loja, onFoto, onFechar, onEditar, podeEditar, onVender }) {
  const critico = produto.estoque <= produto.estoque_minimo;

  return (
    <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onFechar}>
      <div className="bg-white rounded-2xl w-full max-w-md md:max-w-4xl shadow-2xl overflow-y-auto max-h-[92vh]" onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className={`px-6 py-5 flex items-start justify-between ${critico ? 'bg-gradient-to-r from-orange-500 to-orange-600' : 'bg-gradient-to-r from-blue-600 to-blue-700'}`}>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/20 rounded-xl">
              <Package size={22} className="text-white"/>
            </div>
            <div>
              <h2 className="text-white font-bold text-lg leading-tight">{produto.nome}</h2>
              <div className="flex items-center gap-2 mt-0.5">
                {produto.categoria && <span className="text-white/70 text-xs">{produto.categoria}</span>}
              </div>
            </div>
          </div>
          <button onClick={onFechar} className="text-white/70 hover:text-white transition-colors ml-4 mt-0.5">
            <X size={20}/>
          </button>
        </div>

        {/* Corpo */}
        {/* No computador fica na horizontal: foto à esquerda, informações à direita */}
        <div className="p-6 grid gap-4 md:grid-cols-2 md:gap-6">
          <div className="min-w-0 flex flex-col gap-4">
            <FotoPeca produto={produto} foto={foto} icone={72} className="w-full h-52 md:h-auto md:flex-1 md:min-h-[16rem] md:max-h-[24rem] rounded-xl border border-slate-200" />
            {onFoto && <EditarFotoPeca produto={produto} foto={foto} onFoto={onFoto} semMiniatura />}
          </div>
          <div className="min-w-0 space-y-3">

          {/* Estoque em destaque */}
          <div className={`flex items-center justify-between rounded-xl px-5 py-4 ${critico ? 'bg-orange-50 border border-orange-200' : 'bg-blue-50'}`}>
            <div className={`flex items-center gap-2 ${critico ? 'text-orange-700' : 'text-blue-700'}`}>
              {critico && <AlertTriangle size={17}/>}
              <Layers size={18}/>
              <span className="font-semibold text-sm">{critico ? 'Estoque crítico!' : 'Estoque disponível'}</span>
            </div>
            <div className="text-right">
              <span className={`text-2xl font-bold ${critico ? 'text-orange-600' : 'text-blue-700'}`}>
                {produto.estoque}
              </span>
              <span className={`text-sm ml-1 ${critico ? 'text-orange-500' : 'text-blue-500'}`}>{produto.unidade}</span>
            </div>
          </div>

          {/* Grid de info */}
          <div className="grid grid-cols-2 gap-3">
            {[...(loja ? [['Marca', produto.marca], ['Modelo', produto.modelo]] : []), ['Código interno', produto.codigo_interno], ['Código de barras', produto.codigo]].map(([rotulo, v]) => (
              <div key={rotulo} className="bg-slate-50 rounded-xl p-3">
                <p className="text-xs text-slate-400 font-medium mb-1">{rotulo}</p>
                <p className="text-slate-700 font-semibold text-sm break-words">{v || '—'}</p>
              </div>
            ))}
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 font-medium mb-1">Valor de Venda</p>
              <p className="text-slate-800 font-bold text-base">{fmt.moeda(produto.preco_venda)}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <p className="text-xs text-slate-400 font-medium mb-1">Estoque mínimo</p>
              <p className="text-slate-700 font-semibold">{produto.estoque_minimo} {produto.unidade}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-3 col-span-2">
              <p className="text-xs text-slate-400 font-medium mb-1">Categoria</p>
              <p className="text-slate-700 font-semibold text-sm">{produto.categoria || '—'}</p>
            </div>
          </div>

          {produto.descricao && (
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium mb-2">Descrição</p>
              <p className="text-slate-700 text-sm leading-relaxed">{produto.descricao}</p>
            </div>
          )}
          </div>
        </div>

        {/* Rodapé */}
        <div className="px-6 pb-5 flex gap-3">
          <button onClick={onFechar} className="btn-secondary flex-1 justify-center">Fechar</button>
          {podeEditar && onEditar && (
            <button onClick={onEditar} className={`${onVender ? 'btn-secondary' : 'btn-primary'} flex-1 justify-center`}>
              <Edit size={14}/> Editar
            </button>
          )}
          {onVender && (
            <button onClick={onVender} className="btn-primary !bg-green-700 hover:!bg-green-800 flex-1 justify-center">
              <ShoppingCart size={14}/> Vender
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// loja = aba Loja: mesma tela com as tabelas dela, só para consulta de preço (fora de OS, relatórios e avisos)
export default function Produtos({ loja = false }) {
  const rota = loja ? '/loja' : '/produtos';
  const { pode } = usePermissoes();
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';
  const [modo, setModo] = useViewMode(loja ? 'loja' : 'produtos', loja ? 'blocos' : 'lista');
  const [lista, setLista] = useState([]);
  const { key, search } = useLocation();
  const buscaDoLink = new URLSearchParams(search).get('busca') || '';   // link do assistente de voz
  const [busca, setBusca] = useState(buscaDoLink);
  useEffect(() => { if (buscaDoLink) setBusca(buscaDoLink); }, [key]);
  const [apenasEsgotados, setApenasEsgotados] = useState(false);
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [ajusteModal, setAjusteModal] = useState(null);
  const [ajusteQtd, setAjusteQtd] = useState(0);
  const [ajusteOp, setAjusteOp] = useState('add');
  const [visualizando, setVisualizando] = useState(null);
  const [fotos, setFotos] = useState({});                  // { id da peça: imagem }
  const [fotoForm, setFotoForm] = useState(null);          // foto no formulário: só grava ao clicar em Salvar

  // Venda (só na Loja): um produto, vários (Venda rápida) e o histórico
  const podeVender = loja && (pode('vendas_loja', 'criar') || pode('produtos', 'editar'));
  const [vendendo, setVendendo] = useState(null);
  const [vendaRapida, setVendaRapida] = useState(false);
  const [historico, setHistorico] = useState(null);        // período que abre: 1 (hoje) ou 'mes'
  const [verRanking, setVerRanking] = useState(false);
  const [vendida, setVendida] = useState(null);            // última venda, para o "Desfazer" da barra
  function vendeu(v) { setVendendo(null); setVendaRapida(false); setVisualizando(null); setVendida({ ...v, comprovante: true }); load(); }

  const lerFotos = () => api.get(`${rota}/fotos`).then(r => setFotos(r.data)).catch(() => {});
  useEffect(() => { lerFotos(); }, []);
  async function gravarFoto(id, foto) {
    await api.put(`${rota}/${id}/foto`, { foto });
    setFotos(f => ({ ...f, [id]: foto }));
  }

  function load() {
    const params = new URLSearchParams();
    if (busca) params.set('busca', busca);
    if (apenasEsgotados) params.set('baixo_estoque', '1');
    api.get(`${rota}?${params}`).then(r => setLista(r.data));
  }

  useEffect(() => { load(); }, [busca, apenasEsgotados]);

  // Leitor de mão: digita o código e aperta Enter. Código inteiro abre o produto; o texto fica marcado para a próxima leitura.
  async function lerCodigo(e) {
    if (e.key !== 'Enter') return;
    const campo = e.target, codigo = campo.value.trim();
    if (!codigo) return;
    e.preventDefault();
    campo.select();
    const r = await api.get(`${rota}?${new URLSearchParams({ codigo })}`).catch(() => null);
    if (r?.data?.length === 1) setVisualizando(r.data[0]);
    else setVisualizando(null);
  }

  function abrirNovo() { setForm(EMPTY); setFotoForm(null); setEditando(null); setModal(true); }
  useAbrirNovo(() => { if (pode('produtos', 'criar') && !modal) abrirNovo(); });
  function abrirEditar(p) { setForm({ ...p, estoque_lido: p.estoque }); setFotoForm(fotos[p.id] || null); setEditando(p.id); setModal(true); }

  // Clicar na linha sempre abre o modal de informações (admin e técnico)
  function handleRowClick(p) {
    setVisualizando(p);
  }

  async function salvar(e) {
    e.preventDefault();
    try {
      let id = editando;
      if (editando) await api.put(`${rota}/${editando}`, form);
      else id = (await api.post(rota, form)).data.id;
      setModal(false); load();
      // A peça já foi salva: se só a foto falhar, avisa sem deixar o formulário aberto (criaria a peça de novo)
      if ((fotos[id] || null) !== fotoForm) await gravarFoto(id, fotoForm).catch(() => alert('O produto foi salvo, mas a foto não. Abra o produto e coloque a foto de novo.'));
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar o produto.'); }
  }

  async function excluir(p) {
    if (!confirm(`Excluir este produto?${p.codigo_interno ? ` O código ${p.codigo_interno} sai junto e nunca será usado em outro.` : ''}`)) return;
    await api.delete(`${rota}/${p.id}`); load();
  }

  async function ajustarEstoque() {
    try {
      await api.patch(`${rota}/${ajusteModal}/estoque`, { quantidade: parseFloat(String(ajusteQtd).replace(',', '.')), operacao: ajusteOp });
      setAjusteModal(null); setAjusteQtd(0); load();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao ajustar o estoque.'); }
  }

  function upd(name) { return e => setForm(f => ({ ...f, [name]: e.target.value })); }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="titulo-metal">{loja ? 'Loja' : 'Peças & Estoque'}</h1>
        <div className="flex gap-2 flex-wrap">
          {podeVender && !isAdmin && <button onClick={() => setHistorico(1)} className="btn-secondary"><History size={16}/> Vendas</button>}
          {podeVender && <button onClick={() => setVendaRapida(true)} className="btn-primary !bg-green-700 hover:!bg-green-800"><ShoppingCart size={16}/> Venda rápida</button>}
          {pode('produtos','criar') && <button onClick={abrirNovo} className="btn-primary"><Plus size={16}/> Novo Produto</button>}
        </div>
      </div>

      {!loja && isAdmin && <RankingOS tipo="produto" fotos={fotos} sinal={lista}/>}
      {loja && isAdmin && <CartaoVendas sinal={lista} onAbrir={() => setHistorico('mes')} onRanking={() => setVerRanking(true)}/>}

      <div className="flex gap-3 flex-wrap items-stretch">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input-field pl-9" placeholder={loja ? 'Buscar por nome, marca, modelo ou código...' : 'Buscar por nome, categoria ou código...'} value={busca} onChange={e => setBusca(e.target.value)}
            onKeyDown={lerCodigo} data-leitor={loja || undefined} autoFocus={loja && !window.matchMedia?.('(pointer: coarse)').matches}/>
        </div>
        <button onClick={() => setApenasEsgotados(v => !v)} className={`btn-secondary ${apenasEsgotados ? 'border-orange-400 text-orange-600' : ''}`}>
          <AlertTriangle size={15}/> {apenasEsgotados ? 'Todos' : 'Estoque crítico'}
        </button>
        <ViewToggle modo={modo} onChange={setModo}/>
      </div>

      {lista.length === 0 ? (
        <div className="card text-center py-12"><Package size={40} className="text-slate-300 mx-auto mb-3"/><p className="text-slate-400">Nenhum produto encontrado.</p></div>
      ) : modo === 'blocos' ? (
        /* ── MODO BLOCOS ─────────────────────────────────────────── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {lista.map(p => {
            const critico = p.estoque <= p.estoque_minimo;
            return (
              <div
                key={p.id}
                onClick={() => handleRowClick(p)}
                className={`card flex flex-col gap-3 overflow-hidden min-w-0 cursor-pointer hover:shadow-md transition-all ${critico ? 'border-orange-300 bg-orange-50/40 hover:border-orange-400' : 'hover:border-blue-300'}`}
                title="Clique para ver detalhes"
              >
                <FotoPeca produto={p} foto={fotos[p.id]} icone={52} className="h-36 w-full rounded-xl border border-slate-200" />
                <div className="flex items-start gap-3 min-w-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-700 break-words">{p.nome}</p>
                    {loja && marcaModelo(p) && <p className="text-xs text-slate-500 truncate">{marcaModelo(p)}</p>}
                    {p.categoria && <p className="text-xs text-slate-400 truncate">{p.categoria}</p>}
                    {p.codigo_interno && <p className="text-xs font-semibold text-slate-500 truncate">{p.codigo_interno}</p>}
                  </div>
                </div>

                <div className={`flex items-center justify-between rounded-lg px-3 py-2 ${critico ? 'bg-orange-100/60' : 'bg-slate-50'}`}>
                  <span className={`text-xs font-medium flex items-center gap-1 ${critico ? 'text-orange-700' : 'text-slate-500'}`}>
                    {critico && <AlertTriangle size={12}/>} Estoque
                  </span>
                  <span className={`font-bold text-lg ${critico ? 'text-orange-600' : 'text-slate-700'}`}>{p.estoque} <span className="text-xs font-normal">{p.unidade}</span></span>
                </div>

                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-400">Vl. Venda</p>
                    <p className="font-bold text-blue-700">{fmt.moeda(p.preco_venda)}</p>
                  </div>
                  {isAdmin && (
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Vl. Custo</p>
                      <p className="text-sm text-slate-600">{fmt.moeda(p.preco_custo)}</p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 mt-auto">
                  {podeVender && p.ativo !== 0 && <button onClick={e => { e.stopPropagation(); setVendendo(p); }} className="mr-auto inline-flex items-center gap-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white text-xs font-semibold px-3 py-1.5"><ShoppingCart size={13}/> Vender</button>}
                  {pode('produtos','editar') && <button onClick={e => { e.stopPropagation(); setAjusteModal(p.id); setAjusteQtd(0); setAjusteOp('add'); }} className="text-xs text-blue-600 hover:underline px-1" title="Ajustar estoque">ajustar</button>}
                  {pode('produtos','editar')  && <button onClick={e => { e.stopPropagation(); abrirEditar(p); }} className="p-1.5 hover:bg-blue-50 rounded text-blue-600" title="Editar"><Edit size={14}/></button>}
                  {pode('produtos','excluir') && <button onClick={e => { e.stopPropagation(); excluir(p); }} className="p-1.5 hover:bg-red-50 rounded text-red-500" title="Excluir"><Trash2 size={14}/></button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ── MODO LISTA ──────────────────────────────────────────── */
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600">Produto</th>

                    <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden lg:table-cell">Categoria</th>
                    <th className="text-right px-4 py-3 font-semibold text-slate-600">Estoque</th>
                    {isAdmin && <th className="text-right px-4 py-3 font-semibold text-slate-600 hidden sm:table-cell">Vl. Custo</th>}
                    <th className="text-right px-4 py-3 font-semibold text-slate-600">Vl. Venda</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lista.map(p => (
                    <tr
                      key={p.id}
                      onClick={() => handleRowClick(p)}
                      className={`cursor-pointer hover:bg-blue-50 transition-colors ${p.estoque <= p.estoque_minimo ? 'bg-orange-50/50' : ''}`}
                      title="Clique para ver detalhes"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <FotoPeca produto={p} foto={fotos[p.id]} icone={20} className="w-11 h-11 rounded-lg border border-slate-200 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-700">{p.nome}</p>
                            {(marcaModelo(p) || p.codigo_interno) && <p className="text-xs text-slate-500">{[p.codigo_interno, marcaModelo(p)].filter(Boolean).join(' · ')}</p>}
                            {p.descricao && <p className="text-xs text-slate-400">{p.descricao}</p>}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-slate-500 hidden lg:table-cell">{p.categoria || '—'}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {p.estoque <= p.estoque_minimo && <AlertTriangle size={12} className="text-orange-500"/>}
                          <span className={`font-bold ${p.estoque <= p.estoque_minimo ? 'text-orange-600' : 'text-slate-700'}`}>{p.estoque} {p.unidade}</span>
                        </div>
                        {pode('produtos','editar') && <button onClick={e => { e.stopPropagation(); setAjusteModal(p.id); setAjusteQtd(0); setAjusteOp('add'); }} className="text-xs text-blue-600 hover:underline">ajustar</button>}
                      </td>
                      {isAdmin && <td className="px-4 py-3 text-right text-slate-500 hidden sm:table-cell">{fmt.moeda(p.preco_custo)}</td>}
                      <td className="px-4 py-3 text-right font-semibold text-slate-700">{fmt.moeda(p.preco_venda)}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1 justify-end items-center">
                          {podeVender && p.ativo !== 0 && <button onClick={e => { e.stopPropagation(); setVendendo(p); }} className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white text-xs font-semibold px-3 py-1.5"><ShoppingCart size={13}/> Vender</button>}
                          {pode('produtos','editar')  && <button onClick={e => { e.stopPropagation(); abrirEditar(p); }} className="p-1.5 hover:bg-blue-50 rounded text-blue-600"><Edit size={15}/></button>}
                          {pode('produtos','excluir') && <button onClick={e => { e.stopPropagation(); excluir(p); }} className="p-1.5 hover:bg-red-50 rounded text-red-500"><Trash2 size={15}/></button>}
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
          produto={visualizando}
          key={visualizando.id}
          loja={loja}
          foto={fotos[visualizando.id]}
          onFoto={pode('produtos','editar') ? f => gravarFoto(visualizando.id, f) : null}
          onFechar={() => setVisualizando(null)}
          podeEditar={isAdmin && pode('produtos','editar')}
          onEditar={() => { const p = visualizando; setVisualizando(null); abrirEditar(p); }}
          onVender={podeVender && visualizando.ativo !== 0 ? () => { const p = visualizando; setVisualizando(null); setVendendo(p); } : null}
        />
      )}

      {vendendo && <VenderProduto produto={vendendo} foto={fotos[vendendo.id]} mudaPreco={pode('produtos','editar')} onFechar={() => setVendendo(null)} onVendeu={vendeu}/>}
      {vendaRapida && <VendaRapida fotos={fotos} mudaPreco={pode('produtos','editar')} onFechar={() => setVendaRapida(false)} onVendeu={vendeu}/>}
      {historico && <HistoricoVendas inicial={historico} isAdmin={isAdmin} onFechar={() => setHistorico(null)} onMudou={load}/>}
      {verRanking && <RankingVendas fotos={fotos} onFechar={() => setVerRanking(false)}/>}
      {vendida?.comprovante && <ComprovanteVenda grupo={vendida.grupo} nova onFechar={() => setVendida(v => v && { ...v, comprovante: false })}/>}
      {vendida && !vendida.comprovante && <BarraVendida key={vendida.grupo} venda={vendida} onFechar={() => setVendida(null)} onDesfez={() => { setVendida(null); load(); }}/>}

      {/* Modal edição (admin) */}
      {modal && (
        <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg md:max-w-5xl my-8 md:my-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-slate-800">{editando ? 'Editar Produto' : 'Novo Produto'}</h2>
              <button onClick={() => setModal(false)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
            </div>
            <form onSubmit={salvar} className="p-6">
              {/* No computador fica na horizontal: foto à esquerda, campos à direita */}
              <div className="grid gap-4 md:gap-6 md:grid-cols-[2fr_3fr]">
              <div className="min-w-0 flex flex-col gap-4">
                <FotoPeca produto={form} foto={fotoForm} icone={72} className="hidden md:flex w-full flex-1 min-h-[14rem] max-h-[24rem] rounded-xl border border-slate-200" />
                <EditarFotoPeca produto={form} foto={fotoForm} onFoto={setFotoForm} miniaturaSoCelular />
              </div>
              <div className="min-w-0 grid sm:grid-cols-2 gap-4 md:gap-3 content-start">
                <div className="sm:col-span-2">
                  <label className="label">Nome *</label>
                  <input required className="input-field" value={form.nome||''} onChange={upd('nome')}/>
                </div>
                {loja && <>
                  <Field label="Marca"  value={form.marca}  onChange={upd('marca')} />
                  <Field label="Modelo" value={form.modelo} onChange={upd('modelo')} />
                </>}
                <div>
                  <label className="label">Código interno</label>
                  <p className="input-field font-semibold" style={{ opacity: .7 }} title="Criado pelo sistema. Não muda e não se repete.">{form.codigo_interno || 'Criado ao salvar'}</p>
                </div>
                <div>
                  <label className="label">Código de barras</label>
                  {/* O leitor de mão termina com Enter: aqui ele não pode salvar o formulário */}
                  <input className="input-field" placeholder="Da embalagem, se tiver" value={form.codigo || ''} onChange={upd('codigo')}
                    onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}/>
                </div>
                <div>
                  <label className="label">Categoria</label>
                  <input className="input-field uppercase" value={form.categoria || ''} onChange={upd('categoria')}/>
                </div>
                {isAdmin && <Field label="Preço de Custo (R$)" value={form.preco_custo}    onChange={upd('preco_custo')} type="number" />}
                <Field label="Preço de Venda (R$)" value={form.preco_venda}    onChange={upd('preco_venda')} type="number" />
                <Field label="Estoque atual"        value={form.estoque}        onChange={upd('estoque')} type="number" />
                <Field label="Estoque mínimo"       value={form.estoque_minimo} onChange={upd('estoque_minimo')} type="number" />
                <SelectField label="Unidade" value={form.unidade||'un'} onChange={upd('unidade')}
                  options={['un','pc','kg','m','L','cx']}/>
                {editando && (
                  <SelectField label="Status" value={form.ativo ?? 1} onChange={upd('ativo')}
                    options={[{value:1,label:'Ativo'},{value:0,label:'Inativo'}]}/>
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

      {/* Modal ajuste estoque */}
      {ajusteModal && (
        <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
            <h2 className="font-bold text-slate-800">Ajustar Estoque</h2>
            <SelectField label="Operação" value={ajusteOp} onChange={e => setAjusteOp(e.target.value)}
              options={[{value:'add',label:'Entrada (adicionar)'},{value:'sub',label:'Saída (subtrair)'},{value:'set',label:'Definir quantidade'}]}/>
            <div>
              <label className="label">Quantidade</label>
              <input type="number" min="0" className="input-field" value={ajusteQtd} onChange={e => setAjusteQtd(e.target.value)}/>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setAjusteModal(null)} className="btn-secondary">Cancelar</button>
              <button onClick={ajustarEstoque} className="btn-primary">Confirmar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
