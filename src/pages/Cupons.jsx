import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAbrirNovo } from '../utils/abrirNovo';
import {
  TicketPercent, Plus, Layers, Search, Copy, Edit2, Trash2, Pause, Play, Users, X, Save,
  Cake, Settings2, TrendingUp, MessageCircle, Check, Download, Gift,
} from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS } from '../utils/api';
import { usePermissoes } from '../context/PermissoesContext';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import { esc } from '../utils/escaparHtml';
import { normalizar } from '../utils/texto';
import { periodoDe, limitesPeriodo } from '../servidor/previsao.js';
import { baixarCSV } from '../utils/csv';
import { SITUACAO, ORIGEM, APLICA_SOBRE, RESTRICAO, enviarWhatsApp, copiarTexto } from '../utils/cupons';
import CodigoBarras, { svgCodigoBarras } from '../components/CodigoBarras';
import { barras as barrasCode128 } from '../utils/code128';
import { Printer, Maximize2 } from 'lucide-react';

const p2 = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const dataBR = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const erroDe = (e, padrao = 'Erro ao salvar.') => e?.response?.data?.erro || padrao;

// ─── Componentes de formulário (fora da página para não perder o foco) ───────
function Campo({ label, children, dica, span }) {
  return (
    <div className={span === 2 ? 'sm:col-span-2' : ''}>
      <label className="label">{label}</label>
      {children}
      {dica && <p className="text-[11px] text-slate-400 mt-1">{dica}</p>}
    </div>
  );
}

function Interruptor({ ativo, onChange, rotulo }) {
  return (
    <button type="button" onClick={() => onChange(!ativo)} className="flex items-center gap-2 text-sm text-slate-700">
      <span className={`w-11 h-6 rounded-full relative transition-colors ${ativo ? 'bg-blue-600' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${ativo ? 'left-5' : 'left-0.5'}`} />
      </span>
      {rotulo}
    </button>
  );
}

