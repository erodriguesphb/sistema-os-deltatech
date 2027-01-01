import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PermissoesProvider } from './context/PermissoesContext';
import { EmpresaProvider, useEmpresa } from './context/EmpresaContext';
import { ThemeProvider } from './context/ThemeContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Clientes from './pages/Clientes';
import ClienteDetalhe from './pages/ClienteDetalhe';
import OrdensServico from './pages/OrdensServico';
import OSDetalhe from './pages/OSDetalhe';
import AbrirEtiqueta from './pages/AbrirEtiqueta';
import NovaOS from './pages/NovaOS';
import Servicos from './pages/Servicos';
import Produtos from './pages/Produtos';
import Relatorios from './pages/Relatorios';
import Usuarios from './pages/Usuarios';
import Permissoes from './pages/Permissoes';
import DadosEmpresa from './pages/DadosEmpresa';
import MensagensWhatsApp from './pages/MensagensWhatsApp';
import Cupons from './pages/Cupons';
import Sincronizacao from './pages/Sincronizacao';
import UsoGithub from './pages/UsoGithub';
import { conectado } from './servidor/sincronizar';
import AvisoGravacao from './components/AvisoGravacao';
import AvisoVersaoNova from './components/AvisoVersaoNova';

function RotaProtegida({ children }) {
  const { usuario, carregando: authCarregando } = useAuth();
  const { empresa, carregando: empresaCarregando } = useEmpresa();
  const { pathname } = useLocation();

  const nomeExibicao = empresa?.nome_sistema || empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  const segmento     = empresa?.segmento     || 'Assistência Técnica';

  // Mantém loading enquanto auth OU empresa ainda estiverem carregando
  if (authCarregando || empresaCarregando) return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex flex-col items-center justify-center gap-5">
      {/* Usa /logo.png — sempre atualizado pelo backend ao salvar em Dados da Empresa */}
      <img
        src={`logo.png?v=${Date.now()}`}
        alt={nomeExibicao}
        width="90" height="90"
        style={{ objectFit: 'contain', borderRadius: '50%' }}
        onError={e => { e.currentTarget.outerHTML = `<svg width="90" height="90" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="32" fill="#0f172a"/><polygon points="32,10 52,48 12,48" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linejoin="round"/><polygon points="32,18 46,44 18,44" fill="#1d4ed8" opacity="0.5"/><circle cx="22" cy="28" r="2" fill="#60a5fa"/><circle cx="26" cy="22" r="1.5" fill="#93c5fd"/><circle cx="32" cy="10" r="2.5" fill="#bfdbfe"/></svg>`; }}
      />
      <div className="text-center">
        <h1 className="text-3xl font-bold text-white tracking-tight">{nomeExibicao}</h1>
        <p className="text-blue-300 text-sm mt-1 font-medium">{segmento}</p>
      </div>
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-400 mt-2"/>
    </div>
  );
  // Veio do QR Code da etiqueta: depois do login, abre a OS em vez do Painel
  const depois = pathname.startsWith('/etiqueta/') ? pathname : undefined;
  return usuario ? children : <Navigate to="/login" replace state={{ depois }} />;
}

function RotaAdmin({ children }) {
  const { usuario } = useAuth();
  return usuario?.perfil === 'admin' ? children : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
    <AuthProvider>
      <EmpresaProvider>
        <PermissoesProvider>
          <HashRouter>
            <AvisoVersaoNova />
            <AvisoGravacao />
            <Routes>
              <Route path="/login" element={<Login />} />
              {/* Aparelho novo (sem dados ainda): conecta ao GitHub antes do login */}
              <Route path="/conectar" element={conectado() ? <Navigate to="/login" replace /> : (
                <div className="min-h-screen bg-slate-50 p-4 sm:p-8"><div className="max-w-2xl mx-auto space-y-4">
                  <a href="#/login" className="text-sm text-blue-700 underline">← Voltar para o login</a>
                  <Sincronizacao />
                </div></div>)} />
              <Route path="/" element={<RotaProtegida><Layout /></RotaProtegida>}>
                <Route index element={<Dashboard />} />
                <Route path="clientes" element={<Clientes />} />
                <Route path="clientes/:id" element={<ClienteDetalhe />} />
                <Route path="ordens" element={<OrdensServico />} />
                <Route path="ordens/nova" element={<NovaOS />} />
                <Route path="ordens/:id" element={<OSDetalhe />} />
                <Route path="etiqueta/:numero" element={<AbrirEtiqueta />} />
                <Route path="servicos" element={<Servicos />} />
                <Route path="produtos" element={<Produtos key="pecas" />} />
                <Route path="loja" element={<Produtos key="loja" loja />} />
                <Route path="relatorios" element={<Relatorios />} />
                <Route path="cupons" element={<Cupons />} />
                <Route path="usuarios"       element={<RotaAdmin><Usuarios /></RotaAdmin>} />
                <Route path="permissoes"     element={<RotaAdmin><Permissoes /></RotaAdmin>} />
                <Route path="sincronizacao" element={<RotaAdmin><Sincronizacao /></RotaAdmin>} />
                <Route path="uso-github"    element={<RotaAdmin><UsoGithub /></RotaAdmin>} />
                <Route path="dados-empresa"  element={<RotaAdmin><DadosEmpresa /></RotaAdmin>} />
                <Route path="mensagens-whatsapp" element={<RotaAdmin><MensagensWhatsApp /></RotaAdmin>} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
        </PermissoesProvider>
      </EmpresaProvider>
    </AuthProvider>
    </ThemeProvider>
  );
}
