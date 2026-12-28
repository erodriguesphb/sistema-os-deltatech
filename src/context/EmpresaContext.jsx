import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../utils/api';

const CACHE_KEY = 'deltatech_empresa';

// Lê metadados gravados pelo backend no arquivo empresa-meta.js (sem logo)
function lerMeta() {
  try { return (window.__EMPRESA_META__ && Object.keys(window.__EMPRESA_META__).length)
    ? window.__EMPRESA_META__ : null;
  } catch { return null; }
}

function lerCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
}

const EmpresaContext = createContext({
  empresa: {},
  carregando: true,
  recarregar: () => {},
});

export const useEmpresa = () => useContext(EmpresaContext);

export function EmpresaProvider({ children }) {
  const meta   = lerMeta();    // do arquivo estático (sempre atualizado pelo backend)
  const cached = lerCache();   // do localStorage (tem logo + todos os campos)

  // Prioridade: localStorage (tem logo) > meta estático > vazio
  const inicial = cached || meta || {};
  const [empresa, setEmpresa]       = useState(inicial);
  const [carregando, setCarregando] = useState(!meta && !cached);

  const recarregar = useCallback(async () => {
    try {
      const r = await api.get('/configuracoes/empresa');
      const dados = r.data || {};
      setEmpresa(e => (JSON.stringify(e) === JSON.stringify(dados) ? e : dados));
      // Salva no cache para a próxima abertura já ter o logo correto
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(dados)); } catch (_) {}
    } catch (_) {
      // Mantém o cache em caso de falha de rede
    } finally {
      setCarregando(false);
    }
  }, []);

  // Outro aparelho mudou os dados da empresa: atualiza aqui também (antes mostrava e imprimia o antigo)
  useEffect(() => {
    recarregar();
    window.addEventListener('dados-sincronizados', recarregar);
    return () => window.removeEventListener('dados-sincronizados', recarregar);
  }, [recarregar]);

  // Atualiza favicon e título da aba quando os dados da empresa mudam
  useEffect(() => {
    if (carregando) return;

    const titulo   = empresa?.nome_sistema || empresa?.nome_fantasia || empresa?.razao_social;
    const subtitulo = empresa?.segmento || 'Assistência Técnica';
    if (titulo) document.title = `${titulo} — ${subtitulo}`;

    const logoSrc = empresa?.logo;
    if (!logoSrc) return;
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = 'image/png';
    link.href = logoSrc;
    // Logo redonda com fundo preto nos cantos (como a da loja): recorta em círculo para não sobrar "pontas pretas"
    let cancelado = false;
    const img = new Image();
    img.onload = () => {
      if (cancelado) return;
      try {
        const T = 64, cv = document.createElement('canvas');
        cv.width = cv.height = T;
        const cx = cv.getContext('2d');
        cx.drawImage(img, 0, 0, T, T);
        const canto = [[0, 0], [T - 1, 0], [0, T - 1], [T - 1, T - 1]].map(([x, y]) => cx.getImageData(x, y, 1, 1).data);
        const cantosEscuros = canto.every(d => d[3] > 200 && d[0] + d[1] + d[2] < 90);
        if (!cantosEscuros) return;   // logo quadrada/clara: deixa como está
        cx.clearRect(0, 0, T, T);
        cx.save(); cx.beginPath(); cx.arc(T / 2, T / 2, T / 2, 0, Math.PI * 2); cx.clip();
        cx.drawImage(img, 0, 0, T, T); cx.restore();
        link.href = cv.toDataURL('image/png');
      } catch { /* mantém a logo original */ }
    };
    img.src = logoSrc;
    return () => { cancelado = true; };
  }, [empresa, carregando]);

  return (
    <EmpresaContext.Provider value={{ empresa, carregando, recarregar }}>
      {children}
    </EmpresaContext.Provider>
  );
}