function Modal({ titulo, icone: Icone = TicketPercent, onFechar, children, largura = 'max-w-2xl' }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center p-4 overflow-y-auto" onClick={onFechar}>
      <div className={`bg-white rounded-2xl w-full ${largura} shadow-2xl my-6`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Icone size={18} className="text-blue-700" />{titulo}</h2>
          <button onClick={onFechar} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><X size={18} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

// Escolha de cliente com busca (para cupom exclusivo)
function EscolherCliente({ clientes, valor, onChange }) {
  const [busca, setBusca] = useState('');
  const atual = clientes.find(c => String(c.id) === String(valor));
  const filtrados = useMemo(() => {
    const b = normalizar(busca);
    return (b ? clientes.filter(c => normalizar(c.nome).includes(b) || String(c.telefone || '').includes(busca)) : clientes).slice(0, 30);
  }, [busca, clientes]);
  if (atual) {
    return (
      <div className="flex items-center justify-between input-field">
        <span className="truncate">{atual.nome}</span>
        <button type="button" onClick={() => onChange('')} className="text-slate-400 hover:text-red-500"><X size={14} /></button>
      </div>
    );
  }
  return (
    <div>
      <input className="input-field" placeholder="Buscar cliente por nome ou telefone..." value={busca} onChange={e => setBusca(e.target.value)} />
      {busca && (
        <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto divide-y">
          {filtrados.length === 0 && <p className="text-xs text-slate-400 p-2">Nenhum cliente encontrado.</p>}
          {filtrados.map(c => (
            <button type="button" key={c.id} onClick={() => { onChange(c.id); setBusca(''); }} className="w-full text-left px-3 py-1.5 text-sm hover:bg-blue-50">
              {c.nome} {c.telefone && <span className="text-xs text-slate-400">· {c.telefone}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Campos de regras usados no cupom avulso e no lote
function CamposRegras({ form, set, clientes, semRestricaoCliente }) {
  return (
    <>
      <Campo label="Tipo de desconto">
        <div className="grid grid-cols-2 gap-2">
          {[['percentual', 'Porcentagem (%)'], ['fixo', 'Valor fixo (R$)']].map(([v, l]) => (
            <button type="button" key={v} onClick={() => set('tipo', v)}
              className={`py-2 rounded-lg text-sm font-medium border ${form.tipo === v ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-300'}`}>{l}</button>
          ))}
        </div>
      </Campo>
      <Campo label={form.tipo === 'percentual' ? 'Desconto (%)' : 'Desconto (R$)'}>
        <input type="number" min="0" step="0.01" max={form.tipo === 'percentual' ? 100 : undefined} className="input-field"
          value={form.valor} onChange={e => set('valor', e.target.value)} onFocus={e => e.target.select()} />
      </Campo>
      <Campo label="Aplica sobre">
        <select className="input-field" value={form.aplica_sobre} onChange={e => set('aplica_sobre', e.target.value)}>
          {Object.entries(APLICA_SOBRE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Campo>
      {form.tipo === 'percentual' ? (
        <Campo label="Desconto máximo (R$)" dica="Vazio = sem teto. Ex.: 10%, mas no máximo R$ 50.">
          <input type="number" min="0" step="0.01" className="input-field" value={form.desconto_maximo ?? ''} onChange={e => set('desconto_maximo', e.target.value)} />
        </Campo>
      ) : <div className="hidden sm:block" />}
      <Campo label="Valor mínimo da OS (R$)" dica="Vazio = qualquer valor.">
        <input type="number" min="0" step="0.01" className="input-field" value={form.valor_minimo ?? ''} onChange={e => set('valor_minimo', e.target.value)} />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Válido de">
          <input type="date" className="input-field" value={form.data_inicio ?? ''} onChange={e => set('data_inicio', e.target.value)} />
        </Campo>
        <Campo label="Até">
          <input type="date" className="input-field" value={form.data_fim ?? ''} onChange={e => set('data_fim', e.target.value)} />
        </Campo>
      </div>
      <Campo label="Limite de usos (total)" dica="Vazio = ilimitado.">
        <input type="number" min="1" step="1" className="input-field" value={form.limite_total ?? ''} onChange={e => set('limite_total', e.target.value)} />
      </Campo>
      <Campo label="Limite por cliente" dica="Vazio = ilimitado.">
        <input type="number" min="1" step="1" className="input-field" value={form.limite_por_cliente ?? ''} onChange={e => set('limite_por_cliente', e.target.value)} />
      </Campo>
      {!semRestricaoCliente && (
        <>
          <Campo label="Quem pode usar">
            <select className="input-field" value={form.restricao} onChange={e => set('restricao', e.target.value)}>
              {Object.entries(RESTRICAO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Campo>
          {form.restricao === 'cliente' ? (
            <Campo label="Cliente">
              <EscolherCliente clientes={clientes} valor={form.cliente_id} onChange={v => set('cliente_id', v)} />
            </Campo>
          ) : <div className="hidden sm:block" />}
        </>
      )}
    </>
  );
}

// ─── Ticket estilo ingresso de cinema (azul metálico) ────────────────────────
const ESTILO_TICKET = `
  .tk { position: relative; display: flex; height: 124px; border-radius: 12px; overflow: hidden; color: #fff;
        box-shadow: 0 4px 14px -6px rgba(15, 23, 42, .45); transition: transform .15s ease, box-shadow .15s ease; }
  .tk:hover { transform: translateY(-2px); box-shadow: 0 10px 22px -8px rgba(15, 23, 42, .55); }
  .tk-pct  { background: linear-gradient(115deg, #0b1f4d 0%, #1d4ed8 38%, #5b8def 50%, #1d4ed8 62%, #0b1f4d 100%); }
  .tk-fixo { background: linear-gradient(115deg, #0f172a 0%, #1e3a8a 38%, #64748b 50%, #1e3a8a 62%, #0f172a 100%); }
  .tk-off  { background: linear-gradient(115deg, #334155 0%, #64748b 45%, #94a3b8 50%, #64748b 55%, #334155 100%); filter: saturate(.6); opacity: .72; }
  .tk::after { content: ""; position: absolute; inset: 0; pointer-events: none;
               background: linear-gradient(100deg, transparent 30%, rgba(255,255,255,.26) 45%, transparent 60%); }
  .tk-main { flex: 1; min-width: 0; position: relative; padding: 9px 12px 8px 14px; display: flex; flex-direction: column; }
  .tk-main::before { content: ""; position: absolute; inset: 5px; border: 1px solid rgba(255,255,255,.26); border-radius: 8px; pointer-events: none; }
  .tk-valor { font-family: Impact, Haettenschweiler, 'Arial Narrow Bold', 'Arial Black', sans-serif; font-weight: 400;
              letter-spacing: .5px; line-height: .9; text-shadow: 0 2px 6px rgba(0,0,0,.4); }
  .tk-perf { width: 0; border-left: 2px dashed rgba(255,255,255,.55); position: relative; }
  .tk-perf::before, .tk-perf::after { content: ""; position: absolute; left: -11px; width: 20px; height: 20px; border-radius: 50%;
                                      background: var(--content-bg, #f1f5f9); z-index: 2; }
  .tk-perf::before { top: -10px; } .tk-perf::after { bottom: -10px; }
  .tk-stub { width: 74px; flex-shrink: 0; position: relative; background: rgba(5,15,40,.35);
             display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; cursor: pointer; }
  .tk-stub:hover { background: rgba(5,15,40,.5); }
  .tk-cod { writing-mode: vertical-rl; transform: rotate(180deg); font-family: ui-monospace, Consolas, monospace;
            font-size: 11px; font-weight: 700; letter-spacing: .1em; max-height: 92px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .tk-btn { padding: 4px; border-radius: 6px; color: #dbeafe; } .tk-btn:hover { background: rgba(255,255,255,.16); color: #fff; }
`;

// Código de barras REAL (Code 128) no canhoto: ajusta a espessura para caber na altura do ticket
function BarrasCanhoto({ codigo }) {
  const b = barrasCode128(String(codigo));
  if (!b) return null;
  const modulo = Math.min(1, 86 / b.total);
  return (
    <div className="rounded-[3px] overflow-hidden shadow-sm">
      <CodigoBarras valor={codigo} vertical altura={16} modulo={modulo} />
    </div>
  );
}

// Janela com o código grande: dá para ler com leitor (na tela ou impresso) e imprimir
function ModalCodigo({ cupom, empresa, onFechar }) {
  const [copiado, setCopiado] = useState(false);
  const desconto = cupom.tipo === 'fixo' ? `R$ ${numBR(cupom.valor)}` : `${numBR(cupom.valor)}%`;
  const validade = cupom.data_fim ? `Válido até ${dataBR(cupom.data_fim)}` : 'Sem prazo de validade';

  function imprimir() {
    const w = window.open('', '_blank', 'width=420,height=520');
    if (!w) return alert('O navegador bloqueou a janela de impressão. Libere pop-ups para este endereço.');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Cupom ${esc(cupom.codigo)}</title>
      <style>body{font-family:Arial,sans-serif;text-align:center;padding:16px;color:#000}
      .c{border:2px dashed #000;border-radius:10px;padding:14px;max-width:320px;margin:0 auto}
      .e{font-size:12px;letter-spacing:2px;font-weight:700}.v{font-family:Impact,'Arial Black',sans-serif;font-size:44px;margin:6px 0}
      .k{font-family:Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:2px;margin-top:4px}.p{font-size:11px;margin-top:6px}
      @page{margin:8mm}</style></head><body><div class="c">
      <div class="e">${esc(empresa.toUpperCase())} · CUPOM DE DESCONTO</div>
      <div class="v">${desconto} OFF</div>
      ${svgCodigoBarras(cupom.codigo, { altura: 60, modulo: 2 })}
      <div class="k">${esc(cupom.codigo)}</div>
      <div class="p">${cupom.descricao ? esc(cupom.descricao) + ' · ' : ''}${validade}</div>
      </div><script>window.onload=function(){window.print();setTimeout(function(){window.close()},300)}<\/script></body></html>`);
    w.document.close();
  }

  return (
    <Modal titulo={`Cupom ${cupom.codigo}`} onFechar={onFechar} largura="max-w-md">
      <div className="text-center space-y-3">
        <p className="text-sm text-slate-500">{desconto} OFF · {validade}</p>
        <div className="inline-block p-3 bg-white border rounded-xl">
          <CodigoBarras valor={cupom.codigo} altura={80} modulo={2} texto />
        </div>
        <p className="text-xs text-slate-400">Na OS, clique no campo "Cupom" e passe o leitor: o código entra e é aplicado sozinho.</p>
        <div className="flex justify-center gap-2 pt-1">
          <button className="btn-secondary" onClick={async () => { await copiarTexto(cupom.codigo); setCopiado(true); setTimeout(() => setCopiado(false), 1500); }}>
            {copiado ? <><Check size={15} />Copiado</> : <><Copy size={15} />Copiar código</>}
          </button>
          <button className="btn-primary" onClick={imprimir}><Printer size={15} />Imprimir cupom</button>
        </div>
      </div>
    </Modal>
  );
}

const numBR = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function TicketCupom({ c, empresa, onVerCodigo, onUsos, onWhatsApp, onAlternar, onEditar, onExcluir, pode }) {
  const sit = SITUACAO[c.situacao] || SITUACAO.ativo;
  const dono = c.cliente_nome || c.indicador_nome;
  const valendo = c.situacao === 'ativo' || c.situacao === 'agendado';
  const classe = !valendo ? 'tk-off' : c.tipo === 'fixo' ? 'tk-fixo' : 'tk-pct';
  // Detalhes curtos da regra (o desconto já está grande no ticket)
  const regras = [
    c.aplica_sobre !== 'total' && APLICA_SOBRE[c.aplica_sobre]?.toLowerCase(),
    c.desconto_maximo && `até ${fmt.moeda(c.desconto_maximo)}`,
    c.valor_minimo && `OS acima de ${fmt.moeda(c.valor_minimo)}`,
    c.restricao === 'novos' && 'clientes novos',
    dono && (c.origem === 'indicacao' ? `indicação de ${dono}` : `exclusivo de ${dono}`),
  ].filter(Boolean);
  const validade = c.data_fim ? `até ${dataBR(c.data_fim)}` : c.data_inicio ? `a partir de ${dataBR(c.data_inicio)}` : 'sem prazo';

  return (
    <div className={`tk ${classe}`}>
      <div className="tk-main">
        <div className="flex items-center justify-between gap-2 relative">
          <span className="text-[10px] font-semibold tracking-[0.16em] text-blue-200 uppercase truncate">
            {empresa} · {ORIGEM[c.origem] || c.origem}
          </span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${sit.cls}`}>{sit.label}</span>
        </div>

        <div className="flex items-baseline gap-1.5 mt-1 relative">
          {c.tipo === 'fixo' && <span className="tk-valor text-lg text-blue-100">R$</span>}
          <span className="tk-valor text-[38px]">{numBR(c.valor)}{c.tipo === 'percentual' && '%'}</span>
          <span className="tk-valor text-base tracking-[0.2em] text-blue-100 ml-0.5">OFF</span>
        </div>

        <p className="text-[11px] text-blue-50/90 truncate relative mt-0.5" title={[c.descricao, ...regras].filter(Boolean).join(' · ')}>
          {[c.descricao || c.lote, ...regras].filter(Boolean).join(' · ') || ' '}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 relative">
          <button onClick={onUsos} className="text-[11px] text-blue-100 hover:text-white flex items-center gap-1 truncate" title="Ver usos">
            <Users size={12} />{c.usos}{c.limite_total ? `/${c.limite_total}` : ''}
            {c.total_descontado > 0 && <span> · −{fmt.moeda(c.total_descontado)}</span>}
            <span className="text-blue-200/80"> · {validade}</span>
          </button>
          <div className="flex items-center shrink-0">
            {dono && (pode('cupons', 'criar') || pode('cupons', 'visualizar')) && (
              <button onClick={onWhatsApp} title="Enviar pelo WhatsApp" className="tk-btn"><MessageCircle size={14} /></button>
            )}
            {pode('cupons', 'editar') && (
              <>
                <button onClick={onAlternar} title={c.ativo ? 'Pausar' : 'Ativar'} className="tk-btn">{c.ativo ? <Pause size={14} /> : <Play size={14} />}</button>
                <button onClick={onEditar} title="Editar" className="tk-btn"><Edit2 size={14} /></button>
              </>
            )}
            {pode('cupons', 'excluir') && c.usos === 0 && (
              <button onClick={onExcluir} title="Excluir" className="tk-btn hover:!text-red-200"><Trash2 size={14} /></button>
            )}
          </div>
        </div>
      </div>

      <div className="tk-perf" />

      <button className="tk-stub" onClick={onVerCodigo} title="Ver código de barras grande, copiar ou imprimir">
        <div className="flex items-center gap-1.5">
          <span className="tk-cod">{c.codigo}</span>
          <BarrasCanhoto codigo={c.codigo} />
        </div>
        <span className="text-[10px] text-blue-100 flex items-center gap-1"><Maximize2 size={10} />ampliar</span>
      </button>
    </div>
  );
}

const CUPOM_VAZIO = {
  codigo: '', descricao: '', tipo: 'percentual', valor: 10, aplica_sobre: 'total', desconto_maximo: '', valor_minimo: '',
  data_inicio: '', data_fim: '', limite_total: '', limite_por_cliente: '', restricao: 'todos', cliente_id: '', ativo: true,
};

function FormCupom({ inicial, clientes, onFechar, onSalvo }) {
  const [form, setForm] = useState(() => inicial
    ? { ...CUPOM_VAZIO, ...Object.fromEntries(Object.entries(inicial).map(([k, v]) => [k, v ?? ''])), ativo: !!inicial.ativo }
    : CUPOM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const usado = inicial?.usos > 0;

  async function gerar() {
    const { data } = await api.post('/cupons/gerar-codigo', { prefixo: form.codigo.split('-')[0] || 'DT' });
    set('codigo', data.codigo);
  }

  async function salvar(e) {
    e.preventDefault();
    setSalvando(true);
    try {
      if (inicial) await api.put(`/cupons/${inicial.id}`, form);
      else await api.post('/cupons', form);
      onSalvo();
    } catch (err) { alert(erroDe(err)); }
    finally { setSalvando(false); }
  }

  return (
    <Modal titulo={inicial ? `Editar cupom ${inicial.codigo}` : 'Novo cupom'} onFechar={onFechar}>
      <form onSubmit={salvar} className="grid sm:grid-cols-2 gap-4">
        <Campo label="Código" dica={usado ? 'Cupom já usado: o código não pode mudar.' : 'Letras, números, - ou _. Ex.: NATAL10'}>
          <div className="flex gap-2">
            <input className="input-field font-mono uppercase" value={form.codigo} disabled={usado} required
              onChange={e => set('codigo', e.target.value.toUpperCase().replace(/\s/g, ''))} placeholder="NATAL10" />
            {!usado && <button type="button" onClick={gerar} className="btn-secondary whitespace-nowrap">Gerar</button>}
          </div>
        </Campo>
        <Campo label="Descrição interna" dica="Aparece nos relatórios. Ex.: Campanha Black Friday">
          <input className="input-field" value={form.descricao} onChange={e => set('descricao', e.target.value)} />
        </Campo>
        <CamposRegras form={form} set={set} clientes={clientes} semRestricaoCliente={inicial?.origem === 'indicacao'} />
        <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t">
          <Interruptor ativo={form.ativo} onChange={v => set('ativo', v)} rotulo={form.ativo ? 'Cupom ativo' : 'Cupom pausado'} />
          <div className="flex gap-2">
            <button type="button" onClick={onFechar} className="btn-secondary">Cancelar</button>
            <button disabled={salvando} className="btn-primary"><Save size={15} />{salvando ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function FormLote({ clientes, onFechar, onSalvo }) {
  const [form, setForm] = useState({ ...CUPOM_VAZIO, quantidade: 20, prefixo: 'PROMO', lote: '', limite_total: 1, restricao: 'todos' });
  const [resultado, setResultado] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function gerar(e) {
    e.preventDefault();
    setSalvando(true);
    try {
      const { data } = await api.post('/cupons/lote', form);
      setResultado(data);
      onSalvo();
    } catch (err) { alert(erroDe(err)); }
    finally { setSalvando(false); }
  }

  if (resultado) {
    return (
      <Modal titulo={`${resultado.quantidade} cupons gerados`} icone={Layers} onFechar={onFechar}>
        <p className="text-sm text-slate-500 mb-3">Lote <strong>{resultado.lote}</strong>. Cada código é único.</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto p-3 bg-slate-50 rounded-lg border font-mono text-sm">
          {resultado.codigos.map(c => <span key={c}>{c}</span>)}
        </div>
        <div className="flex flex-wrap gap-2 justify-end mt-4">
          <button onClick={() => copiarTexto(resultado.codigos.join('\n')).then(() => alert('Códigos copiados.'))} className="btn-secondary"><Copy size={15} />Copiar todos</button>
          <button onClick={() => baixarCSV(`cupons-${resultado.lote}.csv`, [['Código', c => c], ['Lote', () => resultado.lote]], resultado.codigos)} className="btn-secondary"><Download size={15} />Baixar planilha</button>
          <button onClick={onFechar} className="btn-primary">Concluir</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal titulo="Gerar cupons em lote" icone={Layers} onFechar={onFechar}>
      <form onSubmit={gerar} className="grid sm:grid-cols-2 gap-4">
        <Campo label="Quantidade de códigos" dica="Até 500 por vez.">
          <input type="number" min="1" max="500" className="input-field" value={form.quantidade} onChange={e => set('quantidade', e.target.value)} />
        </Campo>
        <Campo label="Prefixo" dica={`Ex.: ${(form.prefixo || 'DT').toUpperCase()}-7KQ2P`}>
          <input className="input-field font-mono uppercase" value={form.prefixo} onChange={e => set('prefixo', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        </Campo>
        <Campo label="Nome do lote" dica="Ex.: Panfleto bairro Centro">
          <input className="input-field" value={form.lote} onChange={e => set('lote', e.target.value)} />
        </Campo>
        <Campo label="Descrição interna">
          <input className="input-field" value={form.descricao} onChange={e => set('descricao', e.target.value)} />
        </Campo>
        <CamposRegras form={form} set={set} clientes={clientes} />
        <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t">
          <button type="button" onClick={onFechar} className="btn-secondary">Cancelar</button>
          <button disabled={salvando} className="btn-primary"><Layers size={15} />{salvando ? 'Gerando...' : 'Gerar códigos'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ModalUsos({ cupom, onFechar }) {
  const [usos, setUsos] = useState(null);
  useEffect(() => { api.get(`/cupons/${cupom.id}/usos`).then(r => setUsos(r.data)).catch(() => setUsos([])); }, [cupom.id]);
  return (
    <Modal titulo={`Usos do cupom ${cupom.codigo}`} icone={Users} onFechar={onFechar}>
      {!usos ? <p className="text-sm text-slate-400">Carregando...</p>
        : usos.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">Este cupom ainda não foi usado.</p>
        : (
          <div className="divide-y">
            {usos.map(u => (
              <Link key={u.id} to={`/ordens/${u.ordem_id}`} className="flex items-center justify-between py-2.5 hover:bg-slate-50 px-2 rounded">
                <div>
                  <p className="text-sm font-medium text-slate-700">{u.cliente_nome || '—'} <span className="font-mono text-xs text-slate-400">{u.numero}</span></p>
                  <p className="text-xs text-slate-400">{fmt.dataHora(u.usado_em)}{u.usuario_nome ? ` · por ${u.usuario_nome}` : ''}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-rose-600">− {fmt.moeda(u.valor_desconto)}</p>
                  <span className={STATUS_COLORS[u.status]}>{STATUS_LABELS[u.status]}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
    </Modal>
  );
}

// ─── Aba: lista de cupons ────────────────────────────────────────────────────
function AbaCupons({ clientes }) {
  const { pode } = usePermissoes();
  const { empresa } = useEmpresa();
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.nome_sistema || empresa?.razao_social || 'DELTATECHPHB';
  const [lista, setLista] = useState(null);
  const [busca, setBusca] = useState('');
  const [origem, setOrigem] = useState('');
  const [situacao, setSituacao] = useState('');
  const [editando, setEditando] = useState(null); // null | 'novo' | cupom
  const [lote, setLote] = useState(false);
  const [usosDe, setUsosDe] = useState(null);
  const [copiado, setCopiado] = useState(null);
  const [codigoDe, setCodigoDe] = useState(null);
  useAbrirNovo(() => { if (pode('cupons', 'criar') && !editando && !lote) setEditando('novo'); });

  function carregar() {
    const q = new URLSearchParams();
    if (busca) q.set('busca', busca);
    if (origem) q.set('origem', origem);
    if (situacao) q.set('situacao', situacao);
    api.get(`/cupons?${q}`).then(r => setLista(r.data)).catch(() => setLista([]));
  }
  useEffect(() => { const t = setTimeout(carregar, 250); return () => clearTimeout(t); }, [busca, origem, situacao]);

  async function alternar(c) {
    try { await api.patch(`/cupons/${c.id}/ativo`, { ativo: !c.ativo }); carregar(); }
    catch (e) { alert(erroDe(e)); }
  }
  async function excluir(c) {
    if (!confirm(`Excluir o cupom ${c.codigo}?`)) return;
    try { await api.delete(`/cupons/${c.id}`); carregar(); }
    catch (e) { alert(erroDe(e, 'Erro ao excluir.')); }
  }
  async function copiar(c) {
    await copiarTexto(c.codigo);
    setCopiado(c.id); setTimeout(() => setCopiado(null), 1500);
  }
  async function whatsapp(c) {
    try {
      const { data } = await api.get(`/cupons/${c.id}/mensagem`);
      enviarWhatsApp(data.telefone, data.mensagem);
    } catch (e) { alert(erroDe(e, 'Erro ao montar a mensagem.')); }
  }

  const resumo = useMemo(() => (lista || []).reduce((t, c) => ({
    ativos: t.ativos + (c.situacao === 'ativo' ? 1 : 0), usos: t.usos + c.usos, desconto: t.desconto + (c.total_descontado || 0),
  }), { ativos: 0, usos: 0, desconto: 0 }), [lista]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {[['Cupons ativos', resumo.ativos], ['Usos', resumo.usos], ['Total em descontos', fmt.moeda(resumo.desconto)]].map(([l, v]) => (
          <div key={l} className="card py-3"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold text-slate-800">{v}</p></div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input-field pl-9" placeholder="Buscar código, descrição, lote ou cliente..." value={busca} onChange={e => setBusca(e.target.value)} />
        </div>
        <select className="input-field w-auto" value={situacao} onChange={e => setSituacao(e.target.value)}>
          <option value="">Todas as situações</option>
          {Object.entries(SITUACAO).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
        </select>
        <select className="input-field w-auto" value={origem} onChange={e => setOrigem(e.target.value)}>
          <option value="">Todas as origens</option>
          {Object.entries(ORIGEM).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {pode('cupons', 'criar') && (
          <>
            <button onClick={() => setLote(true)} className="btn-secondary"><Layers size={15} />Em lote</button>
            <button onClick={() => setEditando('novo')} className="btn-primary"><Plus size={15} />Novo cupom</button>
          </>
        )}
      </div>

      {!lista ? <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700" /></div>
        : lista.length === 0 ? (
          <div className="card text-center py-14">
            <TicketPercent size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">Nenhum cupom encontrado.</p>
            {pode('cupons', 'criar') && !busca && !origem && !situacao && (
              <button onClick={() => setEditando('novo')} className="btn-primary mx-auto mt-4"><Plus size={15} />Criar o primeiro cupom</button>
            )}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            <style>{ESTILO_TICKET}</style>
            {lista.map(c => (
              <TicketCupom key={c.id} c={c} empresa={nomeEmpresa} pode={pode}
                onVerCodigo={() => setCodigoDe(c)} onUsos={() => setUsosDe(c)} onWhatsApp={() => whatsapp(c)}
                onAlternar={() => alternar(c)} onEditar={() => setEditando(c)} onExcluir={() => excluir(c)} />
            ))}
          </div>
        )}

      {editando && (
        <FormCupom inicial={editando === 'novo' ? null : editando} clientes={clientes}
          onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); carregar(); }} />
      )}
      {lote && <FormLote clientes={clientes} onFechar={() => setLote(false)} onSalvo={carregar} />}
      {usosDe && <ModalUsos cupom={usosDe} onFechar={() => setUsosDe(null)} />}
      {codigoDe && <ModalCodigo cupom={codigoDe} empresa={nomeEmpresa} onFechar={() => setCodigoDe(null)} />}
    </div>
  );
}

// ─── Aba: aniversariantes ────────────────────────────────────────────────────
function AbaAniversariantes() {
  const { pode } = usePermissoes();
  const [dias, setDias] = useState(7);
  const [lista, setLista] = useState(null);
  const [gerando, setGerando] = useState(null);

  function carregar() { api.get(`/cupons/aniversariantes?dias=${dias}`).then(r => setLista(r.data)).catch(() => setLista([])); }
  useEffect(carregar, [dias]);

  async function presentear(c) {
    setGerando(c.id);
    try {
      const { data } = await api.post(`/cupons/cliente/${c.id}/gerar`, { origem: 'aniversario' });
      enviarWhatsApp(data.telefone, data.mensagem);
      carregar();
    } catch (e) { alert(erroDe(e, 'Erro ao gerar o cupom.')); }
    finally { setGerando(null); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">Aniversários</span>
        {[[0, 'hoje'], [7, 'nos próximos 7 dias'], [30, 'nos próximos 30 dias']].map(([d, l]) => (
          <button key={d} onClick={() => setDias(d)} className={`px-3 py-1.5 rounded-full text-sm border ${dias === d ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-300'}`}>{l}</button>
        ))}
      </div>
      {!lista ? <p className="text-sm text-slate-400">Carregando...</p>
        : lista.length === 0 ? (
          <div className="card text-center py-12">
            <Cake size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">Nenhum aniversariante neste período.</p>
            <p className="text-xs text-slate-400 mt-1">Cadastre a data de nascimento no cadastro do cliente para ele aparecer aqui.</p>
          </div>
        ) : (
          <div className="card p-0 divide-y">
            {lista.map(c => (
              <div key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <Link to={`/clientes/${c.id}`} className="font-medium text-slate-800 hover:text-blue-700">{c.nome}</Link>
                  <p className="text-xs text-slate-500">
                    🎂 {dataBR(c.data_aniversario).slice(0, 5)} · {c.faltam === 0 ? <strong className="text-pink-600">é hoje!</strong> : `em ${c.faltam} dia${c.faltam > 1 ? 's' : ''}`}
                    {c.telefone ? ` · ${c.telefone}` : ' · sem telefone'}
                  </p>
                </div>
                {c.cupom_codigo
                  ? <span className="text-xs bg-emerald-50 text-emerald-700 px-2 py-1 rounded font-mono">✓ {c.cupom_codigo}</span>
                  : pode('cupons', 'criar') && (
                    <button onClick={() => presentear(c)} disabled={gerando === c.id} className="btn-primary text-xs py-1.5">
                      <Gift size={14} />{gerando === c.id ? 'Gerando...' : 'Gerar presente e enviar'}
                    </button>
                  )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

// ─── Aba: automações (admin) ─────────────────────────────────────────────────
function ModeloCupom({ titulo, descricao, valor, onChange, ativo, onAtivo, children }) {
  const set = (k, v) => onChange({ ...valor, [k]: v });
  return (
    <div className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-800">{titulo}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{descricao}</p>
        </div>
        {onAtivo && <Interruptor ativo={ativo} onChange={onAtivo} rotulo={ativo ? 'Ligado' : 'Desligado'} />}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Campo label="Tipo">
          <select className="input-field" value={valor.tipo} onChange={e => set('tipo', e.target.value)}>
            <option value="percentual">%</option><option value="fixo">R$</option>
          </select>
        </Campo>
        <Campo label="Desconto">
          <input type="number" min="0" step="0.01" className="input-field" value={valor.valor} onChange={e => set('valor', e.target.value)} />
        </Campo>
        <Campo label="Validade (dias)">
          <input type="number" min="1" className="input-field" value={valor.validade_dias} onChange={e => set('validade_dias', e.target.value)} />
        </Campo>
        <Campo label="Aplica sobre">
          <select className="input-field" value={valor.aplica_sobre || 'total'} onChange={e => set('aplica_sobre', e.target.value)}>
            {Object.entries(APLICA_SOBRE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Campo>
        {valor.tipo === 'percentual' && (
          <Campo label="Máximo (R$)">
            <input type="number" min="0" step="0.01" className="input-field" value={valor.desconto_maximo ?? ''} onChange={e => set('desconto_maximo', e.target.value)} placeholder="sem teto" />
          </Campo>
        )}
        <Campo label="OS mínima (R$)">
          <input type="number" min="0" step="0.01" className="input-field" value={valor.valor_minimo ?? ''} onChange={e => set('valor_minimo', e.target.value)} placeholder="qualquer" />
        </Campo>
      </div>
      {children}
    </div>
  );
}

const MENSAGENS = [
  ['pessoal', 'Cupom pessoal'], ['retorno', 'Cliente sumido (retorno)'], ['aniversario', 'Aniversário'],
  ['fidelidade', 'Fidelidade pós-entrega'], ['indicacao', 'Convite de indicação'], ['recompensa', 'Recompensa por indicação'],
];

function AbaAutomacoes() {
  const [cfg, setCfg] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => { api.get('/cupons/config').then(r => setCfg(r.data)); }, []);
  const set = (k, v) => setCfg(c => ({ ...c, [k]: v }));

  async function salvar() {
    setSalvando(true);
    try {
      const { data } = await api.put('/cupons/config', cfg);
      setCfg(data); setSalvo(true); setTimeout(() => setSalvo(false), 2500);
    } catch (e) { alert(erroDe(e)); }
    finally { setSalvando(false); }
  }

  if (!cfg) return <p className="text-sm text-slate-400">Carregando...</p>;
  const ind = cfg.indicacao;
  const setInd = (k, v) => set('indicacao', { ...ind, [k]: v });

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-800">Cupom + desconto manual</h3>
          <p className="text-xs text-slate-500">Se desligado, a OS com cupom não pode ter desconto manual (e vice-versa).</p>
        </div>
        <Interruptor ativo={cfg.acumular_desconto_manual} onChange={v => set('acumular_desconto_manual', v)} rotulo={cfg.acumular_desconto_manual ? 'Podem somar' : 'Não somam'} />
      </div>

      <ModeloCupom titulo="🔁 Fidelidade pós-entrega" valor={cfg.fidelidade} onChange={v => set('fidelidade', v)}
        ativo={cfg.fidelidade.ativo} onAtivo={v => set('fidelidade', { ...cfg.fidelidade, ativo: v })}
        descricao='Quando a OS vira "Entregue", o sistema cria um cupom para a próxima visita e ele sai impresso no cupom térmico ("Volte e ganhe").' />

      <ModeloCupom titulo="👋 Cliente sumido (retorno)" valor={cfg.retorno} onChange={v => set('retorno', v)}
        descricao='Usado pelo botão "Cupom de retorno" no relatório de Clientes sumidos.' />

      <ModeloCupom titulo="🎂 Aniversário" valor={cfg.aniversario} onChange={v => set('aniversario', v)}
        descricao="Usado na aba Aniversariantes. Precisa da data de nascimento no cadastro do cliente." />

      <ModeloCupom titulo="🎁 Cupom pessoal" valor={cfg.pessoal} onChange={v => set('pessoal', v)}
        descricao='Padrão do botão "Gerar cupom" na ficha do cliente (dá para mudar o valor na hora).' />

      <div className="card space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-800">🤝 Programa de indicação</h3>
            <p className="text-xs text-slate-500 mt-0.5">Cada cliente tem um código próprio. Quem é indicado (cliente novo) ganha desconto; quem indicou ganha um cupom de recompensa quando a OS do indicado for entregue.</p>
          </div>
          <Interruptor ativo={ind.ativo} onChange={v => setInd('ativo', v)} rotulo={ind.ativo ? 'Ligado' : 'Desligado'} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Campo label="Indicado ganha">
            <select className="input-field" value={ind.tipo} onChange={e => setInd('tipo', e.target.value)}><option value="percentual">%</option><option value="fixo">R$</option></select>
          </Campo>
          <Campo label="Valor"><input type="number" min="0" step="0.01" className="input-field" value={ind.valor} onChange={e => setInd('valor', e.target.value)} /></Campo>
          <Campo label="Quem indicou ganha">
            <select className="input-field" value={ind.recompensa_tipo} onChange={e => setInd('recompensa_tipo', e.target.value)}><option value="fixo">R$</option><option value="percentual">%</option></select>
          </Campo>
          <Campo label="Valor"><input type="number" min="0" step="0.01" className="input-field" value={ind.recompensa_valor} onChange={e => setInd('recompensa_valor', e.target.value)} /></Campo>
          <Campo label="Validade recompensa (dias)"><input type="number" min="1" className="input-field" value={ind.validade_dias} onChange={e => setInd('validade_dias', e.target.value)} /></Campo>
        </div>
      </div>

      <div className="card space-y-3">
        <h3 className="font-semibold text-slate-800">💬 Mensagens do WhatsApp</h3>
        <p className="text-xs text-slate-500">
          Variáveis: <code>{'{cliente}'}</code> <code>{'{codigo}'}</code> <code>{'{desconto}'}</code> <code>{'{validade}'}</code> <code>{'{nome_empresa}'}</code> <code>{'{recompensa}'}</code>
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {MENSAGENS.map(([k, l]) => (
            <Campo key={k} label={l}>
              <textarea rows={5} className="input-field text-xs" value={cfg.mensagens[k] || ''} onChange={e => set('mensagens', { ...cfg.mensagens, [k]: e.target.value })} />
            </Campo>
          ))}
        </div>
      </div>

      <div className="flex justify-end sticky bottom-4">
        <button onClick={salvar} disabled={salvando} className="btn-primary shadow-lg"><Save size={15} />{salvando ? 'Salvando...' : salvo ? '✓ Salvo!' : 'Salvar automações'}</button>
      </div>
    </div>
  );
}

// ─── Aba: desempenho (admin) ─────────────────────────────────────────────────
function AbaDesempenho() {
  const hoje = new Date();
  // "Este mês" e "Este ano" seguem o mês da loja (22 a 21): o ano da loja começa em 22/12
  const atual = periodoDe(hoje, 'ciclo');
  const inicioMesLoja = isoLocal(limitesPeriodo(atual.ano, atual.mes, 'ciclo')[0]);
  const inicioAnoLoja = isoLocal(limitesPeriodo(atual.ano, 1, 'ciclo')[0]);
  const PERIODOS = {
    mes:   ['Este mês (22→21)', inicioMesLoja, isoLocal(hoje)],
    d30:   ['Últimos 30 dias', isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29)), isoLocal(hoje)],
    d90:   ['Últimos 90 dias', isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 89)), isoLocal(hoje)],
    ano:   ['Este ano', inicioAnoLoja, isoLocal(hoje)],
    tudo:  ['Tudo', '', ''],
  };
  const [periodo, setPeriodo] = useState('mes');
  const [dados, setDados] = useState(null);
  useEffect(() => {
    const [, i, f] = PERIODOS[periodo];
    setDados(null);
    api.get(`/cupons/relatorio?inicio=${i}&fim=${f}`).then(r => setDados(r.data)).catch(() => setDados({ linhas: [], por_origem: [], totais: {}, gerados: [] }));
  }, [periodo]);

  const t = dados?.totais || {};
  const roi = t.total_desconto > 0 ? t.faturamento / t.total_desconto : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {Object.entries(PERIODOS).map(([k, [l]]) => (
          <button key={k} onClick={() => setPeriodo(k)} className={`px-3 py-1.5 rounded-full text-sm border ${periodo === k ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-300'}`}>{l}</button>
        ))}
      </div>
      {!dados ? <p className="text-sm text-slate-400">Carregando...</p> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="card py-3"><p className="text-xs text-slate-500">Cupons usados</p><p className="text-2xl font-bold text-slate-800">{t.usos || 0}</p></div>
            <div className="card py-3"><p className="text-xs text-slate-500">Total dado em desconto</p><p className="text-2xl font-bold text-rose-600">{fmt.moeda(t.total_desconto)}</p></div>
            <div className="card py-3"><p className="text-xs text-slate-500">Faturou nessas OS</p><p className="text-2xl font-bold text-emerald-600">{fmt.moeda(t.faturamento)}</p><p className="text-[11px] text-slate-400">só OS entregues</p></div>
            <div className="card py-3"><p className="text-xs text-slate-500">Retorno por R$ 1 de desconto</p><p className="text-2xl font-bold text-blue-700">{roi ? `${fmt.moeda(roi)}` : '—'}</p></div>
          </div>

          {dados.por_origem.length > 0 && (
            <div className="card">
              <h3 className="font-semibold text-slate-700 mb-3">Por tipo de campanha</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {dados.por_origem.map(o => (
                  <div key={o.origem} className="p-3 rounded-lg bg-slate-50 border">
                    <p className="text-sm font-semibold text-slate-700">{ORIGEM[o.origem] || o.origem}</p>
                    <p className="text-xs text-slate-500">{o.usos} uso{o.usos === 1 ? '' : 's'} · −{fmt.moeda(o.total_desconto)}</p>
                    <p className="text-sm text-emerald-700 font-semibold">{fmt.moeda(o.faturamento)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-4 py-2">Cupom</th><th className="text-left px-2 py-2">Origem</th>
                  <th className="text-right px-2 py-2">Usos</th><th className="text-right px-2 py-2">Clientes</th>
                  <th className="text-right px-2 py-2">Desconto</th><th className="text-right px-4 py-2">Faturou</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {dados.linhas.length === 0 && <tr><td colSpan={6} className="text-center text-slate-400 py-8">Nenhum cupom usado neste período.</td></tr>}
                {dados.linhas.map(l => (
                  <tr key={l.id}>
                    <td className="px-4 py-2"><p className="font-mono font-semibold text-slate-800">{l.codigo}</p><p className="text-xs text-slate-400">{l.descricao || l.texto_desconto}</p></td>
                    <td className="px-2 py-2 text-slate-600">{ORIGEM[l.origem] || l.origem}</td>
                    <td className="px-2 py-2 text-right">{l.usos}</td>
                    <td className="px-2 py-2 text-right">{l.clientes}</td>
                    <td className="px-2 py-2 text-right text-rose-600">−{fmt.moeda(l.total_desconto)}</td>
                    <td className="px-4 py-2 text-right font-semibold text-emerald-700">{fmt.moeda(l.faturamento)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dados.linhas.length > 0 && (
            <div className="flex justify-end">
              <button className="btn-secondary" onClick={() => baixarCSV(`desempenho-cupons.csv`, [
                ['Código', l => l.codigo], ['Descrição', l => l.descricao], ['Origem', l => ORIGEM[l.origem] || l.origem], ['Desconto', l => l.texto_desconto],
                ['Usos', l => l.usos], ['Clientes', l => l.clientes], ['Total descontado', l => l.total_desconto], ['Faturamento', l => l.faturamento],
              ], dados.linhas)}><Download size={15} />Baixar planilha</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────
export default function Cupons() {
  const { pode } = usePermissoes();
  const { usuario } = useAuth();
  const isAdmin = usuario?.perfil === 'admin';
  const [params] = useSearchParams();
  const [aba, setAba] = useState(() => params.get('aba') || 'cupons');
  const [clientes, setClientes] = useState([]);
  useEffect(() => { if (params.get('novo')) setAba('cupons'); }, [params]);   // "criar um cupom" no assistente de voz

  useEffect(() => { api.get('/clientes').then(r => setClientes(r.data)).catch(() => {}); }, []);

  if (!pode('cupons', 'visualizar')) {
    return <div className="card text-center py-16 text-slate-500">Você não tem permissão para ver os cupons de desconto.</div>;
  }

  const abas = [
    ['cupons', 'Cupons', TicketPercent],
    ['aniversariantes', 'Aniversariantes', Cake],
    ...(isAdmin ? [['automacoes', 'Automações', Settings2], ['desempenho', 'Desempenho', TrendingUp]] : []),
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="titulo-metal"><TicketPercent size={22} />Cupons de Desconto</h1>
        <p className="text-slate-500 text-sm mt-0.5">Crie códigos, aplique na OS e acompanhe quanto cada campanha trouxe de volta.</p>
      </div>
      <div className="flex gap-1 border-b overflow-x-auto">
        {abas.map(([k, l, Icone]) => (
          <button key={k} onClick={() => setAba(k)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${aba === k ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            <Icone size={15} />{l}
          </button>
        ))}
      </div>
      {aba === 'cupons' && <AbaCupons clientes={clientes} />}
      {aba === 'aniversariantes' && <AbaAniversariantes />}
      {aba === 'automacoes' && isAdmin && <AbaAutomacoes />}
      {aba === 'desempenho' && isAdmin && <AbaDesempenho />}
    </div>
  );
}
