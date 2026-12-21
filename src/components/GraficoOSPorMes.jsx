import { useEffect, useState, useMemo } from 'react';
import { BarChart3, Trophy, TrendingUp, TrendingDown, Minus, Calendar, ChevronLeft, ChevronRight, RotateCcw, ChevronDown, Target, Activity, TrendingDown as Fraco, Sparkles, CalendarClock } from 'lucide-react';
import api from '../utils/api';

/**
 * Gráfico profissional de OS por mês — Jan a Dez.
 *
 * - Mostra todos os 12 meses do ano selecionado (mesmo os sem registro).
 * - Destaca o mês CAMPEÃO (mais OS abertas) com troféu e gradiente dourado.
 * - Linha de tendência sobreposta às barras.
 * - Ao virar o ano, o sistema reinicia automaticamente (ano atual = default).
 * - Seletor de ano permite navegar entre histórico.
 */
export default function GraficoOSPorMes() {
  // modo "ciclo": mês da loja (22 a 21, dia do aluguel) · "calendario": dia 1º ao último dia
  const [modo, setModo] = useState(() => localStorage.getItem('grafico-os-modo') === 'calendario' ? 'calendario' : 'ciclo');
  const [anoSel, setAnoSel] = useState(null); // null = ano atual (o servidor decide qual é)
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [hover, setHover] = useState(null); // índice do mês em hover
  const [minimizado, setMinimizado] = useState(
    () => localStorage.getItem('grafico-os-minimizado') === 'true'
  );

  function carregar() {
    setCarregando(true);
    api.get(`/relatorios/os-por-mes?modo=${modo}${anoSel ? `&ano=${anoSel}` : ''}`)
      .then(r => setDados(r.data))
      .finally(() => setCarregando(false));
  }

  useEffect(() => { carregar(); }, [anoSel, modo]);

  // Atualiza a cada 2 minutos automaticamente
  useEffect(() => {
    const id = setInterval(carregar, 120_000);
    return () => clearInterval(id);
  }, [anoSel, modo]);

  function trocarModo(novo) {
    if (novo === modo) return;
    localStorage.setItem('grafico-os-modo', novo);
    setAnoSel(null);
    setModo(novo);
  }

  const ano = dados?.ano;
  const anoAtual = dados?.ano_atual;

  // ─── Cálculos visuais ─────────────────────────────────────────────────────
  const { barras, maxValor, tendencia, crescimentoPerc, mesAtualIdx } = useMemo(() => {
    if (!dados) return { barras: [], maxValor: 0, tendencia: 'neutra', crescimentoPerc: 0, mesAtualIdx: -1 };
    const mesHoje = ano === anoAtual ? dados.mes_atual - 1 : -1;
    const prev = ano === anoAtual ? dados.previsao : null;
    const max = Math.max(1, ...dados.meses.map(m => m.total),
      prev?.mes_atual ? prev.mes_atual.max : 0,
      prev?.esperado ? prev.esperado : 0);

    // Tendência: média 1º semestre vs 2º semestre
    const s1 = dados.meses.slice(0, 6).reduce((s, m) => s + m.total, 0);
    const s2 = dados.meses.slice(6, 12).reduce((s, m) => s + m.total, 0);
    let tend = 'neutra';
    let perc = 0;
    if (s1 > 0) {
      perc = ((s2 - s1) / s1) * 100;
      if (perc > 5) tend = 'subindo';
      else if (perc < -5) tend = 'descendo';
    } else if (s2 > 0) {
      tend = 'subindo';
      perc = 100;
    }

    return {
      barras: dados.meses,
      maxValor: max,
      tendencia: tend,
      crescimentoPerc: perc,
      mesAtualIdx: mesHoje,
    };
  }, [dados, ano, anoAtual]);

  // ─── Geometria do SVG ─────────────────────────────────────────────────────
  // Usamos viewBox fixo e CSS fluido para responsividade
  const W = 720;
  const H = 260;
  const pad = { top: 30, right: 16, bottom: 42, left: 16 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const barW = plotW / 12 * 0.62;
  const colW = plotW / 12;

  // Escala Y com "folga" de 15%
  const yEscala = (v) => plotH - (v / (maxValor * 1.15)) * plotH;

  // Pontos da linha de tendência (poli-linha)
  const pontosLinha = barras
    .map((b, i) => {
      const x = pad.left + i * colW + colW / 2;
      const y = pad.top + yEscala(b.total);
      return `${x},${y}`;
    })
    .join(' ');

  // ─── Render ───────────────────────────────────────────────────────────────
  if (carregando && !dados) {
    return (
      <div className="card">
        <div className="flex justify-center items-center h-48">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
        </div>
      </div>
    );
  }

  if (!dados) return null;

  const { campeao, total_ano, media, anos_disponiveis, mais_fraco } = dados;
  const prev = ano === anoAtual ? dados.previsao : null;
  const ma = prev?.mes_atual;
  const projecao = ma ? Math.max(ma.ate_agora, Math.round(ma.projecao)) : null;
  const esperadoR = prev?.esperado != null ? Math.round(prev.esperado) : null;
  const num = (v, c = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
  const confiancaTxt = { aprendendo: 'Aprendendo', razoavel: 'Confiança média', boa: 'Confiável' };
  const confiancaCor = { aprendendo: 'bg-amber-100 text-amber-700', razoavel: 'bg-blue-100 text-blue-700', boa: 'bg-emerald-100 text-emerald-700' };
  const explicacaoPrev = prev && prev.esperado != null
    ? `Modelo estatístico que aprende com cada OS desde ${prev.inicio_registro_nome}: ritmo de ~${num(prev.por_dia_util)} OS por dia de semana, ` +
      `força de cada dia da semana, horário da loja e feriados. O que é recente pesa mais. ` +
      `Faixa = 80% de chance de cair dentro.` +
      (prev.confianca === 'aprendendo' ? ` Ainda há pouco histórico: a previsão melhora a cada mês fechado.` : '')
    : '';
  const prox = prev?.proximo;
  // Dias da semana mais fortes e mais fracos (só os que a loja abre)
  const diasAbertos = prev ? prev.semana.filter(s => s.dia !== 'Dom') : [];
  const maisForte = diasAbertos.length ? diasAbertos.reduce((a, b) => b.forca > a.forca ? b : a) : null;
  const maisFraco = diasAbertos.length ? diasAbertos.reduce((a, b) => b.forca < a.forca ? b : a) : null;
  const situacaoTxt = { acima: 'acima do esperado', dentro: 'dentro do esperado', abaixo: 'abaixo do esperado' };
  const situacaoCor = { acima: 'text-emerald-600', dentro: 'text-slate-500', abaixo: 'text-red-600' };
  const anos = anos_disponiveis && anos_disponiveis.length ? anos_disponiveis : [anoAtual];
  const idxAno = anos.indexOf(ano);

  function anoAnterior() {
    if (idxAno < anos.length - 1) setAnoSel(anos[idxAno + 1]);
  }
  function proxAno() {
    if (idxAno > 0) setAnoSel(anos[idxAno - 1]);
  }

  const TendIcon = tendencia === 'subindo' ? TrendingUp : tendencia === 'descendo' ? TrendingDown : Minus;
  const tendCor =
    tendencia === 'subindo' ? 'text-emerald-600 bg-emerald-50'
    : tendencia === 'descendo' ? 'text-red-600 bg-red-50'
    : 'text-slate-500 bg-slate-50';
  const tendLabel =
    tendencia === 'subindo' ? `+${crescimentoPerc.toFixed(0)}% no 2º semestre`
    : tendencia === 'descendo' ? `${crescimentoPerc.toFixed(0)}% no 2º semestre`
    : 'Volume estável';

  return (
    <div className="card overflow-hidden">
      {/* Cabeçalho */}
      <div className={`flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center sm:justify-between gap-3 ${minimizado ? '' : 'mb-4'}`}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMinimizado(v => {
              const novo = !v;
              localStorage.setItem('grafico-os-minimizado', String(novo));
              return novo;
            })}
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
            title={minimizado ? 'Expandir gráfico' : 'Minimizar gráfico'}
          >
            <ChevronDown
              size={16}
              className="transition-transform duration-300"
              style={{ transform: minimizado ? 'rotate(-90deg)' : 'rotate(0deg)' }}
            />
          </button>
          <div>
            <h2 className="font-semibold text-slate-700 flex items-center gap-2">
              <BarChart3 size={16} className="text-indigo-600" />
              Entrada de OS por Mês
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Quantas OS entram por mês e quantas esperar daqui pra frente
            </p>
          </div>
        </div>

        {/* Minimizado: a frase fica no meio do cabeçalho */}
        {minimizado && (
          <div className="w-full order-last xl:order-none xl:w-auto xl:flex-1 flex justify-center min-w-0 xl:px-4">
            <div className="px-3 py-1.5 rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 text-center">
              <p className="text-xs sm:text-sm font-bold text-amber-900">✝ Só Deus sabe de todas as coisas. Nossa total esperança e confiança é só nELE.</p>
            </div>
          </div>
        )}

        {/* Seletor de ano */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Mês da loja (22 a 21) ou mês do calendário */}
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
            {[['ciclo', 'Mês da loja (22→21)', 'Do dia 22 ao dia 21, o dia do aluguel. Leva o nome do mês em que termina.'],
              ['calendario', 'Calendário', 'Do dia 1º ao último dia do mês.']].map(([v, rot, dica]) => (
              <button key={v} onClick={() => trocarModo(v)} title={dica}
                className={`px-2 py-1 rounded-md whitespace-nowrap transition-colors ${modo === v ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                {rot}
              </button>
            ))}
          </div>
          <button
            onClick={anoAnterior}
            disabled={idxAno >= anos.length - 1}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Ano anterior"
          >
            <ChevronLeft size={14} />
          </button>
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <Calendar size={12} className="text-slate-400" />
            <span className="text-sm font-semibold text-slate-700">{ano}</span>
            {ano === anoAtual && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 ml-1">atual</span>
            )}
          </div>
          <button
            onClick={proxAno}
            disabled={idxAno <= 0}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Próximo ano"
          >
            <ChevronRight size={14} />
          </button>
          {ano !== anoAtual && (
            <button
              onClick={() => setAnoSel(null)}
              className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
              title="Voltar ao ano atual"
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Conteúdo colapsável */}
      {!minimizado && (
      <>

      {/* KPIs do ano */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-5">
        <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-100 rounded-lg px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-indigo-600 font-semibold">Total do Ano</p>
          <p className="text-xl font-bold text-slate-800 leading-tight">{total_ano}</p>
          <p className="text-[10px] text-slate-500">ordens de serviço</p>
        </div>

        <div className="bg-gradient-to-br from-amber-50 to-yellow-50 border border-amber-200 rounded-lg px-3 py-2 relative overflow-hidden">
          <div className="absolute top-1 right-1 opacity-20">
            <Trophy size={32} className="text-amber-500" />
          </div>
          <p className="text-[10px] uppercase tracking-wider text-amber-700 font-semibold flex items-center gap-1">
            <Trophy size={10} /> Mês Campeão
          </p>
          <p className="text-xl font-bold text-amber-900 leading-tight">
            {campeao ? campeao.nome : '—'}
          </p>
          <p className="text-[10px] text-amber-700">
            {campeao ? `${campeao.total} OS` : 'sem registros'}
          </p>
        </div>

        {prev ? (
          <>
            {/* Esperado por mês (previsão pelo ritmo recente) */}
            <div className="bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-200 rounded-lg px-3 py-2" title={explicacaoPrev}>
              <div className="flex items-center justify-between gap-1">
                <p className="text-[10px] uppercase tracking-wider text-violet-700 font-semibold flex items-center gap-1">
                  <Target size={10} /> Esperado por mês
                </p>
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${confiancaCor[prev.confianca]}`}>{confiancaTxt[prev.confianca]}</span>
              </div>
              <p className="text-xl font-bold text-slate-800 leading-tight">
                {esperadoR != null ? <>~{esperadoR} <span className="text-xs font-semibold text-slate-500">OS</span></> : '—'}
              </p>
              <p className="text-[10px] text-slate-500">
                {prev.faixa ? `normalmente entre ${prev.faixa.min} e ${prev.faixa.max} · ~${num(prev.por_dia_util)}/dia` : 'sem histórico ainda'}
                {prev.tendencia && prev.tendencia.direcao !== 'estavel' && (
                  <span className={prev.tendencia.direcao === 'subindo' ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                    {' '}· {prev.tendencia.direcao === 'subindo' ? '↗' : '↘'} {Math.abs(prev.tendencia.perc).toFixed(0)}%
                  </span>
                )}
              </p>
            </div>

            {/* Este mês: quanto já entrou e onde deve fechar */}
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-lg px-3 py-2"
              title={ma ? `${ma.inicio} a ${ma.fim}: ${ma.ate_agora} OS até agora. ` +
                `Faltam ${ma.dias_abertos_restantes} dia(s) de loja aberta` + (ma.sabados_restantes ? ` (${ma.sabados_restantes} sábado(s), meio expediente)` : '') +
                (ma.feriados.length ? `. Feriados: ${ma.feriados.map(f => `${f.data} ${f.nome}${f.meio ? ' (meio dia)' : ''}`).join(', ')}` : '') +
                `. Deve fechar entre ${ma.min} e ${ma.max} (80% de chance).` : ''}>
              <p className="text-[10px] uppercase tracking-wider text-emerald-700 font-semibold flex items-center gap-1">
                <Activity size={10} /> Este mês ({ma?.nome.split('/')[0]})
              </p>
              <p className="text-xl font-bold text-slate-800 leading-tight">
                {ma?.ate_agora ?? 0} <span className="text-xs font-semibold text-slate-500">até agora</span>
              </p>
              <p className="text-[10px] text-slate-500">
                deve fechar com <strong className="text-slate-700">~{projecao}</strong>
                {ma && ma.max > ma.min && <span> ({ma.min} a {ma.max})</span>}
                {ma?.situacao && <span className={`font-semibold ${situacaoCor[ma.situacao]}`}> · {situacaoTxt[ma.situacao]}</span>}
              </p>
              <p className="text-[10px] text-slate-500">
                {ma && (ma.dias_abertos_restantes > 0
                  ? <>faltam <strong className="text-slate-700">{ma.dias_abertos_restantes}</strong> dia{ma.dias_abertos_restantes > 1 ? 's' : ''} de loja até {ma.fim}{ma.feriados.some(f => !f.meio) ? ' (com feriado)' : ''}</>
                  : `mês fechou em ${ma.fim}`)}
                {ma?.ano_passado != null && <span> · {ma.ano_passado} no ano passado</span>}
              </p>
            </div>
          </>
        ) : (
          <>
            {/* Anos anteriores: média e mês mais fraco do ano */}
            <div className="bg-gradient-to-br from-slate-50 to-slate-100 border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-600 font-semibold">Média Mensal</p>
              <p className="text-xl font-bold text-slate-800 leading-tight">{media.toFixed(1).replace('.', ',')}</p>
              <p className="text-[10px] text-slate-500">OS / mês (meses com OS)</p>
            </div>
            <div className="bg-gradient-to-br from-rose-50 to-red-50 border border-rose-200 rounded-lg px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-rose-700 font-semibold flex items-center gap-1">
                <Fraco size={10} /> Mês mais fraco
              </p>
              <p className="text-xl font-bold text-rose-900 leading-tight">{mais_fraco ? mais_fraco.nome : '—'}</p>
              <p className="text-[10px] text-rose-700">{mais_fraco ? `${mais_fraco.total} OS` : 'sem registros'}</p>
            </div>
          </>
        )}
      </div>

      {/* Só Deus sabe de todas as coisas — a previsão é apenas para controle */}
      {prev && (
        <div className="mb-3 px-4 py-2.5 rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 text-center">
          <p className="text-sm font-bold text-amber-900">✝ Só Deus sabe de todas as coisas. Nossa total esperança e confiança é só nELE.</p>
          <p className="text-[11px] text-amber-700 mt-0.5">A previsão abaixo é apenas para controle.</p>
        </div>
      )}

      {/* Faixa de inteligência: o que o modelo aprendeu */}
      {prev && prox && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-4 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600" title={explicacaoPrev}>
          <span className="flex items-center gap-1 font-semibold text-indigo-700"><Sparkles size={12} /> Previsão inteligente</span>
          <span className="flex items-center gap-1">
            <CalendarClock size={12} className="text-slate-400" />
            Próximo mês ({prox.nome.split('/')[0]}, {prox.inicio}–{prox.fim}): <strong className="text-slate-800">~{Math.round(prox.previsao)} OS</strong>
            <span className="text-slate-400">({prox.min} a {prox.max}{prox.feriados.some(f => !f.meio) ? `, ${prox.feriados.filter(f => !f.meio).length} feriado${prox.feriados.filter(f => !f.meio).length > 1 ? 's' : ''}` : ''})</span>
          </span>
          {maisForte && maisFraco && maisForte.dia !== maisFraco.dia && (
            <span>Dia mais forte: <strong className="text-slate-800">{maisForte.dia}</strong> · mais fraco: <strong className="text-slate-800">{maisFraco.dia}</strong></span>
          )}
          {prev.acerto && (
            <span title={prev.acerto.testes.map(t => `${t.nome}: previu ${t.previsto}, foram ${t.real}`).join(' · ')}>
              Acerto: erro médio de <strong className="text-slate-800">±{num(prev.acerto.erro_medio, 0)} OS</strong>
              <span className="text-slate-400"> ({prev.acerto.meses} {prev.acerto.meses > 1 ? 'meses testados' : 'mês testado'})</span>
            </span>
          )}
        </div>
      )}

      {/* Gráfico SVG */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`Gráfico de OS por mês de ${ano}`}
        >
          <defs>
            {/* Gradiente azul padrão */}
            <linearGradient id="gradBarra" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.85" />
            </linearGradient>
            {/* Gradiente dourado — mês campeão */}
            <linearGradient id="gradCampeao" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#fbbf24" />
            </linearGradient>
            {/* Gradiente mês atual (hover) */}
            <linearGradient id="gradHover" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4f46e5" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
            {/* Sombra suave */}
            <filter id="sombra" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.08" />
            </filter>
          </defs>

          {/* Linhas de grade horizontais */}
          {[0.25, 0.5, 0.75, 1].map((p, i) => {
            const y = pad.top + plotH - plotH * p / 1.15;
            return (
              <line
                key={i}
                x1={pad.left} x2={W - pad.right}
                y1={y} y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3,3"
                strokeWidth="1"
              />
            );
          })}

          {/* Barras */}
          {barras.map((b, i) => {
            const x = pad.left + i * colW + (colW - barW) / 2;
            const h = (b.total / (maxValor * 1.15)) * plotH;
            const y = pad.top + plotH - h;
            const ehCampeao = campeao && b.mes === campeao.mes && b.total > 0;
            const ehHover = hover === i;
            const ehMesAtual = i === mesAtualIdx;
            const fill = ehCampeao
              ? 'url(#gradCampeao)'
              : ehHover ? 'url(#gradHover)' : 'url(#gradBarra)';

            return (
              <g key={i}>
                {/* Área de clique invisível */}
                <rect
                  x={pad.left + i * colW}
                  y={pad.top}
                  width={colW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  style={{ cursor: 'pointer' }}
                />

                {/* Barra */}
                {b.total > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(h, 2)}
                    fill={fill}
                    rx="4"
                    ry="4"
                    filter="url(#sombra)"
                    style={{ transition: 'all 0.3s ease' }}
                  />
                )}
                {/* Barra placeholder (meses sem OS) */}
                {b.total === 0 && (
                  <rect
                    x={x}
                    y={pad.top + plotH - 3}
                    width={barW}
                    height={3}
                    fill="#e2e8f0"
                    rx="2"
                  />
                )}

                {/* Valor em cima da barra (no mês atual com projeção, vai para dentro da barra) */}
                {b.total > 0 && ehMesAtual && ma && projecao > ma.ate_agora && h > 18 && (
                  <text x={x + barW / 2} y={y + 14} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{b.total}</text>
                )}
                {b.total > 0 && !(ehMesAtual && ma && projecao > ma.ate_agora && h > 18) && (
                  <text
                    x={x + barW / 2}
                    y={y - 6}
                    textAnchor="middle"
                    className="font-bold"
                    fontSize="12"
                    fill={ehCampeao ? '#b45309' : '#334155'}
                  >
                    {b.total}
                  </text>
                )}

                {/* Ícone de troféu em cima do mês campeão — acima do número (que ocupa até y-15),
                    círculo de y-39 a y-19; limitado a 2 para não sair do topo do SVG */}
                {ehCampeao && (
                  <g transform={`translate(${x + barW / 2 - 8}, ${Math.max((ehMesAtual && ma && projecao > ma.ate_agora ? Math.min(y, pad.top + yEscala(projecao) - 14) : y) - 37, 2)})`}>
                    <circle cx="8" cy="8" r="10" fill="#f59e0b" />
                    <text x="8" y="12" textAnchor="middle" fontSize="13">🏆</text>
                  </g>
                )}

                {/* Nome do mês */}
                <text
                  x={pad.left + i * colW + colW / 2}
                  y={H - pad.bottom + 18}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={ehMesAtual || ehCampeao ? 700 : 500}
                  fill={ehCampeao ? '#b45309' : ehMesAtual ? '#4f46e5' : '#64748b'}
                >
                  {b.nome}
                </text>
                {/* Indicador "mês atual" */}
                {ehMesAtual && (
                  <circle
                    cx={pad.left + i * colW + colW / 2}
                    cy={H - pad.bottom + 28}
                    r="2"
                    fill="#4f46e5"
                  />
                )}
              </g>
            );
          })}

          {/* Marca da entrada na loja atual (a previsão aprende só daqui pra frente) */}
          {dados.inicio_loja && dados.inicio_loja.ano === ano && (() => {
            const il = dados.inicio_loja;
            const x = pad.left + (il.mes - 1) * colW + il.fracao * colW;
            return (
              <g pointerEvents="none">
                <title>{`Loja aberta em ${il.data}: a previsão aprende só a partir daqui`}</title>
                <line x1={x} x2={x} y1={pad.top - 8} y2={pad.top + plotH} stroke="#0d9488" strokeWidth="1.2" strokeDasharray="2,3" />
                <text x={x - 4} y={pad.top - 12} textAnchor="end" fontSize="9.5" fontWeight="700" fill="#0d9488">Loja aberta {il.data} →</text>
              </g>
            );
          })()}

          {/* Linha do "esperado por mês" */}
          {prev?.esperado != null && prev.esperado > 0 && (() => {
            const y = pad.top + yEscala(prev.esperado);
            return (
              <g>
                <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="#7c3aed" strokeWidth="1.2" strokeDasharray="6,4" strokeOpacity="0.55" />
                {/* Etiqueta à esquerda (o mês atual e a projeção ficam à direita no fim do ano) */}
                <rect x={pad.left + 2} y={y - 15} width="82" height="13" rx="3" fill="#f5f3ff" />
                <text x={pad.left + 6} y={y - 5} textAnchor="start" fontSize="9.5" fontWeight="700" fill="#6d28d9">esperado ~{esperadoR}/mês</text>
              </g>
            );
          })()}

          {/* Projeção do mês atual: parte tracejada até onde deve fechar */}
          {ma && mesAtualIdx >= 0 && projecao > ma.ate_agora && (() => {
            const x = pad.left + mesAtualIdx * colW + (colW - barW) / 2;
            const yReal = pad.top + yEscala(ma.ate_agora);
            const yProj = pad.top + yEscala(projecao);
            return (
              <g pointerEvents="none">
                <rect x={x + 0.75} y={yProj} width={barW - 1.5} height={Math.max(yReal - yProj, 1)}
                  fill="#10b981" fillOpacity="0.10" stroke="#10b981" strokeWidth="1.5" strokeDasharray="4,3" rx="4" />
                <text x={x + barW / 2} y={yProj - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#059669">~{projecao}</text>
              </g>
            );
          })()}

          {/* Faixa provável do mês atual (80% de chance): linha vertical com tracinhos */}
          {ma && mesAtualIdx >= 0 && ma.max > ma.min && ma.max > ma.ate_agora && (() => {
            const cx = pad.left + mesAtualIdx * colW + colW / 2 + barW / 2 + 5;
            const yMin = pad.top + yEscala(Math.max(ma.min, ma.ate_agora));
            const yMax = pad.top + yEscala(ma.max);
            return (
              <g pointerEvents="none" stroke="#059669" strokeWidth="1.2" strokeOpacity="0.7">
                <line x1={cx} x2={cx} y1={yMin} y2={yMax} />
                <line x1={cx - 3} x2={cx + 3} y1={yMin} y2={yMin} />
                <line x1={cx - 3} x2={cx + 3} y1={yMax} y2={yMax} />
              </g>
            );
          })()}

          {/* Linha de tendência */}
          {total_ano > 0 && (
            <polyline
              points={pontosLinha}
              fill="none"
              stroke="#0f172a"
              strokeWidth="1.5"
              strokeOpacity="0.35"
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray="4,3"
            />
          )}

          {/* Pontos na linha de tendência */}
          {total_ano > 0 && barras.map((b, i) => {
            if (b.total === 0) return null;
            const cx = pad.left + i * colW + colW / 2;
            const cy = pad.top + yEscala(b.total);
            return (
              <circle
                key={`pt-${i}`}
                cx={cx}
                cy={cy}
                r="2.5"
                fill="#fff"
                stroke="#0f172a"
                strokeWidth="1.5"
                strokeOpacity="0.6"
              />
            );
          })}
        </svg>

        {/* Tooltip flutuante */}
        {hover !== null && barras[hover] && (
          <div
            className="absolute pointer-events-none bg-slate-900 text-white text-xs rounded-lg shadow-xl px-3 py-2 z-10"
            style={{
              left: `${((hover * colW + colW / 2 + pad.left) / W) * 100}%`,
              top: '8px',
              transform: 'translateX(-50%)',
            }}
          >
            <p className="font-bold text-sm">{barras[hover].nome} / {ano}</p>
            {modo === 'ciclo' && <p className="text-slate-400 text-[11px]">{barras[hover].inicio} a {barras[hover].fim}</p>}
            <p className="text-indigo-300">{barras[hover].total} OS totais</p>
            {barras[hover].finalizadas > 0 && (
              <p className="text-emerald-300">{barras[hover].finalizadas} finalizadas</p>
            )}
            {barras[hover].abertas > 0 && (
              <p className="text-amber-300">{barras[hover].abertas} em aberto</p>
            )}
            {hover === mesAtualIdx && ma && (
              <p className="text-emerald-300">deve fechar com ~{projecao}{ma.max > ma.min ? ` (${ma.min} a ${ma.max})` : ''}</p>
            )}
            {barras[hover].faturamento > 0 && (
              <p className="text-slate-300 mt-1 pt-1 border-t border-slate-700">
                R$ {barras[hover].faturamento.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded bg-gradient-to-b from-indigo-500 to-indigo-400" />
          <span>Mês normal</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded bg-gradient-to-b from-amber-500 to-amber-400" />
          <span>Mês campeão 🏆</span>
        </div>
        {ano === anoAtual && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-indigo-600" />
            <span>Mês atual</span>
          </div>
        )}
        {ma && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded border-2 border-dashed border-emerald-500 bg-emerald-50" />
            <span>Previsão do mês (com faixa provável)</span>
          </div>
        )}
        {prev?.esperado != null && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-violet-500" />
            <span>Esperado por mês</span>
          </div>
        )}
        {dados.inicio_loja && dados.inicio_loja.ano === ano && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 border-l-2 border-dotted border-teal-600" />
            <span>Loja aberta ({dados.inicio_loja.data}) · a previsão aprende daqui pra frente</span>
          </div>
        )}
        <div className="flex items-center gap-1.5 ml-auto">
          <span className="italic">Passe o mouse nas barras para detalhes</span>
        </div>
      </div>

      {/* Aviso de reset automático */}
      <div className="mt-3 text-[11px] text-slate-400 italic text-center">
        {modo === 'ciclo'
          ? 'Mês da loja: do dia 22 ao dia 21. O ano novo começa em 22 de dezembro.'
          : 'Os dados reiniciam automaticamente no dia 1º de janeiro de cada ano.'}
        {' '}Use as setas para consultar anos anteriores.
      </div>

      </>
      )}
    </div>
  );
}
