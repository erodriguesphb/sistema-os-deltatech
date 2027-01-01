// Foto da peça: buscar no Google Imagens e colar, tirar com o celular, escolher um arquivo ou arrastar para cá.
// Não busca nada sozinho: a pessoa escolhe a foto. Quem usa decide quando gravar (onFoto).
import { useEffect, useRef, useState } from 'react';
import { Search, ClipboardPaste, Camera, ImagePlus, Trash2, Loader2 } from 'lucide-react';
import { reduzirImagem } from '../servidor/roteador';
import { FotoPeca } from '../utils/iconePeca';

const AJUDA_COLAR = 'Não há imagem copiada. No Google, abra a foto e use "Copiar imagem" (e não "Copiar endereço da imagem").';

export default function EditarFotoPeca({ produto, foto, onFoto, semMiniatura = false, miniaturaSoCelular = false }) {
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState('');
  const [sobre, setSobre] = useState(false);
  const refArquivo = useRef(null), refCamera = useRef(null);
  const nome = String(produto.nome || '').trim();
  const toque = window.matchMedia?.('(pointer: coarse)').matches;

  async function usar(blob) {
    if (!blob) return;
    setMsg(''); setOcupado(true);
    try {
      const url = await reduzirImagem(blob, 480, 0.75);          // uns 30 a 50 KB
      if (!url.startsWith('data:image/jpeg')) throw new Error('Não consegui abrir esta imagem. Tente outra, em JPG ou PNG.');
      await onFoto(url);
    } catch (e) { setMsg(e.response?.data?.erro || e.message || 'Não consegui usar esta imagem.'); }
    finally { setOcupado(false); }
  }
  const usarRef = useRef(usar);
  usarRef.current = usar;

  // Ctrl+V em qualquer lugar da janela. Texto colado num campo continua normal.
  useEffect(() => {
    const colou = e => {
      const img = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
      if (img) { e.preventDefault(); usarRef.current(img); }
      else if (!/^(INPUT|TEXTAREA)$/.test(e.target?.tagName || '')) setMsg(AJUDA_COLAR);
    };
    document.addEventListener('paste', colou);
    return () => document.removeEventListener('paste', colou);
  }, []);

  async function colar() {
    setMsg('');
    if (!navigator.clipboard?.read) { setMsg('Neste navegador, use Ctrl+V para colar a imagem.'); return; }
    try {
      for (const item of await navigator.clipboard.read()) {
        const tipo = item.types.find(t => t.startsWith('image/'));
        if (tipo) return await usar(await item.getType(tipo));
      }
      setMsg(AJUDA_COLAR);
    } catch { setMsg('O navegador não deixou ler a imagem copiada. Permita o acesso ou use Ctrl+V.'); }
  }
  async function remover() {
    if (!confirm('Tirar esta foto?')) return;
    setMsg('');
    try { await onFoto(null); } catch (e) { setMsg(e.response?.data?.erro || 'Não consegui tirar a foto.'); }
  }
  const escolheu = e => { const f = e.target.files?.[0]; e.target.value = ''; usar(f); };
  const soltou = e => {
    e.preventDefault(); setSobre(false);
    const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
    if (f) usar(f); else setMsg('Solte aqui um arquivo de imagem. Do Google, copie a imagem e cole.');
  };
  const botao = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-1.5 sm:px-2.5 py-2 text-xs whitespace-nowrap font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

  return (
    <div onDragOver={e => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={soltou}
      className={`rounded-xl border p-3 flex gap-3 ${sobre ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
      <div className={`relative flex-shrink-0 ${semMiniatura ? 'hidden' : miniaturaSoCelular ? 'md:hidden' : ''}`}>
        <FotoPeca produto={produto} foto={foto} icone={44} className="w-20 h-20 sm:w-28 sm:h-28 rounded-lg border border-slate-200" />
        {ocupado && <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/70"><Loader2 size={22} className="animate-spin text-blue-600" /></div>}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          {nome
            ? <a className={botao} target="_blank" rel="noreferrer" href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(nome)}`}><Search size={14} /> Buscar foto</a>
            : <button type="button" className={botao} disabled title="Escreva o nome primeiro"><Search size={14} /> Buscar foto</button>}
          <button type="button" className={botao} onClick={colar} disabled={ocupado}><ClipboardPaste size={14} /> Colar</button>
          {toque && <button type="button" className={botao} onClick={() => refCamera.current.click()} disabled={ocupado}><Camera size={14} /> Tirar foto</button>}
          <button type="button" className={botao} onClick={() => refArquivo.current.click()} disabled={ocupado}><ImagePlus size={14} /> {toque ? 'Galeria' : 'Arquivo'}</button>
          {foto && <button type="button" className={`${botao} text-red-600`} onClick={remover} disabled={ocupado}><Trash2 size={14} /> Tirar</button>}
        </div>
        <p className={`text-xs ${msg ? 'text-red-600' : 'text-slate-500'}`} role={msg ? 'alert' : undefined}>
          {msg || 'Busque a foto no Google, copie a imagem e cole aqui.'}
        </p>
        <input ref={refArquivo} type="file" accept="image/*" className="hidden" onChange={escolheu} />
        <input ref={refCamera} type="file" accept="image/*" capture="environment" className="hidden" onChange={escolheu} />
      </div>
    </div>
  );
}
