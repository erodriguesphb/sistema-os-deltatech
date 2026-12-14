import { useTheme } from '../context/ThemeContext';
import { X, RotateCcw, Moon, Sun, Check, Palette } from 'lucide-react';

/* ─── Paletas ────────────────────────────────────────────── */
const SIDEBAR_PALETA = [
  { label: 'Midnight',  cor: '#0f172a' },
  { label: 'Navy',      cor: '#1e3a5f' },
  { label: 'Floresta',  cor: '#14532d' },
  { label: 'Vinho',     cor: '#4a0f23' },
  { label: 'Roxo',      cor: '#2e1065' },
  { label: 'Carvão',    cor: '#1c1c1e' },
  { label: 'Teal',      cor: '#134e4a' },
  { label: 'Índigo',    cor: '#1e1b4b' },
];

const ACCENT_PALETA = [
  { label: 'Azul',      cor: '#1d4ed8' },
  { label: 'Índigo',    cor: '#4338ca' },
  { label: 'Roxo',      cor: '#7c3aed' },
  { label: 'Teal',      cor: '#0d9488' },
  { label: 'Verde',     cor: '#16a34a' },
  { label: 'Laranja',   cor: '#ea580c' },
  { label: 'Rosa',      cor: '#db2777' },
  { label: 'Vermelho',  cor: '#dc2626' },
];

const CONTENT_PALETA = [
  { label: 'Cinza claro', cor: '#f1f5f9' },
  { label: 'Branco',      cor: '#ffffff' },
  { label: 'Creme',       cor: '#faf7f2' },
  { label: 'Azul gelo',   cor: '#eff6ff' },
  { label: 'Verde menta', cor: '#f0fdf4' },
];

const FONTES = ['Inter', 'Roboto', 'Poppins', 'Open Sans'];

const TAMANHOS = [
  { label: 'Compacto',    val: '13' },
  { label: 'Normal',      val: '14' },
  { label: 'Confortável', val: '15' },
  { label: 'Grande',      val: '16' },
];

