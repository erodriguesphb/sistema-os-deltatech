// Tela de Sincronização: ligar este aparelho ao repositório privado de dados no GitHub
import { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw, KeyRound, LogOut, ExternalLink, Download } from 'lucide-react';
import { copiaDoBanco } from '../servidor/banco';
import { aoMudarEstado, estado, conectar, desconectar, sincronizar, receberTudo, conectado, REPO } from '../servidor/sincronizar';

const TEXTO = {
  desligado: 'Este aparelho ainda não está ligado ao GitHub. Os dados ficam só aqui.',
  sincronizando: 'Sincronizando com o GitHub…',
  ok: 'Tudo certo: este aparelho e o GitHub têm os mesmos dados.',
  sem_internet: 'Sem internet agora. O que você fizer fica guardado aqui e vai para o GitHub quando a internet voltar.',
  erro: 'Não foi possível sincronizar.',
};

export default function Sincronizacao() {
  const [st, setSt] = useState(() => ({ ...estado }));
  const [chave, setChave] = useState('');
  const [msg, setMsg] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [ligado, setLigado] = useState(conectado());
  useEffect(() => aoMudarEstado(s => { setSt(s); setLigado(conectado()); }), []);

  async function ligar() {
    setOcupado(true); setMsg(null);
    try {
      await conectar(chave);
      setChave('');
      setMsg({ ok: true, texto: 'Aparelho conectado! A partir de agora os dados sincronizam sozinhos.' });
    } catch (e) {
      setMsg({ ok: false, texto: e.message });
    } finally { setOcupado(false); }
  }
  async function baixarTudo() {
    if (!confirm('Trocar os dados deste aparelho pelos que estão no GitHub?\n\nUse só se este aparelho estiver com dados errados. O que ainda não foi enviado daqui é perdido.')) return;
    setOcupado(true); setMsg(null);
    try {
      await receberTudo();
      setMsg({ ok: true, texto: 'Pronto! Este aparelho agora tem exatamente os dados do GitHub.' });
    } catch (e) {
      setMsg({ ok: false, texto: e.message });
    } finally { setOcupado(false); }
  }
  async function baixarCopia() {
    try {
      const url = URL.createObjectURL(new Blob([await copiaDoBanco()], { type: 'application/vnd.sqlite3' }));
      const a = document.createElement('a'), h = new Date();
      a.href = url; a.download = `copia-sistema-os-${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}.sqlite`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMsg({ ok: true, texto: 'Cópia baixada, sem as fotos. Ela tem os dados dos clientes: guarde em lugar seguro.' });
    } catch (e) { setMsg({ ok: false, texto: e.message }); }
  }
  async function desligar() {
    if (!confirm('Desconectar este aparelho do GitHub? Os dados continuam aqui, mas param de sincronizar. Ao conectar de novo, o que ficou pendente é enviado.')) return;
    await desconectar(); setMsg(null);
  }

  const ultima = st.ultima ? new Date(st.ultima).toLocaleString('pt-BR') : '—';
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Cloud className="text-blue-600" />
        <h1 className="titulo-metal">Sincronização com o GitHub</h1>
      </div>

      <div className="card p-5 space-y-2">
        <p className={`font-semibold ${st.situacao === 'erro' ? 'text-red-700' : st.situacao === 'ok' ? 'text-emerald-700' : 'text-slate-700'}`}>
          {TEXTO[st.situacao]}
        </p>
        {st.erro && <p className="text-sm text-red-700">{st.erro}</p>}
        {ligado && <p className="text-sm text-slate-500">Última sincronização: {ultima}</p>}
        <button className="btn-secondary" onClick={baixarCopia}><Download size={16} /> Baixar cópia dos dados</button>
        {ligado && (
          <div className="flex flex-wrap gap-2 pt-2">
            <button className="btn-primary" onClick={() => sincronizar('botao')} disabled={st.situacao === 'sincronizando'}>
              <RefreshCw size={16} className={st.situacao === 'sincronizando' ? 'animate-spin' : ''} /> Sincronizar agora
            </button>
            <a className="btn-secondary" href={`https://github.com/${REPO.dono}/${REPO.nome}/commits/${REPO.ramo}`} target="_blank" rel="noreferrer">
              <ExternalLink size={16} /> Ver histórico (backup)
            </a>
            <button className="btn-secondary" onClick={baixarTudo} disabled={ocupado || st.situacao === 'sincronizando'}>
              <Download size={16} /> Baixar tudo de novo do GitHub
            </button>
            <button className="btn-secondary" onClick={desligar}><LogOut size={16} /> Desconectar</button>
          </div>
        )}
      </div>

      {(!ligado || (st.situacao === 'erro' && /chave/i.test(st.erro || ''))) && (
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-800"><KeyRound size={18} /> {ligado ? 'Trocar a chave' : 'Conectar este aparelho'}</div>
          {ligado && <p className="text-sm text-slate-600">Pode trocar aqui mesmo, sem desconectar. O que foi feito com a chave antiga continua aqui e vai ser enviado.</p>}
          <p className="text-sm text-slate-600">
            Cole aqui a chave do GitHub criada para este aparelho (começa com <code>github_pat_</code>).
            Ela fica guardada só neste aparelho.
          </p>
          <input className="input-field" type="password" autoComplete="off" spellCheck="false"
            placeholder="github_pat_..." value={chave} onChange={e => setChave(e.target.value)} />
          <button className="btn-primary" onClick={ligar} disabled={ocupado || !chave.trim()}>
            {ocupado ? <RefreshCw size={16} className="animate-spin" /> : <Cloud size={16} />} Conectar
          </button>
          <p className="text-xs text-slate-500">
            Primeiro aparelho a conectar: envia os dados dele para o GitHub.
            Os próximos recebem os dados que já estão no GitHub (os dados de antes deste aparelho são trocados).
          </p>
        </div>
      )}

      {msg && <div className={`card p-4 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.ok ? '✅ ' : '⚠️ '}{msg.texto}</div>}

      <div className="card p-5 text-sm text-slate-600 space-y-1">
        <div className="flex items-center gap-2 font-semibold text-slate-700"><CloudOff size={16} /> Como funciona</div>
        <p>• Os dados ficam no repositório <b>privado</b> {REPO.nome}. Só quem tem a chave consegue abrir.</p>
        <p>• Cada mudança é enviada sozinha em poucos segundos. A cada minuto este aparelho confere se o outro mandou algo.</p>
        <p>• Sem internet, tudo continua funcionando e é enviado depois.</p>
        <p>• Cada envio fica guardado no histórico do GitHub: dá para voltar a qualquer dia.</p>
        <p>• Perdeu um aparelho? Apague a chave dele no GitHub e ele perde o acesso na hora.</p>
      </div>
    </div>
  );
}
