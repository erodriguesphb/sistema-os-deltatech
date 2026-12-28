// Relatórios → MEI e contador (só Administrador): situação do teto, outras receitas
// e o documento que o dono leva ao contador para a declaração anual (DASN-SIMEI).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Download, Trash2, Plus, ArrowLeft, ShieldCheck } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { useEmpresa } from '../context/EmpresaContext';
import { PAGAMENTOS } from './FluxoStatus';
import { NIVEIS, fraseMEI } from './MeiAviso';
import { MESES, PIX_INFORMADO } from '../utils/mei';
import { lerNumeroBR } from '../utils/numeroBR';
import { baixarCSV } from '../utils/csv';
import { abrirDocumentoMEI } from '../utils/documentoMei';

const dataBR = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');

function OutrasReceitas({ dados, onMudou }) {
  const vazio = { data: '', descricao: '', tipo: 'servico', valor: '', forma_pagamento: '' };
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  const mudar = k => e => setF(a => ({ ...a, [k]: e.target.value }));
  async function salvar(e) {
    e.preventDefault();
    setSalvando(true);
    try { await api.post('/mei/receitas', { ...f, valor: lerNumeroBR(f.valor) }); setF(vazio); onMudou(Number(f.data.slice(0, 4))); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível salvar.'); }
    setSalvando(false);
  }
  async function apagar(r) {
    if (!confirm(`Apagar "${r.descricao}" de ${fmt.moeda(r.valor)}?`)) return;
    try { await api.delete(`/mei/receitas/${r.id}`); onMudou(dados.ano); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível apagar.'); }
  }
  const lista = [...dados.receitas_fora, ...dados.receitas];
  return (
    <div className="card space-y-3">
      <div>
        <h3 className="font-semibold text-slate-700 text-sm">Recebeu algum dinheiro da loja sem abrir OS?</h3>
        <p className="text-xs text-slate-500">Lance aqui para entrar no teto e no documento. O que tem OS já está contado.</p>
      </div>
      <form onSubmit={salvar} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
        <div><label className="label" htmlFor="mei-data">Data</label><input id="mei-data" type="date" required className="input-field" value={f.data} onChange={mudar('data')} /></div>
        <div className="lg:col-span-2"><label className="label" htmlFor="mei-desc">O que foi</label><input id="mei-desc" required maxLength={200} className="input-field" placeholder="Ex.: venda de carregador" value={f.descricao} onChange={mudar('descricao')} /></div>
        <div><label className="label" htmlFor="mei-tipo">Tipo</label><select id="mei-tipo" className="input-field" value={f.tipo} onChange={mudar('tipo')}><option value="servico">Serviço</option><option value="comercio">Venda de produto</option></select></div>
        <div><label className="label" htmlFor="mei-valor">Valor (R$)</label><input id="mei-valor" required inputMode="decimal" className="input-field" placeholder="0,00" value={f.valor} onChange={mudar('valor')} /></div>
        <div><label className="label" htmlFor="mei-forma">Como recebeu</label><select id="mei-forma" required className="input-field" value={f.forma_pagamento} onChange={mudar('forma_pagamento')}><option value="">Escolha</option>{PAGAMENTOS.map(p => <option key={p}>{p}</option>)}</select></div>
        <button className="btn-primary justify-center" disabled={salvando}><Plus size={15} /> Lançar</button>
      </form>
      {lista.length > 0 && (
        <div className="divide-y divide-slate-100">
          {lista.map(r => (
            <div key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="text-slate-500 w-20 shrink-0">{dataBR(r.data)}</span>
              <span className="flex-1 min-w-0 truncate text-slate-700">{r.descricao} <span className="text-xs text-slate-400">· {r.tipo === 'comercio' ? 'produto' : 'serviço'} · {r.forma_pagamento || '—'}{r.data < dados.abertura ? ' · antes do CNPJ, fora do teto' : ''}</span></span>
              <strong className="text-slate-700">{fmt.moeda(r.valor)}</strong>
              <button type="button" onClick={() => apagar(r)} aria-label={`Apagar ${r.descricao}`} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MeiContador({ onVoltar, anoInicial }) {
  const { empresa } = useEmpresa();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [data, setData] = useState('');

  const carregar = ano => api.get(`/mei${ano ? `?ano=${ano}` : ''}`)
    .then(r => { setDados(r.data); setData(r.data.config.data_abertura); setErro(''); })
    .catch(e => setErro(e.response?.data?.erro || 'Não foi possível carregar.'));
  useEffect(() => { carregar(anoInicial); }, [anoInicial]);

  if (!dados) return <p className="text-center py-10 text-slate-400 text-sm">{erro || 'Carregando...'}</p>;
  const { ano, situacao: s, config } = dados;
  const n = NIVEIS[s.nivel];
  const avisar = () => window.dispatchEvent(new Event('os-atualizada'));
  const mudou = a => { carregar(a); avisar(); };
  async function salvar(corpo) {
    try { await api.put('/mei/config', corpo); mudou(ano); }
    catch (e) { alert(e.response?.data?.erro || 'Não foi possível salvar.'); }
  }

  const emAndamento = ano === new Date().getFullYear();
  const empregado = config.empregado[ano];
  const entregue = config.entregues[ano];
  const semForma = dados.formas.find(f => f.forma === 'Não informado');
  const limitePix = PIX_INFORMADO[config.conta_pix] || 0;
  const mesesPix = limitePix ? dados.meses.map((m, i) => ({ ...m, i })).filter(m => m.pix_valor > limitePix) : [];

  function planilha() {
    const linhas = [
      ...dados.ordens.map(o => ({ ...o, origem: o.numero, quem: o.cliente_nome, forma: o.a_receber ? 'Ainda não recebido' : o.forma_pagamento || 'Não informado' })),
      ...dados.receitas.map(r => ({ data: r.data, pago_em: r.data, origem: 'Sem OS', quem: r.descricao, comercio: r.tipo === 'comercio' ? r.valor : 0, servico: r.tipo === 'servico' ? r.valor : 0, valor: r.valor, forma: r.forma_pagamento })),
    ].sort((a, b) => a.data.localeCompare(b.data));
    baixarCSV(`mei-${ano}.csv`, [
      ['Data do serviço ou venda', l => dataBR(l.data)], ['Recebido em', l => dataBR(l.pago_em)], ['Origem', l => l.origem], ['Cliente ou descrição', l => l.quem],
      ['CPF/CNPJ', l => l.cliente_doc], ['Serviços', l => l.servico], ['Peças e produtos', l => l.comercio], ['Total', l => l.valor], ['Forma', l => l.forma],
    ], linhas);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <button type="button" onClick={onVoltar} className="btn-secondary"><ArrowLeft size={15} /> Voltar aos relatórios</button>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-600" htmlFor="mei-ano">Ano (janeiro a dezembro)</label>
          <select id="mei-ano" className="input-field w-28" value={ano} onChange={e => carregar(e.target.value)}>{dados.anos.map(a => <option key={a}>{a}</option>)}</select>
        </div>
      </div>

      {/* Situação */}
      <div className={`card border ${n.caixa}`}>
        <div className="flex items-baseline justify-between flex-wrap gap-2">
          <h2 className={`font-bold text-lg flex items-center gap-2 ${n.texto}`}><ShieldCheck size={20} /> {n.titulo}</h2>
          <p className="text-sm text-slate-600"><strong className="text-slate-800">{fmt.moeda(s.total)}</strong> de {fmt.moeda(s.teto)} · {s.pct.toFixed(0)}%</p>
        </div>
        <div className="h-3 bg-slate-200 rounded-full mt-3 overflow-hidden" role="img" aria-label={`${s.pct.toFixed(0)}% do teto usado`}>
          <div className={`h-full ${n.barra}`} style={{ width: `${Math.min(100, s.pct)}%` }} />
        </div>
        <p className="text-sm text-slate-700 mt-3">{emAndamento || s.nivel.startsWith('passou') ? fraseMEI(s) : 'O ano fechou dentro do teto.'}</p>
        {ano === 2026 && s.nivel === 'passou' && <p className="text-sm text-slate-700 mt-1">Pela regra de transição, quem passou até 20% em 2026 continua MEI em 2027.</p>}
        <p className="text-xs text-slate-500 mt-1">
          {s.proporcional && `Teto de ${s.meses} ${s.meses === 1 ? 'mês' : 'meses'}, ${dados.data_confirmada ? 'porque o CNPJ abriu' : 'supondo que o CNPJ abriu'} em ${dataBR(dados.abertura)}. `}
          {s.previsao !== null && s.nivel === 'ok' && `Nesse ritmo, o ano fecha em ${fmt.moeda(s.previsao)}. `}
          Conta tudo o que foi feito no ano{dados.a_receber > 0 ? `, inclusive ${fmt.moeda(dados.a_receber)} que o cliente ainda não pagou` : ''}.
        </p>
      </div>

      {/* Dados que só o dono sabe */}
      <div className="card grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="label" htmlFor="mei-abertura">Data de abertura do CNPJ</label>
          <div className="flex gap-2">
            <input id="mei-abertura" type="date" className="input-field" value={data} onChange={e => setData(e.target.value)} />
            <button type="button" className="btn-primary" disabled={!data || data === config.data_abertura} onClick={() => salvar({ data_abertura: data })}>Salvar</button>
          </div>
          <p className={`text-xs mt-1 ${dados.data_confirmada ? 'text-slate-400' : 'text-red-600 font-semibold'}`}>{dados.data_confirmada ? 'Está no cartão CNPJ.' : 'Falta informar. Está no cartão CNPJ. Por enquanto o teto usa 22/10/2026.'}</p>
        </div>
        <div>
          <label className="label" htmlFor="mei-empregado">Teve empregado em {ano}?</label>
          <select id="mei-empregado" className="input-field" value={empregado === undefined ? '' : String(empregado)} onChange={e => e.target.value && salvar({ ano, empregado: e.target.value === 'true' })}>
            <option value="">Escolha</option><option value="false">Não</option><option value="true">Sim</option>
          </select>
          <p className="text-xs mt-1 text-slate-400">A declaração pergunta isso.</p>
        </div>
        <div>
          <label className="label" htmlFor="mei-pix">O Pix da loja cai em qual conta?</label>
          <select id="mei-pix" className="input-field" value={config.conta_pix} onChange={e => salvar({ conta_pix: e.target.value })}>
            <option value="">Escolha</option><option value="cnpj">Conta do CNPJ</option><option value="cpf">Conta do CPF</option>
          </select>
          <p className="text-xs mt-1 text-slate-400">Não existe limite de Pix para MEI.</p>
        </div>
      </div>

      {mesesPix.length > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <strong>Pix acima de {fmt.moeda(limitePix)} no mês:</strong> {mesesPix.map(m => `${MESES[m.i]} (${fmt.moeda(m.pix_valor)})`).join(', ')}.
          {' '}Isso é permitido e não gera imposto. O banco só informa o valor à Receita, então ele precisa estar na declaração.
          {config.conta_pix === 'cpf' && ' O ideal é receber na conta do CNPJ, para não misturar com o seu dinheiro pessoal.'}
        </div>
      )}

      {/* Documento */}
      <div className="card border-blue-200 space-y-3">
        <div>
          <h3 className="font-semibold text-slate-800 flex items-center gap-2"><FileText size={17} className="text-blue-700" /> Documento para o contador · {ano}</h3>
          <p className="text-sm text-slate-500">Tem os valores da declaração, mês a mês, e a lista de todas as OS. Imprima ou salve em PDF.</p>
        </div>
        {(!empresa?.cnpj || semForma || empregado === undefined) && (
          <ul className="text-sm text-amber-800 list-disc pl-5">
            {!empresa?.cnpj && <li>Falta o CNPJ da loja em <Link className="underline" to="/dados-empresa">Dados da Empresa</Link>.</li>}
            {empregado === undefined && <li>Falta dizer se teve empregado em {ano}.</li>}
            {semForma && <li>{semForma.qtd} {semForma.qtd === 1 ? 'recebimento está' : 'recebimentos estão'} sem a forma de pagamento. Complete na aba Resumo dos relatórios.</li>}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" disabled={!dados.data_confirmada} onClick={() => abrirDocumentoMEI(dados, empresa)}><FileText size={15} /> Gerar documento</button>
          <button type="button" className="btn-secondary" disabled={!dados.data_confirmada} onClick={planilha}><Download size={15} /> Baixar planilha</button>
          {!dados.data_confirmada && <span className="text-sm text-red-600">Informe primeiro a data de abertura do CNPJ.</span>}
        </div>
        {emAndamento
          ? <p className="text-xs text-slate-500">O ano ainda não terminou. O documento para a declaração sai completo a partir de 1º de janeiro de {ano + 1}, e o prazo é 31 de maio.</p>
          : <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!entregue} onChange={e => salvar({ ano, entregue: e.target.checked })} /> A declaração de {ano} já foi entregue{entregue ? ` (marcado em ${dataBR(entregue)})` : ''}</label>}
      </div>

      <OutrasReceitas dados={dados} onMudou={mudou} />

      {/* Mês a mês */}
      <div className="card overflow-x-auto">
        <h3 className="font-semibold text-slate-700 text-sm mb-2">Mês a mês</h3>
        <table className="w-full text-sm">
          <thead><tr className="text-slate-500 text-xs border-b border-slate-200"><th className="text-left py-2">Mês</th><th className="text-right px-2">Serviços</th><th className="text-right px-2">Peças e produtos</th><th className="text-right px-2">Total</th><th className="text-right">Pix recebido</th></tr></thead>
          <tbody>
            {dados.meses.map((m, i) => (m.total > 0 || m.pix_valor > 0) && (
              <tr key={i} className="border-b border-slate-100 text-slate-700"><td className="py-2">{MESES[i]}</td><td className="text-right px-2">{fmt.moeda(m.servico)}</td><td className="text-right px-2">{fmt.moeda(m.comercio)}</td><td className="text-right px-2 font-semibold">{fmt.moeda(m.total)}</td><td className="text-right">{fmt.moeda(m.pix_valor)}</td></tr>
            ))}
            <tr className="font-bold text-slate-800"><td className="py-2">Total</td><td className="text-right px-2">{fmt.moeda(dados.servico)}</td><td className="text-right px-2">{fmt.moeda(dados.comercio)}</td><td className="text-right px-2">{fmt.moeda(dados.total)}</td><td className="text-right">{fmt.moeda(dados.meses.reduce((t, m) => t + m.pix_valor, 0))}</td></tr>
          </tbody>
        </table>
        <p className="text-xs text-slate-400 mt-2">Mês do calendário, pelo dia em que o serviço foi entregue. Por isso pode ser diferente do mês da loja (22 a 21).</p>
        {dados.antes_abertura.total > 0 && <p className="text-xs text-amber-700 mt-1">{fmt.moeda(dados.antes_abertura.total)} de {ano} são de antes da abertura do CNPJ e ficaram fora do teto. Aparecem no documento para o contador orientar.</p>}
      </div>
    </div>
  );
}
