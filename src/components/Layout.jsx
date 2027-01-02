import { useState, useEffect, useRef } from 'react';
import { Outlet, NavLink, useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import { useTheme } from '../context/ThemeContext';
import api, { urlUpload } from '../utils/api';
import PainelPersonalizacao from './PainelPersonalizacao';
import { PainelLembretesContas, AlertasContas, podeVerLembretesContas } from './LembretesContas';
import {
  Cloud,
  LayoutDashboard, Users, ClipboardList, Wrench, Package,
  BarChart2, LogOut, Menu, X, UserCog, ShieldCheck, DatabaseBackup,
  Building2, Palette, Bell, Gauge, ChevronDown, MessageCircle, MessageSquare, ImagePlus, CalendarClock, TicketPercent, Cake, Gift, Plus, Clock, Store,
} from 'lucide-react';
import { enviarWhatsApp } from '../utils/cupons';
import { usePermissoes } from '../context/PermissoesContext';
import { abrirWhatsAppLembrete, tipoTemplatePorSituacao } from '../utils/whatsapp';
import LembreteCupomModal from './LembreteCupomModal';
import IndicadorSync from './IndicadorSync';
import SeloVersao from './SeloVersao';
import PrevisaoTempo from './PrevisaoTempo';
import AssistenteVoz, { BotaoAssistente } from './AssistenteVoz';
import EquipamentoPronto, { useProntos, semAviso } from './EquipamentoPronto';
import AtualizarSozinho from './AtualizarSozinho';
import { lerUsoResumo } from '../servidor/usoGithub';

/* ─── Sino de Cobranças ──────────────────────────────────── */
function SinoCobrancas({ empresa }) {
  const [aberto, setAberto] = useState(false);
  const [cobrancas, setCobrancas] = useState([]);
  const [lembreteCupom, setLembreteCupom] = useState(null); // cobrança com o modal "lembrete + cupom" aberto
  const [aniversariantes, setAniversariantes] = useState([]);
  const [estoque, setEstoque] = useState([]);
  const [gerandoNiver, setGerandoNiver] = useState(null);
  const location = useLocation();
  const { pode } = usePermissoes();
  // Ref: o intervalo é criado uma vez só; as permissões chegam depois do login
  const permsRef = useRef({});
  permsRef.current = { verCupons: pode('cupons', 'visualizar'), criarCupons: pode('cupons', 'criar') };
  const verCupons = permsRef.current.verCupons;
  const prontos = useProntos();                 // OS prontas, de qualquer mês
  const aAvisar = semAviso(prontos).length;

  function carregar() {
    api.get('/ordens/cobrancas')
      .then(r => setCobrancas(r.data || []))
      .catch(() => setCobrancas([]));
    api.get('/produtos?baixo_estoque=1')
      .then(r => setEstoque(r.data || []))
      .catch(() => setEstoque([]));
    if (permsRef.current.verCupons) {
      api.get('/cupons/aniversariantes?dias=0')
        .then(r => setAniversariantes((r.data || []).filter(a => a.faltam === 0)))
        .catch(() => setAniversariantes([]));
    } else setAniversariantes([]);
  }
  useEffect(() => { carregar(); }, [verCupons]);

  async function presentear(a) {
    setGerandoNiver(a.id);
    try {
      const { data } = await api.post(`/cupons/cliente/${a.id}/gerar`, { origem: 'aniversario' });
      enviarWhatsApp(data.telefone, data.mensagem);
      carregar();
    } catch (e) { alert(e.response?.data?.erro || 'Erro ao gerar o cupom.'); }
    finally { setGerandoNiver(null); }
  }

  // Recarrega ao mudar de rota (ex: salvou OS e voltou pro dashboard)
  useEffect(() => { carregar(); }, [location.pathname]);

  // Polling + eventos globais (foco da janela, troca de aba, evento custom)
  useEffect(() => {
    carregar();
    // Intervalo curto: 15s. O backend só faz uma SELECT — custo desprezível.
    const interval = setInterval(carregar, 15000);

    const onFocus = () => carregar();
    const onVisible = () => { if (document.visibilityState === 'visible') carregar(); };
    // Evento custom disparado por NovaOS, OSDetalhe (salvar/excluir/mudar status)
    const onOSAtualizada = () => carregar();

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('os-atualizada', onOSAtualizada);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('os-atualizada', onOSAtualizada);
    };
  }, []);

  // Fecha ao clicar fora
  useEffect(() => {
    if (!aberto) return;
    const onClick = (e) => {
      if (!e.target.closest('[data-sino]')) setAberto(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [aberto]);

  const urgentes = cobrancas.filter(c => c.situacao === 'atrasado' || c.situacao === 'hoje' || c.situacao === 'amanha');
  const niverPendentes = aniversariantes.filter(a => !a.cupom_codigo);
  // Número do sino: equipamentos prontos sem aviso + pagamentos urgentes + aniversariantes sem presente + peças com estoque baixo
  const total = aAvisar + urgentes.length + niverPendentes.length + estoque.length;
  const totalItens = prontos.length + cobrancas.length + aniversariantes.length + estoque.length;
  const nomeEmp = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';

  const labelSit = (c) => {
    if (c.situacao==='atrasado') return `Atrasado ${Math.abs(c.dias_ate_pagamento)}d`;
    if (c.situacao==='hoje')     return 'HOJE';
    if (c.situacao==='amanha')   return 'AMANHÃ';
    return '';
  };
  const corSit = (s) => s==='atrasado'||s==='hoje' ? 'text-red-600 bg-red-50' : 'text-amber-600 bg-amber-50';

  // Define se o sino fica piscando (só quando há cobrança urgente)
  const piscando = urgentes.length > 0 || niverPendentes.length > 0;
  // Cor do badge — vermelho se há atrasada/hoje, âmbar se só "amanhã"
  const cobrancaCritica = cobrancas.some(c => c.situacao === 'atrasado' || c.situacao === 'hoje');

  return (
    <div className="relative" data-sino>
      {/* Animação suave de piscar do sino — escopo restrito ao componente */}
      <style>{`
        @keyframes sino-piscar {
          0%, 100% { opacity: 1; transform: rotate(0deg); }
          15%      { opacity: 0.55; transform: rotate(-8deg); }
          30%      { opacity: 1;    transform: rotate(8deg); }
          45%      { opacity: 0.55; transform: rotate(-4deg); }
          60%      { opacity: 1;    transform: rotate(0deg); }
        }
        .sino-anim { animation: sino-piscar 2.4s ease-in-out infinite; transform-origin: top center; }
        @keyframes sino-badge-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); }
          50%      { box-shadow: 0 0 0 6px rgba(220, 38, 38, 0);   }
        }
        .sino-badge-pulse { animation: sino-badge-pulse 1.6s ease-out infinite; }
      `}</style>
      <button
        onClick={() => setAberto(a => !a)}
        className={`relative p-2 rounded-lg transition-colors ${
          piscando
            ? 'text-red-600 hover:text-red-700 hover:bg-red-50'
            : aAvisar ? 'text-cyan-700 hover:text-cyan-800 hover:bg-cyan-50'
            : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
        }`}
        title="Notificações"
        aria-label="Notificações"
      >
        <Bell size={20} className={piscando || aAvisar ? 'sino-anim' : ''} />
        {total > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 ${cobrancaCritica ? 'bg-red-600' : piscando ? 'bg-amber-500' : aAvisar ? 'bg-cyan-700' : 'bg-slate-500'} text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1 ring-2 ring-white ${piscando ? 'sino-badge-pulse' : ''}`}
          >
            {total}
          </span>
        )}
      </button>

      {aberto && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[70vh] overflow-y-auto bg-white rounded-xl shadow-2xl border border-slate-200 z-50">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-semibold text-slate-700 text-sm">Notificações</h3>
            <button onClick={() => setAberto(false)} className="text-slate-400 hover:text-slate-600"><X size={16}/></button>
          </div>
          {totalItens === 0 && (
            <div className="px-4 py-8 text-center text-slate-400 text-sm">
              <Bell size={28} className="mx-auto mb-2 text-slate-300"/>
              Nada pendente por aqui. 👍
            </div>
          )}
          <EquipamentoPronto prontos={prontos} aoAbrir={() => setAberto(false)} className="p-3 border-b border-slate-100" />
          {cobrancas.length > 0 && (
            <>
            <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400 flex items-center gap-1"><CalendarClock size={12}/> Pagamentos a receber ({cobrancas.length})</p>
            <div className="divide-y divide-slate-100">
              {cobrancas.map(c => (
                <div key={c.id} className="px-4 py-3 hover:bg-slate-50">
                  <Link to={`/ordens/${c.id}`} onClick={() => setAberto(false)} className="block">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-slate-700 text-sm">{c.numero}</span>
                      {labelSit(c) && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${corSit(c.situacao)}`}>
                          {labelSit(c)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-700 truncate mt-0.5">{c.cliente_nome || '—'}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {c.valor_total ? `R$ ${Number(c.valor_total).toLocaleString('pt-BR',{minimumFractionDigits:2})}` : ''}
                      {c.data_pagamento_prometida && ` · ${c.data_pagamento_prometida.slice(8,10)}/${c.data_pagamento_prometida.slice(5,7)}`}
                    </p>
                  </Link>
                  {c.cliente_telefone && (
                    <button
                      onClick={() => abrirWhatsAppLembrete(c, tipoTemplatePorSituacao(c.situacao), nomeEmp)}
                      className="mt-2 inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-2.5 py-1 rounded-md transition-colors"
                    >
                      <MessageCircle size={12}/> Enviar WhatsApp
                    </button>
                  )}
                  {c.cliente_telefone && (
                    <button
                      onClick={() => { setLembreteCupom(c); setAberto(false); }}
                      className="mt-2 ml-2 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium px-2.5 py-1 rounded-md transition-colors"
                    >
                      <ImagePlus size={12}/> + Cupom
                    </button>
                  )}
                </div>
              ))}
            </div>
            </>
          )}

          {aniversariantes.length > 0 && (
            <div className="border-t border-slate-100">
              <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-pink-500 flex items-center gap-1"><Cake size={12}/> Aniversariantes de hoje ({aniversariantes.length})</p>
              {aniversariantes.map(a => (
                <div key={a.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50">
                  <Link to={`/clientes/${a.id}`} onClick={() => setAberto(false)} className="min-w-0">
                    <p className="text-sm text-slate-700 truncate">🎂 {a.nome}</p>
                    <p className="text-xs text-slate-400">{a.telefone || 'sem telefone'}</p>
                  </Link>
                  {a.cupom_codigo
                    ? <span className="text-[11px] font-mono bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded shrink-0">✓ {a.cupom_codigo}</span>
                    : permsRef.current.criarCupons && (
                      <button onClick={() => presentear(a)} disabled={gerandoNiver === a.id}
                        className="inline-flex items-center gap-1 bg-pink-600 hover:bg-pink-700 text-white text-xs font-medium px-2.5 py-1 rounded-md shrink-0">
                        <Gift size={12}/> {gerandoNiver === a.id ? 'Gerando...' : 'Presente'}
                      </button>
                    )}
                </div>
              ))}
            </div>
          )}

          {estoque.length > 0 && (
            <div className="border-t border-slate-100">
              <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-orange-500 flex items-center gap-1"><Package size={12}/> Estoque baixo ({estoque.length})</p>
              {estoque.slice(0, 8).map(p => (
                <div key={p.id} className="px-4 py-1.5 flex justify-between text-sm">
                  <span className="text-slate-700 truncate">{p.nome}</span>
                  <span className="font-bold text-orange-600 ml-2 shrink-0">{p.estoque} un</span>
                </div>
              ))}
              <Link to="/produtos" onClick={() => setAberto(false)} className="block px-4 py-2.5 text-xs text-orange-600 hover:underline">Ver peças →</Link>
            </div>
          )}
        </div>
      )}

      {lembreteCupom && (
        <LembreteCupomModal
          osId={lembreteCupom.id}
          situacao={lembreteCupom.situacao}
          empresa={empresa}
          onClose={() => setLembreteCupom(null)}
        />
      )}
    </div>
  );
}

