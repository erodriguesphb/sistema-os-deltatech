import { useEffect, useState, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer, Save, Trash2, Plus, X, Camera, ImagePlus, ChevronLeft, ChevronRight, Edit2, Search, CalendarClock, MessageCircle, FileText, Upload, Mic } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS, parseSQLiteDate, urlUpload } from '../utils/api';
import { usePermissoes } from '../context/PermissoesContext';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import { imprimirOS } from '../components/OSImpressao';
import { imprimirRecibo } from '../components/OSRecibo';
import OSCupomTermico from '../components/OSCupomTermico';
import OSEtiqueta from '../components/OSEtiqueta';
import RetornoGarantia from '../components/RetornoGarantia';
import AprovacaoOrcamento from '../components/AprovacaoOrcamento';
import VozAtualizarOS from '../components/VozAtualizarOS';
import { ehComputador } from '../utils/voz';
import OrcamentoEnviado from '../components/OrcamentoEnviado';
import { CONDICOES_PECA } from '../utils/textosLei';
import CorrigirItem from '../components/CorrigirItem';
import AnaliseTecnicaOS from '../components/AnaliseTecnica';
import { ehOrcamento, taxaDaOS, textosTaxa, textoOrcamentoWhatsApp } from '../utils/taxaBancada';
import { normalizarTelefone, digitosDaBusca, soDigitos } from '../utils/telefone';
import { linkDaOS } from '../servidor/linkStatus';
import AnaliseSemReparo from '../components/AnaliseSemReparo';
import LembreteCupomModal from '../components/LembreteCupomModal';
import { Field, SelectField } from '../components/FormField';
import GarantiaBadge from '../components/GarantiaBadge';
import LinhaTempoStatus from '../components/LinhaTempoStatus';
import LinkAcompanhamento from '../components/LinkAcompanhamento';
import { FormaPagamentoDaOS } from '../components/FormaPagamentoFaltando';
import FluxoStatus, { FECHADOS, COM_SAIDA, CONFIRMAR_STATUS, PAGAMENTOS } from '../components/FluxoStatus';
import SeloPagador, { SeloDoCliente, PrazosDaOS, useSelosClientes } from '../components/SeloPagador';
import { normalizar } from '../utils/texto';
import { abrirWhatsAppLembrete, tipoTemplatePorSituacao } from '../utils/whatsapp';
import { calcularDescontoCupom } from '../utils/cupons';
import { camposDiferentes, nomesDosCampos, versaoAberta, telaOS } from '../utils/edicaoOS';
import { TicketPercent, Receipt } from 'lucide-react';

const STATUSES = ['orcamento','aberto','em_andamento','aguardando_peca','aguardando_cliente','finalizado','aguardando_pagamento','entregue','sem_reparo','cancelado'];
const CONDICOES = [
  {value:'bom', label:'Bom'},
  {value:'regular', label:'Regular'},
  {value:'ruim', label:'Ruim'},
  {value:'quebrado', label:'Quebrado'},
  {value:'não verificado', label:'Não verificado'},
  {value:'N/A', label:'N/A (Não se aplica)'},
];

const CARREGADOR = [
  {value:'nao_informado', label:'Não informado'},
  {value:'acompanha', label:'Acompanha'},
  {value:'nao_acompanha', label:'Não acompanha'},
];

