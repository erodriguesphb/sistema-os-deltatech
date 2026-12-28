import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Users, DollarSign, AlertTriangle, Plus, ArrowRight, TrendingUp, Clock, Cloud, MapPin, Search, X, Wind, Droplets, ChevronDown, ChevronRight, Eye, EyeOff, CalendarClock, MessageCircle, ImagePlus, Cake, Package, Undo2 } from 'lucide-react';
import api, { fmt, STATUS_LABELS, STATUS_COLORS, urlUpload } from '../utils/api';
import { chaveMesLoja, dataLocal, infoMesLoja } from '../utils/mesLoja';
import { versiculoDoDia } from '../utils/versiculos';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import GarantiaBadge from '../components/GarantiaBadge';
import GraficoOSPorMes from '../components/GraficoOSPorMes';
import OSCartao from '../components/OSCartao';
import ViewToggle, { useViewMode } from '../components/ViewToggle';
import { abrirWhatsAppLembrete, tipoTemplatePorSituacao } from '../utils/whatsapp';
import LembreteCupomModal from '../components/LembreteCupomModal';
import CaixaMesModal from '../components/CaixaMesModal';
import MeiAviso from '../components/MeiAviso';

// "OS por Status" segue a ordem do trabalho, da proposta até a entrega
const ORDEM_STATUS = ['orcamento', 'aguardando_cliente', 'aberto', 'em_andamento', 'aguardando_peca', 'finalizado', 'aguardando_pagamento', 'entregue', 'sem_reparo'];
const posicaoStatus = s => (ORDEM_STATUS.indexOf(s) + 1) || ORDEM_STATUS.length + 1;

/* ──────────────────────────────────────────
   Mapa de código WMO → descrição + emoji
────────────────────────────────────────── */
function wmoInfo(code) {
  if (code === 0)                   return { label: 'Céu limpo',        emoji: '☀️' };
  if (code <= 2)                    return { label: 'Parcialmente nublado', emoji: '⛅' };
  if (code === 3)                   return { label: 'Nublado',           emoji: '☁️' };
  if (code <= 48)                   return { label: 'Nevoeiro',          emoji: '🌫️' };
  if (code <= 55)                   return { label: 'Garoa',             emoji: '🌦️' };
  if (code <= 65)                   return { label: 'Chuva',             emoji: '🌧️' };
  if (code <= 75)                   return { label: 'Neve',              emoji: '❄️' };
  if (code <= 82)                   return { label: 'Pancadas de chuva', emoji: '🌩️' };
  if (code <= 99)                   return { label: 'Tempestade',        emoji: '⛈️' };
  return { label: 'Desconhecido', emoji: '🌡️' };
}

