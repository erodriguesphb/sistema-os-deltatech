import { useEffect, useState, useRef } from 'react';
import { Plus, Edit, UserCog, Camera, Trash2, Mail } from 'lucide-react';
import api, { urlUpload } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useAbrirNovo } from '../utils/abrirNovo';
import ViewToggle, { useViewMode } from '../components/ViewToggle';

const EMPTY = { nome: '', email: '', senha: '', perfil: 'tecnico', ativo: 1 };
const PREVIEW_SIZE = 220; // tamanho do círculo de preview (px)
const EXPORT_SIZE  = 400; // tamanho da imagem exportada (px)

// ─── Componente de avatar ─────────────────────────────────────
function Avatar({ foto, nome, grande = false }) {
  if (grande) {
    return foto
      ? <img src={urlUpload('avatares', foto)} alt={nome} className="w-16 h-16 rounded-full object-cover" />
      : <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-2xl">
          {nome?.[0]?.toUpperCase() || '?'}
        </div>;
  }
  return foto
    ? <img src={urlUpload('avatares', foto)} alt={nome} className="w-9 h-9 rounded-full object-cover" />
    : <div className="w-9 h-9 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-sm">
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

  // Calcula escala base para a imagem cobrir o círculo
  function onImgLoad(e) {
    const img = e.target;
    const ratio = PREVIEW_SIZE / Math.min(img.naturalWidth, img.naturalHeight);
    setBaseScale(ratio);
  }

  const scale = baseScale * userScale;

  // ── Drag (mouse) ──────────────────────────────────────────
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

  // ── Drag (touch) ──────────────────────────────────────────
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

  // ── Exporta para canvas e envia ───────────────────────────
  function confirmar() {
    const canvas = canvasRef.current;
    const img    = imgRef.current;
    canvas.width  = EXPORT_SIZE;
    canvas.height = EXPORT_SIZE;

    const ratio   = EXPORT_SIZE / PREVIEW_SIZE; // fator de escala do preview → export
    const ctx     = canvas.getContext('2d');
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

        {/* Círculo de preview com drag */}
        <div className="flex justify-center">
          <div
            className="relative overflow-hidden rounded-full border-4 border-blue-500 select-none"
            style={{
              width: PREVIEW_SIZE,
              height: PREVIEW_SIZE,
              cursor: dragging ? 'grabbing' : 'grab',
            }}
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

        {/* Slider de zoom */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs text-slate-500">
            <span>🔍 Zoom</span>
            <span className="font-semibold">{Math.round(userScale * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="3"
            step="0.02"
            value={userScale}
            onChange={e => setUserScale(parseFloat(e.target.value))}
            className="w-full accent-blue-600"
          />
          <div className="flex justify-between text-xs text-slate-300">
            <span>50%</span>
            <span>300%</span>
          </div>
        </div>

        {/* Botão de reset */}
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
export default function Usuarios() {
  const { usuario: usuarioLogado, atualizarUsuario } = useAuth();
  const [modo, setModo] = useViewMode('usuarios');
  const [lista, setLista]           = useState([]);
  const [modal, setModal]           = useState(false);
  const [editando, setEditando]     = useState(null);
  const [form, setForm]             = useState(EMPTY);
  const [cropSrc, setCropSrc]       = useState(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const inputFotoRef = useRef();

  function load() { api.get('/auth/usuarios').then(r => setLista(r.data)); }
  useEffect(() => { load(); }, []);

  function abrirNovo()    { setForm(EMPTY); setEditando(null); setModal(true); }
  useAbrirNovo(() => { if (!modal) abrirNovo(); });
  function abrirEditar(u) { setForm({ ...u, senha: '' }); setEditando(u.id); setModal(true); }

  async function salvar(e) {
    e.preventDefault();
    try {
      if (editando) await api.put(`/auth/usuarios/${editando}`, form);
      else          await api.post('/auth/usuarios', form);
      setModal(false);
      load();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar o usuário.'); }
  }

  // Ao selecionar arquivo → abre o editor de recorte
  function handleFileSelect(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo || !editando) return;
    const reader = new FileReader();
    reader.onload = ev => setCropSrc(ev.target.result);
    reader.readAsDataURL(arquivo);
    e.target.value = '';
  }

  // Ao confirmar recorte → faz upload do blob
  async function confirmarCrop(blob) {
    setCropSrc(null);
    setEnviandoFoto(true);
    try {
      const formData = new FormData();
      formData.append('foto', blob, 'avatar.jpg');
      const { data } = await api.post(`/auth/usuarios/${editando}/foto`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setForm(f => ({ ...f, foto: data.foto }));
      if (editando === usuarioLogado?.id) atualizarUsuario({ foto: data.foto });
      load();
    } catch {
      alert('Erro ao enviar foto.');
    } finally {
      setEnviandoFoto(false);
    }
  }

  async function removerFoto() {
    if (!editando || !confirm('Remover foto do usuário?')) return;
    await api.delete(`/auth/usuarios/${editando}/foto`);
    setForm(f => ({ ...f, foto: null }));
    if (editando === usuarioLogado?.id) atualizarUsuario({ foto: null });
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

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="titulo-metal">
          <UserCog size={22} /> Usuários
        </h1>
        <div className="flex items-center gap-3">
          <ViewToggle modo={modo} onChange={setModo}/>
          <button onClick={abrirNovo} className="btn-primary"><Plus size={16} /> Novo Usuário</button>
        </div>
      </div>

      {modo === 'blocos' ? (
        /* ── MODO BLOCOS ─────────────────────────────────────────── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {lista.map(u => (
            <div
              key={u.id}
              onClick={() => abrirEditar(u)}
              className="card flex flex-col gap-3 overflow-hidden min-w-0 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all"
              title="Clique para editar"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar foto={u.foto} nome={u.nome} grande/>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-700 truncate">{u.nome}</p>
                  {u.email && <p className="text-xs text-slate-400 truncate flex items-center gap-1"><Mail size={10} className="flex-shrink-0"/> {u.email}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100 mt-auto">
                <span className={u.perfil === 'admin' ? 'badge-admin' : 'badge-aberto'}>
                  {u.perfil === 'admin' ? 'Admin' : 'Técnico'}
                </span>
                <span className={u.ativo ? 'badge-ativo' : 'badge-cancelado'}>
                  {u.ativo ? 'Ativo' : 'Inativo'}
                </span>
                <button onClick={e => { e.stopPropagation(); abrirEditar(u); }} className="ml-auto p-1.5 hover:bg-blue-50 rounded text-blue-600" title="Editar">
                  <Edit size={14} />
                </button>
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
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Usuário</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600 hidden sm:table-cell">E-mail</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Perfil</th>
                  <th className="text-left px-4 py-3 font-semibold text-slate-600">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map(u => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar foto={u.foto} nome={u.nome} />
                        <span className="font-medium text-slate-700">{u.nome}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 hidden sm:table-cell">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className={u.perfil === 'admin' ? 'badge-admin' : 'badge-aberto'}>
                        {u.perfil === 'admin' ? 'Admin' : 'Técnico'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={u.ativo ? 'badge-ativo' : 'badge-cancelado'}>
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => abrirEditar(u)} className="p-1.5 hover:bg-blue-50 rounded text-blue-600">
                        <Edit size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal de edição */}
      {modal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-slate-800">{editando ? 'Editar Usuário' : 'Novo Usuário'}</h2>
              <button onClick={() => setModal(false)} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
            </div>

            <form onSubmit={salvar} className="p-6 space-y-4">

              {/* Foto — só ao editar */}
              {editando && (
                <div className="flex items-center gap-5 pb-4 border-b border-slate-100">
                  <div className="relative flex-shrink-0">
                    <Avatar foto={form.foto} nome={form.nome} grande />
                    <button
                      type="button"
                      onClick={() => inputFotoRef.current?.click()}
                      disabled={enviandoFoto}
                      className="absolute bottom-0 right-0 bg-blue-600 hover:bg-blue-700 text-white rounded-full p-1.5 shadow-lg transition-colors"
                      title="Alterar foto"
                    >
                      <Camera size={13} />
                    </button>
                    <input ref={inputFotoRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">{form.nome || 'Usuário'}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {enviandoFoto ? '⏳ Salvando...' : 'Clique no ícone para alterar a foto'}
                    </p>
                    {form.foto && (
                      <button type="button" onClick={removerFoto} className="mt-1 flex items-center gap-1 text-xs text-red-500 hover:text-red-700">
                        <Trash2 size={11} /> Remover foto
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="label">Nome *</label>
                <input required className="input-field" value={form.nome || ''} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} />
              </div>
              <div>
                <label className="label">E-mail *</label>
                <input required type="email" className="input-field" value={form.email || ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div>
                <label className="label">Senha {editando ? '(deixe em branco para manter)' : '*'}</label>
                <input type="password" required={!editando} className="input-field" value={form.senha || ''} onChange={e => setForm(f => ({ ...f, senha: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">Perfil</label>
                  <select className="input-field" value={form.perfil || 'tecnico'} onChange={e => setForm(f => ({ ...f, perfil: e.target.value }))}>
                    <option value="tecnico">Técnico</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                {editando && (
                  <div>
                    <label className="label">Status</label>
                    <select className="input-field" value={form.ativo ?? 1} onChange={e => setForm(f => ({ ...f, ativo: parseInt(e.target.value) }))}>
                      <option value={1}>Ativo</option>
                      <option value={0}>Inativo</option>
                    </select>
                  </div>
                )}
              </div>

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