/* ─── Data e hora na barra do topo (estado próprio: só ele re-renderiza a cada segundo) ── */
// Visual: "cartão" com a cor de destaque do tema (--accent) — mini calendário + hora com
// dois-pontos piscando. compacto = só a hora (barra do celular).
const p2 = n => String(n).padStart(2, '0');
function RelogioTopo({ compacto = false }) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), 1000); return () => clearInterval(t); }, []);
  const dia = p2(agora.getDate());
  const mes = agora.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const semana = agora.toLocaleDateString('pt-BR', { weekday: 'long' });
  const hh = p2(agora.getHours()), mm = p2(agora.getMinutes());
  const completo = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

  const estilo = (
    <style>{`
      @keyframes relogio-pisca { 0%, 49% { opacity: 1; } 50%, 100% { opacity: .35; } }
      .relogio-pisca { animation: relogio-pisca 1s steps(1) infinite; }
      .relogio-cartao {
        background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 9%, transparent), color-mix(in srgb, var(--accent) 3%, transparent));
        border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
      }
      .relogio-tile { background: linear-gradient(160deg, var(--accent), color-mix(in srgb, var(--accent) 70%, #000)); }
    `}</style>
  );

  // Função comum (não componente): evita recriar o elemento a cada segundo e reiniciar a animação
  // Só horas e minutos, tudo na mesma cor; os dois-pontos piscam de leve
  const hora = (grande = false) => (
    <span className={`font-bold tabular-nums text-slate-800 leading-none ${grande ? 'text-[17px]' : 'text-sm'}`}>
      {hh}<span className="relogio-pisca mx-px">:</span>{mm}
    </span>
  );

  if (compacto) {
    return (
      <div className="relogio-cartao flex items-center rounded-lg px-2 py-1 select-none" title={completo}>
        {estilo}{hora()}
      </div>
    );
  }

  return (
    <div className="relogio-cartao flex items-center gap-2.5 rounded-xl pl-1 pr-3.5 py-1 select-none" title={completo}>
      {estilo}
      {/* Mini calendário */}
      <div className="relogio-tile w-9 h-9 rounded-lg flex flex-col items-center justify-center text-white shadow-sm">
        <span className="text-[15px] font-extrabold leading-none">{dia}</span>
        <span className="text-[9px] font-bold uppercase tracking-wider leading-none mt-0.5 opacity-90">{mes}</span>
      </div>
      {/* Dia da semana e hora centralizados um sobre o outro, na altura do mini calendário */}
      <div className="h-9 flex flex-col items-center justify-center gap-1 min-w-[76px]">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 leading-none">{semana}</span>
        {hora(true)}
      </div>
    </div>
  );
}