/* ──────────────────────────────────────────
   Card de Clima (só para técnicos)
────────────────────────────────────────── */
function WeatherCard() {
  const STORAGE_KEY = 'dt_weather_city';
  const savedCity = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');

  const [city, setCity]           = useState(savedCity);          // { name, lat, lon, state, country }
  const [weather, setWeather]     = useState(null);
  const [loading, setLoading]     = useState(false);
  const [searchOpen, setSearchOpen] = useState(!savedCity);
  const [query, setQuery]         = useState('');
  const [results, setResults]     = useState([]);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef(null);
  const timerRef  = useRef(null);

  // Busca clima quando cidade muda
  useEffect(() => {
    if (!city) return;
    setLoading(true);
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
      `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
      `&timezone=auto&forecast_days=1`
    )
      .then(r => r.json())
      .then(d => setWeather(d.current))
      .catch(() => setWeather(null))
      .finally(() => setLoading(false));
  }, [city]);

  // Busca cidades com debounce
  useEffect(() => {
    clearTimeout(timerRef.current);
    if (query.length < 2) { setResults([]); return; }
    setSearching(true);
    timerRef.current = setTimeout(() => {
      fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=pt&format=json`)
        .then(r => r.json())
        .then(d => setResults(d.results || []))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 400);
  }, [query]);

  function selectCity(r) {
    const c = { name: r.name, lat: r.latitude, lon: r.longitude, state: r.admin1, country: r.country };
    setCity(c);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
    setSearchOpen(false);
    setQuery('');
    setResults([]);
  }

  function openSearch() {
    setSearchOpen(true);
    setQuery('');
    setResults([]);
    setTimeout(() => searchRef.current?.focus(), 50);
  }

  const info = weather ? wmoInfo(weather.weather_code) : null;

  return (
    <div className="card flex flex-col gap-2 min-h-0">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between">
        <p className="text-slate-500 text-xs font-medium flex items-center gap-1"><Cloud size={13}/> Clima</p>
        {city && !searchOpen && (
          <button onClick={openSearch} className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
            <MapPin size={11}/> {city.name}{city.state ? `, ${city.state}` : ''}
          </button>
        )}
      </div>

      {/* Campo de busca */}
      {searchOpen && (
        <div className="relative">
          <div className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-200 transition-all">
            <Search size={13} className="text-slate-400 flex-shrink-0"/>
            <input
              ref={searchRef}
              className="flex-1 text-xs bg-transparent outline-none text-slate-700 placeholder-slate-400"
              placeholder="Digite a cidade..."
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {city && (
              <button onClick={() => { setSearchOpen(false); setQuery(''); setResults([]); }} className="text-slate-400 hover:text-slate-600">
                <X size={13}/>
              </button>
            )}
          </div>
          {(results.length > 0 || searching) && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 overflow-hidden">
              {searching && <p className="text-xs text-slate-400 px-3 py-2">Buscando...</p>}
              {results.map((r, i) => (
                <button
                  key={i}
                  onClick={() => selectCity(r)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 transition-colors flex items-center gap-2 border-b border-slate-50 last:border-0"
                >
                  <MapPin size={11} className="text-slate-400 flex-shrink-0"/>
                  <span className="font-medium text-slate-700">{r.name}</span>
                  <span className="text-slate-400 truncate">{r.admin1 && `${r.admin1}, `}{r.country}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dados do clima */}
      {!searchOpen && city && (
        loading
          ? <div className="flex justify-center py-3"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-500"/></div>
          : weather && info
            ? (
              <div className="flex items-center justify-between mt-1">
                <div className="flex items-center gap-2">
                  <span className="text-3xl leading-none">{info.emoji}</span>
                  <div>
                    <p className="text-2xl font-bold text-slate-800 leading-none">{Math.round(weather.temperature_2m)}°C</p>
                    <p className="text-xs text-slate-500 mt-0.5">{info.label}</p>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-400 space-y-1">
                  <p className="flex items-center gap-1 justify-end"><Droplets size={11}/> {weather.relative_humidity_2m}%</p>
                  <p className="flex items-center gap-1 justify-end"><Wind size={11}/> {Math.round(weather.wind_speed_10m)} km/h</p>
                </div>
              </div>
            )
            : <p className="text-xs text-slate-400 text-center py-2">Não foi possível carregar.</p>
      )}

      {/* Estado inicial sem cidade */}
      {!searchOpen && !city && (
        <button onClick={openSearch} className="text-xs text-blue-600 hover:underline text-center py-1">
          Escolher cidade
        </button>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────
   KPI card padrão
────────────────────────────────────────── */
/* Linha do equipamento nos cards: "Tipo · Marca Modelo" (mesma ordem da tela da OS).
   Ignora campos vazios e não repete o tipo quando é igual à marca/modelo (ex.: XBOX / xbox). */
function textoEquipamento(os) {
  const limpa = v => String(v || '').trim();
  const marcaModelo = [limpa(os.equip_marca), limpa(os.equip_modelo)].filter(Boolean).join(' ');
  const tipo = limpa(os.equip_tipo);
  if (!marcaModelo) return tipo;
  if (!tipo || marcaModelo.toLowerCase().includes(tipo.toLowerCase())) return marcaModelo;
  return `${tipo} · ${marcaModelo}`;
}

/* ──────────────────────────────────────────
   Avatar redondo do cliente nos cards de OS
   (foto do cadastro; sem foto ou foto quebrada → inicial)
────────────────────────────────────────── */
function AvatarCliente({ foto, nome, tamanho = 'w-9 h-9 text-sm' }) {
  const [falhou, setFalhou] = useState(false);
  if (foto && !falhou) {
    return (
      <img
        src={urlUpload('fotos-clientes', foto)}
        alt={nome || 'Cliente'}
        loading="lazy"
        onError={() => setFalhou(true)}
        className={`${tamanho} rounded-full object-cover flex-shrink-0`}
      />
    );
  }
  return (
    <div className={`${tamanho} bg-emerald-600 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0`}>
      {nome?.trim()?.[0]?.toUpperCase() || '?'}
    </div>
  );
}

function KpiCard({ title, value, sub, sub2, sub2Color, icon: Icon, color, to }) {
  const inner = (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-4 flex items-start gap-2 sm:gap-3 hover:shadow-md transition-shadow cursor-pointer overflow-hidden">
      <div className={`p-2 sm:p-3 rounded-xl flex-shrink-0 ${color}`}>
        <Icon size={18} className="text-white" />
      </div>
      <div className="min-w-0 flex-1 overflow-hidden">
        <p className="text-slate-500 text-xs font-medium truncate">{title}</p>
        <p className="text-sm sm:text-xl font-bold text-slate-800 mt-0.5 whitespace-nowrap overflow-hidden">{value}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5 truncate">{sub}</p>}
        {sub2 && <p className={`text-xs font-semibold mt-0.5 truncate ${sub2Color || 'text-slate-500'}`}>{sub2}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{inner}</Link> : inner;
}

/* ──────────────────────────────────────────
   Dashboard principal
────────────────────────────────────────── */
export default function Dashboard() {
  const { usuario } = useAuth();
  const { empresa } = useEmpresa();
  const isAdmin = usuario?.perfil === 'admin';
  const [dados, setDados] = useState(null);
  const [cobrancas, setCobrancas] = useState([]);
  const [lembreteCupom, setLembreteCupom] = useState(null); // cobrança com o modal "lembrete + cupom" aberto
  const [carregando, setCarregando] = useState(true);
  const mesAtualInicial = chaveMesLoja(); // mês da loja (22 a 21)
  const [mesesAbertos, setMesesAbertos] = useState({ [mesAtualInicial]: true });
  const [modoOS, setModoOS] = useViewMode('dashboard_ordens_v2', 'lista');
  const [buscaOS, setBuscaOS] = useState('');
  const [caixaAberto, setCaixaAberto] = useState(false);
  // Versículo do dia: sorteado por data (o mesmo em todos os aparelhos); confere a troca do dia a cada minuto
  const [versiculo, setVersiculo] = useState(null);
  useEffect(() => {
    let vivo = true;
    const carregar = () => versiculoDoDia().then(v => { if (vivo) setVersiculo(a => (a && a.ref === v.ref ? a : v)); }).catch(() => {});
    carregar();
    const t = setInterval(carregar, 60 * 1000);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  // Visibilidade do card de faturamento (só admin vê) — persiste em localStorage
  const [faturamentoVisivel, setFaturamentoVisivel] = useState(() => {
    const saved = localStorage.getItem('dt_faturamento_visivel');
    return saved === null ? true : saved === 'true';
  });

  function toggleFaturamento(e) {
    e.preventDefault();
    e.stopPropagation();
    setFaturamentoVisivel(prev => {
      const novo = !prev;
      localStorage.setItem('dt_faturamento_visivel', String(novo));
      return novo;
    });
  }

  const [iconesTipos, setIconesTipos] = useState({});
  useEffect(() => { api.get('/configuracoes/tipos-equipamento').then(r => setIconesTipos(r.data.icones || {})).catch(() => {}); }, []);

  function carregarDados() {
    api.get('/relatorios/dashboard')
      .then(r => setDados(r.data))
      .finally(() => setCarregando(false));
    api.get('/ordens/cobrancas')
      .then(r => setCobrancas(r.data || []))
      .catch(() => setCobrancas([]));
  }

  useEffect(() => {
    carregarDados();

    // Atualiza a cada 30 segundos automaticamente
    const intervalo = setInterval(carregarDados, 30000);

    // Atualiza quando o usuário volta para a aba/janela
    function aoVoltar() { carregarDados(); }
    function aoMudarVisibilidade() { if (document.visibilityState === 'visible') carregarDados(); }
    function aoAtualizarOS() { carregarDados(); }

    window.addEventListener('focus', aoVoltar);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    window.addEventListener('os-atualizada', aoAtualizarOS);

    return () => {
      clearInterval(intervalo);
      window.removeEventListener('focus', aoVoltar);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      window.removeEventListener('os-atualizada', aoAtualizarOS);
    };
  }, []);

  if (carregando) return (
    <div className="flex justify-center items-center h-40">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700" />
    </div>
  );

  const { total_os, total_retornos, os_abertas, os_hoje, total_clientes, faturamento_mes, faturamento_hoje, lucro_mes, por_status, ultimas_os, estoque_critico } = dados;

  // ── Agrupamento por mês da loja (22 a 21) ──────────────────────────────
  const mesAtual = chaveMesLoja();

  // Pesquisa: número, cliente, telefone, aparelho, problema ou status (sem ligar para acentos)
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termos = semAcento(buscaOS).trim().split(/\s+/).filter(Boolean);
  // Só um número (ex.: "37" ou "0037") → mostra a OS com esse número, se existir
  const soNumero = termos.length === 1 && /^\d+$/.test(termos[0]);
  const porNumero = soNumero ? ultimas_os.filter(os => Number(String(os.numero || '').split('-').pop()) === Number(termos[0])) : [];
  const osFiltradas = porNumero.length ? porNumero : !termos.length ? ultimas_os : ultimas_os.filter(os => {
    const texto = semAcento([os.numero, os.cliente_nome, os.cliente_telefone, String(os.cliente_telefone || '').replace(/\D/g, ''), os.equip_tipo, os.equip_marca, os.equip_modelo, os.problema_descrito, STATUS_LABELS[os.status]].join(' '));
    return termos.every(t => texto.includes(t));
  });
  const pesquisando = termos.length > 0;

  const gruposMes = osFiltradas.reduce((acc, os) => {
    const d = dataLocal(os.data_entrada);
    const chave = d ? chaveMesLoja(d) : 'desconhecido';
    if (!acc[chave]) acc[chave] = [];
    acc[chave].push(os);
    return acc;
  }, {});

  const mesesOrdenados = Object.keys(gruposMes).sort((a, b) => b.localeCompare(a));

  // Anos anteriores (ano da loja, que vira em 22/12) ficam recolhidos num tópico só, com os meses dentro.
  // O ano atual continua mostrando os meses direto. Aberto/fechado usa o mesmo controle dos meses, com a chave "ano-2026".
  const anoAtual = mesAtual.slice(0, 4);
  const topicos = [];   // { mes } ou { ano, meses }, do mais novo para o mais antigo
  for (const mes of mesesOrdenados) {
    const ano = mes.slice(0, 4);
    if (mes === 'desconhecido' || ano >= anoAtual) { topicos.push({ mes }); continue; }
    const ultimo = topicos[topicos.length - 1];
    if (ultimo?.ano === ano) ultimo.meses.push(mes); else topicos.push({ ano, meses: [mes] });
  }

  function toggleMes(mes) {
    setMesesAbertos(prev => ({ ...prev, [mes]: !prev[mes] }));
  }

  function nomeMes(chave) {
    if (chave === 'desconhecido') return 'Data desconhecida';
    return infoMesLoja(chave).nome;
  }
  const periodoMes = chave => { if (chave === 'desconhecido') return ''; const i = infoMesLoja(chave); return `${i.inicio} a ${i.fim}`; };

  // Um mês da lista: cabeçalho e, quando aberto, as OS
  const blocoMes = (mes, dentroDoAno = false) => {
    const aberto = pesquisando || !!mesesAbertos[mes];
    const oss = gruposMes[mes];
    const ehAtual = mes === mesAtual;
    return (
      <div key={mes} className="border-b border-slate-100 last:border-0">
        {/* Cabeçalho do mês (fica preso no topo ao rolar) */}
        <button
          onClick={() => toggleMes(mes)}
          className={`sticky top-0 z-10 w-full flex items-center justify-between ${dentroDoAno ? 'pl-10 pr-5' : 'px-5'} py-3 transition-colors text-left
            ${ehAtual ? 'bg-blue-50 hover:bg-blue-100' : 'bg-white hover:bg-slate-50'}`}
        >
          <div className="flex items-center gap-2">
            {aberto
              ? <ChevronDown size={15} className={ehAtual ? 'text-blue-600' : 'text-slate-400'} />
              : <ChevronRight size={15} className="text-slate-400" />}
            <span className={`font-semibold text-sm ${ehAtual ? 'text-blue-700' : 'text-slate-600'}`}>
              {nomeMes(mes)}
            </span>
            {mes !== 'desconhecido' && (
              <span className={`text-[11px] ${ehAtual ? 'text-blue-500' : 'text-slate-400'}`}>{periodoMes(mes)}</span>
            )}
            {ehAtual && (
              <span className="bg-blue-600 text-white text-xs font-bold px-2 py-0.5 rounded-full leading-none">
                atual
              </span>
            )}
          </div>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full
            ${ehAtual ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
            {oss.length} OS
          </span>
        </button>

        {/* Lista de OS do mês */}
        {aberto && (
          modoOS === 'blocos' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 p-4 bg-slate-100/70">
              {oss.map(os => <OSCartao key={os.id} os={os} equipamento={textoEquipamento(os)} iconesTipos={iconesTipos} />)}
            </div>
          ) : (
            <div className="divide-y divide-slate-50">
              {oss.map(os => (
                <Link key={os.id} to={`/ordens/${os.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50 transition-colors">
                  <AvatarCliente foto={os.cliente_foto} nome={os.cliente_nome} tamanho="w-8 h-8 text-xs" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-slate-500">{os.numero}</span>
                      <span className={STATUS_COLORS[os.status]}>{STATUS_LABELS[os.status]}</span>
                      <GarantiaBadge status={os.status} dataSaida={os.data_saida} updatedAt={os.updated_at} mini />
                    </div>
                    <p className="text-sm text-slate-700 truncate">
                      <span className="font-medium">{os.cliente_nome}</span>
                      <span className="text-xs text-slate-400">{textoEquipamento(os) ? ` · ${textoEquipamento(os)}` : ''}</span>
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-semibold text-slate-700">{fmt.moeda(os.valor_total)}</p>
                    <p className="text-xs text-slate-400">{fmt.data(os.data_entrada)}</p>
                  </div>
                </Link>
              ))}
            </div>
          )
        )}
      </div>
    );
  };

  // ── Pagamentos a receber: ordenados por urgência ─────────────────────────
  const atrasadas = cobrancas.filter(c => c.situacao === 'atrasado');
  const venceHoje = cobrancas.filter(c => c.situacao === 'hoje');
  const amanha    = cobrancas.filter(c => c.situacao === 'amanha');
  const futuras   = cobrancas.filter(c => c.situacao === 'futuro');
  const semData   = cobrancas.filter(c => c.situacao === 'sem_data');
  const cobrancasOrdenadas = [...atrasadas, ...venceHoje, ...amanha, ...futuras, ...semData];
  const totalUrgente = atrasadas.length + venceHoje.length + amanha.length;
  const nomeEmp = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  const linhaCorBg  = s => s === 'atrasado' || s === 'hoje' ? 'bg-red-50' : s === 'amanha' ? 'bg-amber-50' : '';
  const linhaCorTxt = s => s === 'atrasado' || s === 'hoje' ? 'text-red-700' : s === 'amanha' ? 'text-amber-700' : 'text-slate-500';
  const labelSit = c => {
    if (c.situacao === 'atrasado') return `Atrasado ${Math.abs(c.dias_ate_pagamento)}d`;
    if (c.situacao === 'hoje')     return 'Vence HOJE';
    if (c.situacao === 'amanha')   return 'Vence amanhã';
    if (c.situacao === 'futuro')   return `Em ${c.dias_ate_pagamento}d`;
    return 'Sem data';
  };

  return (
    <div className="space-y-6">
      {lembreteCupom && (
        <LembreteCupomModal
          osId={lembreteCupom.id}
          situacao={lembreteCupom.situacao}
          empresa={empresa}
          onClose={() => setLembreteCupom(null)}
        />
      )}

      {/* Versículo do dia — uma palavra de incentivo para começar o dia (muda à meia-noite) */}
      {versiculo && (
        <p className="text-center text-sm italic text-slate-600 px-4"
          title="Versículo do dia · Bíblia Portuguesa Mundial (domínio público)">
          “{versiculo.texto}” <span className="not-italic font-semibold text-slate-700 whitespace-nowrap">— {versiculo.ref}</span>
        </p>
      )}

      {isAdmin && <MeiAviso ocultarValores={!faturamentoVisivel} />}

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        {/* Ordens do mês — agrupadas por mês, com rolagem própria */}
        <div className="lg:col-span-2 card p-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 flex-wrap">
            <h2 className="titulo-metal"><Clock size={16} /> Ordens por Mês</h2>
            <div className="relative flex-1 min-w-[180px] max-w-md order-last sm:order-none w-full sm:w-auto">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={buscaOS} onChange={e => setBuscaOS(e.target.value)} placeholder="Pesquisar OS: número, cliente, aparelho, problema…"
                className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400" />
              {buscaOS && <button type="button" onClick={() => setBuscaOS('')} title="Limpar" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"><X size={14} /></button>}
            </div>
            <div className="flex items-center gap-3">
              <ViewToggle modo={modoOS} onChange={setModoOS} size={13}/>
              <Link to="/ordens" className="text-blue-600 text-xs flex items-center gap-1 hover:underline whitespace-nowrap">Ver todas <ArrowRight size={12} /></Link>
            </div>
          </div>

          {ultimas_os.length === 0 && (
            <p className="text-center text-slate-400 py-8 text-sm">Nenhuma OS registrada.</p>
          )}
          {ultimas_os.length > 0 && pesquisando && (
            <p className="px-5 py-2 text-xs text-slate-500 border-b border-slate-100">{osFiltradas.length ? `${osFiltradas.length} OS encontrada${osFiltradas.length > 1 ? 's' : ''}` : 'Nenhuma OS encontrada para essa pesquisa.'}</p>
          )}

          <div className="max-h-[480px] overflow-y-auto overscroll-contain">
          {topicos.map(({ mes, ano, meses }) => {
            if (mes) return blocoMes(mes);
            const chave = `ano-${ano}`;
            const aberto = pesquisando || !!mesesAbertos[chave];
            const total = meses.reduce((n, m) => n + gruposMes[m].length, 0);
            return (
              <div key={chave} className="border-b border-slate-100 last:border-0">
                <button type="button" onClick={() => toggleMes(chave)} aria-expanded={aberto}
                  className="w-full flex items-center justify-between px-5 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-left">
                  <div className="flex items-center gap-2">
                    {aberto ? <ChevronDown size={15} className="text-slate-500" /> : <ChevronRight size={15} className="text-slate-500" />}
                    <span className="font-bold text-sm text-slate-700">{ano}</span>
                    <span className="text-[11px] text-slate-500">{meses.length} {meses.length === 1 ? 'mês' : 'meses'}</span>
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">{total} OS</span>
                </button>
                {aberto && <div className="border-t border-slate-100">{meses.map(m => blocoMes(m, true))}</div>}
              </div>
            );
          })}
          </div>
        </div>

        {/* Painel lateral */}
        <div className="space-y-4">
          {/* Status */}
          <div className="card">
            <h2 className="font-semibold text-slate-700 mb-3 text-sm">OS por Status</h2>
            <div className="space-y-2">
              {[...por_status].sort((a, b) => posicaoStatus(a.status) - posicaoStatus(b.status)).map(({ status, quantidade }) => (
                <Link key={status} to={`/ordens?status=${status}`} className="flex items-center justify-between hover:bg-slate-50 rounded px-1 -mx-1 transition-colors">
                  <span className={STATUS_COLORS[status]}>{STATUS_LABELS[status]}</span>
                  <span className="font-bold text-slate-700">{quantidade}</span>
                </Link>
              ))}
            </div>
          </div>

          {/* Pagamentos a receber (compacto) */}
          {cobrancas.length > 0 && (
            <div id="pagamentos" className="card p-0 overflow-hidden scroll-mt-4">
              <div className={`flex items-center justify-between gap-2 px-4 py-3 border-b
                ${totalUrgente > 0 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                <h2 className={`font-semibold text-sm flex items-center gap-2 ${totalUrgente > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  <CalendarClock size={16} /> Pagamentos a Receber
                </h2>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${totalUrgente > 0 ? 'bg-red-600 text-white' : 'bg-emerald-100 text-emerald-700'}`}>
                  {totalUrgente > 0 ? `${totalUrgente} urgente${totalUrgente > 1 ? 's' : ''}` : cobrancas.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100 max-h-[320px] overflow-y-auto overscroll-contain">
                {cobrancasOrdenadas.map(c => (
                  <div key={c.id} className={`px-4 py-2.5 ${linhaCorBg(c.situacao)}`}>
                    <Link to={`/ordens/${c.id}`} className="block min-w-0 hover:opacity-80">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-700 text-xs">{c.numero}</span>
                        <span className={`text-[11px] font-bold ${linhaCorTxt(c.situacao)}`}>{labelSit(c)}</span>
                      </div>
                      <p className="text-sm text-slate-700 truncate">{c.cliente_nome || '—'}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {fmt.moeda(c.valor_total || 0)}
                        {c.data_pagamento_prometida && ` · combinado p/ ${c.data_pagamento_prometida.slice(8,10)}/${c.data_pagamento_prometida.slice(5,7)}`}
                      </p>
                    </Link>
                    {c.cliente_telefone && (
                      <div className="flex gap-1.5 mt-1.5">
                        <button
                          onClick={() => abrirWhatsAppLembrete(c, tipoTemplatePorSituacao(c.situacao), nomeEmp)}
                          className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-2.5 py-1 rounded-md transition-colors"
                          title="Enviar lembrete via WhatsApp"
                        >
                          <MessageCircle size={12}/> WhatsApp
                        </button>
                        <button
                          onClick={() => setLembreteCupom(c)}
                          className="inline-flex items-center gap-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium px-2.5 py-1 rounded-md transition-colors"
                          title="Enviar lembrete + imagem do cupom via WhatsApp"
                        >
                          <ImagePlus size={12}/> + Cupom
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Estoque crítico */}
          {estoque_critico.length > 0 && (
            <div className="card border-orange-200 bg-orange-50">
              <h2 className="font-semibold text-orange-700 mb-3 text-sm flex items-center gap-2">
                <AlertTriangle size={15} /> Estoque Crítico
              </h2>
              <div className="space-y-2">
                {estoque_critico.map(p => (
                  <div key={p.id} className="flex justify-between text-xs">
                    <span className="text-orange-800 truncate">{p.nome}</span>
                    <span className="font-bold text-orange-700 ml-2">{p.estoque} un</span>
                  </div>
                ))}
              </div>
              <Link to="/produtos" className="text-orange-600 text-xs mt-3 inline-flex items-center gap-1 hover:underline">
                Gerenciar estoque <ArrowRight size={10} />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Gráfico anual — OS por mês com mês campeão, reinicia a cada ano */}
      <GraficoOSPorMes ocultarValores={!isAdmin || !faturamentoVisivel} />

      {/* KPIs — números gerais no final */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <KpiCard title="OS em Aberto"  value={os_abertas}     sub={`${os_hoje} abertas hoje`} icon={ClipboardList} color="bg-blue-600"   to="/ordens?status=ativas" />
        <KpiCard title="Total de OS"   value={total_os}        sub="novas · todos os tempos"    icon={TrendingUp}   color="bg-indigo-600" to="/ordens" />
        <KpiCard title="Retornos em garantia" value={total_retornos ?? 0} sub="à parte do total · todos os tempos" icon={Undo2} color="bg-rose-500" to="/relatorios" />
        <KpiCard title="Clientes"      value={total_clientes}  sub="cadastrados"                icon={Users}        color="bg-violet-600" to="/clientes" />
        {isAdmin
          ? (
            <div className="relative">
              <div role="button" tabIndex={0} onClick={() => setCaixaAberto(true)} onKeyDown={e => e.key === 'Enter' && setCaixaAberto(true)} title="Ver as OS que formam este valor">
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 sm:p-4 flex items-start gap-2 sm:gap-3 hover:shadow-md transition-shadow cursor-pointer overflow-hidden">
                  <div className="p-2 sm:p-3 rounded-xl flex-shrink-0 bg-emerald-600">
                    <DollarSign size={18} className="text-white" />
                  </div>
                  {/* Destaque = líquido (o que fica no caixa: valor das OS menos custos); bruto em segundo plano */}
                  <div className="min-w-0 flex-1 overflow-hidden pr-6" title={`Mês da loja${dados.mes_loja ? ` (${dados.mes_loja.inicio} a ${dados.mes_loja.fim})` : ''}. Líquido = valor recebido das OS menos os custos (peças, mão de obra terceirizada etc.)`}>
                    <p className="text-slate-500 text-xs font-medium truncate">Líquido do mês{dados.mes_loja && <span className="text-slate-400 font-normal"> · {dados.mes_loja.inicio}–{dados.mes_loja.fim}</span>}</p>
                    <p className={`text-sm sm:text-xl font-bold mt-0.5 whitespace-nowrap overflow-hidden ${faturamentoVisivel && lucro_mes < 0 ? 'text-red-500' : 'text-slate-800'}`}>
                      {faturamentoVisivel ? fmt.moeda(lucro_mes) : '•••••••'}
                    </p>
                    <p className="text-xs font-medium mt-0.5 truncate text-slate-400">
                      Bruto: {faturamentoVisivel ? fmt.moeda(faturamento_mes) : '•••••••'}
                    </p>
                  </div>
                </div>
              </div>
              {caixaAberto && <CaixaMesModal onFechar={() => setCaixaAberto(false)} />}
              <button
                onClick={toggleFaturamento}
                title={faturamentoVisivel ? 'Ocultar valores' : 'Mostrar valores'}
                aria-label={faturamentoVisivel ? 'Ocultar valores' : 'Mostrar valores'}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-white/70 hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors z-10"
              >
                {faturamentoVisivel ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </div>
          )
          : <WeatherCard />
        }
      </div>
    </div>
  );
}
