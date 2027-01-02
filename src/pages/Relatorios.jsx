import { normalizarTelefone } from '../utils/telefone';
import { textoHoras, HORAS_DIA } from '../utils/horarioLoja';
import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BarChart2, Printer, Search, TrendingUp, DollarSign, CheckCircle,
  Clock, Lock, TrendingDown, Percent, Package, Wrench, Users,
  Calendar, Star, FileText, Wallet, CreditCard, Home, AlertTriangle,
  LineChart, Activity, Laptop, Target, Download, MessageCircle, Undo2
} from 'lucide-react';
import { lerNumeroBR } from '../utils/numeroBR';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';
import FormaPagamentoFaltando from '../components/FormaPagamentoFaltando';
import MeiAviso from '../components/MeiAviso';
import MeiContador from '../components/MeiContador';
import { useAuth } from '../context/AuthContext';
import { baixarCSV } from '../utils/csv';
import { usePermissoes } from '../context/PermissoesContext';
import { enviarWhatsApp } from '../utils/cupons';
import { periodoDe, limitesPeriodo, mesDaLojaDoIntervalo, INICIO_LOJA } from '../servidor/previsao.js';

// Usa data local (não UTC) para evitar discrepância de fuso horário
const isoLocal = d => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

// "YYYY-MM-DD..." já em hora local (vindo do servidor) → "DD/MM/AAAA", sem conversão de fuso
const dataBR = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—');

// ─── Período anterior (para comparação) ──────────────────────────────────────
// Mês/trimestre/ano: mesmos dias do mês/trimestre/ano anterior.
// Hoje/semana/personalizado: o mesmo número de dias logo antes.
function somarMeses(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const ultimo = new Date(y, m - 1 + n + 1, 0).getDate();
  return isoLocal(new Date(y, m - 1 + n, Math.min(d, ultimo)));
}
function somarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoLocal(new Date(y, m - 1, d + n));
}
function periodoAnterior(inicio, fim, tipo) {
  const meses = { mes: 1, trim: 3, ano: 12 }[tipo];
  if (meses) return { i: somarMeses(inicio, -meses), f: somarMeses(fim, -meses) };
  const [y1, m1, d1] = inicio.split('-').map(Number);
  const [y2, m2, d2] = fim.split('-').map(Number);
  const dias = tipo === 'semana' ? 7 : Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) + 1;
  return { i: somarDias(inicio, -dias), f: somarDias(fim, -dias) };
}

// ─── Período rápido ───────────────────────────────────────────────────────────
// Mês, trimestre e ano seguem o MÊS DA LOJA: do dia 22 ao dia 21 (dia do aluguel).
// Ex.: em 21/12 o mês é 22/11 a 21/12; o ano 2027 começa em 22/12/2026.
const inicioMesLoja = (ano, mes) => limitesPeriodo(ano, mes, 'ciclo')[0];
function calcPeriodo(tipo) {
  const hoje = new Date();
  const iso = isoLocal;
  const atual = periodoDe(hoje, 'ciclo');
  if (tipo === 'hoje')   return { i: iso(hoje), f: iso(hoje) };
  if (tipo === 'semana') { const d = new Date(hoje); d.setDate(hoje.getDate() - hoje.getDay()); return { i: iso(d), f: iso(hoje) }; }
  if (tipo === 'mes')    return { i: iso(inicioMesLoja(atual.ano, atual.mes)), f: iso(hoje) };
  if (tipo === 'trim')   return { i: iso(inicioMesLoja(atual.ano, Math.floor((atual.mes - 1) / 3) * 3 + 1)), f: iso(hoje) };
  if (tipo === 'ano')    return { i: iso(inicioMesLoja(atual.ano, 1)), f: iso(hoje) };
  return null;
}