/* ─── Logo dinâmica ──────────────────────────────────────── */
function EmpresaLogo({ size = 28, logoBase64 }) {
  if (logoBase64) {
    return (
      <img
        src={logoBase64}
        alt="Logo"
        width={size}
        height={size}
        style={{ objectFit: 'contain', borderRadius: '50%' }}
      />
    );
  }
  return (
    <img
      src="logo.png"
      alt="Logo"
      width={size}
      height={size}
      style={{ objectFit: 'contain', borderRadius: '50%' }}
      onError={e => {
        e.currentTarget.style.display = 'none';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', size);
        svg.setAttribute('height', size);
        svg.setAttribute('viewBox', '0 0 64 64');
        svg.innerHTML = `<circle cx="32" cy="32" r="32" fill="#0f172a"/><polygon points="32,10 52,48 12,48" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linejoin="round"/><polygon points="32,18 46,44 18,44" fill="#1d4ed8" opacity="0.5"/><circle cx="22" cy="28" r="2" fill="#60a5fa"/><circle cx="26" cy="22" r="1.5" fill="#93c5fd"/><circle cx="32" cy="10" r="2.5" fill="#bfdbfe"/>`;
        e.currentTarget.parentNode.insertBefore(svg, e.currentTarget);
      }}
    />
  );
}

