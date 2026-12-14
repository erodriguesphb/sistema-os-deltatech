// Tela "Uso do GitHub" (só Administrador): barras de uso e quanto falta para cada limite.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gauge, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { lerUsoCompleto, ALERTA } from '../servidor/usoGithub';
import { conectado } from '../servidor/sincronizar';

const fmtNum = n => Number(n || 0).toLocaleString('pt-BR');
function fmtBytes(b) {
  if (b == null) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2).replace('.', ',')} GB`;
}
const fmtKB = kb => (kb == null ? '—' : fmtBytes(kb * 1024));

function cor(pct) {
  if (pct >= 0.9) return { barra: 'bg-red-500', texto: 'text-red-700' };
  if (pct >= 0.7) return { barra: 'bg-amber-500', texto: 'text-amber-700' };
  return { barra: 'bg-emerald-500', texto: 'text-emerald-700' };
}

function Barra({ titulo, usado, limite, pct, fmt = fmtNum, detalhe, nota }) {
  const c = cor(pct);
  const falta = Math.max(0, limite - usado);
  return (
    <div className="card p-5 space-y-2">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <p className="font-semibold text-slate-800">{titulo}</p>
        <p className={`text-sm font-bold ${c.texto}`}>{(pct * 100).toFixed(pct < 0.01 && pct > 0 ? 1 : 0).replace('.', ',')}%</p>
      </div>
      <div className="h-3 rounded-full bg-slate-200 overflow-hidden">
        <div className={`h-full rounded-full ${c.barra} transition-all`} style={{ width: `${Math.max(pct * 100, pct > 0 ? 1 : 0)}%` }} />
      </div>
      <div className="flex items-baseline justify-between gap-2 flex-wrap text-sm">
        <span className="text-slate-600">{fmt(usado)} de {fmt(limite)}</span>
        <span className="font-semibold text-slate-800">faltam {fmt(falta)}</span>
      </div>
      {detalhe && <p className="text-xs text-slate-500">{detalhe}</p>}
      {nota && <p className="text-xs text-slate-400">{nota}</p>}
    </div>
  );
}

export default function UsoGithub() {
  const [uso, setUso] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(null);

  async function carregar() {
    setCarregando(true); setErro(null);
    try { setUso(await lerUsoCompleto()); }
    catch (e) { setErro(navigator.onLine ? 'Não consegui consultar o GitHub agora. Tente de novo em instantes.' : 'Sem internet. Conecte e tente de novo.'); }
    finally { setCarregando(false); }
  }
  useEffect(() => { carregar(); }, []);

  if (!conectado()) {
    return (
      <div className="max-w-2xl space-y-4">
        <Cabecalho />
        <div className="card p-5 text-slate-600">
          Este aparelho não está conectado ao GitHub. <Link to="/sincronizacao" className="text-blue-600 underline">Conectar</Link>
        </div>
      </div>
    );
  }

  const zeraMin = uso ? Math.max(0, Math.ceil((uso.itens.consultas.zeraEm - Date.now()) / 60000)) : 0;
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Cabecalho />
        <button onClick={carregar} disabled={carregando} className="btn-secondary flex items-center gap-2 text-sm">
          <RefreshCw size={16} className={carregando ? 'animate-spin' : ''} /> Atualizar números
        </button>
      </div>

      {erro && <div className="card p-4 text-red-700 bg-red-50 border border-red-200">{erro}</div>}

      {uso && (
        <>
          <div className={`card p-4 flex items-center gap-3 ${uso.alerta ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`}>
            {uso.alerta ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
            <span className="font-semibold">
              {uso.alerta ? `Atenção: algum limite passou de ${ALERTA * 100}%. Veja abaixo qual.` : 'Tudo tranquilo: nenhum limite perto de encher.'}
            </span>
          </div>

          <Barra
            titulo="Espaço dos dados (com histórico)"
            usado={uso.itens.espaco.usado} limite={uso.itens.espaco.limite} pct={uso.itens.espaco.pct} fmt={fmtKB}
            detalhe={`Hoje: dados ${fmtBytes(uso.dadosB)} + ${fmtNum(uso.fotos)} fotos ${fmtBytes(uso.fotosB)}. O resto é o histórico (backups).`}
            nota="O GitHub recomenda até 1 GB. Ele atualiza esse número com algumas horas de atraso."
          />
          <Barra
            titulo="Consultas nesta hora (PC + celular)"
            usado={uso.itens.consultas.usado} limite={uso.itens.consultas.limite} pct={uso.itens.consultas.pct}
            detalhe={`Zera em ${zeraMin} min. Cada aparelho com o sistema aberto usa até 720 por hora.`}
          />
          <Barra
            titulo="Gravações na última hora (este aparelho)"
            usado={uso.itens.gravacoes.usado} limite={uso.itens.gravacoes.limite} pct={uso.itens.gravacoes.pct}
            detalhe="Cada vez que você salva algo, o sistema usa de 3 a 5 gravações."
            nota="O GitHub não informa esse número; é a contagem feita por este aparelho."
          />

          <div className="card p-5 space-y-1.5 text-sm text-slate-700">
            <p className="font-semibold text-slate-800 mb-1">Resumo</p>
            <p>Backups (gravações guardadas no histórico): <b>{fmtNum(uso.totalCommits)}</b></p>
            <p>Última gravação: <b>{uso.ultimaGravacao ? new Date(uso.ultimaGravacao).toLocaleString('pt-BR') : '—'}</b>{uso.ultimaMensagem ? ` · ${uso.ultimaMensagem.split('\n')[0]}` : ''}</p>
            <p>Telas do sistema de OS: <b>{fmtKB(uso.telasKB)}</b> · Calculadora: <b>{fmtKB(uso.calculadoraKB)}</b></p>
            <p>Publicações e site (GitHub Pages): <b className="text-emerald-700">grátis e sem limite</b></p>
            <p className="text-xs text-slate-400 pt-1">Lido em {new Date(uso.lidoEm).toLocaleTimeString('pt-BR')}. Abrir esta tela não gasta consultas.</p>
          </div>
        </>
      )}

      {!uso && !erro && <div className="card p-5 text-slate-500">Consultando o GitHub…</div>}
    </div>
  );
}

function Cabecalho() {
  return (
    <div className="flex items-center gap-2">
      <Gauge className="text-blue-600" />
      <h1 className="text-xl font-bold text-slate-800">Uso do GitHub</h1>
    </div>
  );
}
