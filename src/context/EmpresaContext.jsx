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
      setEmpresa(dados);
      // Salva no cache para a próxima abertura já ter o logo correto
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(dados)); } catch (_) {}
    } catch (_) {
      // Mantém o cache em caso de falha de rede
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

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
  }, [empresa, carregando]);

  return (
    <EmpresaContext.Provider value={{ empresa, carregando, recarregar }}>
      {children}
    </EmpresaContext.Provider>
  );
}
