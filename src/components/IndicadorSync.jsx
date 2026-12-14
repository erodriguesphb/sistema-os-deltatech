// Aviso no topo: situação da sincronização com o GitHub (clicar abre a tela de Sincronização)
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cloud, CloudOff, RefreshCw, AlertTriangle } from 'lucide-react';
import { aoMudarEstado } from '../servidor/sincronizar';

const VISUAL = {
  desligado:     { icone: CloudOff,      texto: 'Não conectado',   cor: 'bg-amber-100 text-amber-800 border-amber-300' },
  sincronizando: { icone: RefreshCw,     texto: 'Sincronizando…',  cor: 'bg-blue-50 text-blue-700 border-blue-200', girar: true },
  ok:            { icone: Cloud,         texto: 'Sincronizado',    cor: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sem_internet:  { icone: CloudOff,      texto: 'Sem internet',    cor: 'bg-slate-100 text-slate-600 border-slate-300' },
  erro:          { icone: AlertTriangle, texto: 'Erro ao sincronizar', cor: 'bg-red-50 text-red-700 border-red-300' },
};

export default function IndicadorSync({ compacto = false }) {
  const [st, setSt] = useState({ situacao: 'desligado' });
  const [aviso, setAviso] = useState(false);
  useEffect(() => aoMudarEstado(setSt), []);
  useEffect(() => {
    const f = () => setAviso(true);
    window.addEventListener('dados-sincronizados', f);
    return () => window.removeEventListener('dados-sincronizados', f);
  }, []);

  const v = VISUAL[st.situacao] || VISUAL.desligado;
  const Icone = v.icone;
  return (
    <>
      <Link to="/sincronizacao" title={st.erro || v.texto}
        className={`inline-flex items-center gap-1.5 border rounded-lg ${compacto ? 'p-1.5' : 'px-2.5 py-1.5'} text-xs font-semibold ${v.cor}`}>
        <Icone size={compacto ? 16 : 14} className={v.girar ? 'animate-spin' : ''} />
        {!compacto && <span>{v.texto}</span>}
      </Link>
      {aviso && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[9998] bg-slate-900 text-white text-sm rounded-xl shadow-xl px-4 py-3 flex items-center gap-3">
          <span>🔄 Chegaram dados novos de outro aparelho.</span>
          <button className="bg-blue-600 hover:bg-blue-700 rounded-lg px-3 py-1 font-semibold" onClick={() => window.location.reload()}>Atualizar tela</button>
          <button className="text-slate-300 hover:text-white" onClick={() => setAviso(false)}>✕</button>
        </div>
      )}
    </>
  );
}
