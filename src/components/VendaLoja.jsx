// Venda de produtos da Loja: dá baixa no estoque com ou sem leitor de mão.
//   VenderProduto  um produto só (botão "Vender")
//   VendaRapida    vários produtos: lê o código, digita o nome ou toca na foto
//   HistoricoVendas o que saiu, com desfazer
//   CartaoVendas   líquido e quanto entrou no mês da loja, no alto da aba
//   RankingVendas  quantas vendas e os produtos mais vendidos (diamante, ouro, prata, bronze)
//   BarraVendida   aviso depois da venda, com "Desfazer"
import { useEffect, useRef, useState } from 'react';
import { DollarSign, Eye, EyeOff, Gem, Medal, Trophy, Minus, Plus, Search, ShoppingCart, Trash2, Undo2, X, AlertTriangle } from 'lucide-react';
import api, { fmt } from '../utils/api';
import { chaveMesLoja, infoMesLoja } from '../utils/mesLoja';
import { lerNumeroBR } from '../utils/numeroBR';
import { FotoPeca, normalizar } from '../utils/iconePeca';

const VERDE = 'btn-primary !bg-green-700 hover:!bg-green-800 justify-center disabled:opacity-50';
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const qtd = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const toque = () => window.matchMedia?.('(pointer: coarse)').matches;

// Grava a venda. Se faltar estoque, pergunta antes. Devolve null se a pessoa desistiu.
async function vender(itens, descricao, desconto) {
  const corpo = { itens: itens.map(i => ({ produto_id: i.produto.id, quantidade: num(i.quantidade), valor_unitario: num(i.valor) })), desconto: { tipo: desconto.tipo, valor: lerNumeroBR(desconto.valor) } };
  try { return { ...(await api.post('/loja/vendas', corpo)).data, descricao }; }
  catch (e) {
    const faltas = e.response?.status === 409 && e.response.data?.faltas;
    if (!faltas) throw e;
    const lista = faltas.map(f => `• ${f.nome}: tem ${qtd(f.estoque)} ${f.unidade}`).join('\n');
    if (!confirm(`O estoque não é suficiente:\n${lista}\n\nVender assim mesmo? O estoque vai ficar negativo.`)) return null;
    return { ...(await api.post('/loja/vendas', { ...corpo, forcar: true })).data, descricao };
  }
}
const erroDe = e => e.response?.data?.erro || 'Não consegui gravar a venda. Tente de novo.';

