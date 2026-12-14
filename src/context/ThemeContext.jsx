import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'deltatechphb_tema';

export const DEFAULTS = {
  sidebarColor: '#0f172a',
  accentColor:  '#1d4ed8',
  contentBg:    '#f1f5f9',
  fontFamily:   'Inter',
  fontSize:     '14',
  darkMode:     false,
};

// Fontes do Google a carregar dinamicamente
const GOOGLE_FONTS = {
  Roboto:      'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;600;700&display=swap',
  Poppins:     'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap',
  'Open Sans': 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&display=swap',
};
const fontesCarregadas = new Set();

function carregarFonte(fontFamily) {
  if (fontFamily === 'Inter' || fontesCarregadas.has(fontFamily)) return;
  const url = GOOGLE_FONTS[fontFamily];
  if (!url) return;
  fontesCarregadas.add(fontFamily);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);
}

const FONT_STACK = {
  Inter:       "'Inter', system-ui, -apple-system, sans-serif",
  Roboto:      "'Roboto', system-ui, sans-serif",
  Poppins:     "'Poppins', system-ui, sans-serif",
  'Open Sans': "'Open Sans', system-ui, sans-serif",
};

function aplicarTema(tema) {
  const r = document.documentElement;

  // Cores
  r.style.setProperty('--sidebar-bg',  tema.sidebarColor);
  r.style.setProperty('--accent',      tema.accentColor);
  r.style.setProperty('--content-bg',  tema.darkMode ? '#111827' : tema.contentBg);
  r.style.setProperty('--card-bg',     tema.darkMode ? '#1f2937' : '#ffffff');

  // Fonte
  carregarFonte(tema.fontFamily);
  r.style.setProperty('--font-family', FONT_STACK[tema.fontFamily] || FONT_STACK.Inter);

  // Tamanho da fonte no elemento raiz (rem-based scaling)
  r.style.fontSize = tema.fontSize + 'px';

  // Modo escuro via classe Tailwind
  if (tema.darkMode) {
    r.classList.add('dark');
  } else {
    r.classList.remove('dark');
  }
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [tema, setTemaState] = useState(() => {
    try {
      const salvo = localStorage.getItem(STORAGE_KEY);
      return salvo ? { ...DEFAULTS, ...JSON.parse(salvo) } : { ...DEFAULTS };
    } catch {
      return { ...DEFAULTS };
    }
  });

  // Aplica tema toda vez que muda (inclusive no mount inicial)
  useEffect(() => {
    aplicarTema(tema);
  }, [tema]);

  const setTema = useCallback((updates) => {
    setTemaState(prev => {
      const novoTema = { ...prev, ...updates };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(novoTema)); } catch {}
      return novoTema;
    });
  }, []);

  const resetTema = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    setTemaState({ ...DEFAULTS });
  }, []);

  return (
    <ThemeContext.Provider value={{ tema, setTema, resetTema }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme deve ser usado dentro de ThemeProvider');
  return ctx;
}