// Valor para <input type="datetime-local"> no horário LOCAL. data_saida pode vir em UTC
// ("...Z" quando o sistema preenche sozinho); cortar a string mostrava 3h adiantado.
function paraInputLocal(d) {
  const dt = parseSQLiteDate(d);
  if (!dt || isNaN(dt)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}T${p(dt.getHours())}:${p(dt.getMinutes())}`;
}

const centavos = v => Math.round((Number(v) || 0) * 100) / 100;

export default function OSDetalhe() {
  const { id } = useParams();
  const selos = useSelosClientes();
  const navigate = useNavigate();
  const { pode } = usePermissoes();
  const { usuario } = useAuth();
  const { empresa } = useEmpresa();
  const isAdmin = usuario?.perfil === 'admin';
  const [os, setOs] = useState(null);
  const [statusSalvo, setStatusSalvo] = useState(null);
  const [pedidoStatus, setPedidoStatus] = useState(null);
  const [tecnicos, setTecnicos] = useState([]);
  const [servicos, setServicos] = useState([]);
  const [produtos, setProdutos] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [itens, setItens] = useState([]);
  const [fotos, setFotos] = useState([]);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [carrosselAberto, setCarrosselAberto] = useState(false);
  const [carrosselIdx, setCarrosselIdx] = useState(0);
  const [cupomAberto, setCupomAberto] = useState(false);
  const [etiquetaAberta, setEtiquetaAberta] = useState(false);
  const [folhaPronta, setFolhaPronta] = useState(null);   // 'os' | 'recibo', pedidos pela voz: o navegador só abre a folha com um clique
  // Link ?abrir=cupom|etiqueta|os|recibo (assistente de voz): abre a prévia quando a OS carrega e limpa o endereço
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const abrir = params.get('abrir');
    if (!abrir || String(os?.id) !== id) return;
    setCupomAberto(abrir === 'cupom'); setEtiquetaAberta(abrir === 'etiqueta'); setFolhaPronta(['os', 'recibo'].includes(abrir) ? abrir : null);
    setParams({}, { replace: true });
  }, [params, os?.id, id]);
  const [voz, setVoz] = useState(null);   // atualizar por voz: '1' ou o campo por onde começar
  useEffect(() => {
    const campo = params.get('atualizar');
    if (!campo || String(os?.id) !== id) return;
    if (ehComputador() && pode('ordens', 'editar') && !FECHADOS.includes(statusSalvo)) setVoz(campo);
    setParams({}, { replace: true });
  }, [params, os?.id, id, statusSalvo]);
  useEffect(() => setVoz(null), [id]);
  const [lembreteCupom, setLembreteCupom] = useState(null); // situação da cobrança quando o modal está aberto
  const [modalClienteAberto, setModalClienteAberto] = useState(false);
  const [clientes, setClientes] = useState([]);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [notasFiscais, setNotasFiscais] = useState([]);
  const [enviandoNF, setEnviandoNF] = useState(false);
  const [codigoCupom, setCodigoCupom] = useState('');
  const [aplicandoCupom, setAplicandoCupom] = useState(false);
  const [erroCupom, setErroCupom] = useState('');
  const inputFotoRef = useRef();
  const inputNFRef = useRef();

  // Versão gravada que esta tela abriu. Comparando com ela dá para saber o que ainda não foi salvo aqui
  // e o que outro aparelho mudou (utils/edicaoOS.js).
  const baseRef = useRef(null);
  const telaRef = useRef(null);
  telaRef.current = os && { ...os, itens };
  const [mudouFora, setMudouFora] = useState(null);   // { campos, fechou } = outro aparelho mudou e aqui há texto não salvo
  const [avisoJuntou, setAvisoJuntou] = useState('');

  function mostrar(nova) {
    baseRef.current = nova;
    setOs(nova);
    setStatusSalvo(nova.status);
    setItens(nova.itens || []);
    setMudouFora(null);
  }
  const [erroCarga, setErroCarga] = useState('');
  function load() {
    setErroCarga('');
    api.get(`/ordens/${id}`).then(r => { mostrar(r.data); setAvisoJuntou(''); }).catch(e => setErroCarga(e.response?.data?.erro || 'Não foi possível abrir esta OS.'));
    api.get('/produtos').then(r => setProdutos(r.data));   // o estoque muda junto com a OS
  }
  const naoSalvos = () => (baseRef.current && telaRef.current ? camposDiferentes(versaoAberta(baseRef.current), telaRef.current) : []);

  // Traz a versão gravada e mantém por cima o que foi escrito aqui e ainda não foi salvo
  async function recarregarMantendo() {
    const { data: nova } = await api.get(`/ordens/${id}`);
    const base = baseRef.current, tela = telaRef.current;
    if (!base || String(tela?.id) !== String(nova.id)) { mostrar(nova); return; }
    const mudou = camposDiferentes(versaoAberta(base), nova);
    // OS fechada não aceita edição. Se o status mudou, vale o gravado (e a data de saída que veio com ele).
    const meus = FECHADOS.includes(nova.status) ? [] : naoSalvos().filter(c => nova.status === base.status || !['status', 'data_saida'].includes(c));
    mostrar(nova);
    const manter = Object.fromEntries(meus.filter(c => c !== 'itens').map(c => [c, tela[c]]));
    if (meus.includes('cliente_id')) for (const c of ['cliente_nome', 'cliente_telefone', 'cliente_email', 'cliente_cpf_cnpj']) manter[c] = tela[c];
    setOs({ ...nova, ...manter });
    if (meus.includes('itens')) setItens([...tela.itens]);
    const nosDois = meus.filter(c => mudou.includes(c));
    setAvisoJuntou(!meus.length ? '' : `O que você escreveu continua aqui, mas ainda não foi salvo (${nomesDosCampos(meus)}). Confira e clique em Salvar.${nosDois.length ? ` Mudou nos dois lugares e ficou o seu: ${nomesDosCampos(nosDois)}.` : ''}`);
  }

  // Outro aparelho mudou esta OS? Sem nada escrito aqui, atualiza sozinho; com texto não salvo, avisa.
  async function conferirMudanca() {
    if (!baseRef.current) return;
    try {
      const { data: nova } = await api.get(`/ordens/${id}`);
      if (!naoSalvos().length) { mostrar(nova); return; }
      const campos = camposDiferentes(versaoAberta(baseRef.current), nova);
      setMudouFora(campos.length ? { campos, fechou: FECHADOS.includes(nova.status) } : null);
    } catch { /* OS excluída no outro aparelho: o Salvar avisa */ }
  }
  useEffect(() => {
    const temNaoSalvo = () => naoSalvos().length > 0;
    telaOS.temNaoSalvo = temNaoSalvo;
    window.addEventListener('dados-sincronizados', conferirMudanca);
    return () => {
      window.removeEventListener('dados-sincronizados', conferirMudanca);
      if (telaOS.temNaoSalvo === temNaoSalvo) telaOS.temNaoSalvo = null;
    };
  }, [id]);

  // Toda gravação da OS passa por aqui: manda junto a versão aberta, para não gravar por cima de outro aparelho
  async function gravar(extra = {}) {
    try {
      const { data } = await api.put(`/ordens/${id}`, { ...os, itens, ...extra, _base: versaoAberta(baseRef.current) });
      if (data?.aviso) alert(data.aviso);
    } catch (e) {
      if (e.response?.status === 409) await conferirMudanca();
      throw e;
    }
  }

  function loadFotos() {
    api.get(`/ordens/${id}/fotos`).then(r => setFotos(r.data)).catch(() => {});
  }

  function loadNotasFiscais() {
    api.get(`/ordens/${id}/notas-fiscais`).then(r => setNotasFiscais(r.data)).catch(() => {});
  }

  useEffect(() => {
    load();
    loadFotos();
    loadNotasFiscais();
    api.get('/auth/tecnicos').then(r => setTecnicos(r.data)).catch(e => console.error('Erro ao buscar técnicos:', e));
    api.get('/servicos').then(r => setServicos(r.data));
  }, [id]);

  async function uploadFotos(e) {
    const arquivos = Array.from(e.target.files);
    if (!arquivos.length) return;
    setEnviandoFoto(true);
    try {
      const form = new FormData();
      arquivos.forEach(f => form.append('fotos', f));
      await api.post(`/ordens/${id}/fotos`, form, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      loadFotos();
    } catch (err) {
      alert(err.response?.data?.erro || err.message || 'Erro ao enviar foto.');
    } finally {
      setEnviandoFoto(false);
      e.target.value = '';
    }
  }

  async function deletarFoto(fotoId) {
    if (!confirm('Excluir esta foto?')) return;
    try { await api.delete(`/ordens/${id}/fotos/${fotoId}`); }
    catch (err) { alert(err.response?.data?.erro || 'Não foi possível excluir a foto.'); return; }
    setFotos(fs => {
      const novas = fs.filter(f => f.id !== fotoId);
      // Ajusta índice do carrossel se necessário
      if (carrosselIdx >= novas.length) setCarrosselIdx(Math.max(0, novas.length - 1));
      return novas;
    });
  }

  // Versão GitHub: guarda só o número da NF (sem arquivo)
  const [numeroNF, setNumeroNF] = useState('');
  async function adicionarNumeroNF() {
    const numero = numeroNF.trim();
    if (!numero) return;
    setEnviandoNF(true);
    try {
      await api.post(`/ordens/${id}/notas-fiscais/numero`, { numero });
      setNumeroNF('');
      loadNotasFiscais();
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao salvar o número da nota.');
    } finally {
      setEnviandoNF(false);
    }
  }

  async function deletarNotaFiscal(nfId) {
    if (!confirm('Excluir esta nota fiscal?')) return;
    try {
      await api.delete(`/ordens/${id}/notas-fiscais/${nfId}`);
      setNotasFiscais(ns => ns.filter(n => n.id !== nfId));
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao excluir nota fiscal.');
    }
  }

  function toggleNfPj(e) {
    const marcado = e.target.checked;
    if (!marcado && notasFiscais.length > 0) {
      alert('Exclua os números de nota fiscal antes de desmarcar esta opção.');
      return;
    }
    setOs(o => ({ ...o, nf_pj: marcado ? 1 : 0 }));
  }

  function abrirCarrossel(idx) {
    setCarrosselIdx(idx);
    setCarrosselAberto(true);
  }

  function prevFoto() {
    setCarrosselIdx(i => (i - 1 + fotos.length) % fotos.length);
  }

  function nextFoto() {
    setCarrosselIdx(i => (i + 1) % fotos.length);
  }

  function abrirModalCliente() {
    if (!clientes.length) {
      api.get('/clientes').then(r => setClientes(r.data)).catch(() => {});
    }
    setBuscaCliente('');
    setModalClienteAberto(true);
  }

  function selecionarCliente(c) {
    setOs(o => ({
      ...o,
      cliente_id: c.id,
      cliente_nome: c.nome,
      cliente_telefone: c.telefone || '',
      cliente_email: c.email || '',
      cliente_cpf_cnpj: c.cpf_cnpj || '',
    }));
    setModalClienteAberto(false);
  }

  function setField(field) { return e => setOs(o => ({ ...o, [field]: e.target.value })); }

  function setMoney(field) {
    return e => setOs(o => {
      const updated = { ...o, [field]: e.target.value };
      const vp = parseFloat(updated.valor_pecas) || 0;
      const vm = parseFloat(updated.valor_mao_obra) || 0;
      const desc = parseFloat(updated.desconto) || 0;
      // Cupom: prévia do desconto (o servidor recalcula ao salvar)
      const cup = calcularDescontoCupom(updated.cupom, { ...updated, itens }).valor;
      updated.valor_cupom = cup;
      updated.valor_total = centavos(Math.max(0, vp + vm - desc - cup));
      return updated;
    });
  }

  // Auto-calcula valor_pecas (soma de TODOS os itens: peças + serviços) e valor_total sempre que os itens mudam.
  // Compara antes de atualizar para evitar render desnecessário (que causava travamento ao abrir a OS).
  // Em orçamento os valores são a proposta ao cliente: editáveis e guardados (só o cupom espera a aprovação).
  const emOrcamento = os?.status === 'orcamento';
  useEffect(() => {
    if (!os || FECHADOS.includes(statusSalvo)) return;   // OS fechada: mostra o que foi cobrado
    const totalItens = centavos(itens.reduce((sum, i) => sum + (parseFloat(i.valor_total) || 0), 0));
    const vm = parseFloat(os.valor_mao_obra) || 0;
    const desc = parseFloat(os.desconto) || 0;
    // Cupom (prévia — o servidor recalcula ao salvar). Sem cupom, cup = 0 e nada muda.
    const cup = calcularDescontoCupom(os.cupom, { status: os.status, valor_pecas: totalItens, valor_mao_obra: vm, desconto: desc, itens }).valor;
    const total = centavos(Math.max(0, totalItens + vm - desc - cup));
    const pecasAtuais = parseFloat(os.valor_pecas) || 0;
    const totalAtual  = parseFloat(os.valor_total) || 0;
    const cupAtual    = parseFloat(os.valor_cupom) || 0;
    if (Math.abs(pecasAtuais - totalItens) < 0.001 && Math.abs(totalAtual - total) < 0.001 && Math.abs(cupAtual - cup) < 0.001) return;
    setOs(o => ({ ...o, valor_pecas: totalItens, valor_total: total, ...(o.cupom || o.valor_cupom ? { valor_cupom: cup } : {}) }));
  }, [itens, emOrcamento, os?.cupom]);

  async function aplicarCupom() {
    const codigo = codigoCupom.trim();
    if (!codigo) return;
    setAplicandoCupom(true); setErroCupom('');
    try {
      const { data } = await api.post(`/cupons/aplicar/${id}`, { codigo });
      setOs(o => ({ ...o, cupom: data.cupom, cupom_id: data.cupom.id, cupom_codigo: data.cupom.codigo }));
      setCodigoCupom('');
    } catch (err) {
      setErroCupom(err.response?.data?.erro || 'Não foi possível aplicar o cupom.');
    } finally { setAplicandoCupom(false); }
  }

  async function removerCupom() {
    if (!confirm(`Remover o cupom ${os.cupom?.codigo} desta OS?`)) return;
    try {
      await api.delete(`/cupons/aplicar/${id}`);
      setOs(o => ({ ...o, cupom: null, cupom_id: null, cupom_codigo: null, valor_cupom: 0 }));
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao remover o cupom.'); }
  }

  function addItem() {
    setItens(its => [...its, { tipo:'servico', item_id:'', descricao:'', quantidade:1, valor_unitario:0, valor_total:0, valor_custo:0 }]);
  }

  function updateItem(i, field, val) {
    setItens(its => {
      const novo = its.map((item, idx) => idx === i ? { ...item, [field]: val } : item);
      const item = { ...novo[i] };
      // Trocou Serviço ↔ Peça: o código do catálogo é de outra lista, então o item escolhido sai
      if (field === 'tipo' && its[i].tipo !== val && its[i].item_id) {
        novo[i] = { ...item, item_id: '', descricao: '', valor_unitario: 0, valor_total: 0, valor_custo: 0 };
        return novo;
      }
      if (field === 'quantidade' || field === 'valor_unitario') {
        item.valor_total = centavos((parseFloat(item.quantidade)||0) * (parseFloat(item.valor_unitario)||0));
        novo[i] = item;
      }
      if (field === 'item_id' && item.tipo === 'servico') {
        const svc = servicos.find(s => String(s.id) === String(val));
        if (svc) { item.descricao = svc.nome; item.valor_unitario = svc.preco; item.valor_total = centavos(svc.preco * (item.quantidade||1)); item.valor_custo = svc.preco_custo || 0; novo[i] = item; }
      }
      if (field === 'item_id' && item.tipo === 'produto') {
        const prd = produtos.find(p => String(p.id) === String(val));
        if (prd) { item.descricao = prd.nome; item.valor_unitario = prd.preco_venda; item.valor_total = centavos(prd.preco_venda * (item.quantidade||1)); item.valor_custo = prd.preco_custo || 0; novo[i] = item; }
      }
      return novo;
    });
  }

  function itemDaVoz(tipo, c) {
    const preco = Number(tipo === 'servico' ? c.preco : c.preco_venda) || 0;
    setItens(its => [...its, { tipo, item_id: c.id, descricao: c.nome, quantidade: 1, valor_unitario: preco, valor_total: centavos(preco), valor_custo: c.preco_custo || 0 }]);
  }
  function tirarItemDaVoz(tipo, itemId) {
    setItens(its => { const i = its.findLastIndex(x => !x.id && x.tipo === tipo && String(x.item_id) === String(itemId)); return i < 0 ? its : its.filter((_, k) => k !== i); });
  }
  async function salvarDaVoz() {
    setSalvando(true);
    try { await gravar(); window.dispatchEvent(new Event('os-atualizada')); setVoz(null); load(); }
    catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar.'); }
    setSalvando(false);
  }

  function removeItem(i) { setItens(its => its.filter((_, idx) => idx !== i)); }

  async function salvar() {
    setSalvando(true);
    try {
      await gravar();
      // Notifica todos os componentes (sino, dashboard, etc) que houve mudança de OS
      window.dispatchEvent(new Event('os-atualizada'));
      navigate('/');
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao salvar.');
      setSalvando(false);
    }
  }

  // Muda o status pelo fluxo (botões de próximo passo) e continua na OS
  async function mudarStatus(novo, motivo, extra = {}) {
    await gravar({ status: novo, motivo_status: motivo || undefined, ...extra });
    // Passo "Enviei o orçamento": guarda também quem enviou, quando e o valor
    if (statusSalvo === 'orcamento' && novo === 'aguardando_cliente' && Number(os.valor_total) > 0) await api.put(`/ordens/${id}/orcamento-enviado`);
    window.dispatchEvent(new Event('os-atualizada'));
    load();
  }

  // Link do cliente já pronto: o WhatsApp precisa abrir no próprio clique (senão o navegador bloqueia)
  const [linkCliente, setLinkCliente] = useState('');
  useEffect(() => {
    if (os?.created_at) linkDaOS(os).then(i => setLinkCliente(i?.url || '')).catch(() => {});
  }, [os?.created_at, os?.status, os?.data_saida]);
  const [abriuWhats, setAbriuWhats] = useState(false);
  useEffect(() => setAbriuWhats(false), [id]);
  async function enviarOrcamento() {
    if (!(parseFloat(os.valor_total) > 0)) { alert('Preencha as peças, os serviços ou a mão de obra antes de enviar o orçamento.'); return; }
    const tel = normalizarTelefone(os.cliente_telefone);
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(textoOrcamentoWhatsApp(os, itens, empresa, linkCliente))}`, '_blank', 'noopener,noreferrer');
    setAbriuWhats(true);
    // Grava o que foi enviado, para a OS ficar igual à mensagem do cliente
    if (!pode('ordens','editar')) return;
    try {
      await gravar({ status: statusSalvo });
      window.dispatchEvent(new Event('os-atualizada'));
      load();
    } catch (err) { alert(err.response?.data?.erro || 'A mensagem abriu, mas a OS não foi salva. Clique em Salvar.'); }
  }

  async function excluir() {
    if (!confirm(`Excluir a OS ${os.numero}?`)) return;
    try { await api.delete(`/ordens/${id}`); }
    catch (e) { alert(e.response?.data?.erro || 'Não foi possível excluir.'); return; }
    window.dispatchEvent(new Event('os-atualizada'));
    navigate('/ordens');
  }

  const qCliente = normalizar(buscaCliente), numCliente = digitosDaBusca(buscaCliente);
  const clientesFiltrados = clientes.filter(c => !qCliente ||
    normalizar(c.nome).includes(qCliente) ||
    c.telefone?.includes(buscaCliente) || c.cpf_cnpj?.includes(buscaCliente) ||
    (numCliente && (soDigitos(c.telefone).includes(numCliente) || soDigitos(c.cpf_cnpj).includes(numCliente))));

  if (!os && erroCarga) return <div className="card text-center py-12 space-y-3"><p className="text-slate-600">{erroCarga}</p><Link to="/ordens" className="btn-secondary inline-flex"><ArrowLeft size={16}/> Voltar</Link></div>;
  if (!os) return <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700"/></div>;
  const fechada = FECHADOS.includes(statusSalvo);
  // Estoque que esta OS pode usar: o que está na prateleira + o que ela mesma já tirou quando foi salva
  const somaPeca = (lista, pid) => (lista || []).reduce((s, it) => s + (it.tipo === 'produto' && String(it.item_id) === String(pid) ? Number(it.quantidade) || 0 : 0), 0);
  const estoqueParaOS = p => (Number(p.estoque) || 0) + (['cancelado', 'sem_reparo'].includes(statusSalvo) ? 0 : somaPeca(baseRef.current?.itens, p.id));
  // Na lista de status, escolher um status de fechamento abre a mesma confirmação dos botões
  const escolherStatusNaLista = e => {
    const v = e.target.value;
    if (CONFIRMAR_STATUS.includes(v) && v !== statusSalvo) setPedidoStatus(v);
    else setOs(o => ({ ...o, status: v }));
  };

  return (
    <div className="space-y-5 max-w-[1600px] w-full">
      {folhaPronta && (
        <div className="card flex items-center justify-between gap-3 flex-wrap border-2 border-blue-300">
          <p className="font-semibold text-slate-800">{folhaPronta === 'os' ? 'Folha da OS pronta para abrir.' : 'Recibo pronto para abrir.'}</p>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setFolhaPronta(null)}>Fechar</button>
            <button type="button" className="btn-primary" onClick={() => { (folhaPronta === 'os' ? imprimirOS : imprimirRecibo)(os, itens, empresa); setFolhaPronta(null); }}>
              <Printer size={15}/> {folhaPronta === 'os' ? 'Abrir e imprimir a OS' : 'Abrir e imprimir o recibo'}
            </button>
          </div>
        </div>
      )}
      {/* Cabeçalho */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link to="/" title="Voltar para o Dashboard" className="btn-metal"><ArrowLeft size={18} strokeWidth={2.75}/> Voltar</Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-800 font-mono">{os.numero}</h1>
              <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
              <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} />
            </div>
            {os.cliente_nome && <p className="text-base font-bold text-slate-800 leading-snug break-words">{os.cliente_nome}</p>}
            <p className="text-slate-500 text-xs">Entrada: {fmt.dataHora(os.data_entrada)}</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => imprimirOS(os, itens, empresa)} className="btn-secondary">
            <Printer size={15}/> Imprimir OS
          </button>
          <button onClick={() => imprimirRecibo(os, itens, empresa)} className="btn-secondary">
            <Receipt size={15}/> Imprimir Recibo
          </button>
          <button onClick={() => setCupomAberto(true)} className="btn-secondary">
            🧾 Cupom Térmico
          </button>
          <button onClick={() => setEtiquetaAberta(true)} className="btn-secondary" title="Etiqueta para colar no aparelho">
            🏷️ Etiqueta
          </button>
          {pode('ordens','editar') && !fechada && ehComputador() && (
            <button onClick={() => setVoz('1')} className="btn-secondary"><Mic size={15}/> Atualizar por voz</button>
          )}
          {pode('ordens','editar') && !fechada && (
            <button onClick={salvar} disabled={salvando} className="btn-primary">
              <Save size={15}/> {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          )}
          {pode('ordens','excluir') && <button onClick={excluir} className="btn-danger"><Trash2 size={15}/></button>}
        </div>
      </div>

      {mudouFora && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-center justify-between gap-3 flex-wrap">
          <p className="min-w-0">
            <span className="font-semibold">Esta OS mudou em outro lugar: </span>{nomesDosCampos(mudouFora.campos)}.{' '}
            {mudouFora.fechou
              ? 'Ela foi fechada, então o que você escreveu aqui não pode ser salvo. Copie o que precisar antes de atualizar.'
              : 'O que você escreveu aqui ainda não foi salvo.'}
          </p>
          <button type="button" onClick={recarregarMantendo} className="btn-primary py-1.5 text-xs">
            {mudouFora.fechou ? 'Atualizar a OS' : 'Trazer as mudanças e manter o que escrevi'}
          </button>
        </div>
      )}
      {avisoJuntou && !mudouFora && (
        <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">{avisoJuntou}</div>
      )}

      {voz && !fechada && (
        <VozAtualizarOS os={os} inicial={voz} tecnicos={tecnicos} usuario={usuario} servicos={servicos} produtos={produtos} temEstoque={p => estoqueParaOS(p) > 0} salvando={salvando}
          onCampo={(campo, valor) => setOs(o => ({ ...o, [campo]: valor }))} onItem={itemDaVoz} onTirarItem={tirarItemDaVoz}
          onStatus={s => { setVoz(null); setPedidoStatus(s); }} onSalvar={salvarDaVoz} onFechar={() => setVoz(null)}/>
      )}

      <FluxoStatus os={os} statusSalvo={statusSalvo} podeEditar={pode('ordens','editar')} ehAdmin={isAdmin}
        onMudar={mudarStatus} onReaberta={() => { window.dispatchEvent(new Event('os-atualizada')); recarregarMantendo(); }} versao={os.updated_at}
        pedido={pedidoStatus} onPedidoVisto={() => setPedidoStatus(null)} />

      <RetornoGarantia os={os} podeEditar={pode('ordens','editar')} fechada={fechada} onMudou={() => { window.dispatchEvent(new Event('os-atualizada')); recarregarMantendo(); }} />

      {fechada && <FormaPagamentoDaOS os={baseRef.current || os} podeEditar={pode('ordens','editar')} onMudou={load} />}

      {(statusSalvo === 'sem_reparo' || (statusSalvo === 'cancelado' && taxaDaOS(os) > 0)) && <AnaliseSemReparo os={os} podeEditar={pode('ordens','editar')} onMudou={load} />}

      <div className="grid lg:grid-cols-3 gap-5">
        {/* Coluna principal */}
        <div className="lg:col-span-2 space-y-5">

          {/* Dados gerais */}
          <fieldset disabled={fechada} className="card space-y-4 min-w-0">
            <h2 className="font-semibold text-slate-700">Dados da OS</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <SelectField label="Status" value={os.status} onChange={escolherStatusNaLista}
                options={STATUSES.map(s => ({value:s, label:STATUS_LABELS[s]}))}/>
              <SelectField label="Técnico Responsável" value={os.tecnico_id||''} onChange={setField('tecnico_id')}
                options={[{value:'',label:'— selecione —'}, ...tecnicos.map(t => ({value:t.id,label:t.nome}))]}/>
              <SelectField label="Aberta por" value={os.criado_por_id||''} onChange={setField('criado_por_id')}
                options={[
                  ...(os.criado_por_id && !tecnicos.some(t => String(t.id) === String(os.criado_por_id))
                    ? [{value:os.criado_por_id, label:os.criado_por_nome || '—'}] : [{value:'', label:'— selecione —'}]),
                  ...tecnicos.map(t => ({value:t.id,label:t.nome}))]}/>
              <Field label="Previsão de entrega" value={os.data_previsao||''} onChange={setField('data_previsao')} type="date"/>
              {/* Só depois que o aparelho saiu. Antes disso, a data vai na janela de confirmação (FluxoStatus) */}
              {COM_SAIDA.includes(statusSalvo) && <Field label="Data de saída" value={paraInputLocal(os.data_saida)} onChange={e => {
                const val = e.target.value;
                // Guarda em UTC (como o sistema faz sozinho): o banco converte para hora local ao calcular garantia
                setOs(o => ({ ...o, data_saida: val ? new Date(val).toISOString() : '' }));
              }} type="datetime-local"/>}
              <Field label="Problema descrito" value={os.problema_descrito||''} onChange={setField('problema_descrito')} rows={3} span={2}/>
              <Field label="Diagnóstico técnico" value={os.diagnostico||''} onChange={setField('diagnostico')} rows={3} span={2}/>
              <Field label="Solução aplicada" value={os.solucao||''} onChange={setField('solucao')} rows={3} span={2}/>
            </div>
          </fieldset>

          {/* ── Lembrete de Pagamento (visível só quando status = aguardando_pagamento) ── */}
          {os.status === 'aguardando_pagamento' && (() => {
            // Calcula situação visual da data prometida (usa data LOCAL, não UTC,
            // para não virar o dia depois das 21h em fuso UTC-3)
            const dataProm = os.data_pagamento_prometida;
            let situacao = 'sem_data', diasFalta = null, situacaoLabel = '', cor = 'amber';
            if (dataProm) {
              const agora = new Date();
              const hoje  = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
              const [ay, am, ad] = dataProm.slice(0,10).split('-').map(Number);
              const data  = new Date(ay, am - 1, ad);
              diasFalta = Math.round((data - hoje) / 86400000);
              if (diasFalta < 0)        { situacao='atrasado'; situacaoLabel = `Atrasado há ${Math.abs(diasFalta)} dia(s)`; cor='red'; }
              else if (diasFalta === 0) { situacao='hoje';     situacaoLabel = 'Vence HOJE';                                cor='red'; }
              else if (diasFalta === 1) { situacao='amanha';   situacaoLabel = 'Vence amanhã';                              cor='amber'; }
              else                      { situacao='futuro';   situacaoLabel = `Em ${diasFalta} dia(s)`;                    cor='emerald'; }
            }
            const corClasses = {
              red:     { border:'border-red-300',     bg:'bg-red-50',     text:'text-red-700',     icon:'text-red-600',     btn:'bg-red-600 hover:bg-red-700' },
              amber:   { border:'border-amber-300',   bg:'bg-amber-50',   text:'text-amber-700',   icon:'text-amber-600',   btn:'bg-amber-600 hover:bg-amber-700' },
              emerald: { border:'border-emerald-300', bg:'bg-emerald-50', text:'text-emerald-700', icon:'text-emerald-600', btn:'bg-emerald-600 hover:bg-emerald-700' },
            };
            const cc = corClasses[cor];
            return (
              <div className={`card border-2 ${cc.border} ${cc.bg}`}>
                <div className="flex items-center gap-2 mb-3">
                  <CalendarClock size={20} className={cc.icon}/>
                  <h2 className={`font-semibold ${cc.text}`}>Lembrete de Pagamento</h2>
                  {situacaoLabel && (
                    <span className={`ml-auto text-xs font-bold px-2 py-1 rounded-full bg-white/70 ${cc.text}`}>
                      {situacaoLabel}
                    </span>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field
                    label="Data combinada para pagamento"
                    value={os.data_pagamento_prometida ? os.data_pagamento_prometida.slice(0,10) : ''}
                    onChange={setField('data_pagamento_prometida')}
                    type="date"
                  />
                  <Field
                    label="O que o cliente disse (opcional)"
                    value={os.obs_pagamento_cliente||''}
                    onChange={setField('obs_pagamento_cliente')}
                    placeholder="Ex: 'paga no PIX dia 15'"
                  />
                </div>
                {situacao === 'atrasado' && dataProm.slice(0, 10) !== (baseRef.current?.data_pagamento_prometida || '').slice(0, 10) && (
                  <p className="mt-2 text-sm font-semibold text-red-700">Essa data já passou. Confira o dia, o mês e o ano antes de salvar.</p>
                )}
                <PrazosDaOS ordemId={id} versao={os.updated_at} />
                {os.cliente_telefone ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => abrirWhatsAppLembrete(os, tipoTemplatePorSituacao(situacao), empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB')}
                      className={`inline-flex items-center gap-2 ${cc.btn} text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors`}
                    >
                      <MessageCircle size={16}/> Enviar lembrete via WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => setLembreteCupom(situacao)}
                      className={`inline-flex items-center gap-2 ${cc.btn} text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors`}
                    >
                      <ImagePlus size={16}/> Lembrete + cupom
                    </button>
                    <span className="text-xs text-slate-500 self-center">
                      → Abre o WhatsApp com a mensagem pronta para o cliente {os.cliente_nome || ''}
                    </span>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500 italic">
                    Cliente sem telefone cadastrado — cadastre o número para enviar lembrete pelo WhatsApp.
                  </p>
                )}
              </div>
            );
          })()}

          {/* Aviso de orçamento */}
          {emOrcamento && (
            <div className="card border-2 border-cyan-300 bg-cyan-50">
              <p className="font-semibold text-cyan-800">Orçamento — aguardando montar e enviar</p>
              <p className="text-sm text-cyan-700 mt-1">
                Preencha as peças, os serviços e os valores abaixo e clique em <strong>Salvar</strong>. Nada entra no caixa enquanto a OS não for paga.
                Depois de mandar ao cliente, use o botão <strong>Enviei o orçamento</strong>.
              </p>
            </div>
          )}

          <AnaliseTecnicaOS os={os} podeEditar={pode('ordens','editar')} fechada={fechada} onMudou={d => setOs(o => ({ ...o, ...d }))}/>

          {/* Itens */}
          <fieldset disabled={fechada} className="card space-y-4 min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-700">Peças e Serviços</h2>
              <button type="button" onClick={addItem} className="btn-secondary py-1.5 text-xs"><Plus size={14}/> Adicionar</button>
            </div>
            {itens.length === 0 && <p className="text-slate-400 text-sm text-center py-4">Nenhum item adicionado.</p>}
            {itens.map((item, i) => {
              const produtoSelecionado = item.tipo === 'produto' && item.item_id
                ? produtos.find(p => String(p.id) === String(item.item_id))
                : null;
              const estoqueDisponivel = produtoSelecionado ? estoqueParaOS(produtoSelecionado) : null;
              const estoqueInsuficiente = !fechada && estoqueDisponivel !== null && estoqueDisponivel < somaPeca(itens, item.item_id);

              return (
                <div key={i} className="border border-slate-100 rounded-lg p-3 space-y-2 bg-slate-50/50">
                  {/* Linha 1: Tipo + Catálogo + Remover */}
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-4 sm:col-span-3">
                      <label className="label">Tipo</label>
                      <select className="input-field text-xs py-1.5" value={item.tipo}
                        onChange={e => updateItem(i,'tipo',e.target.value)}>
                        <option value="servico">Serviço</option>
                        <option value="produto">Peça</option>
                      </select>
                    </div>
                    <div className="col-span-7 sm:col-span-8">
                      <label className="label flex items-center gap-2">
                        {item.tipo === 'produto' ? 'Selecionar peça do estoque' : 'Selecionar serviço do catálogo'}
                        {produtoSelecionado && (
                          <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${estoqueInsuficiente ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-700'}`}>
                            Estoque: {estoqueDisponivel} {produtoSelecionado.unidade || 'un'}
                          </span>
                        )}
                      </label>
                      <select
                        className={`input-field text-xs py-1.5 ${estoqueInsuficiente ? 'border-red-400' : ''}`}
                        value={item.item_id || ''}
                        onChange={e => updateItem(i,'item_id',e.target.value)}
                      >
                        <option value="">— selecione do catálogo —</option>
                        {item.tipo === 'servico'
                          ? servicos.filter(s => s.ativo || String(s.id) === String(item.item_id)).map(s => (
                              <option key={s.id} value={s.id}>{s.nome} — {fmt.moeda(s.preco)}</option>
                            ))
                          : produtos.filter(p => p.ativo || String(p.id) === String(item.item_id)).map(p => (
                              <option key={p.id} value={p.id} disabled={estoqueParaOS(p) <= 0}>
                                {p.nome} — {fmt.moeda(p.preco_venda)} (Estoque: {estoqueParaOS(p)} {p.unidade || 'un'})
                              </option>
                            ))
                        }
                      </select>
                    </div>
                    <div className="col-span-1 flex items-end pb-1">
                      <button type="button" onClick={() => removeItem(i)} className="text-red-400 hover:text-red-600"><X size={16}/></button>
                    </div>
                  </div>

                  {/* Linha 2: Descrição + Qtd + Valor + Total */}
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className={`col-span-12 ${isAdmin ? 'sm:col-span-4' : 'sm:col-span-5'}`}>
                      <label className="label">Descrição</label>
                      <input className="input-field text-xs py-1.5" value={item.descricao}
                        onChange={e => updateItem(i,'descricao',e.target.value)} placeholder="Descrição (editável)..."/>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="label">Qtd</label>
                      <input type="number" step="0.1" min="0" className={`input-field text-xs py-1.5 ${estoqueInsuficiente ? 'border-red-400' : ''}`}
                        value={item.quantidade} onChange={e => updateItem(i,'quantidade',e.target.value)}/>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="label">Vl. Unit. (R$)</label>
                      {pode('valores_os','editar') ? (
                        <input type="number" step="0.01" min="0" className="input-field text-xs py-1.5"
                          value={item.valor_unitario} onChange={e => updateItem(i,'valor_unitario',e.target.value)}/>
                      ) : (
                        <p className="input-field text-xs py-1.5 bg-slate-50 text-slate-500 cursor-not-allowed">{fmt.moeda(item.valor_unitario)}</p>
                      )}
                    </div>
                    {isAdmin && (
                      <div className="col-span-4 sm:col-span-2">
                        <label className="label text-amber-600">Custo Unit. 🔒</label>
                        <input type="number" step="0.01" min="0" className="input-field text-xs py-1.5 border-amber-200 bg-amber-50"
                          value={item.valor_custo ?? 0} onChange={e => updateItem(i,'valor_custo',e.target.value)}/>
                      </div>
                    )}
                    <div className="col-span-4 sm:col-span-2">
                      <label className="label">Total</label>
                      <p className="text-sm font-bold text-blue-700 py-2">{fmt.moeda(item.valor_total)}</p>
                    </div>
                  </div>

                  {item.tipo === 'produto' && (
                    <label className="flex items-center gap-2 text-xs text-slate-500">Condição da peça
                      <select className="input-field text-xs py-1 w-auto" value={item.condicao || ''} onChange={e => updateItem(i,'condicao',e.target.value)}>
                        {CONDICOES_PECA.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      </select>
                    </label>
                  )}

                  {/* Alerta de estoque insuficiente */}
                  {estoqueInsuficiente && (
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
                      ⚠️ Estoque insuficiente! Disponível: {estoqueDisponivel} {produtoSelecionado.unidade || 'un'} — quantidade nesta OS: {somaPeca(itens, item.item_id)}
                    </p>
                  )}
                </div>
              );
            })}
          </fieldset>

          {isAdmin && statusSalvo === 'entregue' && <CorrigirItem osId={id} itens={itens} onMudou={load} />}

          <LinhaTempoStatus ordemId={id} status={statusSalvo} podeEditar={pode('ordens','editar')}/>

          {/* Fotos do Equipamento */}
          <div className="card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-700 flex items-center gap-2">
                <Camera size={16}/> Fotos do Equipamento
              </h2>
              <div className="flex gap-2">
                {fotos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => abrirCarrossel(0)}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    <ChevronLeft size={13}/><ChevronRight size={13}/>
                    Ver fotos ({fotos.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => inputFotoRef.current?.click()}
                  disabled={enviandoFoto}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <ImagePlus size={14}/>
                  {enviandoFoto ? 'Enviando...' : 'Adicionar Fotos'}
                </button>
              </div>
              <input
                ref={inputFotoRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={uploadFotos}
              />
            </div>

            {fotos.length === 0 && (
              <p className="text-slate-400 text-sm text-center py-4">
                Nenhuma foto adicionada. As fotos não aparecem na impressão.
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {fotos.map((foto, idx) => (
                <div key={foto.id} className="relative group rounded-lg overflow-hidden border border-slate-200">
                  <img
                    src={urlUpload('fotos', foto.arquivo)}
                    alt={foto.nome}
                    loading="lazy"
                    decoding="async"
                    width="200"
                    height="128"
                    className="w-full h-32 object-cover cursor-pointer hover:opacity-90 transition-opacity"
                    onClick={() => abrirCarrossel(idx)}
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-black/50 text-white text-xs px-2 py-1 truncate opacity-0 group-hover:opacity-100 transition-opacity">
                    {foto.nome}
                  </div>
                  <button
                    type="button"
                    onClick={() => deletarFoto(foto.id)}
                    className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X size={12}/>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Carrossel de fotos */}
          {carrosselAberto && fotos.length > 0 && (
            <div
              className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
              onClick={() => setCarrosselAberto(false)}
            >
              <div className="relative max-w-3xl w-full" onClick={e => e.stopPropagation()}>
                {/* Botão fechar */}
                <button
                  onClick={() => setCarrosselAberto(false)}
                  className="absolute -top-3 -right-3 z-10 bg-white text-slate-800 rounded-full p-1 shadow hover:bg-slate-100"
                >
                  <X size={18}/>
                </button>

                {/* Imagem atual */}
                <img
                  src={urlUpload('fotos', fotos[carrosselIdx].arquivo)}
                  alt={fotos[carrosselIdx].nome}
                  decoding="async"
                  className="w-full rounded-lg shadow-2xl max-h-[75vh] object-contain"
                />

                {/* Contador */}
                <p className="text-white text-sm text-center mt-3 opacity-70">
                  {fotos[carrosselIdx].nome} &nbsp;·&nbsp; {carrosselIdx + 1} / {fotos.length}
                </p>

                {/* Navegação prev/next */}
                {fotos.length > 1 && (
                  <>
                    <button
                      onClick={prevFoto}
                      className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-12 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 transition-colors"
                    >
                      <ChevronLeft size={24}/>
                    </button>
                    <button
                      onClick={nextFoto}
                      className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-12 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 transition-colors"
                    >
                      <ChevronRight size={24}/>
                    </button>
                  </>
                )}

                {/* Miniaturas */}
                {fotos.length > 1 && (
                  <div className="flex gap-2 justify-center mt-4 flex-wrap">
                    {fotos.map((f, idx) => (
                      <button
                        key={f.id}
                        onClick={() => setCarrosselIdx(idx)}
                        className={`w-14 h-14 rounded overflow-hidden border-2 transition-colors flex-shrink-0 ${idx === carrosselIdx ? 'border-blue-400' : 'border-transparent opacity-60 hover:opacity-100'}`}
                      >
                        <img src={urlUpload('fotos', f.arquivo)} alt="" loading="lazy" decoding="async" width="56" height="56" className="w-full h-full object-cover"/>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Valores */}
          <fieldset disabled={fechada} className="card min-w-0">
            <h2 className="font-semibold text-slate-700 mb-4">
              Valores {emOrcamento && <span className="ml-2 text-xs font-bold text-cyan-700 bg-cyan-100 px-2 py-0.5 rounded-full">Orçamento</span>}
            </h2>

            {/* Peças e Serviços — calculado automaticamente */}
            <div className="mb-4 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Peças e Serviços (calculado automático)</span>
                <span className="text-base font-bold text-slate-700">{fmt.moeda(os.valor_pecas || 0)}</span>
              </div>
              {itens.length === 0
                ? <p className="text-xs text-slate-400">Nenhum item adicionado na OS.</p>
                : itens.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs text-slate-500 mt-0.5">
                      <span>
                        <span className={`inline-block px-1 rounded text-[10px] mr-1 font-medium ${it.tipo === 'produto' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'}`}>
                          {it.tipo === 'produto' ? 'Peça' : 'Serviço'}
                        </span>
                        {it.descricao || '—'} × {it.quantidade}
                      </span>
                      <span>{fmt.moeda(it.valor_total)}</span>
                    </div>
                  ))
              }
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {pode('valores_os','editar') ? (
                <>
                  <Field label="Mão de Obra (R$)" value={os.valor_mao_obra ?? ''} onChange={setMoney('valor_mao_obra')} type="number" placeholder="0,00"/>
                  <Field label="Desconto (R$)"    value={os.desconto ?? ''}       onChange={setMoney('desconto')}       type="number" placeholder="0,00"/>
                  <SelectField label="Forma de Pagamento" value={os.forma_pagamento||''} onChange={setField('forma_pagamento')}
                    options={[{value:'',label:'— selecione —'}, ...PAGAMENTOS.map(p=>({value:p,label:p}))]}/>
                </>
              ) : (
                <>
                  <div><label className="label">Mão de Obra (R$)</label><p className="input-field bg-slate-50 text-slate-500 cursor-not-allowed">{fmt.moeda(os.valor_mao_obra||0)}</p></div>
                  <div><label className="label">Desconto (R$)</label><p className="input-field bg-slate-50 text-slate-500 cursor-not-allowed">{fmt.moeda(os.desconto||0)}</p></div>
                  <div><label className="label">Forma de Pagamento</label><p className="input-field bg-slate-50 text-slate-500 cursor-not-allowed">{os.forma_pagamento||'—'}</p></div>
                </>
              )}
              {isAdmin && (
                <div>
                  <label className="label text-amber-600">Custo de Mão de Obra (R$) 🔒</label>
                  <input type="number" step="0.01" min="0" className="input-field border-amber-200 bg-amber-50"
                    value={os.custo_mao_obra ?? 0} onChange={setField('custo_mao_obra')} placeholder="0,00"/>
                  <p className="text-xs text-slate-400 mt-1">Apenas você vê. Não aparece na OS impressa.</p>
                </div>
              )}
            </div>

            {/* Cupom de desconto */}
            {(os.cupom || pode('cupons_os','editar')) && (() => {
              const prev = calcularDescontoCupom(os.cupom, { ...os, itens });
              const podeCupom = pode('cupons_os','editar') && !['cancelado', 'orcamento'].includes(os.status);
              return (
                <div className="mt-4">
                  <label className="label flex items-center gap-1"><TicketPercent size={13}/> Cupom de desconto</label>
                  {os.cupom ? (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-dashed border-emerald-400 bg-emerald-50">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-emerald-800">{os.cupom.codigo}</p>
                        <p className="text-xs text-emerald-700">{os.cupom.texto}{prev.valor > 0 && <> · <strong>− {fmt.moeda(prev.valor)}</strong></>}</p>
                        {prev.aviso && <p className="text-xs text-amber-700 mt-0.5">⚠ {prev.aviso}</p>}
                      </div>
                      {podeCupom && (
                        <button type="button" onClick={removerCupom} title="Remover cupom" className="p-1.5 rounded-lg hover:bg-white text-slate-500 hover:text-red-600 shrink-0"><X size={16}/></button>
                      )}
                    </div>
                  ) : emOrcamento ? (
                    <p className="text-xs text-slate-500">O cupom pode ser aplicado quando o cliente aprovar o orçamento.</p>
                  ) : podeCupom && (
                    <>
                      <div className="flex gap-2">
                        <input className="input-field font-mono uppercase" placeholder="Digite o código" value={codigoCupom}
                          onChange={e => { setCodigoCupom(e.target.value.toUpperCase().replace(/\s/g, '')); setErroCupom(''); }}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); aplicarCupom(); } }}/>
                        <button type="button" onClick={aplicarCupom} disabled={aplicandoCupom || !codigoCupom.trim()} className="btn-secondary whitespace-nowrap">
                          {aplicandoCupom ? 'Aplicando...' : 'Aplicar'}
                        </button>
                      </div>
                      {erroCupom && <p className="text-xs text-red-600 mt-1">✕ {erroCupom}</p>}
                    </>
                  )}
                </div>
              );
            })()}

            {/* Resumo de receita */}
            <div className="mt-4 p-4 bg-blue-50 rounded-xl">
              <div className="flex justify-between items-center text-sm text-slate-500 mb-1">
                <span>Peças e Serviços</span><span>{fmt.moeda(os.valor_pecas || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-sm text-slate-500 mb-1">
                <span>Mão de Obra</span><span>{fmt.moeda(os.valor_mao_obra || 0)}</span>
              </div>
              {parseFloat(os.desconto) > 0 && (
                <div className="flex justify-between items-center text-sm text-red-500 mb-1">
                  <span>Desconto</span><span>- {fmt.moeda(os.desconto)}</span>
                </div>
              )}
              {os.cupom && parseFloat(os.valor_cupom) > 0 && (
                <div className="flex justify-between items-center text-sm text-emerald-600 mb-1">
                  <span>Cupom {os.cupom.codigo}</span><span>- {fmt.moeda(os.valor_cupom)}</span>
                </div>
              )}
              <div className="flex justify-between items-center border-t border-blue-200 mt-2 pt-2">
                <span className="text-slate-500 text-sm">Total da OS</span>
                <span className="text-3xl font-bold text-blue-700">{fmt.moeda(os.valor_total)}</span>
              </div>
              {taxaDaOS(os) > 0 && !['sem_reparo', 'cancelado'].includes(os.status) && (
                <p className="text-xs text-violet-700 font-semibold text-right mt-1">{textosTaxa(taxaDaOS(os)).incluida}</p>
              )}
              {ehOrcamento(os) && ehOrcamento({ status: statusSalvo }) && (
                <button type="button" onClick={enviarOrcamento}
                  className="mt-3 w-full flex items-center justify-center gap-1.5 text-sm font-semibold bg-green-600 hover:bg-green-700 text-white rounded-lg px-3 py-2">
                  <MessageCircle size={15}/> Enviar orçamento pelo WhatsApp
                </button>
              )}
              {ehOrcamento(os) && ehOrcamento({ status: statusSalvo }) && (
                <OrcamentoEnviado os={os} podeEditar={pode('ordens','editar')} abriuWhats={abriuWhats} emOrcamento={statusSalvo === 'orcamento'} onEnviei={() => mudarStatus('aguardando_cliente')}
                  gravar={() => gravar({ status: statusSalvo })} onMudou={() => { setAbriuWhats(false); window.dispatchEvent(new Event('os-atualizada')); recarregarMantendo(); }}/>
              )}
            </div>

            <AprovacaoOrcamento os={os} itens={itens} podeEditar={pode('ordens','editar')} fechada={fechada}
              gravar={() => gravar({ status: statusSalvo })} onMudou={() => { window.dispatchEvent(new Event('os-atualizada')); recarregarMantendo(); }}/>

            {/* Bloco de Lucro — APENAS ADMIN, nunca imprime */}
            {isAdmin && (() => {
              const custoItens = itens.reduce((sum, it) => sum + (parseFloat(it.valor_custo)||0) * (parseFloat(it.quantidade)||0), 0);
              const custoMO = parseFloat(os.custo_mao_obra) || 0;
              const custoTotal = custoItens + custoMO;
              const lucro = (parseFloat(os.valor_total) || 0) - custoTotal;
              const margem = (parseFloat(os.valor_total) || 0) > 0 ? (lucro / parseFloat(os.valor_total)) * 100 : 0;
              const cor = lucro >= 0 ? 'emerald' : 'red';
              return (
                <div className={`mt-3 p-4 bg-${cor}-50 border border-${cor}-200 rounded-xl`}>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1">
                    🔒 Análise de Lucro <span className="font-normal normal-case">(só você vê — não sai na impressão)</span>
                  </p>
                  <div className="flex justify-between text-sm text-slate-500 mb-1">
                    <span>Custo de itens</span><span>{fmt.moeda(custoItens)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-slate-500 mb-1">
                    <span>Custo de mão de obra</span><span>{fmt.moeda(custoMO)}</span>
                  </div>
                  <div className={`flex justify-between text-sm font-semibold text-${cor}-700 border-t border-${cor}-200 mt-2 pt-2 mb-1`}>
                    <span>Custo total</span><span>{fmt.moeda(custoTotal)}</span>
                  </div>
                  <div className={`flex justify-between items-center mt-1`}>
                    <span className={`text-sm font-bold text-${cor}-700`}>Lucro bruto</span>
                    <span className={`text-2xl font-bold text-${cor}-600`}>{fmt.moeda(lucro)}</span>
                  </div>
                  <div className={`flex justify-between text-xs text-${cor}-600 mt-0.5`}>
                    <span>Margem</span>
                    <span className="font-semibold">{margem.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })()}
          </fieldset>
        </div>

        {/* Lateral */}
        <div className="space-y-5">
          <div className="card space-y-2">
            <div className="flex items-center justify-between border-b pb-2">
              <h2 className="font-semibold text-slate-700">Cliente</h2>
              {pode('ordens','editar') && !fechada && (
                <button
                  type="button"
                  onClick={abrirModalCliente}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded transition-colors"
                  title="Alterar cliente desta OS"
                >
                  <Edit2 size={13}/> Alterar
                </button>
              )}
            </div>
            <p className="font-medium text-slate-800">{os.cliente_nome}</p>
            <SeloDoCliente clienteId={os.cliente_id} />
            {os.cliente_telefone && <p className="text-sm text-slate-500">📞 {os.cliente_telefone}</p>}
            {os.cliente_email && <p className="text-sm text-slate-500">✉️ {os.cliente_email}</p>}
            {os.cliente_cpf_cnpj && <p className="text-sm text-slate-500">CPF/CNPJ: {os.cliente_cpf_cnpj}</p>}
            <Link to={`/clientes/${os.cliente_id}`} className="text-blue-600 text-xs hover:underline">Ver cliente →</Link>
          </div>
          <LinkAcompanhamento os={os} />
          <fieldset disabled={fechada} className="card space-y-3 min-w-0">
            <h2 className="font-semibold text-slate-700 border-b pb-2">Equipamento</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo"   value={os.equip_tipo||''}   onChange={setField('equip_tipo')}   placeholder="Ex: Notebook"/>
              <Field label="Marca"  value={os.equip_marca||''}  onChange={setField('equip_marca')}  placeholder="Ex: Dell"/>
            </div>
            <Field label="Modelo"       value={os.equip_modelo||''}    onChange={setField('equip_modelo')}    placeholder="Ex: Inspiron 15"/>
            <Field label="Número de Série" value={os.numero_serie||''} onChange={setField('numero_serie')}    placeholder="S/N"/>
            <Field label="IMEI"         value={os.imei||''}            onChange={setField('imei')}            placeholder="(opcional)"/>
            <Field label="Cor"          value={os.cor||''}             onChange={setField('cor')}             placeholder="Ex: Preto"/>
            <Field label="Acessórios"   value={os.acessorios||''}      onChange={setField('acessorios')}      placeholder="Ex: Carregador, capa"/>
            <div className="grid grid-cols-3 gap-2">
              <SelectField label="Tela"    value={os.condicao_tela||'bom'}     onChange={setField('condicao_tela')}     options={CONDICOES}/>
              <SelectField label="Carcaça" value={os.condicao_carcaca||'bom'}  onChange={setField('condicao_carcaca')}  options={CONDICOES}/>
              <SelectField label="Bateria" value={os.condicao_bateria||'bom'}  onChange={setField('condicao_bateria')}  options={CONDICOES}/>
            </div>
            <Field label="Senha / PIN"  value={os.senha_aparelho||''}  onChange={setField('senha_aparelho')}  placeholder="Só a loja vê"/>
            <SelectField label="Carregador" value={os.condicao_carregador||'nao_informado'} onChange={setField('condicao_carregador')} options={CARREGADOR}/>
            <Field label="Obs. do aparelho" value={os.equip_obs||''}   onChange={setField('equip_obs')} rows={2}/>
          </fieldset>
        </div>
      </div>

      {/* Modal cupom térmico */}
      {cupomAberto && (
        <OSCupomTermico
          os={os}
          itens={itens}
          empresa={empresa}
          onClose={() => setCupomAberto(false)}
        />
      )}

      {/* Modal etiqueta do aparelho */}
      {etiquetaAberta && <OSEtiqueta os={os} empresa={empresa} onClose={() => setEtiquetaAberta(false)} />}

      {/* Modal lembrete de pagamento + imagem do cupom */}
      {lembreteCupom && (
        <LembreteCupomModal
          os={os}
          itens={itens}
          situacao={lembreteCupom}
          empresa={empresa}
          onClose={() => setLembreteCupom(null)}
        />
      )}

      {/* Modal — Alterar Cliente */}
      {modalClienteAberto && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setModalClienteAberto(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col"
            style={{ maxHeight: '80vh' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Cabeçalho */}
            <div className="flex items-center justify-between p-5 border-b">
              <div>
                <h3 className="font-bold text-slate-800">Alterar Cliente</h3>
                <p className="text-xs text-slate-500 mt-0.5">Atual: <span className="font-medium text-slate-700">{os.cliente_nome}</span></p>
              </div>
              <button onClick={() => setModalClienteAberto(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20}/>
              </button>
            </div>

            {/* Busca */}
            <div className="p-4 border-b">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input
                  autoFocus
                  type="text"
                  placeholder="Buscar por nome, telefone ou CPF/CNPJ..."
                  className="input-field pl-9 text-sm"
                  value={buscaCliente}
                  onChange={e => setBuscaCliente(e.target.value)}
                />
              </div>
            </div>

            {/* Lista de clientes */}
            <div className="overflow-y-auto flex-1">
              {clientes.length === 0 && (
                <p className="text-center text-slate-400 text-sm py-8">Carregando clientes...</p>
              )}
              {clientesFiltrados.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selecionarCliente(c)}
                    className={`w-full text-left px-5 py-3 hover:bg-blue-50 transition-colors border-b border-slate-50 last:border-0 ${c.id === os.cliente_id ? 'bg-blue-50' : ''}`}
                  >
                    <p className="font-medium text-slate-800 text-sm">{c.nome}{selos[c.id] && <span className="ml-2"><SeloPagador {...selos[c.id]} pequeno /></span>}</p>
                    <div className="flex gap-3 mt-0.5">
                      {c.telefone && <span className="text-xs text-slate-500">📞 {c.telefone}</span>}
                      {c.cpf_cnpj && <span className="text-xs text-slate-500">CPF/CNPJ: {c.cpf_cnpj}</span>}
                    </div>
                    {c.id === os.cliente_id && (
                      <span className="text-xs text-blue-600 font-semibold">✓ cliente atual</span>
                    )}
                  </button>
                ))
              }
              {clientes.length > 0 && clientesFiltrados.length === 0 && (
                <p className="text-center text-slate-400 text-sm py-8">Nenhum cliente encontrado para "{buscaCliente}".</p>
              )}
            </div>

            {/* Rodapé */}
            <div className="p-4 border-t bg-slate-50 rounded-b-2xl">
              <p className="text-xs text-slate-400 text-center">
                Clique no cliente para substituir • Lembre de <strong>Salvar</strong> a OS após a troca
              </p>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