// ─── Componentes auxiliares ───────────────────────────────────────────────────
function KPI({ label, value, icon: Icon, color, sub, lock, children }) {
  if (lock) return (
    <div className="card flex items-start gap-3 opacity-50 select-none">
      <div className="p-2.5 rounded-xl bg-slate-400"><Lock size={18} className="text-white"/></div>
      <div><p className="text-xs text-slate-500 font-medium">{label}</p><p className="text-xl font-bold text-slate-400">—</p></div>
    </div>
  );
  return (
    <div className="card flex items-start gap-3">
      <div className={`p-2.5 rounded-xl ${color}`}><Icon size={18} className="text-white"/></div>
      <div>
        <p className="text-xs text-slate-500 font-medium">{label}</p>
        <p className="text-xl font-bold text-slate-800">{value}</p>
        {sub && <p className="text-xs mt-0.5 text-slate-400">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

// Variação contra o período anterior. `inverso`: subir é ruim (ex.: custo).
function Variacao({ atual, anterior, inverso }) {
  if (anterior == null) return null;
  if (!anterior) return <p className="text-xs mt-0.5 text-slate-400">sem dados no período anterior</p>;
  const pct = (atual - anterior) / Math.abs(anterior) * 100;
  const subiu = pct >= 0;
  const cor = Math.abs(pct) < 0.5 ? 'text-slate-400' : (inverso ? !subiu : subiu) ? 'text-emerald-600' : 'text-red-500';
  return (
    <p className={`text-xs mt-0.5 font-semibold ${cor}`}>
      {subiu ? '▲' : '▼'} {Math.abs(pct).toFixed(0)}% <span className="font-normal text-slate-400">vs anterior</span>
    </p>
  );
}

function BarInline({ value, max, colorClass }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 bg-slate-100 rounded-full w-24 inline-block align-middle ml-2">
      <div className={`h-full ${colorClass} rounded-full`} style={{ width: `${pct}%` }}/>
    </div>
  );
}

function Vazio({ msg }) {
  return <p className="text-center py-10 text-slate-400 text-sm">{msg || 'Nenhum dado para o período.'}</p>;
}

function LucroCell({ v }) {
  return <span className={v >= 0 ? 'text-emerald-600 font-semibold' : 'text-red-500 font-semibold'}>{fmt.moeda(v)}</span>;
}

function MargemCell({ v }) {
  const cor = v >= 30 ? 'text-emerald-600' : v >= 0 ? 'text-amber-600' : 'text-red-500';
  return <span className={`font-semibold ${cor}`}>{v.toFixed(1)}%</span>;
}

// ─── Aba: Resumo Geral ────────────────────────────────────────────────────────
// Meta mensal de faturamento — aparece quando o período é um único mês a partir do dia 1
function CardMeta({ meta, faturamento, onSalvar }) {
  async function editar() {
    const atual = meta?.valor ? String(meta.valor).replace('.', ',') : '';
    const txt = window.prompt('Meta de faturamento mensal (R$). Deixe 0 para desativar:', atual);
    if (txt == null) return;
    const valor = lerNumeroBR(txt);
    try {
      await api.put('/relatorios/meta', { valor });
      onSalvar();
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao salvar a meta.');
    }
  }

  if (!meta) return (
    <button onClick={editar} className="card w-full text-left flex items-center gap-2 text-sm text-slate-500 hover:text-blue-700 no-print">
      <Target size={16}/> Definir uma meta de faturamento mensal
    </button>
  );

  const pct = Math.min(100, meta.pct);
  const batida = faturamento >= meta.valor;
  return (
    <div className="card">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
        <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2">
          <Target size={15} className="text-slate-500"/> Meta do mês: {fmt.moeda(meta.valor)}
        </h3>
        <button onClick={editar} className="text-xs text-blue-600 hover:underline no-print">Alterar meta</button>
      </div>
      <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${batida ? 'bg-emerald-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }}/>
      </div>
      <div className="flex justify-between flex-wrap gap-2 text-sm mt-2">
        <span className={`font-semibold ${batida ? 'text-emerald-700' : 'text-slate-700'}`}>
          {batida ? `Meta batida ✓ (${meta.pct.toFixed(0)}%)` : `${meta.pct.toFixed(0)}% — faltam ${fmt.moeda(meta.falta)}`}
        </span>
        {meta.projecao != null && !batida && (
          <span className={meta.projecao >= meta.valor ? 'text-emerald-600' : 'text-amber-600'}>
            No ritmo atual o mês fecha em {fmt.moeda(meta.projecao)}
            {meta.dias_restantes > 0 && <> · {meta.dias_restantes} dias restantes</>}
          </span>
        )}
      </div>
    </div>
  );
}

function AbaResumo({ dados, isAdmin, onMetaSalva }) {
  const { periodo, aReceber } = dados;
  const umMes = !!mesDaLojaDoIntervalo(dados.inicio, dados.fim) || (dados.inicio.endsWith('-01') && dados.inicio.slice(0, 7) === dados.fim.slice(0, 7));
  const t = periodo.totais;
  const a = periodo.anterior; // só vem para admin
  const [filtroStatus, setFiltroStatus] = useState('');   // lista de OS do período
  const porStatus = {};
  periodo.ordens.forEach(o => { porStatus[o.status] = (porStatus[o.status] || 0) + 1; });
  const ordensLista = filtroStatus ? periodo.ordens.filter(o => o.status === filtroStatus) : periodo.ordens;
  function filtrarStatus(status) {
    setFiltroStatus(status);
    document.getElementById('os-do-periodo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const proporcional = t.despesas_fixas_meses != null && !Number.isInteger(t.despesas_fixas_meses);
  const mesesFixas = !proporcional && t.despesas_fixas_meses > 1 ? ` (${t.despesas_fixas_meses} meses × ${fmt.moeda(t.despesas_fixas_mensal)})` : '';

  return (
    <div className="space-y-5">
      {a && (
        <p className="text-xs text-slate-500 no-print">
          Comparando com o período anterior: <strong>{dataBR(a.inicio)} – {dataBR(a.fim)}</strong>
        </p>
      )}

      {/* KPIs principais */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KPI label="Total de OS (novas)" value={t.total_os} icon={FileText} color="bg-blue-600">
          <Variacao atual={t.total_os} anterior={a?.total_os}/>
        </KPI>
        <KPI label="Retornos em garantia" value={t.retornos ?? 0} icon={Undo2} color="bg-rose-500">
          <Variacao atual={t.retornos ?? 0} anterior={a?.retornos} inverso/>
        </KPI>
        <KPI label="Pagas" value={t.pagas ?? t.finalizadas} icon={CheckCircle} color="bg-emerald-600">
          <Variacao atual={t.pagas ?? t.finalizadas} anterior={a?.pagas ?? a?.finalizadas}/>
        </KPI>
        <KPI label="Taxa de conclusão" value={t.total_os > 0 ? Math.round(t.finalizadas/t.total_os*100)+'%' : '—'} icon={TrendingUp} color="bg-indigo-600"/>
        {isAdmin
          ? <KPI label="Ticket médio" value={fmt.moeda(t.ticket_medio)} icon={DollarSign} color="bg-violet-600">
              <Variacao atual={t.ticket_medio} anterior={a?.ticket_medio}/>
            </KPI>
          : <KPI label="Ticket médio" icon={DollarSign} lock/>
        }
      </div>
      {isAdmin && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KPI label="Faturamento" value={fmt.moeda(t.faturamento)} icon={DollarSign} color="bg-violet-600">
            <Variacao atual={t.faturamento} anterior={a?.faturamento}/>
          </KPI>
          <KPI label="Custo das OS" value={fmt.moeda(t.custo_total)} icon={TrendingDown} color="bg-rose-600">
            <Variacao atual={t.custo_total} anterior={a?.custo_total} inverso/>
          </KPI>
          <KPI label="Lucro bruto" value={fmt.moeda(t.lucro_bruto)} icon={Percent}
               color={t.lucro_bruto >= 0 ? 'bg-emerald-600' : 'bg-red-600'}
               sub={`Margem: ${t.faturamento > 0 ? t.margem.toFixed(1)+'%' : '—'}`}>
            <Variacao atual={t.lucro_bruto} anterior={a?.lucro_bruto}/>
          </KPI>
          <KPI label="Lucro líquido" value={fmt.moeda(t.lucro_liquido)} icon={Wallet}
               color={t.lucro_liquido >= 0 ? 'bg-teal-600' : 'bg-red-600'}
               sub={t.despesas_fixas_mensal > 0
                 ? `− ${fmt.moeda(t.despesas_fixas)} de contas fixas${proporcional ? ' (proporcional aos dias)' : mesesFixas}`
                 : 'Cadastre o valor do aluguel e da luz em Contas, no menu'}>
            {t.despesas_fixas_mensal > 0 && <Variacao atual={t.lucro_liquido} anterior={a?.lucro_liquido}/>}
          </KPI>
        </div>
      )}

      {/* Ponto de equilíbrio — só quando o período é um mês (da loja, 22 a 21, ou do calendário) */}
      {isAdmin && t.equilibrio && (() => {
        const e = t.equilibrio;
        const pct = Math.min(100, e.coberto / e.contas_mes * 100);
        return (
          <div className="card">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
              <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2">
                <Home size={15} className="text-slate-500"/> Contas fixas do mês ({t.contas_fixas.map(c => c.nome).join(' + ')})
              </h3>
              <span className="text-sm font-bold text-slate-700">{fmt.moeda(e.contas_mes)}</span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${e.falta > 0 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }}/>
            </div>
            <p className={`text-sm mt-2 font-semibold ${e.falta > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
              {e.falta > 0
                ? `O lucro do mês já cobre ${fmt.moeda(e.coberto)} — faltam ${fmt.moeda(e.falta)} para pagar as contas fixas.`
                : `Contas fixas cobertas ✓ — sobra ${fmt.moeda(t.lucro_liquido)} no mês.`}
            </p>
          </div>
        );
      })()}

      {isAdmin && umMes && <CardMeta meta={periodo.meta} faturamento={t.faturamento} onSalvar={onMetaSalva}/>}

      {isAdmin && <FormaPagamentoFaltando onMudou={onMetaSalva}/>}

      {/* Contas a receber + formas de pagamento */}
      {isAdmin && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="card">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2">
                <Clock size={15} className="text-slate-500"/> Contas a receber
              </h3>
              <span className="text-sm font-bold text-amber-700">{fmt.moeda(aReceber?.total)}</span>
            </div>
            {!aReceber?.ordens.length ? (
              <p className="text-sm text-slate-400">Nenhuma OS aguardando pagamento. 👍</p>
            ) : (
              <div className="space-y-2">
                {aReceber.total_atrasado > 0 && (
                  <p className="text-xs font-semibold text-red-600 flex items-center gap-1">
                    <AlertTriangle size={13}/> {fmt.moeda(aReceber.total_atrasado)} com data prometida vencida
                  </p>
                )}
                {aReceber.ordens.map(o => (
                  <Link key={o.id} to={`/ordens/${o.id}`} className="flex items-center justify-between text-sm hover:bg-slate-50 rounded-lg px-1 -mx-1 py-0.5">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-700 truncate">{o.cliente_nome || '—'}</p>
                      <p className="text-xs text-slate-400">
                        <span className="font-mono">{o.numero}</span> · há {o.dias} {o.dias === 1 ? 'dia' : 'dias'}
                        {o.data_pagamento_prometida && <> · prometido {dataBR(o.data_pagamento_prometida)}</>}
                      </p>
                    </div>
                    <span className={`font-semibold shrink-0 ml-2 ${o.atrasado ? 'text-red-600' : 'text-slate-700'}`}>{fmt.moeda(o.valor_total)}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <h3 className="font-semibold text-slate-700 text-sm mb-3 flex items-center gap-2">
              <CreditCard size={15} className="text-slate-500"/> Recebido por forma de pagamento
            </h3>
            {!periodo.formas_pagamento?.length ? <p className="text-sm text-slate-400">Nada recebido no período.</p> : (
              <div className="space-y-2">
                {periodo.formas_pagamento.map(f => (
                  <div key={f.forma}>
                    <div className="flex justify-between text-sm">
                      <span className={f.forma === 'Não informado' ? 'text-red-500 font-medium' : 'text-slate-600'}>
                        {f.forma} <span className="text-xs text-slate-400">({f.qtd} OS)</span>
                      </span>
                      <span className="font-semibold">{fmt.moeda(f.total)}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full mt-1">
                      <div className="h-full bg-violet-400 rounded-full" style={{ width: `${t.faturamento > 0 ? f.total / t.faturamento * 100 : 0}%` }}/>
                    </div>
                  </div>
                ))}
                {periodo.formas_pagamento.some(f => f.forma === 'Não informado') && (
                  <p className="text-xs text-red-500 pt-1">Há OS sem forma de pagamento. Complete na lista "Falta a forma de pagamento", acima.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Retornos em garantia — qualidade do reparo */}
      {periodo?.retornos && (
        <div className="card">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <h3 className="font-semibold text-slate-700 text-sm flex items-center gap-2">
              <Undo2 size={15} className="text-rose-500"/> Retornos em garantia
            </h3>
            <span className="text-xs text-slate-400">Aparelhos que voltaram dentro dos 90 dias, pelo serviço feito</span>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="rounded-lg bg-rose-50 px-3 py-2">
              <p className="text-[11px] text-rose-700 font-semibold uppercase">Retornos</p>
              <p className="text-xl font-bold text-rose-800">{periodo.retornos.quantidade}</p>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-[11px] text-slate-500 font-semibold uppercase">Entregues no período</p>
              <p className="text-xl font-bold text-slate-800">{periodo.retornos.entregues}</p>
            </div>
            <div className={`rounded-lg px-3 py-2 ${periodo.retornos.taxa == null ? 'bg-slate-50' : periodo.retornos.taxa <= 3 ? 'bg-emerald-50' : periodo.retornos.taxa <= 8 ? 'bg-amber-50' : 'bg-rose-50'}`}>
              <p className="text-[11px] text-slate-500 font-semibold uppercase">Taxa de retorno</p>
              <p className="text-xl font-bold text-slate-800">{periodo.retornos.taxa == null ? '—' : `${periodo.retornos.taxa.toFixed(1).replace('.', ',')}%`}</p>
            </div>
          </div>
          {periodo.retornos.quantidade === 0 ? (
            <p className="text-sm text-slate-400">Nenhum aparelho voltou em garantia no período. Glória a Deus!</p>
          ) : (
            <>
              {periodo.retornos.por_tecnico.length > 0 && (
                <p className="text-xs text-slate-500 mb-2">
                  Por técnico do serviço original: {periodo.retornos.por_tecnico.map(t => `${t.tecnico} (${t.qtd})`).join(' · ')}
                </p>
              )}
              <div className="divide-y divide-slate-100 border-t">
                {periodo.retornos.lista.map(r => (
                  <div key={r.id} className="py-2 text-sm flex items-center justify-between gap-3 flex-wrap">
                    <span>
                      <Link to={`/ordens/${r.id}`} className="font-mono text-blue-600 hover:underline">{r.numero}</Link>
                      <span className="text-slate-400"> ← </span>
                      <Link to={`/ordens/${r.origem_id}`} className="font-mono text-slate-600 hover:underline">{r.origem_numero}</Link>
                      <span className="text-slate-500"> · {r.cliente_nome || '—'}{[r.equip_tipo, r.equip_marca, r.equip_modelo].filter(Boolean).length ? ` · ${[r.equip_tipo, r.equip_marca, r.equip_modelo].filter(Boolean).join(' ')}` : ''}</span>
                    </span>
                    <span className="text-xs text-slate-400">técnico {r.tecnico_origem}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Distribuição por status */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="card">
          <h3 className="font-semibold text-slate-700 text-sm mb-3">Distribuição por Status</h3>
          <div className="space-y-2">
            {Object.entries(porStatus).map(([status, qty]) => (
              <button key={status} type="button" onClick={() => filtrarStatus(status)} title="Ver estas OS na lista abaixo"
                className="w-full flex items-center justify-between hover:bg-slate-50 rounded px-1 -mx-1 transition-colors">
                <span className={STATUS_COLORS[status]}>{STATUS_LABELS[status] || status}</span>
                <div className="flex items-center gap-2">
                  <BarInline value={qty} max={t.total_os} colorClass="bg-blue-400"/>
                  <span className="font-bold text-slate-700 text-sm w-6 text-right">{qty}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {isAdmin && (
          <div className="card">
            <h3 className="font-semibold text-slate-700 text-sm mb-3">Composição do Faturamento</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Peças e Serviços</span><span className="font-semibold">{fmt.moeda(t.total_pecas)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Mão de obra</span><span className="font-semibold">{fmt.moeda(t.total_mao_obra)}</span></div>
              {t.total_desconto > 0 && (
                <div className="flex justify-between"><span className="text-slate-500">Descontos dados</span><span className="font-semibold text-rose-600">− {fmt.moeda(t.total_desconto)}</span></div>
              )}
              <div className="flex justify-between border-t pt-2"><span className="font-semibold">Faturamento</span><span className="font-bold text-blue-700">{fmt.moeda(t.faturamento)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Custo das OS</span><span className="font-semibold text-rose-600">− {fmt.moeda(t.custo_total)}</span></div>
              <div className="flex justify-between border-t pt-2"><span className="font-bold">Lucro bruto</span><LucroCell v={t.lucro_bruto}/></div>
              {t.despesas_fixas > 0 && (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">Contas fixas{proporcional ? ' (proporcional)' : mesesFixas}</span><span className="font-semibold text-rose-600">− {fmt.moeda(t.despesas_fixas)}</span></div>
                  <div className="flex justify-between border-t pt-2"><span className="font-bold">Lucro líquido</span><LucroCell v={t.lucro_liquido}/></div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tabela de OS */}
      <div id="os-do-periodo" className="card p-0 overflow-hidden scroll-mt-4">
        <div className="px-5 py-3 border-b bg-slate-50 flex items-center gap-2 flex-wrap">
          <FileText size={15} className="text-slate-500"/>
          <h3 className="font-semibold text-slate-700 text-sm">Ordens de Serviço no período ({ordensLista.length}{filtroStatus ? ` de ${periodo.ordens.length}` : ''})</h3>
          <select aria-label="Filtrar por status" className="input-field w-auto ml-auto py-1 text-xs" value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {Object.entries(STATUS_LABELS).map(([s, nome]) => <option key={s} value={s}>{nome} ({porStatus[s] || 0})</option>)}
          </select>
        </div>
        {ordensLista.length === 0 ? <Vazio msg={filtroStatus ? 'Nenhuma OS com este status no período.' : undefined}/> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-500 text-xs">Número</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-500 text-xs">Cliente</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-500 text-xs hidden md:table-cell">Equipamento</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-500 text-xs">Status</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-500 text-xs hidden sm:table-cell">Técnico</th>
                  {isAdmin && <th className="text-right px-4 py-2.5 font-semibold text-slate-500 text-xs">Total</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 font-semibold text-amber-600 text-xs hidden lg:table-cell">Custo</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 font-semibold text-emerald-600 text-xs hidden lg:table-cell">Lucro</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {ordensLista.map(os => {
                  const semValor = os.status === 'cancelado' && !os.taxa_cancelada;   // cancelada sem taxa paga não é dinheiro
                  const custo = (os.custo_itens||0)+(os.custo_mao_obra||0);
                  const lucro = (os.valor_total||0) - custo;
                  return (
                    <tr key={os.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono text-xs"><Link to={`/ordens/${os.id}`} className="text-blue-700 hover:underline">{os.numero}</Link></td>
                      <td className="px-4 py-2 text-slate-700 text-xs">{os.cliente_nome}</td>
                      <td className="px-4 py-2 text-slate-500 text-xs hidden md:table-cell">{os.equip_tipo} {os.equip_modelo}</td>
                      <td className="px-4 py-2">
                        <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
                        {['cancelado', 'sem_reparo'].includes(os.status) && <p className="text-xs text-slate-500 mt-1 max-w-xs">{os.motivo_fim || 'Motivo não informado'}</p>}
                      </td>
                      <td className="px-4 py-2 text-slate-500 text-xs hidden sm:table-cell">{os.tecnico_nome||'—'}</td>
                      {isAdmin && <td className="px-4 py-2 text-right text-xs font-semibold">{semValor ? '—' : fmt.moeda(os.valor_total)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right text-xs text-amber-700 hidden lg:table-cell">{semValor ? '—' : fmt.moeda(custo)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right text-xs hidden lg:table-cell">{semValor ? '—' : <LucroCell v={lucro}/>}</td>}
                    </tr>
                  );
                })}
              </tbody>
              {isAdmin && !filtroStatus && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-sm">
                    <td colSpan={5} className="px-4 py-2.5 text-right text-slate-600">Totais das OS pagas:</td>
                    <td className="px-4 py-2.5 text-right text-blue-700">{fmt.moeda(t.faturamento)}</td>
                    <td className="px-4 py-2.5 text-right text-amber-600 hidden lg:table-cell">{fmt.moeda(t.custo_total)}</td>
                    <td className="px-4 py-2.5 text-right hidden lg:table-cell"><LucroCell v={t.lucro_bruto}/></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Aba: Lucro & Custo ───────────────────────────────────────────────────────
function AbaLucro({ dados }) {
  const t = dados.periodo.totais;
  const ordens = dados.periodo.ordens.filter(o => o.status === 'entregue' || (o.status === 'sem_reparo' && o.valor_total > 0) || !!o.taxa_cancelada);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI label="Receita total"  value={fmt.moeda(t.faturamento)}  icon={DollarSign}   color="bg-blue-600"/>
        <KPI label="Custo de itens" value={fmt.moeda(t.custo_total_itens)} icon={Package} color="bg-rose-500"/>
        <KPI label="Custo M.O."     value={fmt.moeda(t.custo_total_mao_obra)} icon={Wrench} color="bg-orange-500"/>
        <KPI label="Lucro bruto"    value={fmt.moeda(t.lucro_bruto)}  icon={TrendingUp}
             color={t.lucro_bruto >= 0 ? 'bg-emerald-600' : 'bg-red-600'}/>
      </div>

      {/* Barra de lucro visual */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 text-sm mb-4">Composição da Receita</h3>
        {t.faturamento > 0 ? (
          <div className="space-y-3">
            {[
              { label: 'Custo de itens/serviços', value: t.custo_total_itens, color: 'bg-rose-400' },
              { label: 'Custo de mão de obra',    value: t.custo_total - t.custo_total_itens, color: 'bg-orange-400' },
              { label: 'Lucro bruto',             value: Math.max(0, t.lucro_bruto), color: 'bg-emerald-400' },
            ].map(({ label, value, color }) => (
              <div key={label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">{label}</span>
                  <span className="font-semibold">{fmt.moeda(value)} <span className="text-slate-400">({t.faturamento > 0 ? (value/t.faturamento*100).toFixed(1) : 0}%)</span></span>
                </div>
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${color} rounded-full`} style={{ width: `${t.faturamento > 0 ? Math.min(100, value/t.faturamento*100) : 0}%` }}/>
                </div>
              </div>
            ))}
          </div>
        ) : <Vazio msg="Nenhuma OS paga no período."/>}
        {t.faturamento > 0 && (
          <div className="mt-4 pt-4 border-t grid grid-cols-3 gap-3 text-center">
            <div><p className="text-xs text-slate-400">Custo total</p><p className="font-bold text-rose-600">{fmt.moeda(t.custo_total)}</p></div>
            <div><p className="text-xs text-slate-400">Lucro bruto</p><p className={`font-bold ${t.lucro_bruto >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{fmt.moeda(t.lucro_bruto)}</p></div>
            <div><p className="text-xs text-slate-400">Margem</p><MargemCell v={t.margem}/></div>
          </div>
        )}
      </div>

      {/* Tabela detalhada por OS */}
      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b bg-slate-50"><h3 className="font-semibold text-slate-700 text-sm">Lucro por OS paga</h3></div>
        {ordens.length === 0 ? <Vazio/> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">OS</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Cliente</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Pago em</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Receita</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-amber-600 hidden sm:table-cell">Custo</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600">Lucro</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 hidden lg:table-cell">Margem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {ordens.map(os => {
                  const custo = (os.custo_itens||0) + (os.custo_mao_obra||0);
                  const lucro = (os.valor_total||0) - custo;
                  const margem = os.valor_total > 0 ? lucro/os.valor_total*100 : 0;
                  return (
                    <tr key={os.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-mono text-blue-700 text-xs">{os.numero}</td>
                      <td className="px-4 py-2 text-slate-700 text-xs hidden sm:table-cell">{os.cliente_nome}</td>
                      <td className="px-4 py-2 text-slate-500 text-xs hidden md:table-cell">{dataBR(os.data_recebimento)}</td>
                      <td className="px-4 py-2 text-right text-xs font-semibold">{fmt.moeda(os.valor_total)}</td>
                      <td className="px-4 py-2 text-right text-xs text-amber-700 hidden sm:table-cell">{fmt.moeda(custo)}</td>
                      <td className="px-4 py-2 text-right"><LucroCell v={lucro}/></td>
                      <td className="px-4 py-2 text-right hidden lg:table-cell"><MargemCell v={margem}/></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Aba: Por Dia ─────────────────────────────────────────────────────────────
function AbaPorDia({ dados, isAdmin }) {
  const dias = dados.porDia;
  const maxFat = Math.max(...dias.map(d => d.faturamento), 1);

  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50"><h3 className="font-semibold text-slate-700 text-sm">Resultado por Dia</h3></div>
      {dias.length === 0 ? <Vazio/> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Data</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Entraram</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Pagas</th>
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Faturamento</th>}
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-amber-600 hidden lg:table-cell">Custo</th>}
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600 hidden lg:table-cell">Lucro</th>}
                {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {dias.map(d => {
                const custo = (d.custo_itens||0) + (d.custo_mo||0);
                const lucro = (d.faturamento||0) - custo;
                return (
                  <tr key={d.dia} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-700 text-xs">{dataBR(d.dia)}</td>
                    <td className="px-4 py-2 text-center text-slate-600 font-semibold">{d.total_os}</td>
                    <td className="px-4 py-2 text-center">
                      <span className={d.pagas > 0 ? 'text-emerald-600 font-bold' : 'text-slate-400'}>{d.pagas}</span>
                    </td>
                    {isAdmin && <td className="px-4 py-2 text-right font-semibold text-slate-700 text-xs">{fmt.moeda(d.faturamento)}</td>}
                    {isAdmin && <td className="px-4 py-2 text-right text-amber-700 text-xs hidden lg:table-cell">{fmt.moeda(custo)}</td>}
                    {isAdmin && <td className="px-4 py-2 text-right hidden lg:table-cell"><LucroCell v={lucro}/></td>}
                    {isAdmin && (
                      <td className="px-4 py-2 hidden xl:table-cell">
                        <BarInline value={d.faturamento} max={maxFat} colorClass="bg-blue-400"/>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            {isAdmin && dias.length > 1 && (() => {
              const totFat = dias.reduce((s,d) => s + d.faturamento, 0);
              const totCusto = dias.reduce((s,d) => s + (d.custo_itens||0) + (d.custo_mo||0), 0);
              return (
                <tfoot>
                  <tr className="border-t-2 bg-slate-50 font-bold text-sm">
                    <td className="px-4 py-2.5 text-slate-600">{dias.length} dias</td>
                    <td className="px-4 py-2.5 text-center text-slate-600">{dias.reduce((s,d) => s+d.total_os,0)}</td>
                    <td className="px-4 py-2.5 text-center text-emerald-600">{dias.reduce((s,d) => s+d.finalizadas,0)}</td>
                    <td className="px-4 py-2.5 text-right text-blue-700">{fmt.moeda(totFat)}</td>
                    <td className="px-4 py-2.5 text-right text-amber-600 hidden lg:table-cell">{fmt.moeda(totCusto)}</td>
                    <td className="px-4 py-2.5 text-right hidden lg:table-cell"><LucroCell v={totFat - totCusto}/></td>
                    <td className="hidden xl:table-cell"></td>
                  </tr>
                </tfoot>
              );
            })()}
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Aba: Serviços ────────────────────────────────────────────────────────────
function AbaServicos({ dados, isAdmin }) {
  const rows = dados.servicosUsados;
  const maxRec = Math.max(...rows.map(r => r.receita_total), 1);

  return (
    <div className="space-y-4">
      {rows.length > 0 && isAdmin && (
        <div className="grid grid-cols-3 gap-3">
          <KPI label="Total executados" value={rows.reduce((s,r) => s + r.total_executado, 0)} icon={Wrench} color="bg-green-600"/>
          <KPI label="Receita de serviços" value={fmt.moeda(rows.reduce((s,r) => s+r.receita_total,0))} icon={DollarSign} color="bg-blue-600"/>
          <KPI label="Lucro de serviços" value={fmt.moeda(rows.reduce((s,r) => s+r.lucro_total,0))} icon={TrendingUp} color="bg-emerald-600"/>
        </div>
      )}
      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b bg-slate-50">
          <h3 className="font-semibold text-slate-700 text-sm">Serviços Executados</h3>
          <p className="text-xs text-slate-400">Só OS pagas (entregues). Receita já com o desconto da OS aplicado.</p>
        </div>
        {rows.length === 0 ? <Vazio/> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Serviço</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Categoria</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Qtd</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">OS</th>
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Receita</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-amber-600 hidden lg:table-cell">Custo</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600 hidden lg:table-cell">Lucro</th>}
                  {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map((r, i) => {
                  const margem = r.receita_total > 0 ? r.lucro_total/r.receita_total*100 : 0;
                  return (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-2 font-medium text-slate-700 text-xs">{r.nome}</td>
                      <td className="px-4 py-2 text-slate-500 text-xs uppercase hidden md:table-cell">{r.categoria}</td>
                      <td className="px-4 py-2 text-center font-bold text-slate-700">{r.total_executado}</td>
                      <td className="px-4 py-2 text-center text-slate-500 text-xs hidden sm:table-cell">{r.num_os}</td>
                      {isAdmin && <td className="px-4 py-2 text-right font-semibold text-xs">{fmt.moeda(r.receita_total)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right text-amber-700 text-xs hidden lg:table-cell">{fmt.moeda(r.custo_total)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right hidden lg:table-cell"><LucroCell v={r.lucro_total}/></td>}
                      {isAdmin && <td className="px-4 py-2 text-right hidden xl:table-cell"><MargemCell v={margem}/><BarInline value={r.receita_total} max={maxRec} colorClass="bg-green-400"/></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Aba: Peças ───────────────────────────────────────────────────────────────
function AbaPecas({ dados, isAdmin }) {
  const rows = dados.pecasUsadas;
  const maxRec = Math.max(...rows.map(r => r.receita_total), 1);

  return (
    <div className="space-y-4">
      {rows.length > 0 && isAdmin && (
        <div className="grid grid-cols-3 gap-3">
          <KPI label="Itens distintos" value={rows.length} icon={Package} color="bg-blue-600"/>
          <KPI label="Receita de peças" value={fmt.moeda(rows.reduce((s,r) => s+r.receita_total,0))} icon={DollarSign} color="bg-violet-600"/>
          <KPI label="Lucro de peças" value={fmt.moeda(rows.reduce((s,r) => s+r.lucro_total,0))} icon={TrendingUp} color="bg-emerald-600"/>
        </div>
      )}
      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b bg-slate-50">
          <h3 className="font-semibold text-slate-700 text-sm">Peças Utilizadas</h3>
          <p className="text-xs text-slate-400">Só OS pagas (entregues). Receita já com o desconto da OS aplicado.</p>
        </div>
        {rows.length === 0 ? <Vazio/> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Peça</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Categoria</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Qtd</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">OS</th>
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Receita</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-amber-600 hidden lg:table-cell">Custo</th>}
                  {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600 hidden lg:table-cell">Lucro</th>}
                  {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map((r, i) => {
                  const margem = r.receita_total > 0 ? r.lucro_total/r.receita_total*100 : 0;
                  return (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-4 py-2 text-xs">
                        <p className="font-medium text-slate-700">{r.nome}</p>
                        {r.codigo && <p className="text-slate-400 font-mono">{r.codigo}</p>}
                      </td>
                      <td className="px-4 py-2 text-slate-500 text-xs uppercase hidden md:table-cell">{r.categoria}</td>
                      <td className="px-4 py-2 text-center font-bold text-slate-700">{r.total_usado}</td>
                      <td className="px-4 py-2 text-center text-slate-500 text-xs hidden sm:table-cell">{r.num_os}</td>
                      {isAdmin && <td className="px-4 py-2 text-right font-semibold text-xs">{fmt.moeda(r.receita_total)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right text-amber-700 text-xs hidden lg:table-cell">{fmt.moeda(r.custo_total)}</td>}
                      {isAdmin && <td className="px-4 py-2 text-right hidden lg:table-cell"><LucroCell v={r.lucro_total}/></td>}
                      {isAdmin && <td className="px-4 py-2 text-right hidden xl:table-cell"><MargemCell v={margem}/><BarInline value={r.receita_total} max={maxRec} colorClass="bg-violet-400"/></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Aba: Técnicos ────────────────────────────────────────────────────────────
function AbaTecnicos({ dados, isAdmin }) {
  const rows = dados.tecnicos;
  const maxFat = Math.max(...rows.map(r => r.faturamento), 1);

  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50"><h3 className="font-semibold text-slate-700 text-sm">Desempenho por Técnico</h3></div>
      {rows.length === 0 ? <Vazio/> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Técnico</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Total OS</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Pagas</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Conclusão</th>
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Faturamento</th>}
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600 hidden lg:table-cell">Lucro gerado</th>}
                {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((r, i) => {
                const taxa = r.total_os > 0 ? Math.round(r.finalizadas/r.total_os*100) : null;
                const lucro = r.faturamento - r.custo_total;
                return (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-700">{r.tecnico}</td>
                    <td className="px-4 py-2.5 text-center font-bold text-slate-700">{r.total_os}</td>
                    <td className="px-4 py-2.5 text-center text-emerald-600 font-bold">{r.pagas}</td>
                    <td className="px-4 py-2.5 text-center hidden sm:table-cell">
                      <span className={`font-semibold ${taxa === null ? 'text-slate-400' : taxa >= 70 ? 'text-emerald-600' : taxa >= 40 ? 'text-amber-600' : 'text-red-500'}`}>{taxa === null ? '—' : `${taxa}%`}</span>
                    </td>
                    {isAdmin && <td className="px-4 py-2.5 text-right font-semibold text-xs">{fmt.moeda(r.faturamento)}</td>}
                    {isAdmin && <td className="px-4 py-2.5 text-right hidden lg:table-cell"><LucroCell v={lucro}/></td>}
                    {isAdmin && <td className="px-4 py-2.5 hidden xl:table-cell"><BarInline value={r.faturamento} max={maxFat} colorClass="bg-indigo-400"/></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Aba: Top Clientes ────────────────────────────────────────────────────────
function AbaClientes({ dados, isAdmin }) {
  const rows = dados.topClientes;
  const maxGasto = Math.max(...rows.map(r => r.total_gasto), 1);

  return (
    <div className="space-y-4">
    <div className="card p-0 overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50"><h3 className="font-semibold text-slate-700 text-sm">Top Clientes no Período</h3></div>
      {rows.length === 0 ? <Vazio/> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-center px-3 py-2.5 text-xs font-semibold text-slate-400 w-8">#</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Cliente</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Telefone</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">OS</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Última OS</th>
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Total gasto</th>}
                {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((r, i) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 text-center">
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : <span className="text-slate-400 text-xs font-semibold">{i+1}</span>}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-700">{r.nome}</td>
                  <td className="px-4 py-2.5 text-slate-500 text-xs hidden sm:table-cell">{r.telefone || '—'}</td>
                  <td className="px-4 py-2.5 text-center font-bold text-slate-700">{r.total_os}</td>
                  <td className="px-4 py-2.5 text-center text-slate-500 text-xs hidden md:table-cell">{fmt.data(r.ultima_os)}</td>
                  {isAdmin && <td className="px-4 py-2.5 text-right font-bold text-blue-700">{fmt.moeda(r.total_gasto)}</td>}
                  {isAdmin && <td className="px-4 py-2.5 hidden xl:table-cell"><BarInline value={r.total_gasto} max={maxGasto} colorClass="bg-amber-400"/></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
    <ClientesSumidos isAdmin={isAdmin}/>
    </div>
  );
}

// ─── Clientes sumidos (dentro da aba Clientes) ───────────────────────────────
function linkWhatsApp(telefone) {
  const n = normalizarTelefone(telefone);
  return n ? `https://wa.me/${n}` : null;
}

function ClientesSumidos({ isAdmin }) {
  const [dias, setDias] = useState(180);
  const [rows, setRows] = useState(null);
  const { pode } = usePermissoes();
  const [gerando, setGerando] = useState(null);
  const [enviados, setEnviados] = useState({}); // cliente_id → código gerado nesta tela

  async function cupomRetorno(r) {
    setGerando(r.id);
    try {
      const { data } = await api.post(`/cupons/cliente/${r.id}/gerar`, { origem: 'retorno' });
      setEnviados(e => ({ ...e, [r.id]: data.cupom.codigo }));
      enviarWhatsApp(data.telefone, data.mensagem);
    } catch (e) {
      alert(e.response?.data?.erro || 'Erro ao gerar o cupom de retorno.');
    } finally { setGerando(null); }
  }

  useEffect(() => {
    setRows(null);
    api.get(`/relatorios/clientes-sumidos?dias=${dias}`)
      .then(r => setRows(r.data))
      .catch(() => setRows([]));
  }, [dias]);

  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="font-semibold text-slate-700 text-sm">Clientes sumidos</h3>
          <p className="text-xs text-slate-400">Sem nenhuma OS há mais de {dias} dias — bons para chamar com uma promoção.</p>
        </div>
        <select className="input-field no-print" style={{ width: 'auto' }} value={dias} onChange={e => setDias(Number(e.target.value))}>
          <option value={90}>90 dias</option>
          <option value={180}>6 meses</option>
          <option value={365}>1 ano</option>
        </select>
      </div>
      {rows === null ? <p className="text-center py-6 text-slate-400 text-sm">Carregando...</p>
        : rows.length === 0 ? <Vazio msg="Nenhum cliente sumido nesse prazo. 👍"/> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Cliente</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Última OS</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">OS feitas</th>
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Já gastou</th>}
                <th className="px-4 py-2.5 no-print"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map(r => {
                const wa = linkWhatsApp(r.telefone);
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-700">{r.nome}</p>
                      <p className="text-xs text-slate-400">{r.telefone || '—'}</p>
                    </td>
                    <td className="px-4 py-2.5 text-center text-xs text-slate-500">{dataBR(r.ultima_os)} <span className="text-slate-400">({r.dias} dias)</span></td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-700 hidden sm:table-cell">{r.total_os}</td>
                    {isAdmin && <td className="px-4 py-2.5 text-right font-semibold text-blue-700">{fmt.moeda(r.total_gasto)}</td>}
                    <td className="px-4 py-2.5 text-right no-print whitespace-nowrap">
                      {pode('cupons', 'criar') && (
                        enviados[r.id]
                          ? <span className="text-xs font-mono text-emerald-700 mr-3">✓ {enviados[r.id]}</span>
                          : <button onClick={() => cupomRetorno(r)} disabled={gerando === r.id}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-600 hover:underline mr-3">
                              🎁 {gerando === r.id ? 'Gerando...' : 'Cupom de retorno'}
                            </button>
                      )}
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline">
                          <MessageCircle size={13}/> WhatsApp
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Aba: Evolução (12 meses) ─────────────────────────────────────────────────
function AbaEvolucao({ dados }) {
  const ev = dados.evolucao;
  if (!ev) return <Vazio/>;
  const meses = ev.meses;
  const max = Math.max(...meses.map(m => Math.max(m.faturamento, m.lucro_bruto)), 1);
  const comDados = meses.filter(m => m.faturamento > 0);
  const media = comDados.length ? comDados.reduce((s, m) => s + m.faturamento, 0) / comDados.length : 0;
  const melhor = comDados.reduce((b, m) => (!b || m.faturamento > b.faturamento ? m : b), null);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <KPI label="Faturamento (12 meses)" value={fmt.moeda(meses.reduce((s, m) => s + m.faturamento, 0))} icon={DollarSign} color="bg-blue-600"/>
        <KPI label="Média dos meses com venda" value={fmt.moeda(media)} icon={TrendingUp} color="bg-indigo-600" sub={`${comDados.length} de 12 meses`}/>
        <KPI label="Melhor mês" value={melhor ? melhor.nome : '—'} icon={Star} color="bg-amber-500" sub={melhor ? fmt.moeda(melhor.faturamento) : ''}/>
      </div>

      <div className="card">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <h3 className="font-semibold text-slate-700 text-sm">Faturamento × Lucro bruto — últimos 12 meses</h3>
          <div className="flex gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-blue-500 inline-block"/> Faturamento</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block"/> Lucro bruto</span>
          </div>
        </div>
        <div className="flex items-end gap-1 sm:gap-2 h-48">
          {meses.map(m => (
            <div key={m.mes} className="flex-1 flex flex-col items-center justify-end h-full min-w-0"
                 title={`${m.nome}${m.periodo ? ` (${m.periodo})` : ''}\nFaturamento: ${fmt.moeda(m.faturamento)}\nLucro bruto: ${fmt.moeda(m.lucro_bruto)}\nOS: ${m.finalizadas}`}>
              <div className="flex items-end gap-0.5 w-full justify-center h-full">
                <div className="bg-blue-500 rounded-t w-1/2 max-w-[18px]" style={{ height: `${m.faturamento / max * 100}%` }}/>
                <div className="bg-emerald-500 rounded-t w-1/2 max-w-[18px]" style={{ height: `${Math.max(0, m.lucro_bruto) / max * 100}%` }}/>
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-1 sm:gap-2 mt-1">
          {meses.map(m => <span key={m.mes} className="flex-1 text-center text-[10px] text-slate-500 truncate">{m.nome}</span>)}
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Mês</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">OS pagas</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Faturamento</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-amber-600 hidden sm:table-cell">Custo</th>
                <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600">Lucro bruto</th>
                {ev.despesas_fixas_mensal > 0 && <th className="text-right px-4 py-2.5 text-xs font-semibold text-teal-600 hidden md:table-cell">Lucro líquido</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {[...meses].reverse().map(m => (
                <tr key={m.mes} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-medium text-slate-700 text-xs">{m.nome}{m.periodo && <span className="block text-[10px] font-normal text-slate-400">{m.periodo}</span>}</td>
                  <td className="px-4 py-2 text-center text-slate-600">{m.finalizadas}</td>
                  <td className="px-4 py-2 text-right text-xs font-semibold">{fmt.moeda(m.faturamento)}</td>
                  <td className="px-4 py-2 text-right text-xs text-amber-700 hidden sm:table-cell">{fmt.moeda(m.custo)}</td>
                  <td className="px-4 py-2 text-right"><LucroCell v={m.lucro_bruto}/></td>
                  {ev.despesas_fixas_mensal > 0 && <td className="px-4 py-2 text-right hidden md:table-cell"><LucroCell v={m.lucro_liquido}/></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ev.despesas_fixas_mensal > 0 && (
          <p className="px-5 py-2 text-xs text-slate-400 border-t">Lucro líquido usa o aluguel + luz atuais ({fmt.moeda(ev.despesas_fixas_mensal)}/mês) nos meses a partir de {dataBR(INICIO_LOJA)}, quando a loja abriu no ponto.</p>
        )}
      </div>
    </div>
  );
}

// ─── Aba: Operacional ─────────────────────────────────────────────────────────
const DIAS_PARADA = 13;   // dias de loja aberta (uns 15 dias corridos)
const DICA_ETAPA = {
  orcamento: 'em orçamento, aguardando aprovação',
  aberto: 'na fila, antes de começar',
  em_andamento: 'tempo de bancada',
  aguardando_peca: 'esperando a peça chegar',
  aguardando_cliente: 'esperando o cliente aprovar/responder',
  finalizado: 'pronto, esperando o cliente buscar',
  aguardando_pagamento: 'esperando o cliente pagar',
};

function TempoPorEtapa({ porEtapa, osComHistorico }) {
  const max = Math.max(...porEtapa.map(e => e.media), 0.01);
  return (
    <div className="card">
      <h3 className="font-semibold text-slate-700 text-sm">Tempo médio em cada etapa</h3>
      <p className="text-xs text-slate-400 mb-3">
        OS finalizadas no período com histórico de status ({osComHistorico}). O histórico começou a ser gravado agora — vale para as OS daqui pra frente.
      </p>
      {porEtapa.length === 0 ? (
        <p className="text-sm text-slate-400">Ainda sem dados — aparece conforme as OS novas forem passando pelas etapas.</p>
      ) : (
        <div className="space-y-2.5">
          {porEtapa.map(e => (
            <div key={e.status}>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">
                  {STATUS_LABELS[e.status] || e.status}
                  <span className="text-xs text-slate-400"> — {DICA_ETAPA[e.status] || ''} ({e.os} OS)</span>
                </span>
                <span className="font-semibold text-slate-700">{textoHoras(e.media * HORAS_DIA)}</span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full mt-1">
                <div className={`h-full rounded-full ${e.status === 'em_andamento' ? 'bg-blue-500' : 'bg-amber-400'}`} style={{ width: `${e.media / max * 100}%` }}/>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AbaOperacional({ dados }) {
  const { reparo, em_aberto, esperando, por_etapa, os_com_historico } = dados.operacional;
  const paradas = em_aberto.filter(o => o.dias_aberta >= DIAS_PARADA);
  const dias = v => v == null ? '—' : v < 1 ? 'menos de 1 dia' : `${v.toFixed(1).replace('.', ',')} dias`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI label="Tempo médio de reparo" value={dias(reparo.media)} icon={Clock} color="bg-blue-600" sub="dias de trabalho, sem a espera do cliente"/>
        <KPI label="Mais rápido" value={dias(reparo.minimo)} icon={TrendingUp} color="bg-emerald-600"/>
        <KPI label="Mais demorado" value={dias(reparo.maximo)} icon={TrendingDown} color="bg-amber-500"/>
        <KPI label="Em aberto com a loja" value={em_aberto.length} icon={Activity} color={paradas.length ? 'bg-red-600' : 'bg-slate-500'}
             sub={(paradas.length ? `${paradas.length} há ${DIAS_PARADA}+ dias` : 'nenhuma parada') + (esperando.length ? ` · mais ${esperando.length} esperando o cliente` : '')}/>
      </div>
      {reparo.ignoradas > 0 && (
        <p className="text-xs text-slate-400">
          {reparo.ignoradas} OS ficaram fora da média porque a data de pagamento é anterior à de entrada (foram lançadas no sistema depois de entregues).
        </p>
      )}

      <TempoPorEtapa porEtapa={por_etapa} osComHistorico={os_com_historico}/>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-3 border-b bg-slate-50">
          <h3 className="font-semibold text-slate-700 text-sm">OS em aberto</h3>
          <p className="text-xs text-slate-400">Em vermelho: abertas há {DIAS_PARADA} dias ou mais. "Sem mexer" = dias desde a última alteração na OS. Só contam os dias em que a loja abre, sem a espera do cliente.</p>
        </div>
        {em_aberto.length === 0 ? <Vazio msg="Nenhuma OS em aberto. 👍"/> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">OS</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Cliente</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Equipamento</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Status</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Aberta há</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">No status atual</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Sem mexer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {em_aberto.map(o => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono text-xs"><Link to={`/ordens/${o.id}`} className="text-blue-700 hover:underline">{o.numero}</Link></td>
                    <td className="px-4 py-2 text-slate-700 text-xs">{o.cliente_nome}</td>
                    <td className="px-4 py-2 text-slate-500 text-xs hidden md:table-cell">{[o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ')}</td>
                    <td className="px-4 py-2"><span className={STATUS_COLORS[o.status]}>{STATUS_LABELS[o.status] || o.status}</span></td>
                    <td className={`px-4 py-2 text-center font-bold ${o.dias_aberta >= DIAS_PARADA ? 'text-red-600' : 'text-slate-700'}`}>{o.dias_aberta} d</td>
                    <td className="px-4 py-2 text-center text-xs text-slate-500 hidden sm:table-cell"
                        title={o.no_status_parcial ? 'Desde que o histórico começou a ser gravado — pode ser mais' : undefined}>
                      {o.dias_no_status == null ? '—' : `${o.no_status_parcial ? '≥ ' : ''}${o.dias_no_status} d`}
                    </td>
                    <td className="px-4 py-2 text-center text-xs text-slate-500 hidden sm:table-cell">{o.dias_sem_mexer} d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {esperando.length > 0 && (
        <div className="card p-0 overflow-hidden">
          <div className="px-5 py-3 border-b bg-slate-50">
            <h3 className="font-semibold text-slate-700 text-sm">Esperando o cliente</h3>
            <p className="text-xs text-slate-400">Dependem da resposta do cliente: não contam como paradas nem no tempo de reparo. Para corrigir a data, abra a OS e use a Linha do tempo.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">OS</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Cliente</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Equipamento</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Desde</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Esperando há</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Tempo da loja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {esperando.map(o => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono text-xs"><Link to={`/ordens/${o.id}`} className="text-blue-700 hover:underline">{o.numero}</Link></td>
                    <td className="px-4 py-2 text-slate-700 text-xs">{o.cliente_nome}</td>
                    <td className="px-4 py-2 text-slate-500 text-xs hidden md:table-cell">{[o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ')}</td>
                    <td className="px-4 py-2 text-center text-xs text-slate-500">{o.status_desde ? dataBR(o.status_desde) : '—'}</td>
                    <td className="px-4 py-2 text-center font-bold text-pink-700">{o.dias_no_status == null ? '—' : `${o.no_status_parcial ? '≥ ' : ''}${o.dias_no_status} d`}</td>
                    <td className="px-4 py-2 text-center text-xs text-slate-500 hidden sm:table-cell">{o.dias_aberta} d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Aba: Equipamentos ────────────────────────────────────────────────────────
function TabelaEquip({ titulo, rows, isAdmin }) {
  const maxFat = Math.max(...rows.map(r => r.faturamento || 0), 1);
  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-5 py-3 border-b bg-slate-50"><h3 className="font-semibold text-slate-700 text-sm">{titulo}</h3></div>
      {rows.length === 0 ? <Vazio/> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Nome</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">OS</th>
                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 hidden sm:table-cell">Reparo médio</th>
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Faturamento</th>}
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 hidden md:table-cell">Ticket</th>}
                {isAdmin && <th className="text-right px-4 py-2.5 text-xs font-semibold text-emerald-600">Lucro</th>}
                {isAdmin && <th className="px-4 py-2.5 hidden xl:table-cell"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map(r => (
                <tr key={r.nome} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-medium text-slate-700 text-xs">{r.nome}</td>
                  <td className="px-4 py-2 text-center font-bold text-slate-700">{r.total_os}</td>
                  <td className="px-4 py-2 text-center text-xs text-slate-500 hidden sm:table-cell">{r.dias_reparo == null ? '—' : `${r.dias_reparo.toFixed(1).replace('.', ',')} d`}</td>
                  {isAdmin && <td className="px-4 py-2 text-right text-xs font-semibold">{fmt.moeda(r.faturamento)}</td>}
                  {isAdmin && <td className="px-4 py-2 text-right text-xs hidden md:table-cell">{fmt.moeda(r.ticket)}</td>}
                  {isAdmin && <td className="px-4 py-2 text-right"><LucroCell v={r.lucro}/></td>}
                  {isAdmin && <td className="px-4 py-2 hidden xl:table-cell"><BarInline value={r.faturamento} max={maxFat} colorClass="bg-sky-400"/></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AbaEquipamentos({ dados, isAdmin }) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400">Só OS finalizadas/entregues no período. Mostra quais equipamentos e marcas trazem mais resultado.</p>
      <TabelaEquip titulo="Por tipo de equipamento" rows={dados.equipamentos.por_tipo} isAdmin={isAdmin}/>
      <TabelaEquip titulo="Por marca" rows={dados.equipamentos.por_marca} isAdmin={isAdmin}/>
    </div>
  );
}

// ─── Exportar a aba atual para Excel (.csv) ───────────────────────────────────
function exportarAba(aba, dados, isAdmin, inicio, fim) {
  const $ = (titulo, fn) => [titulo, fn];
  const so = (cols) => cols.filter(Boolean);
  const valor = (titulo, fn) => isAdmin && $(titulo, fn);
  const custoOS = o => (o.custo_itens || 0) + (o.custo_mao_obra || 0);
  // Paga: entregue, ou sem reparo com análise cobrada (o servidor já troca o valor da OS sem reparo pelo da análise)
  const paga = o => o.status === 'entregue' || (o.status === 'sem_reparo' && o.valor_total > 0) || !!o.taxa_cancelada;
  const sufixo = `${inicio}_a_${fim}`;

  const colsOS = so([
    $('OS', o => o.numero), $('Cliente', o => o.cliente_nome),
    $('Equipamento', o => [o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ')),
    $('Status', o => STATUS_LABELS[o.status] || o.status), $('Técnico', o => o.tecnico_nome),
    $('Entrada', o => fmt.data(o.data_entrada)), $('Pago em', o => paga(o) ? dataBR(o.data_recebimento) : ''),
    // Dinheiro só nas OS pagas (Entregue, ou Sem reparo com análise cobrada): assim somar as colunas no Excel bate com o relatório.
    // OS ainda não pagas mostram o valor em "Previsto (não pago)"; cancelada e sem reparo ficam em branco.
    valor('Forma de pagamento', o => paga(o) ? o.forma_pagamento : ''), valor('Desconto (com cupom)', o => paga(o) ? (Number(o.desconto) || 0) + (Number(o.valor_cupom) || 0) : ''),
    valor('Total', o => paga(o) ? o.valor_total || 0 : ''), valor('Custo', o => paga(o) ? custoOS(o) : ''),
    valor('Lucro', o => paga(o) ? (o.valor_total || 0) - custoOS(o) : ''),
    valor('Previsto (não pago)', o => !paga(o) && !['cancelado','sem_reparo'].includes(o.status) && o.valor_total ? o.valor_total : ''),
    $('Motivo (cancelada ou sem reparo)', o => o.motivo_fim || ''),
  ]);
  const colsItens = qtd => so([
    $('Nome', r => r.nome), $('Categoria', r => r.categoria?.toLocaleUpperCase('pt-BR')), $('Quantidade', r => r[qtd]), $('Nº de OS', r => r.num_os),
    valor('Receita', r => r.receita_total), valor('Custo', r => r.custo_total), valor('Lucro', r => r.lucro_total),
  ]);
  const colsEquip = so([
    $('Agrupamento', r => r.grupo), $('Nome', r => r.nome), $('OS', r => r.total_os), $('Reparo médio (dias)', r => r.dias_reparo),
    valor('Faturamento', r => r.faturamento), valor('Ticket médio', r => r.ticket), valor('Lucro', r => r.lucro),
  ]);

  const mapa = {
    resumo: ['ordens-servico', colsOS, dados.periodo.ordens],
    lucro: ['lucro-por-os', colsOS, dados.periodo.ordens.filter(paga)],
    porDia: ['por-dia', so([
      $('Data', d => dataBR(d.dia)), $('Entraram', d => d.total_os), $('Pagas', d => d.pagas),
      valor('Faturamento', d => d.faturamento), valor('Custo', d => (d.custo_itens || 0) + (d.custo_mo || 0)),
      valor('Lucro', d => d.faturamento - (d.custo_itens || 0) - (d.custo_mo || 0)),
    ]), dados.porDia],
    servicos: ['servicos', colsItens('total_executado'), dados.servicosUsados],
    pecas: ['pecas', colsItens('total_usado'), dados.pecasUsadas],
    tecnicos: ['tecnicos', so([
      $('Técnico', r => r.tecnico), $('Total OS', r => r.total_os), $('Pagas', r => r.pagas), $('Concluídas', r => r.finalizadas),
      valor('Faturamento', r => r.faturamento), valor('Lucro', r => r.faturamento - r.custo_total),
    ]), dados.tecnicos],
    clientes: ['top-clientes', so([
      $('Cliente', r => r.nome), $('Telefone', r => r.telefone), $('OS', r => r.total_os),
      $('Última OS', r => fmt.data(r.ultima_os)), valor('Total gasto', r => r.total_gasto),
    ]), dados.topClientes],
    evolucao: ['evolucao-12-meses', [
      $('Mês', m => m.nome), $('OS pagas', m => m.finalizadas), $('Faturamento', m => m.faturamento),
      $('Custo', m => m.custo), $('Lucro bruto', m => m.lucro_bruto), $('Lucro líquido', m => m.lucro_liquido),
    ], dados.evolucao?.meses || []],
    operacional: ['os-em-aberto', [
      $('OS', o => o.numero), $('Cliente', o => o.cliente_nome), $('Status', o => STATUS_LABELS[o.status] || o.status),
      $('Técnico', o => o.tecnico_nome), $('Tempo da loja (dias)', o => o.dias_aberta), $('No status atual (dias)', o => o.dias_no_status),
      $('Sem mexer (dias)', o => o.dias_sem_mexer),
    ], [...dados.operacional.em_aberto, ...dados.operacional.esperando]],
    equipamentos: ['equipamentos', colsEquip, [
      ...dados.equipamentos.por_tipo.map(r => ({ ...r, grupo: 'Tipo' })),
      ...dados.equipamentos.por_marca.map(r => ({ ...r, grupo: 'Marca' })),
    ]],
  };
  const [nome, colunas, linhas] = mapa[aba];
  baixarCSV(aba === 'evolucao' || aba === 'operacional' ? `${nome}.csv` : `${nome}_${sufixo}.csv`, colunas, linhas);
}

// ─── Componente principal ─────────────────────────────────────────────────────
const TABS = [
  { id: 'resumo',    label: 'Resumo',    icon: BarChart2  },
  { id: 'lucro',     label: 'Lucro',     icon: DollarSign },
  { id: 'porDia',    label: 'Por Dia',   icon: Calendar   },
  { id: 'servicos',  label: 'Serviços',  icon: Wrench     },
  { id: 'pecas',     label: 'Peças',     icon: Package    },
  { id: 'tecnicos',  label: 'Técnicos',  icon: Users      },
  { id: 'clientes',  label: 'Clientes',  icon: Star       },
  { id: 'evolucao',  label: 'Evolução',  icon: LineChart, admin: true },
  { id: 'operacional', label: 'Operacional', icon: Activity },
  { id: 'equipamentos', label: 'Equipamentos', icon: Laptop },
];

const PERIODOS = [
  { id: 'hoje',  label: 'Hoje'      },
  { id: 'semana',label: 'Semana'    },
  { id: 'mes',   label: 'Mês (22→21)' },
  { id: 'trim',  label: 'Trimestre' },
  { id: 'ano',   label: 'Ano'       },
];

export default function Relatorios() {
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';
  // /relatorios?mei=2026 abre direto a parte do MEI naquele ano (o aviso do Painel usa esse link)
  const [parametros, setParametros] = useSearchParams();
  const verMei = isAdmin && !!parametros.get('mei');
  const hoje = isoLocal(new Date());
  const inicioMes = calcPeriodo('mes').i; // mês da loja: começa no dia 22

  const [inicio, setInicio] = useState(inicioMes);
  const [fim, setFim] = useState(hoje);
  const [periodoAtivo, setPeriodoAtivo] = useState('mes');
  const [aba, setAba] = useState('resumo');
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);

  // buscar aceita datas opcionais para evitar closure stale com setState assíncrono
  async function buscar(iniParam, fimParam, tipoParam) {
    const i = iniParam ?? inicio;
    const f = fimParam ?? fim;
    const ant = periodoAnterior(i, f, tipoParam ?? periodoAtivo);
    setCarregando(true);
    try {
      const q = `inicio=${i}&fim=${f}`;
      const [periodo, porDia, servicosUsados, pecasUsadas, tecnicos, topClientes, aReceber,
             evolucao, operacional, equipamentos] = await Promise.all([
        api.get(`/relatorios/periodo?${q}&tipo=${tipoParam ?? periodoAtivo}&ant_inicio=${ant.i}&ant_fim=${ant.f}`),
        api.get(`/relatorios/por-dia?${q}`),
        api.get(`/relatorios/servicos-usados?${q}`),
        api.get(`/relatorios/pecas-usadas?${q}`),
        api.get(`/relatorios/tecnicos?${q}`),
        api.get(`/relatorios/top-clientes?${q}`),
        isAdmin ? api.get('/relatorios/a-receber') : Promise.resolve({ data: null }),
        isAdmin ? api.get('/relatorios/evolucao') : Promise.resolve({ data: null }),
        api.get(`/relatorios/operacional?${q}`),
        api.get(`/relatorios/equipamentos?${q}`),
      ]);
      setDados({
        inicio: i, fim: f, tipo: tipoParam ?? periodoAtivo,
        aReceber: aReceber.data,
        evolucao: evolucao.data,
        operacional: operacional.data,
        equipamentos: equipamentos.data,
        periodo: periodo.data,
        porDia: porDia.data,
        servicosUsados: servicosUsados.data,
        pecasUsadas: pecasUsadas.data,
        tecnicos: tecnicos.data,
        topClientes: topClientes.data,
      });
    } catch (e) {
      alert('Erro ao carregar relatório.');
    } finally {
      setCarregando(false);
    }
  }

  // Botões rápidos: atualiza estado E já gera o relatório automaticamente
  function selecionarPeriodo(tipo) {
    const p = calcPeriodo(tipo);
    if (p) {
      setInicio(p.i);
      setFim(p.f);
      setPeriodoAtivo(tipo);
      buscar(p.i, p.f, tipo);   // passa as datas diretamente — não depende do setState
    } else {
      setPeriodoAtivo(tipo);
    }
  }

  // /relatorios?tipo=mes  ou  ?de=2026-11-22&ate=2026-12-21 (assistente de voz): já gera o relatório e limpa o endereço
  useEffect(() => {
    const tipo = parametros.get('tipo'), de = parametros.get('de'), ate = parametros.get('ate');
    if (!tipo && !(de && ate)) return;
    setAba('resumo');
    if (tipo) selecionarPeriodo(tipo); else { setInicio(de); setFim(ate); setPeriodoAtivo('custom'); buscar(de, ate, 'custom'); }
    setParametros({}, { replace: true });
  }, [parametros]);

  // Label do período para impressão
  // Vale o período do relatório que está na tela, e não as datas digitadas que ainda não foram buscadas
  const pTipo = dados?.tipo ?? periodoAtivo, pInicio = dados?.inicio ?? inicio, pFim = dados?.fim ?? fim;
  const nomePeriodo = pTipo !== 'custom' ? PERIODOS.find(p => p.id === pTipo)?.label : '';
  const labelPeriodo = [nomePeriodo, pTipo !== 'hoje' && `${fmt.data(pInicio)} – ${fmt.data(pFim)}`].filter(Boolean).join(' · ');

  if (verMei) return (
    <div className="space-y-4 max-w-6xl">
      <h1 className="titulo-metal"><FileText size={22}/> MEI e contador</h1>
      <MeiContador anoInicial={parametros.get('mei')} onVoltar={() => setParametros({})}/>
    </div>
  );

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between flex-wrap gap-3 no-print">
        <h1 className="titulo-metal">
          <BarChart2 size={22}/> Relatórios
        </h1>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <button onClick={() => setParametros({ mei: String(new Date().getFullYear()) })} className="btn-secondary" title="Teto do MEI e documento para a declaração anual">
              <FileText size={15}/> MEI e contador
            </button>
          )}
          {dados && (<>
            <button onClick={() => exportarAba(aba, dados, isAdmin, dados.inicio, dados.fim)} className="btn-secondary"
                    title="Baixa a tabela da aba aberta em um arquivo que abre no Excel">
              <Download size={15}/> Exportar Excel
            </button>
            <button onClick={() => window.print()} className="btn-secondary">
              <Printer size={15}/> Imprimir
            </button>
          </>)}
        </div>
      </div>

      {isAdmin && <MeiAviso onAbrir={ano => setParametros({ mei: String(ano) })}/>}

      {/* Filtros de período */}
      <div className="card space-y-3 no-print">
        {/* Atalhos rápidos */}
        <div className="flex flex-wrap gap-2">
          {PERIODOS.map(p => (
            <button key={p.id}
              onClick={() => selecionarPeriodo(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${periodoAtivo === p.id ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'}`}
            >{p.label}</button>
          ))}
          <button onClick={() => setPeriodoAtivo('custom')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${periodoAtivo === 'custom' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'}`}
          >Personalizado</button>
        </div>
        {/* Inputs de data */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3">
            <div>
              <label className="label">DE</label>
              <input type="date" className="input-field" style={{width:'auto',maxWidth:'100%'}} value={inicio} onChange={e => { setInicio(e.target.value); setPeriodoAtivo('custom'); }}/>
            </div>
            <div>
              <label className="label">ATÉ</label>
              <input type="date" className="input-field" style={{width:'auto',maxWidth:'100%'}} value={fim} onChange={e => { setFim(e.target.value); setPeriodoAtivo('custom'); }}/>
            </div>
          </div>
          <button onClick={() => buscar()} disabled={carregando} className="btn-primary" style={{alignSelf:'flex-start'}}>
            <Search size={15}/> {carregando ? 'Carregando...' : 'Gerar relatório'}
          </button>
        </div>
      </div>

      {/* Estado vazio */}
      {!dados && !carregando && (
        <div className="text-center py-16 text-slate-400">
          <BarChart2 size={48} className="mx-auto mb-3 opacity-30"/>
          <p className="font-medium">Selecione o período e clique em "Gerar relatório"</p>
          <p className="text-sm mt-1">Use os atalhos: Hoje, Semana, Mês, Trimestre ou Ano</p>
        </div>
      )}

      {dados && (
        <>
          {/* Período ativo — impresso */}
          <p className="hidden print:block text-sm text-slate-500 mb-2">
            Período: <strong>{labelPeriodo}</strong> — DELTATECHPHB Assistência Técnica
          </p>

          {/* Abas */}
          <div className="no-print">
            <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl">
              {TABS.filter(t => !t.admin || isAdmin).map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.id} onClick={() => setAba(t.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${aba === t.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Icon size={13}/> {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conteúdo da aba */}
          <div>
            {aba === 'resumo'   && <AbaResumo   dados={dados} isAdmin={isAdmin} onMetaSalva={() => buscar(dados.inicio, dados.fim)}/>}
            {aba === 'lucro'    && (isAdmin ? <AbaLucro    dados={dados}/> : <div className="text-center py-12 text-slate-400"><Lock size={32} className="mx-auto mb-2 opacity-30"/><p>Disponível apenas para administradores.</p></div>)}
            {aba === 'porDia'   && <AbaPorDia   dados={dados} isAdmin={isAdmin}/>}
            {aba === 'servicos' && <AbaServicos dados={dados} isAdmin={isAdmin}/>}
            {aba === 'pecas'    && <AbaPecas    dados={dados} isAdmin={isAdmin}/>}
            {aba === 'tecnicos' && <AbaTecnicos dados={dados} isAdmin={isAdmin}/>}
            {aba === 'clientes' && <AbaClientes dados={dados} isAdmin={isAdmin}/>}
            {aba === 'evolucao' && isAdmin && <AbaEvolucao dados={dados}/>}
            {aba === 'operacional' && <AbaOperacional dados={dados}/>}
            {aba === 'equipamentos' && <AbaEquipamentos dados={dados} isAdmin={isAdmin}/>}
          </div>
        </>
      )}
    </div>
  );
}
