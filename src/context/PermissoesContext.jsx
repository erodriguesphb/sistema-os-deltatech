import { createContext, useContext, useEffect, useState } from 'react';
import api from '../utils/api';
import { useAuth } from './AuthContext';

const PermissoesContext = createContext(null);

// Permissões padrão (admin sempre tem tudo, técnico segue as configuradas)
const ADMIN_PERMS = {
  clientes:   { visualizar: true, criar: true, editar: true, excluir: true },
  ordens:     { visualizar: true, criar: true, editar: true, excluir: true },
  servicos:   { visualizar: true, criar: true, editar: true, excluir: true },
  produtos:   { visualizar: true, criar: true, editar: true, excluir: true },
  vendas_loja: { criar: true },
  relatorios: { visualizar: true },
  valores_os: { editar: true },
  cupons:     { visualizar: true, criar: true, editar: true, excluir: true },
  cupons_os:  { editar: true },
};

export function PermissoesProvider({ children }) {
  const { usuario } = useAuth();
  const [perms, setPerms] = useState(null);

  useEffect(() => {
    if (!usuario) { setPerms(null); return; }
    if (usuario.perfil === 'admin') { setPerms(ADMIN_PERMS); return; }
    // Técnico: busca permissões configuradas
    api.get('/configuracoes/permissoes')
      .then(r => setPerms(r.data))
      .catch(() => setPerms(ADMIN_PERMS)); // fallback permissivo
  }, [usuario]);

  // pode('clientes', 'editar') → true/false
  function pode(modulo, acao) {
    if (!perms) return false;
    if (usuario?.perfil === 'admin') return true;
    return perms?.[modulo]?.[acao] === true;
  }

  return (
    <PermissoesContext.Provider value={{ perms, pode, setPerms }}>
      {children}
    </PermissoesContext.Provider>
  );
}

export function usePermissoes() {
  const ctx = useContext(PermissoesContext);
  if (!ctx) throw new Error('usePermissoes deve ser usado dentro de PermissoesProvider');
  return ctx;
}