// Desconto da venda inteira: nenhum, em reais ou em porcentagem
const SEM_DESCONTO = { tipo: '', valor: '' };
function calcular(bruto, d) {
  const v = d.tipo ? lerNumeroBR(d.valor) : 0, b = Math.round(bruto * 100);
  const c = d.tipo === 'porcento' ? Math.round(b * v / 100) : Math.round(v * 100);
  return { desconto: c / 100, total: (b - c) / 100, erro: v < 0 || c > b ? 'O desconto não pode ser maior que o total da venda.' : '' };
}
function Desconto({ valor, onChange, bruto }) {
  const { desconto } = calcular(bruto, valor);
  return (
    <div>
      <p className="label">Deu desconto?</p>
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex rounded-lg border border-slate-300 overflow-hidden" role="group" aria-label="Tipo de desconto">
          {[['', 'Não'], ['real', 'R$'], ['porcento', '%']].map(([t, nome]) => (
            <button key={t} type="button" aria-pressed={valor.tipo === t} onClick={() => onChange(t ? { tipo: t, valor: valor.tipo === t ? valor.valor : '' } : SEM_DESCONTO)}
              className={`px-4 h-10 text-sm font-semibold ${valor.tipo === t ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{nome}</button>
          ))}
        </div>
        {valor.tipo && <input key={valor.tipo} autoFocus type="text" inputMode="decimal" className="input-field !w-24 h-10" placeholder={valor.tipo === 'real' ? '0,00' : '0'} value={valor.valor}
          aria-label={valor.tipo === 'real' ? 'Desconto em reais' : 'Desconto em porcentagem'} onChange={e => onChange({ ...valor, valor: e.target.value })}/>}
        {desconto > 0 && <span className="text-sm text-slate-500 whitespace-nowrap">{fmt.moeda(bruto)} − {fmt.moeda(desconto)}</span>}
      </div>
    </div>
  );
}

function Janela({ titulo, icone: Icone = ShoppingCart, larga, onFechar, children }) {
  return (
    <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4" role="dialog" aria-label={titulo}>
      <div className={`bg-white rounded-2xl w-full ${larga} shadow-2xl flex flex-col max-h-[94vh] overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Icone size={18} className="text-green-700"/> {titulo}</h2>
          <button type="button" onClick={onFechar} className="text-slate-400 hover:text-slate-600" title="Fechar"><X size={20}/></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Quantidade({ valor, onChange, grande }) {
  const botao = `flex items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 flex-shrink-0 ${grande ? 'w-12 h-12' : 'w-9 h-9'}`;
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={botao} onClick={() => onChange(Math.max(1, num(valor) - 1))} aria-label="Diminuir"><Minus size={16}/></button>
      <input type="number" step="any" min="0" inputMode="decimal" aria-label="Quantidade" value={valor} onChange={e => onChange(e.target.value)} onFocus={e => e.target.select()}
        className={`input-field text-center font-bold ${grande ? '!w-24 h-12 text-xl' : '!w-16 h-9 !px-1'}`}/>
      <button type="button" className={botao} onClick={() => onChange(num(valor) + 1)} aria-label="Aumentar"><Plus size={16}/></button>
    </div>
  );
}

export function VenderProduto({ produto, foto, mudaPreco, onFechar, onVendeu }) {
  const [quantidade, setQuantidade] = useState(1);
  const [valor, setValor] = useState(produto.preco_venda || 0);
  const [desconto, setDesconto] = useState(SEM_DESCONTO);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const refBotao = useRef(null);
  useEffect(() => { refBotao.current?.focus(); }, []);   // Enter confirma
  const q = num(quantidade), sobra = (produto.estoque || 0) - q, bruto = q * num(valor), conta = calcular(bruto, desconto);

  async function confirmar(e) {
    e.preventDefault();
    if (gravando) return;
    if (q <= 0) { setErro('Informe uma quantidade maior que zero.'); return; }
    if (conta.erro) { setErro(conta.erro); return; }
    setGravando(true); setErro('');
    try {
      const v = await vender([{ produto, quantidade: q, valor }], `${qtd(q)} ${produto.unidade || 'un'} de ${produto.nome}`, desconto);
      if (v) return onVendeu(v);
    } catch (err) { setErro(erroDe(err)); }
    setGravando(false);
  }

  return (
    <Janela titulo="Vender" larga="max-w-md" onFechar={onFechar}>
      <form onSubmit={confirmar} className="p-5 space-y-4 overflow-y-auto">
        <div className="flex items-center gap-3">
          <FotoPeca produto={produto} foto={foto} icone={28} className="w-16 h-16 rounded-xl border border-slate-200 flex-shrink-0"/>
          <div className="min-w-0">
            <p className="font-semibold text-slate-800 break-words">{produto.nome}</p>
            <p className="text-xs text-slate-500">{[produto.codigo_interno, produto.marca, produto.modelo].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <p className="label">Quantidade</p>
            <Quantidade valor={quantidade} onChange={setQuantidade} grande/>
          </div>
          <div className="flex-1 min-w-[8rem]">
            <label className="label" htmlFor="venda-valor">Valor unitário (R$)</label>
            <input id="venda-valor" type="number" step="any" min="0" className="input-field h-12" value={valor} disabled={!mudaPreco || produto.preco_venda > 0} onChange={e => setValor(e.target.value)} onFocus={e => e.target.select()}/>
          </div>
        </div>
        {mudaPreco && <Desconto valor={desconto} onChange={setDesconto} bruto={bruto}/>}
        <div className="flex items-center justify-between bg-slate-50 rounded-xl px-4 py-3">
          <span className={`text-sm flex items-center gap-1.5 ${sobra < 0 ? 'text-orange-700 font-semibold' : 'text-slate-500'}`}>
            {sobra < 0 && <AlertTriangle size={14}/>} Estoque: {qtd(produto.estoque || 0)} → {qtd(sobra)}
          </span>
          <span className="text-2xl font-bold text-green-700">{fmt.moeda(Math.max(0, conta.total))}</span>
        </div>
        {erro && <p className="text-sm text-red-600" role="alert">{erro}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1 justify-center">Cancelar</button>
          <button ref={refBotao} type="submit" disabled={gravando} className={`${VERDE} flex-1`}>Confirmar venda</button>
        </div>
      </form>
    </Janela>
  );
}

export function VendaRapida({ fotos, mudaPreco, onFechar, onVendeu }) {
  const [produtos, setProdutos] = useState([]);
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState([]);          // [{ produto, quantidade, valor }]
  const [desconto, setDesconto] = useState(SEM_DESCONTO);
  const [aviso, setAviso] = useState('');
  const [gravando, setGravando] = useState(false);
  const refBusca = useRef(null);
  useEffect(() => { api.get('/loja').then(r => setProdutos(r.data.filter(p => p.ativo !== 0))).catch(() => setAviso('Não consegui abrir a lista de produtos.')); }, []);

  const palavras = normalizar(busca).split(/\s+/).filter(Boolean);
  const achados = produtos.filter(p => { const t = normalizar([p.nome, p.marca, p.modelo, p.categoria, p.codigo_interno, p.codigo].join(' ')); return palavras.every(x => t.includes(x)); });
  const bruto = itens.reduce((s, i) => s + Math.round(num(i.quantidade) * num(i.valor) * 100) / 100, 0);
  const conta = calcular(bruto, desconto);
  const pecas = itens.reduce((s, i) => s + num(i.quantidade), 0);

  function adicionar(p) {
    setAviso('');
    setItens(l => l.some(i => i.produto.id === p.id)
      ? l.map(i => i.produto.id === p.id ? { ...i, quantidade: num(i.quantidade) + 1 } : i)
      : [...l, { produto: p, quantidade: 1, valor: p.preco_venda || 0 }]);
  }
  const mudar = (id, campo, v) => setItens(l => l.map(i => i.produto.id === id ? { ...i, [campo]: v } : i));

  // Enter: código lido inteiro entra na venda; se a busca só achou um produto, entra ele
  async function enter(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const texto = e.target.value.trim();
    if (!texto) return;
    const unico = achados.length === 1 ? achados[0] : null;
    setBusca('');
    const r = await api.get(`/loja?${new URLSearchParams({ codigo: texto })}`).catch(() => null);
    const p = r?.data?.length === 1 ? r.data[0] : unico;
    if (p && p.ativo !== 0) adicionar(p);
    else { setBusca(texto); refBusca.current?.select(); setAviso(achados.length > 1 ? 'Mais de um produto encontrado: toque no certo.' : `Nenhum produto com "${texto}".`); }
  }
  function tocar(p) {
    adicionar(p); setBusca('');
    if (!toque()) refBusca.current?.focus();        // pronto para a próxima leitura; no celular abriria o teclado
  }
  function fechar() {
    if (itens.length && !confirm('Fechar sem vender? Os itens escolhidos serão descartados.')) return;
    onFechar();
  }
  async function confirmar() {
    if (gravando || !itens.length) return;
    if (itens.some(i => num(i.quantidade) <= 0)) { setAviso('Há um item com quantidade zero. Corrija ou tire da venda.'); return; }
    if (conta.erro) { setAviso(conta.erro); return; }
    setGravando(true); setAviso('');
    try {
      const v = await vender(itens, itens.length === 1 ? `${qtd(pecas)} ${itens[0].produto.unidade || 'un'} de ${itens[0].produto.nome}` : `${itens.length} produtos`, desconto);
      if (v) return onVendeu(v);
    } catch (err) { setAviso(erroDe(err)); }
    setGravando(false);
  }

  return (
    <Janela titulo="Venda rápida" larga="max-w-5xl md:h-[88vh]" onFechar={fechar}>
      <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[3fr_2fr] overflow-y-auto md:overflow-hidden">
        {/* Produtos */}
        <div className="p-4 flex flex-col gap-3 md:min-h-0 md:border-r border-slate-200">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
            <input ref={refBusca} className="input-field pl-9" placeholder="Leia o código ou digite o nome..." value={busca} autoFocus={!toque()}
              onChange={e => { setBusca(e.target.value); setAviso(''); }} onKeyDown={enter}/>
          </div>
          {aviso && <p className="text-sm text-orange-700" role="alert">{aviso}</p>}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 content-start overflow-y-auto max-h-[36vh] md:max-h-none md:flex-1 md:min-h-0">
            {achados.map(p => (
              <button key={p.id} type="button" onClick={() => tocar(p)} className="text-left rounded-xl border border-slate-200 hover:border-green-600 p-2 min-w-0">
                <FotoPeca produto={p} foto={fotos[p.id]} icone={28} className="w-full h-16 md:h-20 rounded-lg"/>
                <p className="text-xs font-semibold text-slate-700 line-clamp-2 mt-1.5 break-words">{p.nome}</p>
                <p className="text-xs text-slate-400 truncate">{[p.codigo_interno, p.modelo].filter(Boolean).join(' · ')}</p>
                <div className="flex items-center justify-between gap-1 mt-0.5">
                  <span className="text-sm font-bold text-green-700">{fmt.moeda(p.preco_venda)}</span>
                  <span className={`text-xs ${p.estoque <= 0 ? 'text-orange-600 font-semibold' : 'text-slate-400'}`}>{qtd(p.estoque || 0)} {p.unidade}</span>
                </div>
              </button>
            ))}
            {!achados.length && <p className="col-span-full text-center text-sm text-slate-400 py-8">Nenhum produto encontrado.</p>}
          </div>
        </div>

        {/* Itens da venda */}
        <div className="flex flex-col md:min-h-0 border-t md:border-t-0 border-slate-200">
          <div className="flex-1 md:min-h-0 md:overflow-y-auto p-4 space-y-2">
            {!itens.length && <p className="text-center text-sm text-slate-400 py-8">Leia um código ou toque em um produto para começar.</p>}
            {itens.map(i => {
              const falta = num(i.quantidade) > (i.produto.estoque || 0);
              return (
                <div key={i.produto.id} className={`rounded-xl border p-3 ${falta ? 'border-orange-300' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-700 break-words min-w-0">{i.produto.nome}</p>
                    <button type="button" onClick={() => setItens(l => l.filter(x => x !== i))} className="p-1 text-red-500 hover:bg-red-50 rounded flex-shrink-0" title="Tirar da venda"><Trash2 size={15}/></button>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                    <Quantidade valor={i.quantidade} onChange={v => mudar(i.produto.id, 'quantidade', v)}/>
                    <label className="flex items-center gap-1 text-xs text-slate-500">R$
                      <input type="number" step="any" min="0" aria-label="Valor unitário" className="input-field !w-20 h-9 !px-2" value={i.valor} disabled={!mudaPreco || i.produto.preco_venda > 0} onChange={e => mudar(i.produto.id, 'valor', e.target.value)} onFocus={e => e.target.select()}/>
                    </label>
                    <span className="font-bold text-slate-700 text-sm">{fmt.moeda(num(i.quantidade) * num(i.valor))}</span>
                  </div>
                  {falta && <p className="text-xs text-orange-700 mt-1.5 flex items-center gap-1"><AlertTriangle size={12}/> Só tem {qtd(i.produto.estoque || 0)} {i.produto.unidade} no estoque</p>}
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-0 bg-white border-t border-slate-200 p-4 space-y-3 flex-shrink-0">
            {mudaPreco && itens.length > 0 && <Desconto valor={desconto} onChange={setDesconto} bruto={bruto}/>}
            {conta.erro && <p className="text-sm text-red-600" role="alert">{conta.erro}</p>}
            <div className="flex items-end justify-between">
              <span className="text-sm text-slate-500">{itens.length ? `${qtd(pecas)} ${pecas === 1 ? 'item' : 'itens'}` : 'Total'}</span>
              <span className="text-3xl font-bold text-green-700">{fmt.moeda(Math.max(0, conta.total))}</span>
            </div>
            <button type="button" onClick={confirmar} disabled={!itens.length || gravando} className={`${VERDE} w-full !py-3 !text-base`}>Confirmar venda</button>
          </div>
        </div>
      </div>
    </Janela>
  );
}

// Somas das vendas que valem (as desfeitas ficam de fora)
const somar = (vendas, c) => vendas.reduce((s, v) => s + (v.desfeita_em ? 0 : v[c] || 0), 0);

// Mesmo cartão "Líquido do mês" do Painel, só com as vendas da Loja. O olho é o mesmo do Painel: escondeu lá, esconde aqui.
const CHAVE_OLHO = 'dt_faturamento_visivel';
export function CartaoVendas({ sinal, onAbrir, onRanking }) {
  const [vendas, setVendas] = useState([]);
  const [visivel, setVisivel] = useState(() => localStorage.getItem(CHAVE_OLHO) !== 'false');
  useEffect(() => { api.get('/loja/vendas?periodo=mes').then(r => setVendas(r.data)).catch(() => {}); }, [sinal]);
  const mes = infoMesLoja(chaveMesLoja());
  const entrou = somar(vendas, 'entrou'), liquido = entrou - somar(vendas, 'custo');   // entrou = bruto já sem o desconto
  const total = contarVendas(vendas), primeiro = ranking(vendas)[0];
  const valor = v => visivel ? fmt.moeda(v) : '•••••••';
  function trocarOlho() { setVisivel(!visivel); localStorage.setItem(CHAVE_OLHO, String(!visivel)); }
  return (
    <div className="flex gap-4 flex-wrap">
    <div className="relative w-full sm:w-96">
      <button type="button" onClick={onAbrir} title="Ver as vendas que formam este valor"
        className="w-full text-left bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
        <span className="p-3 rounded-xl flex-shrink-0 bg-emerald-600"><DollarSign size={18} className="text-white"/></span>
        <span className="min-w-0 flex-1 pr-6">
          <span className="block text-slate-500 text-xs font-medium">Líquido da Loja <span className="text-slate-400 font-normal whitespace-nowrap">· {mes.inicio}–{mes.fim}</span></span>
          <span className={`block text-xl font-bold mt-0.5 ${visivel && liquido < 0 ? 'text-red-500' : 'text-slate-800'}`}>{valor(liquido)}</span>
          <span className="block text-xs font-medium mt-0.5 text-slate-400">Entrou: {valor(entrou)}</span>
        </span>
      </button>
      <button type="button" onClick={trocarOlho} title={visivel ? 'Ocultar valores' : 'Mostrar valores'} aria-label={visivel ? 'Ocultar valores' : 'Mostrar valores'}
        className="absolute top-2 right-2 p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700">{visivel ? <Eye size={14}/> : <EyeOff size={14}/>}</button>
    </div>
      <button type="button" onClick={onRanking} title="Ver o ranking dos mais vendidos"
        className="w-full sm:w-96 text-left bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
        <span className="p-3 rounded-xl flex-shrink-0 bg-amber-500"><Trophy size={18} className="text-white"/></span>
        <span className="min-w-0 flex-1">
          <span className="block text-slate-500 text-xs font-medium">Vendas e ranking <span className="text-slate-400 font-normal whitespace-nowrap">· {mes.inicio}–{mes.fim}</span></span>
          <span className="block text-xl font-bold mt-0.5 text-slate-800">{total} {total === 1 ? 'venda' : 'vendas'}</span>
          <span className="block text-xs font-medium mt-0.5 text-slate-400 truncate">{primeiro ? `Mais vendido: ${primeiro.nome}` : 'Nenhuma venda ainda'}</span>
        </span>
      </button>
    </div>
  );
}

// ── Ranking: soma a quantidade de cada produto. Empatou, fica na frente o que trouxe mais dinheiro ──
const contarVendas = vendas => new Set(vendas.filter(v => !v.desfeita_em).map(v => v.grupo)).size;
function ranking(vendas) {
  const m = new Map();
  for (const v of vendas) {
    if (v.desfeita_em) continue;
    const k = v.produto_id || `excluido ${v.codigo || v.nome}`;
    const p = m.get(k) || { k, id: v.produto_id, nome: v.nome, codigo: v.codigo, unidade: v.unidade || 'un', quantidade: 0, entrou: 0 };   // a lista vem da mais nova: vale o nome atual
    p.quantidade += v.quantidade; p.entrou += v.entrou;
    m.set(k, p);
  }
  return [...m.values()].sort((a, b) => b.quantidade - a.quantidade || b.entrou - a.entrou || a.nome.localeCompare(b.nome));
}
const MEDALHAS = [
  { nome: 'Diamante', icone: Gem,    fundo: 'linear-gradient(135deg,#cffafe,#a5b4fc)', texto: '#1e3a8a', borda: '#67e8f9' },
  { nome: 'Ouro',     icone: Trophy, fundo: 'linear-gradient(135deg,#fef3c7,#fbbf24)', texto: '#713f12', borda: '#fbbf24' },
  { nome: 'Prata',    icone: Medal,  fundo: 'linear-gradient(135deg,#f8fafc,#b6c2d1)', texto: '#1e293b', borda: '#b6c2d1' },
  { nome: 'Bronze',   icone: Medal,  fundo: 'linear-gradient(135deg,#fde6d3,#d08b5b)', texto: '#5b2c0d', borda: '#d08b5b' },
];
export function RankingVendas({ fotos, onFechar }) {
  const [periodo, setPeriodo] = useState('periodo=mes');
  const [vendas, setVendas] = useState(null);
  useEffect(() => { api.get(`/loja/vendas?${periodo}`).then(r => setVendas(r.data)).catch(() => setVendas([])); }, [periodo]);
  const lista = ranking(vendas || []), total = contarVendas(vendas || []), itens = lista.reduce((s, p) => s + p.quantidade, 0);
  const vendido = p => `${qtd(p.quantidade)} ${p.unidade}`;
  return (
    <Janela titulo="Mais vendidos da Loja" icone={Trophy} larga="max-w-3xl" onFechar={onFechar}>
      <div className="overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-2 flex-wrap">
            {[['periodo=mes', 'Mês da loja'], ['dias=30', '30 dias'], ['periodo=tudo', 'Desde o início']].map(([p, nome]) => (
              <button key={p} type="button" onClick={() => setPeriodo(p)} aria-pressed={periodo === p}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${periodo === p ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>{nome}</button>
            ))}
          </div>
          <p className="text-sm text-slate-500"><b className="text-lg text-slate-800">{total}</b> {total === 1 ? 'venda' : 'vendas'} · <b className="text-lg text-slate-800">{qtd(itens)}</b> {itens === 1 ? 'item' : 'itens'}</p>
        </div>
        {vendas && !lista.length && <p className="text-center text-sm text-slate-400 py-12">Nenhuma venda neste período.</p>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {lista.slice(0, 4).map((p, i) => {
            const m = MEDALHAS[i], Icone = m.icone;
            return (
              <div key={p.k} className="rounded-xl overflow-hidden bg-white flex flex-col min-w-0" style={{ border: `2px solid ${m.borda}` }}>
                <div className="px-3 py-2 flex items-center justify-between gap-1 text-sm font-bold" style={{ background: m.fundo, color: m.texto }}>
                  <span className="flex items-center gap-1.5"><Icone size={16}/> {m.nome}</span><span>{i + 1}º</span>
                </div>
                <FotoPeca produto={p} foto={fotos[p.id]} icone={36} className="w-full h-24"/>
                <div className="p-3 flex-1 flex flex-col">
                  <p className="text-sm font-semibold text-slate-700 line-clamp-2 break-words">{p.nome}</p>
                  <p className="text-xl font-bold text-slate-800 mt-auto pt-2">{vendido(p)}</p>
                  <p className="text-xs text-slate-500">Entrou {fmt.moeda(p.entrou)}</p>
                </div>
              </div>
            );
          })}
        </div>
        {lista.length > 4 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {lista.slice(4).map((p, i) => (
              <div key={p.k} className="flex items-center gap-3 px-3 py-2">
                <span className="w-8 text-sm font-bold text-slate-500">{i + 5}º</span>
                <FotoPeca produto={p} foto={fotos[p.id]} icone={18} className="w-9 h-9 rounded-lg flex-shrink-0"/>
                <p className="flex-1 min-w-0 text-sm text-slate-700 break-words">{p.nome}</p>
                <div className="text-right whitespace-nowrap"><p className="text-sm font-bold text-slate-700">{vendido(p)}</p><p className="text-xs text-slate-500">{fmt.moeda(p.entrou)}</p></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Janela>
  );
}

export function HistoricoVendas({ inicial = 1, isAdmin, onFechar, onMudou }) {
  const [dias, setDias] = useState(inicial);          // 1, 7, 30 ou 'mes' (mês da loja)
  const [vendas, setVendas] = useState(null);
  const ler = () => api.get(`/loja/vendas?${dias === 'mes' ? 'periodo=mes' : `dias=${dias}`}`).then(r => setVendas(r.data)).catch(() => setVendas([]));
  useEffect(() => { ler(); }, [dias]);
  const validas = (vendas || []).filter(v => !v.desfeita_em);
  const soma = c => somar(validas, c);
  const semCusto = isAdmin ? new Set(validas.filter(v => !v.custo).map(v => v.nome)).size : 0;
  const cartoes = [['Bruto', soma('bruto'), 'Preço cheio', 'text-slate-700'], ['Desconto', soma('desconto'), 'O que você deixou de receber', 'text-orange-700'], ['Entrou', soma('entrou'), 'Bruto menos desconto', 'text-blue-700'],
    ...(isAdmin ? [['Líquido', soma('entrou') - soma('custo'), 'Entrou menos o custo', 'text-green-700']] : [])];

  async function desfazer(v) {
    if (!confirm(`Desfazer a venda de ${qtd(v.quantidade)} ${v.unidade || 'un'} de "${v.nome}"? A quantidade volta ao estoque.`)) return;
    try {
      const r = await api.put('/loja/vendas/desfazer', { id: v.id });
      if (r.data.semProduto) alert('Venda desfeita. O produto já foi excluído, então não havia estoque para devolver.');
    } catch (e) { alert(erroDe(e)); }
    ler(); onMudou();
  }

  return (
    <Janela titulo="Vendas da Loja" larga="max-w-3xl" onFechar={onFechar}>
      <div className="p-4 flex items-center justify-between gap-3 flex-wrap border-b border-slate-100">
        <div className="flex gap-2 flex-wrap">
          {[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], ['mes', 'Mês da loja']].map(([d, nome]) => (
            <button key={d} type="button" onClick={() => setDias(d)} aria-pressed={dias === d}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${dias === d ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>{nome}</button>
          ))}
        </div>
        {!isAdmin && <p className="text-sm text-slate-500">Minhas vendas</p>}
        <div className={`grid grid-cols-2 gap-2 w-full ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          {cartoes.map(([nome, valor, dica, cor]) => (
            <div key={nome} className="bg-slate-50 rounded-xl px-3 py-2 min-w-0">
              <p className="text-xs font-semibold text-slate-500">{nome}</p>
              <p className={`text-lg font-bold ${cor}`}>{fmt.moeda(valor)}</p>
              <p className="text-xs text-slate-400">{dica}</p>
            </div>
          ))}
        </div>
        {semCusto > 0 && <p className="text-xs text-orange-700 flex items-center gap-1 w-full"><AlertTriangle size={12} className="flex-shrink-0"/> {semCusto === 1 ? '1 produto vendido está' : `${semCusto} produtos vendidos estão`} sem preço de custo: o líquido aparece maior do que é.</p>}
      </div>
      <div className="overflow-y-auto divide-y divide-slate-100 min-h-[12rem]">
        {vendas && !vendas.length && <p className="text-center text-sm text-slate-400 py-12">Nenhuma venda neste período.</p>}
        {(vendas || []).map(v => (
          <div key={v.id} className={`px-4 py-3 flex items-center gap-3 ${v.desfeita_em ? 'opacity-60' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold text-slate-700 break-words ${v.desfeita_em ? 'line-through' : ''}`}>{qtd(v.quantidade)} {v.unidade} · {v.nome}</p>
              <p className="text-xs text-slate-400">{[v.codigo, fmt.dataHora(v.criado_em).slice(0, -3), v.usuario].filter(Boolean).join(' · ')}</p>
              {v.desconto > 0 && <p className="text-xs text-orange-700">Desconto de {fmt.moeda(v.desconto)} sobre {fmt.moeda(v.bruto)}</p>}
            </div>
            <span className={`text-sm font-bold text-slate-700 whitespace-nowrap ${v.desfeita_em ? 'line-through' : ''}`}>{fmt.moeda(v.entrou)}</span>
            {v.desfeita_em ? <span className="text-xs text-slate-500 w-20 text-right">Desfeita</span>
              : <button type="button" onClick={() => desfazer(v)} className="text-xs text-blue-600 hover:underline inline-flex items-center justify-end gap-1 w-20"><Undo2 size={13}/> Desfazer</button>}
          </div>
        ))}
      </div>
    </Janela>
  );
}

export function BarraVendida({ venda, onFechar, onDesfez }) {
  const [erro, setErro] = useState('');
  useEffect(() => { const t = setTimeout(onFechar, 12000); return () => clearTimeout(t); }, []);
  async function desfazer() {
    try { await api.put('/loja/vendas/desfazer', { grupo: venda.grupo }); onDesfez(); }
    catch (e) { setErro(erroDe(e)); }
  }
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg bg-slate-900 text-white text-sm rounded-xl shadow-xl px-4 py-3 flex items-center gap-3" role="status">
      <span className="flex-1 min-w-0">{erro || <>Vendido: {venda.descricao} · <b>{fmt.moeda(venda.total)}</b></>}</span>
      <button type="button" onClick={desfazer} className="font-semibold text-sky-300 hover:underline inline-flex items-center gap-1"><Undo2 size={14}/> Desfazer</button>
      <button type="button" onClick={onFechar} className="text-white/60 hover:text-white" title="Fechar"><X size={16}/></button>
    </div>
  );
}
