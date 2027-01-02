import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import { ArrowLeft, Search, Camera, ImagePlus, X, ChevronLeft, ChevronRight, Plus, Check, ShieldCheck, Mic } from 'lucide-react';
import { EscolhaAnalise } from '../components/AnaliseTecnica';
import { lerNumeroBR } from '../utils/numeroBR';
import api from '../utils/api';
import { Field, SelectField } from '../components/FormField';
import VozNovaOS from '../components/VozNovaOS';
import { ehComputador } from '../utils/voz';

const CONDICOES = [
  {value:'bom', label:'Bom'},
  {value:'regular', label:'Regular'},
  {value:'ruim', label:'Ruim'},
  {value:'quebrado', label:'Quebrado'},
  {value:'N/A', label:'N/A (Não se aplica)'},
];
import { juntarTipos, EXPLICA_TIPO } from '../utils/tiposEquipamento';
import { ICONES_APARELHO, adivinharIcone } from '../utils/iconeAparelho';
import SeloPagador, { SeloDoCliente, useSelosClientes } from '../components/SeloPagador';

export default function NovaOS() {
  const navigate = useNavigate();
  const selos = useSelosClientes();
  const [searchParams] = useSearchParams();
  const { key } = useLocation();
  const [salvando, setSalvando] = useState(false);
  const [clientes, setClientes] = useState([]);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [clienteSelecionado, setClienteSelecionado] = useState(null);
  const [equipamentos, setEquipamentos] = useState([]);
  const [novoEquip, setNovoEquip] = useState(true);
  const [tiposEquip, setTiposEquip] = useState(juntarTipos());
  const [criandoTipo, setCriandoTipo] = useState(false);
  const [nomeTipo, setNomeTipo] = useState('');
  const [erroTipo, setErroTipo] = useState('');
  const [iconeTipo, setIconeTipo] = useState(null);   // null = adivinhar pelo nome
  const iconeDoTipoNovo = iconeTipo || adivinharIcone(nomeTipo);
  useEffect(() => { api.get('/configuracoes/tipos-equipamento').then(r => setTiposEquip(r.data.tipos)).catch(() => {}); }, []);
  const salvarTipo = async () => {
    setErroTipo('');
    try {
      const r = await api.post('/configuracoes/tipos-equipamento', { nome: nomeTipo, icone: iconeDoTipoNovo });
      setTiposEquip(r.data.tipos);
      setForm(f => ({ ...f, equip_tipo: r.data.tipo }));
      setCriandoTipo(false); setNomeTipo(''); setIconeTipo(null);
    } catch (e) { setErroTipo(e.response?.data?.erro || 'Não foi possível criar o tipo.'); }
  };

  // Fotos
  const [fotosSelecionadas, setFotosSelecionadas] = useState([]); // { file, preview }
  const [carrosselAberto, setCarrosselAberto] = useState(false);
  const [carrosselIdx, setCarrosselIdx] = useState(0);
  const inputFotoRef = useRef();

  // Análise Técnica: taxa de bancada combinada com o cliente antes de ele deixar o aparelho
  const [analise, setAnalise] = useState(false);
  const [taxa, setTaxa] = useState('50,00');

  const [form, setForm] = useState({
    cliente_id: '', equipamento_id: '', criado_por_id: '', retorno_de: '',
    problema_descrito: '', data_previsao: '', observacoes: '',
    equip_tipo: 'Notebook', equip_marca: '', equip_modelo: '', equip_serie: '',
    equip_imei: '', equip_cor: '', equip_senha: '', equip_acessorios: '',
    equip_tela: 'bom', equip_carcaca: 'bom', equip_bateria: 'bom',
    equip_carregador: 'nao_informado', equip_obs: ''
  });

  function upd(name) { return e => setForm(f => ({ ...f, [name]: e.target.value })); }

  // Retorno em garantia: OS do cliente que ainda estão na garantia (entregues há até 90 dias)
  const [garantias, setGarantias] = useState([]);
  // Botão "Retorno em garantia": escolhe a OS original de qualquer cliente; o cliente, o aparelho e a ligação vêm prontos
  const [painelRetorno, setPainelRetorno] = useState(false);
  const [todasGarantias, setTodasGarantias] = useState([]);
  const [buscaRetorno, setBuscaRetorno] = useState('');
  const retornoPendente = useRef(null);
  useEffect(() => {
    setForm(f => ({ ...f, retorno_de: '' }));
    if (!form.cliente_id) { setGarantias([]); return; }
    api.get(`/ordens/garantias-ativas?cliente_id=${form.cliente_id}`).then(r => {
      const lista = r.data || [];
      setGarantias(lista);
      const pend = retornoPendente.current;
      retornoPendente.current = null;
      const g = pend && lista.find(x => String(x.id) === String(pend));
      if (g) escolherRetorno(g);
    }).catch(() => setGarantias([]));
  }, [form.cliente_id]);
  function abrirPainelRetorno() {
    setPainelRetorno(p => !p);
    setBuscaRetorno('');
    api.get('/ordens/garantias-ativas?todas=1').then(r => setTodasGarantias(r.data || [])).catch(() => setTodasGarantias([]));
  }
  function escolherRetornoDoPainel(g) {
    setPainelRetorno(false);
    retornoPendente.current = g.id;
    if (String(form.cliente_id) === String(g.cliente_id)) {
      const local = garantias.find(x => String(x.id) === String(g.id));
      retornoPendente.current = null;
      escolherRetorno(local || g);
      return;
    }
    api.get(`/clientes/${g.cliente_id}`).then(r => selecionarCliente(r.data));
  }
  const normal = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const garantiasFiltradas = todasGarantias.filter(g => {
    const q = normal(buscaRetorno).trim();
    if (!q) return true;
    return normal([g.numero, g.cliente_nome, g.cliente_telefone, g.equip_tipo, g.equip_marca, g.equip_modelo].join(' ')).includes(q);
  });
  function escolherRetorno(g) {
    setForm(f => ({ ...f, retorno_de: g.id, equipamento_id: g.equipamento_id || f.equipamento_id }));
    if (g.equipamento_id) {
      const label = [g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).join(' ');
      setEquipamentos(l => (l.some(e => String(e.id) === String(g.equipamento_id)) ? l : [...l, { id: g.equipamento_id, label }]));
      setNovoEquip(false);
    }
  }
  const dataBR = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

  useEffect(() => {
    const cid = searchParams.get('cliente_id');
    if (cid) carregarCliente(cid);
  }, []);

  useEffect(() => {
    if (buscaCliente.length >= 2) {
      api.get(`/clientes?busca=${encodeURIComponent(buscaCliente)}`).then(r => setClientes(r.data));
    } else setClientes([]);
  }, [buscaCliente]);

  // Limpar previews ao desmontar
  useEffect(() => {
    return () => fotosSelecionadas.forEach(f => URL.revokeObjectURL(f.preview));
  }, []);

  function carregarCliente(id) {
    api.get(`/clientes/${id}`).then(r => {
      selecionarCliente(r.data);   // traz também os aparelhos que o cliente já tem
    });
  }

  function selecionarCliente(c) {
    setClienteSelecionado(c);
    setForm(f => ({ ...f, cliente_id: c.id, equipamento_id: '' }));
    // Outro cliente: volta para "Novo equipamento" (sem isso, cliente sem aparelho ficava sem como cadastrar)
    setEquipamentos([]);
    setNovoEquip(true);
    setBuscaCliente(c.nome);
    setClientes([]);
    api.get(`/clientes/${c.id}`).then(r => {
      const equips = [];
      const seen = new Set();
      r.data.ordens?.forEach(os => {
        if (os.equipamento_id && !seen.has(os.equipamento_id)) {
          seen.add(os.equipamento_id);
          equips.push({ id: os.equipamento_id, label: `${os.equip_tipo || ''} ${os.equip_marca || ''} ${os.equip_modelo || ''}`.trim() });
        }
      });
      setEquipamentos(equips);
    });
  }

  function adicionarFotos(e) {
    const arquivos = Array.from(e.target.files);
    if (!arquivos.length) return;
    const novas = arquivos.map(file => ({ file, preview: URL.createObjectURL(file) }));
    setFotosSelecionadas(prev => {
      const juntas = [...prev, ...novas];
      if (juntas.length > 3) {
        alert('Cada OS pode ter no máximo 3 fotos. Ficaram as 3 primeiras.');
        juntas.slice(3).forEach(f => URL.revokeObjectURL(f.preview));
      }
      return juntas.slice(0, 3);
    });
    e.target.value = '';
  }

  function removerFoto(idx) {
    setFotosSelecionadas(prev => {
      URL.revokeObjectURL(prev[idx].preview);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function abrirCarrossel(idx) {
    setCarrosselIdx(idx);
    setCarrosselAberto(true);
  }

  function prevFoto() {
    setCarrosselIdx(i => (i - 1 + fotosSelecionadas.length) % fotosSelecionadas.length);
  }

  function nextFoto() {
    setCarrosselIdx(i => (i + 1) % fotosSelecionadas.length);
  }

  // "Aberta por": técnicos ativos. Começa em quem fez login.
  const [tecnicos, setTecnicos] = useState([]);
  useEffect(() => {
    api.get('/auth/tecnicos').then(r => {
      setTecnicos(r.data);
      const eu = JSON.parse(sessionStorage.getItem('deltatech_usuario') || 'null');
      const edu = r.data.find(t => t.id === eu?.id) || r.data.find(t => t.nome === 'Eduardo Rodrigues') || r.data[0];
      if (edu) setForm(f => f.criado_por_id ? f : { ...f, criado_por_id: edu.id });
    }).catch(() => {});
  }, []);

  async function salvar(e) {
    e.preventDefault();
    if (!form.cliente_id) { alert('Selecione um cliente.'); return; }
    if (!novoEquip && !form.equipamento_id) { alert('Selecione o equipamento (ou escolha "Novo equipamento").'); return; }
    if (novoEquip && !String(form.equip_tipo || '').trim()) { alert('Informe o tipo do equipamento.'); return; }
    if (analise && !form.retorno_de && !(lerNumeroBR(taxa) > 0)) { alert('Informe o valor da taxa de bancada.'); return; }
    await criarOS(form, novoEquip, analise);
  }

  async function criarOS(dados, aparelhoNovo, comAnalise) {
    if (salvando) return;   // evita criar duas OS com clique duplo
    setSalvando(true);
    try {
      const payload = { ...dados, taxa_bancada: comAnalise && !dados.retorno_de ? lerNumeroBR(taxa) : 0 };
      if (aparelhoNovo) delete payload.equipamento_id;   // aparelho novo: não usa o que estava escolhido antes
      else delete payload.equip_tipo;
      const r = await api.post('/ordens', payload);
      const novaId = r.data.id;

      // Fotos: se falharem, a OS já existe — avisa e abre a OS (antes ficava no formulário e criava OS repetida)
      if (fotosSelecionadas.length > 0) {
        try {
          const fd = new FormData();
          fotosSelecionadas.slice(0, 3).forEach(f => fd.append('fotos', f.file));
          await api.post(`/ordens/${novaId}/fotos`, fd, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
        } catch (errFoto) {
          alert(`A OS foi criada, mas as fotos não foram enviadas: ${errFoto.response?.data?.erro || 'erro ao enviar'}.\nVocê pode adicionar as fotos na tela da OS.`);
        }
      }

      // Notifica todos os componentes (sino, dashboard, etc) que há nova OS
      window.dispatchEvent(new Event('os-atualizada'));
      navigate(`/ordens/${novaId}`);
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao criar OS.');
      setSalvando(false);
    }
  }

  // Nova OS por voz (só no computador): cria na hora ou passa as respostas para a tela
  const [vozAberta, setVozAberta] = useState(false);
  const [temVoz] = useState(ehComputador);
  // Pedido ao assistente de voz. Tira o ?voz= do endereço, para recarregar a página não ligar o microfone
  useEffect(() => { if (searchParams.get('voz')) { if (temVoz) setVozAberta(true); navigate('/ordens/nova', { replace: true }); } }, [key]);
  function usarVoz(d, criar) {
    const novo = !d.equipamento_id;
    const dados = { ...form, cliente_id: d.cliente.id, retorno_de: '', equipamento_id: d.equipamento_id || '', problema_descrito: d.problema,
      ...(novo ? { equip_tipo: d.tipo, equip_marca: d.marca, equip_modelo: d.modelo } : {}) };
    if (criar) { criarOS(dados, novo, d.analise); return; }
    setVozAberta(false);
    selecionarCliente(d.cliente);
    setForm(dados); setNovoEquip(novo); setAnalise(d.analise);
    if (!novo) setEquipamentos([{ id: d.equipamento_id, label: d.equipamento_label }]);
  }

  return (
    <div className="space-y-5 max-w-[1600px] w-full">
      <div className="flex items-center gap-3 flex-wrap">
        <Link to="/ordens" className="text-slate-500 hover:text-slate-700"><ArrowLeft size={20}/></Link>
        <h1 className="titulo-metal">Nova Ordem de Serviço</h1>
        {temVoz && (
          <button type="button" onClick={() => setVozAberta(true)} className="btn-primary ml-auto"><Mic size={16}/> Criar por voz</button>
        )}
      </div>
      {vozAberta && <VozNovaOS tipos={tiposEquip} taxa={taxa} criando={salvando} onFechar={() => setVozAberta(false)} onUsar={usarVoz}/>}

      <form onSubmit={salvar} className="space-y-5">
        {/* Telas grandes: 2 colunas (Cliente, Problema e Fotos à esquerda; Equipamento à direita) */}
        <div className="grid xl:grid-cols-2 gap-5 items-start">
        {/* Coluna da esquerda (em telas pequenas os cartões ficam na ordem 1, 2, 3, 4) */}
        <div className={`contents xl:flex xl:flex-col xl:gap-5 xl:min-w-0 ${clienteSelecionado ? '' : 'xl:col-span-2'}`}>
        {/* 1. Cliente */}
        <div className={`card space-y-4 min-w-0 order-1`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-semibold text-slate-700">1. Cliente</h2>
            <button type="button" onClick={abrirPainelRetorno}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100">
              <ShieldCheck size={15}/> Retorno em garantia
            </button>
          </div>
          {painelRetorno && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
              <p className="text-sm font-semibold text-amber-900">Qual OS o aparelho voltou?</p>
              <p className="text-xs text-amber-800">Aparelhos entregues há até 90 dias. Ao escolher, o cliente e o aparelho já vêm preenchidos e a OS nova fica ligada à original.</p>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input autoFocus className="input-field pl-9 bg-white" placeholder="Nº da OS, cliente ou aparelho..."
                  value={buscaRetorno} onChange={e => setBuscaRetorno(e.target.value)}/>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-amber-200 rounded-lg bg-white border border-amber-200">
                {garantiasFiltradas.length === 0 && (
                  <p className="px-3 py-3 text-sm text-slate-500">{todasGarantias.length === 0 ? 'Nenhum aparelho na garantia agora.' : 'Nada encontrado.'}</p>
                )}
                {garantiasFiltradas.map(g => (
                  <button key={g.id} type="button" onClick={() => escolherRetornoDoPainel(g)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50">
                    <span className="font-mono font-semibold">{g.numero}</span> · <span className="font-medium">{g.cliente_nome}</span>
                    {[g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).length > 0 && <span className="text-slate-600"> · {[g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).join(' ')}</span>}
                    <span className="block text-xs text-slate-500">
                      Saiu em {dataBR(g.saida)} · faltam {g.dias_restantes} dia{g.dias_restantes === 1 ? '' : 's'} de garantia{g.tecnico_nome ? ` · técnico ${g.tecnico_nome}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="relative">
            <label className="label">Buscar cliente *</label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
              <input
                className="input-field pl-9"
                placeholder="Digite o nome do cliente..."
                value={buscaCliente}
                onChange={e => { setBuscaCliente(e.target.value); setClienteSelecionado(null); setForm(f => ({ ...f, cliente_id: '' })); }}
              />
            </div>
            {clientes.length > 0 && !clienteSelecionado && (
              <div className="absolute z-10 w-full bg-white border border-slate-200 rounded-lg shadow-lg mt-1">
                {clientes.map(c => (
                  <button key={c.id} type="button"
                    className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-sm border-b border-slate-100 last:border-0"
                    onClick={() => selecionarCliente(c)}>
                    <span className="font-medium">{c.nome}</span> <span className="text-slate-400">{c.telefone}</span>
                    {selos[c.id] && <span className="ml-2"><SeloPagador {...selos[c.id]} pequeno /></span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {clienteSelecionado && (
            <div className="bg-blue-50 rounded-lg px-4 py-3 text-sm">
              <p className="font-semibold text-blue-800">{clienteSelecionado.nome}</p>
              <p className="text-blue-600">{clienteSelecionado.telefone}{clienteSelecionado.email && ` · ${clienteSelecionado.email}`}</p>
              <SeloDoCliente clienteId={clienteSelecionado.id} aviso />
            </div>
          )}
          {!clienteSelecionado && (
            <p className="text-xs text-slate-400">Cliente não cadastrado? <Link to="/clientes" className="text-blue-600 hover:underline">Cadastrar agora →</Link></p>
          )}
        </div>

        {/* 3. Problema */}
        {clienteSelecionado && (
          <div className="card space-y-4 min-w-0 order-3">
            <h2 className="font-semibold text-slate-700">3. Problema e Detalhes</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Descrição do Problema *" value={form.problema_descrito} onChange={upd('problema_descrito')} rows={3} span={2} required/>
              {/* A entrada é gravada sozinha. Sem ela à vista, a data de entrada era digitada na previsão (OS-2026-0067) */}
              <div>
                <p className="label">Data de entrada</p>
                <p className="input-field bg-slate-100 text-slate-600">{new Date().toLocaleDateString('pt-BR')}</p>
                <p className="text-xs text-slate-500 mt-1">Automática: não precisa preencher.</p>
              </div>
              <div>
                <Field label="Previsão de entrega (opcional)" value={form.data_previsao} onChange={upd('data_previsao')} type="date"/>
                <p className="text-xs text-slate-500 mt-1">Quando o aparelho fica pronto. O cliente vê esta data.</p>
              </div>
              <SelectField label="Aberta por" value={form.criado_por_id} onChange={upd('criado_por_id')}
                options={tecnicos.map(t => ({ value: t.id, label: t.nome }))}/>
            </div>
            <div>
              <p className="label">Orçamento</p>
              {form.retorno_de
                ? <p className="text-sm text-slate-500">Retorno em garantia: sem taxa de bancada.</p>
                : <EscolhaAnalise ativa={analise} valor={taxa} onAtivar={setAnalise} onValor={setTaxa}/>}
            </div>
          </div>
        )}

        {/* 4. Fotos do Equipamento */}
        {clienteSelecionado && (
          <div className="card space-y-4 min-w-0 order-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-700 flex items-center gap-2">
                <Camera size={16}/> 4. Fotos do Equipamento
              </h2>
              <div className="flex gap-2">
                {fotosSelecionadas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => abrirCarrossel(0)}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    <ChevronLeft size={13}/><ChevronRight size={13}/>
                    Ver fotos ({fotosSelecionadas.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => inputFotoRef.current?.click()}
                  className="btn-secondary py-1.5 text-xs"
                >
                  <ImagePlus size={14}/> Adicionar Fotos
                </button>
              </div>
              <input
                ref={inputFotoRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={adicionarFotos}
              />
            </div>

            {fotosSelecionadas.length === 0 ? (
              <p className="text-slate-400 text-sm text-center py-4">
                Opcional — adicione fotos do equipamento. As fotos não aparecem na impressão.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {fotosSelecionadas.map((f, idx) => (
                  <div key={idx} className="relative group rounded-lg overflow-hidden border border-slate-200">
                    <img
                      src={f.preview}
                      alt={f.file.name}
                      className="w-full h-32 object-cover cursor-pointer hover:opacity-90 transition-opacity"
                      onClick={() => abrirCarrossel(idx)}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-black/50 text-white text-xs px-2 py-1 truncate opacity-0 group-hover:opacity-100 transition-opacity">
                      {f.file.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => removerFoto(idx)}
                      className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X size={12}/>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        </div>

        {/* 2. Equipamento */}
        {clienteSelecionado && (
          <div className="card space-y-4 min-w-0 order-2 xl:order-none">
            <h2 className="font-semibold text-slate-700">2. Equipamento</h2>
            {garantias.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
                <p className="text-sm font-semibold text-amber-900 flex items-center gap-1.5"><ShieldCheck size={15}/> Este cliente tem aparelho na garantia</p>
                <p className="text-xs text-amber-800">Se o aparelho voltou por causa do serviço feito, marque a OS original. As duas ficam ligadas e entram no indicador de retorno em garantia.</p>
                {garantias.map(g => (
                  <label key={g.id} className="flex items-start gap-2 text-sm cursor-pointer">
                    <input type="radio" name="retorno_de" className="mt-1" checked={String(form.retorno_de) === String(g.id)} onChange={() => escolherRetorno(g)}/>
                    <span>
                      É retorno da <b className="font-mono">{g.numero}</b>
                      {[g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).length > 0 && ` · ${[g.equip_tipo, g.equip_marca, g.equip_modelo].filter(Boolean).join(' ')}`}
                      {` · saiu em ${dataBR(g.saida)} · faltam ${g.dias_restantes} dia${g.dias_restantes === 1 ? '' : 's'} de garantia`}
                      {g.tecnico_nome && ` · técnico ${g.tecnico_nome}`}
                      {g.solucao && <span className="block text-xs text-amber-700">Serviço feito: {g.solucao}</span>}
                    </span>
                  </label>
                ))}
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="radio" name="retorno_de" checked={!form.retorno_de} onChange={() => setForm(f => ({ ...f, retorno_de: '' }))}/>
                  Não é retorno em garantia (aparelho ou defeito diferente)
                </label>
              </div>
            )}
            {equipamentos.length > 0 && (
              <div className="flex gap-3">
                <button type="button" onClick={() => setNovoEquip(false)}
                  className={`flex-1 border rounded-lg py-2 text-sm font-medium transition-colors ${!novoEquip ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                  Equipamento existente
                </button>
                <button type="button" onClick={() => setNovoEquip(true)}
                  className={`flex-1 border rounded-lg py-2 text-sm font-medium transition-colors ${novoEquip ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                  Novo equipamento
                </button>
              </div>
            )}
            {!novoEquip && (
              <SelectField label="Selecione o equipamento" value={form.equipamento_id} onChange={upd('equipamento_id')}
                options={[{value:'',label:'— selecione —'}, ...equipamentos.map(e => ({value:e.id, label:e.label}))]}/>
            )}
            {!novoEquip && form.equipamento_id && (
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Acessórios que vieram agora" value={form.equip_acessorios} onChange={upd('equip_acessorios')}/>
                <Field label="Senha do aparelho" value={form.equip_senha} onChange={upd('equip_senha')}/>
              </div>
            )}
            {novoEquip && (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="label">Tipo *</label>
                    {!criandoTipo && (
                      <button type="button" onClick={() => { setCriandoTipo(true); setErroTipo(''); }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 mb-1">
                        <Plus size={13}/> Novo tipo
                      </button>
                    )}
                  </div>
                  {criandoTipo ? (
                    <div>
                      <div className="flex gap-1.5">
                        <input className="input-field" autoFocus placeholder="Ex.: Impressora" value={nomeTipo} maxLength={40}
                          onChange={e => setNomeTipo(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); salvarTipo(); } if (e.key === 'Escape') setCriandoTipo(false); }}/>
                        <button type="button" onClick={salvarTipo} title="Criar tipo"
                          className="shrink-0 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white"><Check size={16}/></button>
                        <button type="button" onClick={() => { setCriandoTipo(false); setNomeTipo(''); setIconeTipo(null); }} title="Cancelar"
                          className="shrink-0 px-3 rounded-lg border border-slate-300 text-slate-500 hover:bg-slate-50"><X size={16}/></button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-2 mb-1">Ícone do tipo (aparece nos cartões das OS):</p>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(ICONES_APARELHO).map(([chave, { I, nome }]) => (
                          <button key={chave} type="button" title={nome} aria-label={nome} onClick={() => setIconeTipo(chave)}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${iconeDoTipoNovo === chave ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-200 text-slate-500 hover:bg-slate-100'}`}>
                            <I size={15}/>
                          </button>
                        ))}
                      </div>
                      {erroTipo && <p className="text-xs text-red-600 mt-1">{erroTipo}</p>}
                    </div>
                  ) : (
                    <select className="input-field" value={form.equip_tipo ?? ''} onChange={upd('equip_tipo')}>
                      {tiposEquip.map(o => <option key={o} value={o}>{o}{EXPLICA_TIPO[o] ? ` (${EXPLICA_TIPO[o]})` : ''}</option>)}
                    </select>
                  )}
                </div>
                <Field label="Marca"            value={form.equip_marca}    onChange={upd('equip_marca')}/>
                <Field label="Modelo"           value={form.equip_modelo}   onChange={upd('equip_modelo')}/>
                <Field label="Nº de Série"      value={form.equip_serie}    onChange={upd('equip_serie')}/>
                <Field label="IMEI"             value={form.equip_imei}     onChange={upd('equip_imei')}/>
                <Field label="Cor"              value={form.equip_cor}      onChange={upd('equip_cor')}/>
                <Field label="Senha / PIN"      value={form.equip_senha}    onChange={upd('equip_senha')}/>
                <Field label="Acessórios"       value={form.equip_acessorios} onChange={upd('equip_acessorios')}/>
                <SelectField label="Condição da Tela"    value={form.equip_tela}       onChange={upd('equip_tela')}       options={CONDICOES}/>
                <SelectField label="Condição da Carcaça" value={form.equip_carcaca}    onChange={upd('equip_carcaca')}    options={CONDICOES}/>
                <SelectField label="Condição da Bateria" value={form.equip_bateria}    onChange={upd('equip_bateria')}    options={CONDICOES}/>
                <SelectField label="Carregador"          value={form.equip_carregador} onChange={upd('equip_carregador')}
                  options={[{value:'nao_informado',label:'Não informado'},{value:'acompanha',label:'Acompanha'},{value:'nao_acompanha',label:'Não acompanha'}]}/>
                <Field label="Obs. do aparelho" value={form.equip_obs} onChange={upd('equip_obs')} rows={2} span={2}/>
              </div>
            )}
          </div>
        )}

        </div>

        <div className="flex justify-end gap-3">
          <Link to="/ordens" className="btn-secondary">Cancelar</Link>
          <button type="submit" disabled={salvando || !form.cliente_id} className="btn-primary">
            {salvando ? 'Criando OS...' : 'Criar Ordem de Serviço'}
          </button>
        </div>
      </form>

      {/* Carrossel de fotos */}
      {carrosselAberto && fotosSelecionadas.length > 0 && (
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
              src={fotosSelecionadas[carrosselIdx].preview}
              alt={fotosSelecionadas[carrosselIdx].file.name}
              className="w-full rounded-lg shadow-2xl max-h-[75vh] object-contain"
            />

            {/* Contador */}
            <p className="text-white text-sm text-center mt-3 opacity-70">
              {fotosSelecionadas[carrosselIdx].file.name} &nbsp;·&nbsp; {carrosselIdx + 1} / {fotosSelecionadas.length}
            </p>

            {/* Navegação prev/next */}
            {fotosSelecionadas.length > 1 && (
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
            {fotosSelecionadas.length > 1 && (
              <div className="flex gap-2 justify-center mt-4 flex-wrap">
                {fotosSelecionadas.map((f, idx) => (
                  <button
                    key={idx}
                    onClick={() => setCarrosselIdx(idx)}
                    className={`w-14 h-14 rounded overflow-hidden border-2 transition-colors flex-shrink-0 ${idx === carrosselIdx ? 'border-blue-400' : 'border-transparent opacity-60 hover:opacity-100'}`}
                  >
                    <img src={f.preview} alt="" className="w-full h-full object-cover"/>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
