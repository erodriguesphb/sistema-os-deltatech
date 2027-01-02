import { cpfValido, cnpjValido } from '../utils/mei';
import { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, ChevronRight, Trash2, Camera, Phone, MapPin, CreditCard } from 'lucide-react';
import api, { fmt, urlUpload } from '../utils/api';
import { Field, SelectField } from '../components/FormField';
import { usePermissoes } from '../context/PermissoesContext';
import ViewToggle, { useViewMode } from '../components/ViewToggle';
import SeloPagador, { SELOS, useSelosClientes } from '../components/SeloPagador';
import PagamentosCliente from '../components/PagamentosCliente';

const EMPTY = { nome:'', telefone:'', email:'', cpf_cnpj:'', cep:'', logradouro:'', numero:'', complemento:'', bairro:'', cidade:'', estado:'', observacoes:'', data_nascimento:'' };

// Filtro pelos selos de pagador. "nenhum" = cliente que ainda não tem selo
const FILTROS_SELO = [
  { chave: 'todos', texto: 'Todos', ligado: 'bg-blue-600 border-blue-600 text-white' },
  { chave: 'excelente', texto: SELOS.excelente.texto, Icone: SELOS.excelente.Icone, cor: 'text-green-600', ligado: 'bg-green-600 border-green-600 text-white' },
  { chave: 'bom', texto: SELOS.bom.texto, Icone: SELOS.bom.Icone, cor: 'text-emerald-600', ligado: 'bg-emerald-700 border-emerald-700 text-white' },
  { chave: 'mau', texto: SELOS.mau.texto, Icone: SELOS.mau.Icone, cor: 'text-red-600', ligado: 'bg-red-600 border-red-600 text-white' },
  { chave: 'nenhum', texto: 'Sem selo', ligado: 'bg-slate-600 border-slate-600 text-white' },
];

const PREVIEW_SIZE = 220;
const EXPORT_SIZE  = 400;

// ─── Componente de avatar ─────────────────────────────────────
function Avatar({ foto, nome, grande = false }) {
  const bg = 'bg-emerald-600'; // cor diferente de usuários (azul) para distinguir
  if (grande) {
    return foto
      ? <img src={urlUpload('fotos-clientes', foto)} alt={nome} className="w-16 h-16 rounded-full object-cover" />
      : <div className={`w-16 h-16 ${bg} rounded-full flex items-center justify-center text-white font-bold text-2xl`}>
          {nome?.[0]?.toUpperCase() || '?'}
        </div>;
  }
  return foto
    ? <img src={urlUpload('fotos-clientes', foto)} alt={nome} className="w-9 h-9 rounded-full object-cover" />
    : <div className={`w-9 h-9 ${bg} rounded-full flex items-center justify-center text-white font-bold text-sm`}>
        {nome?.[0]?.toUpperCase() || '?'}
      </div>;
}

