import { createContext, useContext, useState, useEffect } from 'react';
import api from '../utils/api';

const AuthContext = createContext(null);

// Usa sessionStorage: a sessão dura enquanto o navegador/aba estiver aberto.
// Ao fechar e reabrir o programa, o usuário precisa fazer login novamente.
const storage = sessionStorage;
const TOKEN_KEY   = 'deltatech_token';
const USUARIO_KEY = 'deltatech_usuario';

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);

  // Restaura a sessão desta aba (sessionStorage). Fechou o sistema → tela de login.
  // Confere no banco se o usuário ainda existe e está ativo.
  useEffect(() => {
    localStorage.removeItem('deltatech_token');
    localStorage.removeItem('deltatech_usuario');
    const userData = storage.getItem(USUARIO_KEY);
    if (!userData) { setCarregando(false); return; }
    api.get('/auth/me')
      .then(({ data }) => { if (data?.id) setUsuario({ ...JSON.parse(userData), ...data }); else logout(); })
      .catch(() => logout())
      .finally(() => setCarregando(false));
  }, []);

  async function login(email, senha) {
    const { data } = await api.post('/auth/login', { email, senha });
    storage.setItem(TOKEN_KEY,   data.token);
    storage.setItem(USUARIO_KEY, JSON.stringify(data.usuario));
    api.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
    setUsuario(data.usuario);
    return data;
  }

  function logout() {
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(USUARIO_KEY);
    delete api.defaults.headers.common['Authorization'];
    setUsuario(null);
  }

  // Atualiza campos do usuário logado (ex: foto) em memória e no sessionStorage
  function atualizarUsuario(updates) {
    setUsuario(u => {
      const novo = { ...u, ...updates };
      storage.setItem(USUARIO_KEY, JSON.stringify(novo));
      return novo;
    });
  }

  return (
    <AuthContext.Provider value={{ usuario, login, logout, carregando, atualizarUsuario }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