/* ─── Swatch de cor ──────────────────────────────────────── */
function SwatchRow({ titulo, paleta, valorAtual, onChange }) {
  return (
    <div>
      <p
        className="text-xs font-semibold uppercase tracking-wider mb-2"
        style={{ color: 'var(--painel-text-muted)' }}
      >
        {titulo}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {paleta.map(({ label, cor }) => {
          const ativo = valorAtual === cor;
          return (
            <button
              key={cor}
              title={label}
              onClick={() => onChange(cor)}
              className="relative w-8 h-8 rounded-full focus:outline-none transition-transform duration-150 hover:scale-110 active:scale-95"
              style={{
                backgroundColor: cor,
                boxShadow: ativo
                  ? `0 0 0 2px var(--card-bg, #fff), 0 0 0 4px ${cor}, 0 2px 8px rgba(0,0,0,0.25)`
                  : '0 1px 3px rgba(0,0,0,0.3)',
              }}
              aria-pressed={ativo}
            >
              {ativo && (
                <Check
                  size={13}
                  className="absolute inset-0 m-auto text-white drop-shadow"
                  strokeWidth={3}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Divisor ────────────────────────────────────────────── */
function Divisor() {
  return (
    <div
      className="h-px"
      style={{ backgroundColor: 'var(--painel-border)' }}
    />
  );
}

/* ─── Componente principal ───────────────────────────────── */
export default function PainelPersonalizacao({ aberto, onFechar }) {
  const { tema, setTema, resetTema } = useTheme();

  if (!aberto) return null;

  return (
    <>
      {/* Overlay com backdrop blur */}
      <div
        className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]"
        onClick={onFechar}
      />

      {/* Drawer deslizante da direita */}
      <div
        className="fixed top-0 right-0 h-full w-80 z-50 flex flex-col shadow-2xl overflow-y-auto"
        style={{
          backgroundColor: 'var(--card-bg, #ffffff)',
          borderLeft: '1px solid var(--painel-border)',
          // Garante variáveis dentro do painel mesmo antes do CSS global
          '--painel-text':       tema.darkMode ? '#e2e8f0' : '#1e293b',
          '--painel-text-muted': tema.darkMode ? '#94a3b8' : '#64748b',
          '--painel-border':     tema.darkMode ? '#374151' : '#e2e8f0',
          '--painel-hover':      tema.darkMode ? '#374151' : '#f1f5f9',
          '--painel-active-bg':  tema.darkMode ? '#1e3a5f22' : '#eff6ff',
          '--painel-active-border': tema.accentColor,
          '--painel-active-text':   tema.accentColor,
        }}
      >
        {/* ── Cabeçalho ── */}
        <div
          className="flex items-center justify-between px-5 py-4 flex-shrink-0"
          style={{ borderBottom: '1px solid var(--painel-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ backgroundColor: tema.accentColor + '18', color: tema.accentColor }}
            >
              <Palette size={16} />
            </div>
            <div>
              <h2
                className="font-bold text-base leading-tight"
                style={{ color: 'var(--painel-text)' }}
              >
                Aparência
              </h2>
              <p
                className="text-xs mt-0.5"
                style={{ color: 'var(--painel-text-muted)' }}
              >
                Mudanças em tempo real
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={resetTema}
              title="Restaurar padrões"
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: 'var(--painel-text-muted)' }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--painel-hover)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <RotateCcw size={15} />
            </button>
            <button
              onClick={onFechar}
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: 'var(--painel-text-muted)' }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--painel-hover)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* ── Conteúdo ── */}
        <div className="flex-1 px-5 py-5 space-y-5">

          {/* Modo Claro / Escuro */}
          <div>
            <p
              className="text-xs font-semibold uppercase tracking-wider mb-2"
              style={{ color: 'var(--painel-text-muted)' }}
            >
              Modo
            </p>
            <div className="flex gap-2">
              {[
                { val: false, Icon: Sun,  label: 'Claro'  },
                { val: true,  Icon: Moon, label: 'Escuro' },
              ].map(({ val, Icon, label }) => {
                const ativo = tema.darkMode === val;
                return (
                  <button
                    key={label}
                    onClick={() => setTema({ darkMode: val })}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium border transition-all duration-150"
                    style={{
                      borderColor:     ativo ? tema.accentColor : 'var(--painel-border)',
                      backgroundColor: ativo ? tema.accentColor + '12' : 'transparent',
                      color:           ativo ? tema.accentColor : 'var(--painel-text-muted)',
                    }}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <Divisor />

          {/* Cor da Sidebar */}
          <SwatchRow
            titulo="Cor da Sidebar"
            paleta={SIDEBAR_PALETA}
            valorAtual={tema.sidebarColor}
            onChange={cor => setTema({ sidebarColor: cor })}
          />

          <Divisor />

          {/* Cor de Destaque */}
          <SwatchRow
            titulo="Cor de Destaque"
            paleta={ACCENT_PALETA}
            valorAtual={tema.accentColor}
            onChange={cor => setTema({ accentColor: cor })}
          />

          {/* Fundo do conteúdo — só no modo claro */}
          {!tema.darkMode && (
            <>
              <Divisor />
              <SwatchRow
                titulo="Fundo do Conteúdo"
                paleta={CONTENT_PALETA}
                valorAtual={tema.contentBg}
                onChange={cor => setTema({ contentBg: cor })}
              />
            </>
          )}

          <Divisor />

          {/* Fonte */}
          <div>
            <p
              className="text-xs font-semibold uppercase tracking-wider mb-2"
              style={{ color: 'var(--painel-text-muted)' }}
            >
              Fonte
            </p>
            <div className="grid grid-cols-2 gap-2">
              {FONTES.map(f => {
                const ativo = tema.fontFamily === f;
                return (
                  <button
                    key={f}
                    onClick={() => setTema({ fontFamily: f })}
                    className="py-2 px-3 rounded-lg text-sm border transition-all duration-150"
                    style={{
                      fontFamily:      f + ', system-ui, sans-serif',
                      borderColor:     ativo ? tema.accentColor : 'var(--painel-border)',
                      backgroundColor: ativo ? tema.accentColor + '12' : 'transparent',
                      color:           ativo ? tema.accentColor : 'var(--painel-text)',
                      fontWeight:      ativo ? 600 : 400,
                    }}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </div>

          <Divisor />

          {/* Tamanho do texto */}
          <div>
            <p
              className="text-xs font-semibold uppercase tracking-wider mb-2"
              style={{ color: 'var(--painel-text-muted)' }}
            >
              Tamanho do Texto
            </p>
            <div className="grid grid-cols-2 gap-2">
              {TAMANHOS.map(({ label, val }) => {
                const ativo = tema.fontSize === val;
                return (
                  <button
                    key={val}
                    onClick={() => setTema({ fontSize: val })}
                    className="py-2 px-3 rounded-lg text-sm border transition-all duration-150"
                    style={{
                      borderColor:     ativo ? tema.accentColor : 'var(--painel-border)',
                      backgroundColor: ativo ? tema.accentColor + '12' : 'transparent',
                      color:           ativo ? tema.accentColor : 'var(--painel-text)',
                      fontWeight:      ativo ? 600 : 400,
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

        </div>

        {/* ── Rodapé ── */}
        <div
          className="px-5 py-3 flex-shrink-0 text-center"
          style={{ borderTop: '1px solid var(--painel-border)' }}
        >
          <p
            className="text-xs"
            style={{ color: 'var(--painel-text-muted)' }}
          >
            ✓ Preferências salvas automaticamente
          </p>
        </div>
      </div>
    </>
  );
}