// ─── Modal de recorte / ajuste de foto ───────────────────────
function CropModal({ imageSrc, onConfirm, onCancel }) {
  const [userScale, setUserScale] = useState(1);
  const [baseScale, setBaseScale] = useState(1);
  const [pos, setPos]             = useState({ x: 0, y: 0 });
  const [dragging, setDragging]   = useState(false);
  const dragRef = useRef({ startX: 0, startY: 0, posX: 0, posY: 0 });
  const imgRef  = useRef();
  const canvasRef = useRef();

  function onImgLoad(e) {
    const img = e.target;
    const ratio = PREVIEW_SIZE / Math.min(img.naturalWidth, img.naturalHeight);
    setBaseScale(ratio);
  }

  const scale = baseScale * userScale;

  function onMouseDown(e) {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, posX: pos.x, posY: pos.y };
    setDragging(true);
  }
  function onMouseMove(e) {
    if (!dragging) return;
    const { startX, startY, posX, posY } = dragRef.current;
    setPos({ x: posX + e.clientX - startX, y: posY + e.clientY - startY });
  }
  function onMouseUp() { setDragging(false); }

  function onTouchStart(e) {
    const t = e.touches[0];
    dragRef.current = { startX: t.clientX, startY: t.clientY, posX: pos.x, posY: pos.y };
    setDragging(true);
  }
  function onTouchMove(e) {
    if (!dragging) return;
    const t = e.touches[0];
    const { startX, startY, posX, posY } = dragRef.current;
    setPos({ x: posX + t.clientX - startX, y: posY + t.clientY - startY });
  }

  function confirmar() {
    const canvas = canvasRef.current;
    const img    = imgRef.current;
    canvas.width  = EXPORT_SIZE;
    canvas.height = EXPORT_SIZE;

    const ratio = EXPORT_SIZE / PREVIEW_SIZE;
    const ctx   = canvas.getContext('2d');
    ctx.clearRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
    ctx.save();
    ctx.translate(EXPORT_SIZE / 2 + pos.x * ratio, EXPORT_SIZE / 2 + pos.y * ratio);
    ctx.scale(scale * ratio, scale * ratio);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();

    canvas.toBlob(blob => onConfirm(blob), 'image/jpeg', 0.92);
  }

  return (
    <div className="fixed inset-0 bg-black/80 z-[60] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm space-y-5">
        <div className="text-center">
          <h3 className="font-bold text-slate-800 text-lg">Ajustar Foto</h3>
          <p className="text-xs text-slate-400 mt-1">Arraste para reposicionar · Use o slider para zoom</p>
        </div>

        <div className="flex justify-center">
          <div
            className="relative overflow-hidden rounded-full border-4 border-emerald-500 select-none"
            style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE, cursor: dragging ? 'grabbing' : 'grab' }}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={onMouseUp}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onMouseUp}
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="ajuste"
              onLoad={onImgLoad}
              draggable={false}
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
                transformOrigin: 'center',
                maxWidth: 'none',
                userSelect: 'none',
                pointerEvents: 'none',
              }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs text-slate-500">
            <span>🔍 Zoom</span>
            <span className="font-semibold">{Math.round(userScale * 100)}%</span>
          </div>
          <input
            type="range" min="0.5" max="3" step="0.02"
            value={userScale}
            onChange={e => setUserScale(parseFloat(e.target.value))}
            className="w-full accent-emerald-600"
          />
          <div className="flex justify-between text-xs text-slate-300">
            <span>50%</span><span>300%</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setPos({ x: 0, y: 0 }); setUserScale(1); }}
          className="w-full text-xs text-slate-400 hover:text-slate-600 transition-colors"
        >
          ↺ Resetar posição e zoom
        </button>

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancelar</button>
          <button type="button" onClick={confirmar} className="btn-primary flex-1">Confirmar</button>
        </div>
      </div>
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────
export default function Clientes() {
  const { pode } = usePermissoes();
  const selos = useSelosClientes();
  const [modo, setModo] = useViewMode('clientes');
  const [clientes, setClientes] = useState([]);
  const [busca, setBusca] = useState('');
  const [total, setTotal] = useState(null);      // todos os cadastrados, sem busca nem filtro
  const [filtroSelo, setFiltroSelo] = useState('todos');
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [salvando, setSalvando] = useState(false);
  const [cropSrc, setCropSrc]       = useState(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  // Novo cliente: a foto fica guardada aqui e é enviada logo após criar (antes não há id)
  const [fotoPendente, setFotoPendente] = useState(null); // { blob, url }
  const inputFotoRef = useRef();

  function limparFotoPendente() {
    setFotoPendente(p => { if (p) URL.revokeObjectURL(p.url); return null; });
  }

  function load() {
    api.get(`/clientes${busca ? `?busca=${encodeURIComponent(busca)}` : ''}`)
      .then(r => { setClientes(r.data); if (!busca) setTotal(r.data.length); });
  }
  // Criou ou excluiu com uma busca aberta: a lista traz só o resultado da busca, então conta à parte
  function recarregar() {
    load();
    if (busca) api.get('/clientes').then(r => setTotal(r.data.length));
  }

  const seloDe = c => selos[c.id]?.selo || 'nenhum';
  const visiveis = filtroSelo === 'todos' ? clientes : clientes.filter(c => seloDe(c) === filtroSelo);
  const quantos = chave => (chave === 'todos' ? clientes.length : clientes.filter(c => seloDe(c) === chave).length);
  const filtrando = !!busca || filtroSelo !== 'todos';

  useEffect(() => { load(); }, [busca]);

  const [aberto, setAberto] = useState(null);   // cadastro como estava ao abrir (para não gravar por cima de outro aparelho)
  function abrirNovo() { limparFotoPendente(); setForm(EMPTY); setEditando(null); setModal(true); }
  function abrirEditar(c) { limparFotoPendente(); setForm(c); setAberto(c); setEditando(c.id); setModal(true); }
  // Link ?novo=1 (assistente de voz): abre o cadastro e limpa o endereço, para não reabrir ao recarregar
  const [params, setParams] = useSearchParams();
  useEffect(() => { if (params.get('novo')) { if (pode('clientes', 'criar') && !modal) abrirNovo(); setParams({}, { replace: true }); } }, [params]);
  function fecharModal() { limparFotoPendente(); setModal(false); }

  async function enviarFoto(clienteId, blob) {
    const formData = new FormData();
    formData.append('foto', blob, 'foto-cliente.jpg');
    const { data } = await api.post(`/clientes/${clienteId}/foto`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return data.foto;
  }

  async function salvar(e) {
    e.preventDefault();
    const doc = form.cpf_cnpj?.trim();
    if (doc && doc !== aberto?.cpf_cnpj?.trim() && !cpfValido(doc) && !cnpjValido(doc) && !confirm('Este CPF ou CNPJ parece errado. Salvar mesmo assim?')) return;
    setSalvando(true);
    try {
      if (editando) await api.put(`/clientes/${editando}`, { ...form, _base: aberto });
      else {
        const { data } = await api.post('/clientes', form).catch(err => {
          const r = err.response?.data;
          if (!r?.repetido || !confirm(`${r.erro}\n\nCriar outro cadastro mesmo assim?`)) throw r?.repetido ? { cancelado: true } : err;
          return api.post('/clientes', { ...form, mesmo_assim: true });
        });
        if (fotoPendente) {
          try { await enviarFoto(data.id, fotoPendente.blob); }
          catch { alert('Cliente salvo, mas houve erro ao enviar a foto. Abra o cliente e tente novamente.'); }
        }
      }
      fecharModal(); recarregar();
    } catch (err) {
      if (!err.cancelado) alert(err.response?.data?.erro || 'Erro ao salvar.');
    } finally { setSalvando(false); }
  }

  async function excluir(id) {
    if (!confirm('Excluir este cliente?')) return;
    try { await api.delete(`/clientes/${id}`); recarregar(); }
    catch (err) { alert(err.response?.data?.erro || 'Erro ao excluir.'); }
  }

  function upd(name) { return e => setForm(f => ({ ...f, [name]: e.target.value })); }

  // Ao selecionar arquivo → abre o editor de recorte
  function handleFileSelect(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    const reader = new FileReader();
    reader.onload = ev => setCropSrc(ev.target.result);
    reader.readAsDataURL(arquivo);
    e.target.value = '';
  }

  // Ao confirmar recorte → faz upload do blob (ou guarda, se o cliente ainda não foi criado)
  async function confirmarCrop(blob) {
    setCropSrc(null);
    if (!editando) {
      limparFotoPendente();
      setFotoPendente({ blob, url: URL.createObjectURL(blob) });
      return;
    }
    setEnviandoFoto(true);
    try {
      const foto = await enviarFoto(editando, blob);
      setForm(f => ({ ...f, foto }));
      load();
    } catch {
      alert('Erro ao enviar foto.');
    } finally {
      setEnviandoFoto(false);
    }
  }

  async function removerFoto() {
    if (!editando) { limparFotoPendente(); return; }
    if (!confirm('Remover foto do cliente?')) return;
    await api.delete(`/clientes/${editando}/foto`);
    setForm(f => ({ ...f, foto: null }));
    load();
  }

  return (
    <div className="space-y-5">
      {/* Editor de recorte */}
      {cropSrc && (
        <CropModal
          imageSrc={cropSrc}
          onConfirm={confirmarCrop}
          onCancel={() => setCropSrc(null)}
        />
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="titulo-metal">Clientes</h1>
          {total !== null && (
            <span className="text-sm font-semibold bg-blue-100 text-blue-700 rounded-full px-2.5 py-0.5">
              {total} {total === 1 ? 'cadastrado' : 'cadastrados'}
            </span>
          )}
          {filtrando && <span className="text-sm text-slate-500" role="status">Mostrando {visiveis.length}</span>}
        </div>
        {pode('clientes','criar') && <button onClick={abrirNovo} className="btn-primary"><Plus size={16}/> Novo Cliente</button>}
      </div>

      <div className="flex gap-3 items-stretch flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input-field pl-9" placeholder="Buscar por nome, telefone, CPF/CNPJ..." value={busca} onChange={e => setBusca(e.target.value)}/>
        </div>
        <ViewToggle modo={modo} onChange={setModo}/>
      </div>

      {/* Filtro pelos selos: o número acompanha a busca */}
      <div className="flex gap-2 flex-wrap" role="group" aria-label="Filtrar por selo">
        {FILTROS_SELO.map(({ chave, texto, Icone, cor, ligado }) => {
          const ativo = filtroSelo === chave;
          return (
            <button key={chave} type="button" aria-pressed={ativo} onClick={() => setFiltroSelo(chave)}
              className={`inline-flex items-center gap-1.5 border rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${ativo ? ligado : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
              {Icone && <Icone size={14} className={ativo ? '' : cor}/>}
              {texto} <span className={`text-xs ${ativo ? '' : 'text-slate-500'}`}>({quantos(chave)})</span>
            </button>
          );
        })}
      </div>

      {visiveis.length === 0
        ? <div className="card"><p className="text-center text-slate-400 py-12 text-sm">Nenhum cliente encontrado.</p></div>
        : modo === 'blocos' ? (
          /* ── MODO BLOCOS ─────────────────────────────────────────── */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visiveis.map(c => {
              const podeEditar = pode('clientes','editar');
              return (
                <div
                  key={c.id}
                  onClick={() => podeEditar && abrirEditar(c)}
                  className={`card flex flex-col gap-3 overflow-hidden min-w-0 transition-all ${podeEditar ? 'cursor-pointer hover:shadow-md hover:border-blue-300' : ''}`}
                  title={podeEditar ? 'Clique para editar' : ''}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar foto={c.foto} nome={c.nome} grande/>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold truncate ${podeEditar ? 'text-blue-700' : 'text-slate-700'}`}>{c.nome}</p>
                      {selos[c.id] && <div className="mt-0.5"><SeloPagador {...selos[c.id]} pequeno /></div>}
                      {c.cidade && <p className="text-xs text-slate-400 truncate flex items-center gap-1"><MapPin size={10}/> {c.cidade}{c.estado ? `/${c.estado}` : ''}</p>}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500 space-y-1.5 min-w-0">
                    {c.telefone && <p className="flex items-center gap-1.5 truncate"><Phone size={11} className="flex-shrink-0 text-slate-400"/><span className="truncate">{c.telefone}</span></p>}
                    {c.cpf_cnpj && <p className="flex items-center gap-1.5 truncate"><CreditCard size={11} className="flex-shrink-0 text-slate-400"/><span className="truncate">{c.cpf_cnpj}</span></p>}
                  </div>
                  <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 mt-auto">
                    <Link to={`/clientes/${c.id}`} onClick={e => e.stopPropagation()} className="p-1.5 hover:bg-slate-100 rounded text-slate-500 text-xs flex items-center gap-1" title="Ver histórico de OS">
                      Histórico <ChevronRight size={13}/>
                    </Link>
                    {pode('clientes','excluir') && <button onClick={e => { e.stopPropagation(); excluir(c.id); }} className="p-1.5 hover:bg-red-50 rounded text-red-500" title="Excluir"><Trash2 size={14}/></button>}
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
                    <th className="text-left px-4 py-3 font-semibold text-slate-600">Nome</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden sm:table-cell">Telefone</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden md:table-cell">CPF/CNPJ</th>
                    <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden lg:table-cell">Cidade</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiveis.map(c => {
                    const podeEditar = pode('clientes','editar');
                    return (
                      <tr
                        key={c.id}
                        onClick={() => podeEditar && abrirEditar(c)}
                        className={`transition-colors ${podeEditar ? 'cursor-pointer hover:bg-blue-50' : 'hover:bg-slate-50'}`}
                        title={podeEditar ? 'Clique para editar' : ''}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar foto={c.foto} nome={c.nome} />
                            <span className={`font-medium ${podeEditar ? 'text-blue-700' : 'text-slate-700'}`}>{c.nome}</span>
                            {selos[c.id] && <SeloPagador {...selos[c.id]} pequeno />}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-500 hidden sm:table-cell">{c.telefone || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 hidden md:table-cell">{c.cpf_cnpj || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 hidden lg:table-cell">{c.cidade || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            {pode('clientes','excluir') && <button onClick={e => { e.stopPropagation(); excluir(c.id); }} className="p-1.5 hover:bg-red-50 rounded text-red-500" title="Excluir"><Trash2 size={15}/></button>}
                            <Link to={`/clientes/${c.id}`} onClick={e => e.stopPropagation()} className="p-1.5 hover:bg-slate-100 rounded text-slate-500" title="Ver histórico de OS"><ChevronRight size={15}/></Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      }

      {modal && (
        <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl md:max-w-5xl my-8 md:my-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-slate-800">{editando ? 'Editar Cliente' : 'Novo Cliente'}</h2>
              <button onClick={fecharModal} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
            </div>
            <form onSubmit={salvar} className="p-6">
              {/* No computador fica na horizontal: cliente à esquerda, endereço à direita (15.8) */}
              <div className="grid gap-4 md:gap-8 md:grid-cols-2">
              <div className="min-w-0">
              {/* Foto — ao editar envia na hora; no novo cliente é enviada ao salvar */}
              <div className="flex items-center gap-5 pb-5 mb-4 border-b border-slate-100">
                  <div className="relative flex-shrink-0">
                    {fotoPendente
                      ? <img src={fotoPendente.url} alt={form.nome} className="w-16 h-16 rounded-full object-cover" />
                      : <Avatar foto={form.foto} nome={form.nome} grande />}
                    <button
                      type="button"
                      onClick={() => inputFotoRef.current?.click()}
                      disabled={enviandoFoto}
                      className="absolute bottom-0 right-0 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full p-1.5 shadow-lg transition-colors"
                      title="Alterar foto"
                    >
                      <Camera size={13} />
                    </button>
                    <input ref={inputFotoRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">{form.nome || (editando ? 'Cliente' : 'Novo cliente')}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {enviandoFoto ? '⏳ Salvando...'
                        : !editando && fotoPendente ? 'A foto será salva junto com o cliente'
                        : 'Clique no ícone para ' + (editando ? 'alterar' : 'adicionar') + ' a foto'}
                    </p>
                    {(form.foto || fotoPendente) && (
                      <button type="button" onClick={removerFoto} className="mt-1 flex items-center gap-1 text-xs text-red-500 hover:text-red-700">
                        <Trash2 size={11} /> Remover foto
                      </button>
                    )}
                  </div>
                </div>

              <div className="grid sm:grid-cols-2 gap-4 md:gap-3">
                <div className="sm:col-span-2">
                  <label className="label">Nome *</label>
                  <input required className="input-field" value={form.nome||''} onChange={upd('nome')}/>
                </div>
                <Field label="Telefone"    value={form.telefone}    onChange={upd('telefone')} />
                <Field label="E-mail"      value={form.email}       onChange={upd('email')} type="email" />
                <SelectField label="Aceita receber promoções?" value={form.aceita_promocoes ?? ''} onChange={upd('aceita_promocoes')}
                  options={[{ value: '', label: 'Não informado' }, { value: 1, label: 'Sim' }, { value: 0, label: 'Não' }]} />
                <Field label="CPF / CNPJ"  value={form.cpf_cnpj}    onChange={upd('cpf_cnpj')} />
                <Field label="Data de nascimento 🎂" value={form.data_nascimento} onChange={upd('data_nascimento')} type="date" />
              </div>
              </div>

              <div className="min-w-0 grid sm:grid-cols-2 gap-4 md:gap-3 content-start">
                <Field label="CEP"         value={form.cep}         onChange={upd('cep')} />
                <Field label="Estado (UF)" value={form.estado}      onChange={upd('estado')} />
                <Field label="Logradouro"  value={form.logradouro}  onChange={upd('logradouro')} span={2} />
                <Field label="Número"      value={form.numero}      onChange={upd('numero')} />
                <Field label="Complemento" value={form.complemento} onChange={upd('complemento')} />
                <Field label="Bairro"      value={form.bairro}      onChange={upd('bairro')} />
                <Field label="Cidade"      value={form.cidade}      onChange={upd('cidade')} />
                <Field label="Observações" value={form.observacoes} onChange={upd('observacoes')} rows={3} span={2} />
              </div>
              </div>
              {editando && <div className="mt-5"><PagamentosCliente clienteId={editando} /></div>}
              <div className="flex items-center justify-between gap-3 mt-6">
                {editando
                  ? <Link to={`/ordens?cliente_id=${editando}&cliente_nome=${encodeURIComponent(form.nome||'')}`} className="text-sm text-blue-600 hover:underline flex items-center gap-1">🗂️ Ver OS deste cliente</Link>
                  : <span/>
                }
                <div className="flex gap-3">
                  <button type="button" onClick={fecharModal} className="btn-secondary">Cancelar</button>
                  <button type="submit" disabled={salvando} className="btn-primary">{salvando ? 'Salvando...' : 'Salvar'}</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
