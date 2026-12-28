import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { conectado } from '../servidor/sincronizar';
import { useAuth } from '../context/AuthContext';
import { useEmpresa } from '../context/EmpresaContext';
import { Eye, EyeOff, LogIn, Cloud } from 'lucide-react';

function LogoEmpresa({ src, size = 110 }) {
  if (src) {
    return (
      <img
        src={src}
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
        e.currentTarget.outerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="32" fill="#0f172a"/><polygon points="32,10 52,48 12,48" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linejoin="round"/><polygon points="32,18 46,44 18,44" fill="#1d4ed8" opacity="0.5"/><circle cx="22" cy="28" r="2" fill="#60a5fa"/><circle cx="26" cy="22" r="1.5" fill="#93c5fd"/><circle cx="32" cy="10" r="2.5" fill="#bfdbfe"/></svg>`;
      }}
    />
  );
}

export default function Login() {
  const { login } = useAuth();
  const { empresa } = useEmpresa();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({ email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const nomeExibicao = empresa?.nome_sistema || empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  const segmento     = empresa?.segmento     || 'Assistência Técnica';

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      await login(form.email, form.senha);
      navigate(state?.depois || '/', { replace: true });
    } catch (err) {
      if (!err.response) {
        setErro('Não foi possível conectar ao servidor. Verifique se o sistema está rodando.');
      } else {
        setErro(err.response?.data?.erro || 'Credenciais inválidas. Verifique e-mail e senha.');
      }
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center p-6">
      <div className="w-full max-w-md">

        {/* Logo */}
        <div className="text-center mb-10">
          <div className="mb-6 shadow-2xl shadow-blue-900/60 rounded-full inline-block ring-4 ring-blue-500/20">
            <LogoEmpresa src={empresa?.logo} size={110} />
          </div>
          <h1 className="text-4xl font-bold text-white tracking-tight">{nomeExibicao}</h1>
          <p className="text-blue-300 text-base mt-2 font-medium">{segmento}</p>
        </div>

        {/* Card */}
        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-10 border border-white/10 shadow-2xl">
          <h2 className="text-xl font-semibold text-white mb-7 text-center">Entrar no sistema</h2>

          {erro && (
            <div className="bg-red-500/20 border border-red-500/30 text-red-200 rounded-xl px-4 py-3 text-sm mb-6 leading-relaxed">
              {erro}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-blue-200 text-xs font-semibold uppercase tracking-widest mb-2">E-mail</label>
              <input
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="seu@email.com"
                required
                className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-5 py-4 text-base focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent transition-all"
              />
            </div>

            <div>
              <label className="block text-blue-200 text-xs font-semibold uppercase tracking-widest mb-2">Senha</label>
              <div className="relative">
                <input
                  type={mostrarSenha ? 'text' : 'password'}
                  value={form.senha}
                  onChange={e => setForm(f => ({ ...f, senha: e.target.value }))}
                  placeholder="••••••••"
                  required
                  className="w-full bg-white/10 border border-white/20 text-white placeholder-white/30 rounded-xl px-5 py-4 text-base focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent transition-all pr-14"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha(v => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/80 transition-colors"
                >
                  {mostrarSenha ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold py-4 rounded-xl transition-all duration-150 text-base mt-2 flex items-center justify-center gap-2 shadow-lg shadow-blue-900/40"
            >
              {carregando
                ? <><span className="animate-spin inline-block w-5 h-5 border-2 border-white/30 border-t-white rounded-full"/> Entrando...</>
                : <><LogIn size={18}/> Entrar</>
              }
            </button>
          </form>
          {!conectado() && (
            <Link to="/conectar" className="mt-6 flex items-center justify-center gap-2 text-sm text-blue-200 hover:text-white underline underline-offset-4">
              <Cloud size={16}/> Aparelho novo? Conectar ao GitHub para receber os dados
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