/* ─── Itens de navegação ─────────────────────────────────── */
const navItems = [
  { to: '/',         label: 'Dashboard',        icon: LayoutDashboard, exact: true },
  { to: '/ordens',   label: 'Ordens de Serviço', icon: ClipboardList },
  { to: '/clientes', label: 'Clientes',          icon: Users },
  { to: '/servicos', label: 'Serviços',           icon: Wrench },
  { to: '/produtos', label: 'Peças / Estoque',   icon: Package },
  { to: '/loja',     label: 'Loja',              icon: Store },
];

const navItemsAdmin = [
  { to: '/relatorios', label: 'Relatórios', icon: BarChart2      },
];

/* ─── Layout principal ───────────────────────────────────── */
export default function Layout() {
  // Atualização suave quando chegam dados de outro aparelho (sem recarregar a página)
  const mainRef = useRef(null);
  const [versaoDados, setVersaoDados] = useState(0);
  // Atualiza o conteúdo com dados novos SEM piscar: deixa uma "foto" da tela por cima,
  // monta o conteúdo novo por baixo e só tira a foto quando ele terminou de carregar.
  const atualizarConteudo = () => {
    const el = mainRef.current;
    if (!el) { setVersaoDados(v => v + 1); return; }
    const topo = el.scrollTop, r = el.getBoundingClientRect();
    let fundo = 'rgb(241, 245, 249)';
    for (let p = el; p; p = p.parentElement) {
      const c = getComputedStyle(p).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) { fundo = c; break; }
    }
    const foto = el.cloneNode(true);
    foto.removeAttribute('id'); foto.setAttribute('aria-hidden', 'true');
    Object.assign(foto.style, {
      position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
      margin: '0', zIndex: '25', pointerEvents: 'none', background: fundo, transition: 'opacity .18s ease',
    });
    document.body.appendChild(foto);
    foto.scrollTop = topo;
    el.style.minHeight = el.scrollHeight + 'px';
    setVersaoDados(v => v + 1);
    const inicio = Date.now();
    const pronto = () => {
      const passou = Date.now() - inicio;
      const carregando = el.querySelector('.animate-spin');
      if (passou < 250 || (carregando && passou < 2000)) { el.scrollTop = topo; return setTimeout(pronto, 60); }
      el.scrollTop = topo; el.style.minHeight = '';
      foto.style.opacity = '0';
      setTimeout(() => foto.remove(), 220);
    };
    setTimeout(pronto, 60);
  };
  const { usuario, logout }  = useAuth();
  const { pode }             = usePermissoes();
  const { empresa }          = useEmpresa();
  const { tema }             = useTheme();
  const navigate             = useNavigate();

  const [aberto,        setAberto]        = useState(false);
  const [painelAberto,  setPainelAberto]  = useState(false);
  const [alertaBackup,  setAlertaBackup]  = useState(false);
  const [painelContas,  setPainelContas]  = useState(false);
  const [alertasContas, setAlertasContas] = useState([]);
  const asideRef = useRef(null);
  const location = useLocation();
  const verContas = podeVerLembretesContas(usuario);
  // Ao trocar de tela, começa sempre do topo (a área de conteúdo guardava a rolagem da tela anterior)
  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; window.scrollTo(0, 0); }, [location.pathname]);
  // Aviso vermelho do "Uso do GitHub" quando algum limite passa de 80% (só admin)
  const ehAdmin = usuario?.perfil === 'admin';
  const [alertaGithub, setAlertaGithub] = useState(false);
  // Seção "Administração" do menu: aberta/fechada (lembrado neste aparelho)
  const [adminAberto, setAdminAberto] = useState(() => localStorage.getItem('menu_admin_aberto') !== '0');
  const alternarAdmin = () => setAdminAberto(v => { localStorage.setItem('menu_admin_aberto', v ? '0' : '1'); return !v; });
  const mostrarAbaixo = !ehAdmin || adminAberto;   // técnico não tem a seção: vê tudo normal
  useEffect(() => {
    if (!ehAdmin) return;
    const f = e => setAlertaGithub(!!e.detail?.alerta);
    window.addEventListener('uso-github', f);
    const checar = () => lerUsoResumo().catch(() => {});
    checar();
    const t = setInterval(checar, 10 * 60 * 1000);
    return () => { window.removeEventListener('uso-github', f); clearInterval(t); };
  }, [ehAdmin]);

  // Lembretes de contas (aluguel/luz) — recarrega ao trocar de tela e a cada 30 min
  function carregarAlertasContas() {
    if (!verContas) return;
    api.get('/lembretes-contas').then(r => setAlertasContas(r.data.alertas || [])).catch(() => {});
  }
  useEffect(() => { carregarAlertasContas(); }, [verContas, location.pathname]);
  useEffect(() => {
    if (!verContas) return;
    const t = setInterval(carregarAlertasContas, 30 * 60 * 1000);
    return () => clearInterval(t);
  }, [verContas]);

  // Assistente de voz: "abrir contas". Só atende quem tem o botão no menu
  useEffect(() => {
    if (!verContas) return undefined;
    const abrir = e => { e.preventDefault(); setPainelContas(true); };
    window.addEventListener('abrir-contas', abrir);
    return () => window.removeEventListener('abrir-contas', abrir);
  }, [verContas]);

  // Fix iPad/touch: impede que swipe acidental no sidebar capture o gesto e trave a tela.
  // Permite scroll interno se algum filho (ex: <nav>) tiver overflow real.
  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const onTouchMove = (e) => {
      let el = e.target;
      while (el && el !== aside) {
        const cs = window.getComputedStyle(el);
        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
          return; // deixa o navegador scrollar esse filho normalmente
        }
        el = el.parentElement;
      }
      e.preventDefault(); // mata o gesto parasita que travava o iPad
    };
    aside.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => aside.removeEventListener('touchmove', onTouchMove);
  }, []);

  const nomeExibicao = empresa?.nome_sistema || empresa?.nome_fantasia || 'DELTATECHPHB';
  const segmento     = empresa?.segmento     || 'Assistência Técnica';

  // Versão GitHub: sem tela de Backup (o histórico do GitHub é o backup).

  function handleLogout() {
    logout();
    navigate('/login');
  }

  /* ─── Item de navegação ──────────────────────────────── */
  const NavItem = ({ to, label, icon: Icon, exact }) => (
    <NavLink to={to} end={exact} onClick={() => setAberto(false)}>
      {({ isActive }) => (
        <div
          className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${
            isActive
              ? 'text-white shadow-sm'
              : 'text-white/65 hover:bg-white/10 hover:text-white'
          }`}
          style={isActive ? { backgroundColor: 'var(--accent)' } : undefined}
        >
          <Icon size={18} />
          <span>{label}</span>
        </div>
      )}
    </NavLink>
  );

  /* ─── Conteúdo da sidebar ──────────────────────────────
     Chamado como função, e não como <Componente/>: criado aqui dentro, o React refazia o menu
     inteiro a cada troca de tela (o selo da versão piscava e a rolagem voltava ao topo). */
  const menuLateral = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-6" style={{ borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <div className="flex items-center gap-3">
          <EmpresaLogo size={52} logoBase64={empresa?.logo} />
          <div className="flex flex-col items-center text-center">
            <p className="text-white font-bold text-base leading-tight tracking-wide">{nomeExibicao}</p>
            <p className="text-white/50 text-xs mt-0.5">{segmento}</p>
            <div style={{ marginTop: '5px' }}><SeloVersao /></div>
          </div>
        </div>
      </div>

      {/* Navegação */}
      <nav className="flex-1 menu-rolagem px-3 py-4 space-y-1 overflow-y-auto overscroll-contain">
        {/* No celular o topo não tem espaço: a previsão do tempo fica no menu */}
        <div className="sm:hidden"><PrevisaoTempo noMenu /></div>
        {navItems.map(item => <NavItem key={item.to} {...item} />)}
        {pode('cupons', 'visualizar') && <NavItem to="/cupons" label="Cupons" icon={TicketPercent} />}

        {/* Itens admin */}
        {usuario?.perfil === 'admin' && (
          <>
            <button
              type="button"
              onClick={alternarAdmin}
              title={adminAberto ? 'Minimizar' : 'Mostrar'}
              className="w-full pt-2 pb-1 px-1 flex items-center justify-between text-white/35 hover:text-white/70 transition-colors"
            >
              <span className="text-xs font-semibold uppercase tracking-widest flex items-center gap-2">
                Administração
                {!adminAberto && (alertaGithub || alertasContas.length > 0) && (
                  <span className="w-2 h-2 rounded-full bg-red-500" title="Tem aviso aqui dentro" />
                )}
              </span>
              <ChevronDown size={16} className={`transition-transform duration-200 ${adminAberto ? '' : '-rotate-90'}`} />
            </button>
            {adminAberto && (<>
            {navItemsAdmin.map(item => (
              <div key={item.to} className="relative">
                <NavItem {...item} />
                {item.to === '/backup' && alertaBackup && (
                  <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-red-500 ring-2 ring-slate-900" />
                )}
              </div>
            ))}
            <NavItem to="/usuarios"          label="Usuários"            icon={UserCog}        />
            <NavItem to="/permissoes"        label="Permissões"          icon={ShieldCheck}    />
            <NavItem to="/mensagens-whatsapp" label="WhatsApp"           icon={MessageSquare}  />
            <NavItem to="/dados-empresa"     label="Dados da Empresa"    icon={Building2}      />
            <NavItem to="/sincronizacao"     label="Sincronização"       icon={Cloud}          />
            </>)}
          </>
        )}

        {/* Personalização de tema — disponível para todos os usuários */}
        {mostrarAbaixo && <button
          onClick={() => setPainelAberto(true)}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-left text-sm font-medium transition-all duration-150 text-white/65 hover:bg-white/10 hover:text-white"
        >
          <Palette size={18} />
          <span>Personalizar Tema</span>
        </button>}

        {/* Lembretes de contas — só admin e Eduardo Rodrigues */}
        {verContas && mostrarAbaixo && (
          <button
            onClick={() => { setPainelContas(true); setAberto(false); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-left text-sm font-medium transition-all duration-150 text-white/65 hover:bg-white/10 hover:text-white relative"
          >
            <CalendarClock size={18} />
            <span>Contas</span>
            {alertasContas.length > 0 && (
              <span className="absolute top-2 right-3 w-2 h-2 rounded-full bg-red-500 ring-2 ring-slate-900" />
            )}
          </button>
        )}

        {/* Uso do GitHub — só admin; bolinha vermelha se algum limite passar de 80% */}
        {ehAdmin && adminAberto && (
          <NavLink to="/uso-github" onClick={() => setAberto(false)}>
            {({ isActive }) => (
              <div
                className={`relative flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 ${isActive ? 'text-white shadow-sm' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}
                style={isActive ? { backgroundColor: 'var(--accent)' } : undefined}
              >
                <Gauge size={18} />
                <span>Uso do GitHub</span>
                {alertaGithub && (
                  <span className="ml-auto bg-red-600 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 animate-pulse" title="Algum limite passou de 80%">!</span>
                )}
              </div>
            )}
          </NavLink>
        )}
      </nav>

      {/* Rodapé: usuário + botão personalização */}
      <div className="px-4 py-4" style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }}>
        {/* Info do usuário */}
        <div className="flex items-center gap-3 mb-3">
          {usuario?.foto
            ? <img
                src={urlUpload('avatares', usuario.foto)}
                alt={usuario.nome}
                className="w-8 h-8 rounded-full object-cover flex-shrink-0 ring-2"
                style={{ ringColor: 'var(--accent)' }}
              />
            : <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs flex-shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {usuario?.nome?.[0]?.toUpperCase()}
              </div>
          }
          <div className="flex-1 min-w-0">
            <p className="text-white text-sm font-medium truncate">{usuario?.nome}</p>
            <p className="text-white/50 text-xs capitalize">{usuario?.perfil}</p>
          </div>
        </div>

        {/* Sair */}
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-white/50 hover:text-red-400 text-xs transition-colors px-1"
        >
          <LogOut size={14} /> Sair
        </button>
      </div>
    </div>
  );

  /* ─── Render ─────────────────────────────────────────── */
  return (
    <div
      className="fixed inset-0 flex overflow-hidden overscroll-none"
      style={{ backgroundColor: 'var(--content-bg)', touchAction: 'pan-y', height: '100dvh' }}
    >
      {/* Sidebar Desktop */}
      <aside
        ref={asideRef}
        className="hidden lg:flex lg:w-60 flex-col flex-shrink-0 overflow-hidden overscroll-contain"
        style={{ backgroundColor: 'var(--sidebar-bg)', touchAction: 'pan-y' }}
      >
        {menuLateral()}
      </aside>

      {/* Sidebar Mobile Overlay */}
      {aberto && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setAberto(false)} />
          <aside
            className="relative w-64 flex flex-col z-10"
            style={{ backgroundColor: 'var(--sidebar-bg)' }}
          >
            <button
              onClick={() => setAberto(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white"
            >
              <X size={20} />
            </button>
            {menuLateral()}
          </aside>
        </div>
      )}

      {/* Conteúdo principal */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header Mobile */}
        <header
          className="lg:hidden border-b px-4 py-3 flex items-center gap-3 flex-shrink-0"
          style={{ backgroundColor: 'var(--card-bg)', borderColor: 'rgba(0,0,0,0.08)' }}
        >
          <button
            onClick={() => setAberto(true)}
            className="text-slate-600 hover:text-slate-900"
          >
            <Menu size={22} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <EmpresaLogo size={24} logoBase64={empresa?.logo} />
            <span className="font-bold text-slate-800 text-sm truncate">{nomeExibicao}</span>
          </div>
          {/* Hora, Nova OS, sino e tema no mobile header */}
          <div className="ml-auto flex items-center gap-1">
            <span className="mr-1 flex items-center gap-1"><RelogioTopo compacto /><span className="hidden sm:block"><PrevisaoTempo compacto /></span></span>
            <BotaoAssistente compacto />
            <IndicadorSync compacto />
            {pode('ordens', 'criar') && (
              <Link to="/ordens/nova" title="Nova OS" className="p-1.5 rounded-lg bg-blue-700 text-white hover:bg-blue-800"><Plus size={18} /></Link>
            )}
            <SinoCobrancas empresa={empresa} />
            <button
              onClick={() => setPainelAberto(true)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Personalizar aparência"
            >
              <Palette size={18} />
            </button>
          </div>
        </header>

        {/* Header Desktop — data/hora à esquerda; Nova OS e sino à direita */}
        <header
          className="hidden lg:flex border-b px-6 py-2 items-center justify-between gap-4 flex-shrink-0"
          style={{ backgroundColor: 'var(--card-bg)', borderColor: 'rgba(0,0,0,0.08)' }}
        >
          <div className="flex items-center gap-2.5"><RelogioTopo /><PrevisaoTempo /></div>
          <div className="flex items-center gap-2">
            <BotaoAssistente />
            <IndicadorSync />
            {pode('ordens', 'criar') && (
              <Link to="/ordens/nova" className="btn-primary py-1.5"><Plus size={16} /> Nova OS</Link>
            )}
            <SinoCobrancas empresa={empresa} />
          </div>
        </header>

        {/* Conteúdo das páginas */}
        <main ref={mainRef} className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 lg:p-6">
          {verContas && (
            <AlertasContas alertas={alertasContas} onAtualizado={d => setAlertasContas(d.alertas || [])} />
          )}
          {/* key muda quando chegam dados de outro aparelho: a página relê os dados sem recarregar tudo */}
          <Outlet key={versaoDados} />
          <AtualizarSozinho onAtualizar={atualizarConteudo} />
        </main>
      </div>

      <AssistenteVoz />

      {/* Painel de Personalização */}
      <PainelPersonalizacao
        aberto={painelAberto}
        onFechar={() => setPainelAberto(false)}
      />

      {verContas && (
        <PainelLembretesContas
          aberto={painelContas}
          onFechar={() => setPainelContas(false)}
          onAtualizado={d => setAlertasContas(d.alertas || [])}
        />
      )}
    </div>
  );
}
