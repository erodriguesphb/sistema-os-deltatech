import { useState, useEffect, useRef } from 'react';
import { Building2, Save, Upload, X, CheckCircle2, AlertCircle, ImagePlus } from 'lucide-react';
import api from '../utils/api';
import { useEmpresa } from '../context/EmpresaContext';

const CAMPOS = [
  { key: 'razao_social',       label: 'Razão Social',         placeholder: 'Razão Social Ltda.',           tipo: 'text' },
  { key: 'nome_fantasia',      label: 'Nome Fantasia',        placeholder: 'Nome comercial da empresa',    tipo: 'text' },
  { key: 'nome_sistema',       label: 'Título do sistema',    placeholder: 'Nome exibido no Sidebar, Login e Loading (padrão: Nome Fantasia)', tipo: 'text' },
  { key: 'segmento',           label: 'Segmento / Subtítulo', placeholder: 'Ex: Assistência Técnica',      tipo: 'text' },
  { key: 'cnpj',               label: 'CNPJ',                 placeholder: '00.000.000/0000-00',           tipo: 'text' },
  { key: 'inscricao_estadual', label: 'Inscrição Estadual',   placeholder: 'Isento ou número',             tipo: 'text' },
  { key: 'telefone',           label: 'Telefone para Contato',placeholder: '(00) 00000-0000',              tipo: 'text' },
  { key: 'email',              label: 'E-mail',               placeholder: 'contato@empresa.com',          tipo: 'email' },
  { key: 'endereco',           label: 'Endereço Completo',    placeholder: 'Rua, Nº, Bairro, Cidade - UF', tipo: 'text', largo: true },
];

// Reduz a logo para no máx. 800px no maior lado e devolve PNG (mantém transparência).
// Assim qualquer arquivo é aceito, sem limite de tamanho, e o que é salvo fica leve.
const LOGO_MAX_PX = 800;
function reduzirLogo(arquivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || img.width || LOGO_MAX_PX;
        const h0 = img.naturalHeight || img.height || LOGO_MAX_PX;
        const escala = Math.min(1, LOGO_MAX_PX / Math.max(w0, h0));
        const canvas = document.createElement('canvas');
        canvas.width  = Math.max(1, Math.round(w0 * escala));
        canvas.height = Math.max(1, Math.round(h0 * escala));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) { reject(err); }
      finally { URL.revokeObjectURL(url); }
    };
    img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
    img.src = url;
  });
}

export default function DadosEmpresa() {
  const { empresa, recarregar } = useEmpresa();

  const [form, setForm]           = useState({
    razao_social: '', nome_fantasia: '', nome_sistema: '', cnpj: '', inscricao_estadual: '',
    endereco: '', telefone: '', email: '', segmento: '', logo: null,
  });
  const [logoPreview, setLogoPreview] = useState(null);
  const [salvando, setSalvando]       = useState(false);
  const [feedback, setFeedback]       = useState(null); // { tipo: 'ok'|'erro', msg }
  const inputLogoRef = useRef();
  const carregadoRef = useRef(null);

  // Sincroniza form com dados carregados do contexto
  useEffect(() => {
    if (empresa && Object.keys(empresa).length > 0) {
      const novo = {
        razao_social:       empresa.razao_social       || '',
        nome_fantasia:      empresa.nome_fantasia       || '',
        nome_sistema:       empresa.nome_sistema        || '',
        cnpj:               empresa.cnpj               || '',
        inscricao_estadual: empresa.inscricao_estadual  || '',
        endereco:           empresa.endereco            || '',
        telefone:           empresa.telefone            || '',
        email:              empresa.email               || '',
        segmento:           empresa.segmento            || '',
        logo:               empresa.logo               ?? null,
      };
      // Chegou mudança de outro aparelho: atualiza, mas mantém o que foi escrito aqui e ainda não foi salvo
      const antes = carregadoRef.current;
      carregadoRef.current = novo;
      setForm(f => {
        const r = antes ? Object.fromEntries(Object.keys(novo).map(k => [k, f[k] === antes[k] ? novo[k] : f[k]])) : novo;
        setLogoPreview(r.logo || null);
        return r;
      });
    }
  }, [empresa]);

  function handleChange(key, value) {
    setForm(f => ({ ...f, [key]: value }));
  }

  function handleLogoChange(e) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    // Valida tipo
    if (!arquivo.type.startsWith('image/')) {
      setFeedback({ tipo: 'erro', msg: 'Selecione um arquivo de imagem (PNG, JPG, WEBP...).' });
      return;
    }
    // Sem limite de tamanho: a imagem é reduzida aqui antes de salvar, para a logo
    // continuar leve no sidebar, login, carregamento e impressão da OS.
    e.target.value = '';
    setFeedback({ tipo: 'ok', msg: 'Preparando a logo...' });
    reduzirLogo(arquivo)
      .then(base64 => {
        setForm(f => ({ ...f, logo: base64 }));
        setLogoPreview(base64);
        setFeedback(null);
      })
      .catch(() => setFeedback({ tipo: 'erro', msg: 'Não foi possível ler essa imagem. Tente outro arquivo (PNG, JPG ou WEBP).' }));
  }

  function removerLogo() {
    setForm(f => ({ ...f, logo: null }));
    setLogoPreview(null);
  }

  async function handleSalvar(e) {
    e.preventDefault();
    setSalvando(true);
    setFeedback(null);
    try {
      await api.put('/configuracoes/empresa', form);
      await recarregar();
      setFeedback({ tipo: 'ok', msg: 'Dados da empresa salvos com sucesso!' });
    } catch (err) {
      setFeedback({ tipo: 'erro', msg: err.response?.data?.erro || 'Erro ao salvar. Tente novamente.' });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto">

      {/* Cabeçalho */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
          <Building2 size={20} className="text-blue-600" />
        </div>
        <div>
          <h1 className="titulo-metal">Dados da Empresa</h1>
          <p className="text-sm text-slate-500">Informações que aparecem nas Ordens de Serviço e cupons impressos</p>
        </div>
      </div>

      <form onSubmit={handleSalvar} className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] items-start">

        {/* Card: Logo */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider mb-4">Logo da Empresa</h2>

          <div className="flex items-start gap-5 lg:flex-col lg:items-center">
            {/* Preview */}
            <div className="relative flex-shrink-0">
              {logoPreview
                ? <img src={logoPreview} alt="Logo"
                       className="w-24 h-24 lg:w-48 lg:h-48 rounded-2xl object-contain border-2 border-slate-200 bg-slate-50 shadow"/>
                : <div className="w-24 h-24 lg:w-48 lg:h-48 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50
                                  flex flex-col items-center justify-center text-slate-400">
                    <ImagePlus size={22} />
                    <span className="text-xs mt-1">Sem logo</span>
                  </div>
              }
              {logoPreview && (
                <button type="button" onClick={removerLogo}
                  className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 hover:bg-red-600 text-white
                             rounded-full flex items-center justify-center shadow transition-colors">
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Instruções + botão */}
            <div className="flex-1 lg:flex-none lg:w-full">
              <p className="text-sm text-slate-600 mb-1">
                A logo aparecerá no <strong>sidebar</strong>, tela de <strong>login</strong>, tela de <strong>carregamento</strong> e
                <strong> Imprimir OS</strong>. O cupom térmico usa uma logo própria em preto e branco.
              </p>
              <p className="text-xs text-slate-400 mb-3">PNG, JPG ou WEBP — qualquer tamanho (a imagem é ajustada automaticamente)</p>
              <input
                type="file"
                accept="image/*"
                ref={inputLogoRef}
                className="hidden"
                onChange={handleLogoChange}
              />
              <button type="button" onClick={() => inputLogoRef.current?.click()}
                className="lg:w-full flex items-center justify-center gap-2 bg-blue-50 hover:bg-blue-100 text-blue-700
                           border border-blue-200 rounded-xl px-4 py-2 text-sm font-medium transition-colors">
                <Upload size={15} />
                {logoPreview ? 'Trocar Logo' : 'Enviar Logo'}
              </button>
            </div>
          </div>
        </div>

        {/* Dados cadastrais, aviso e botão salvar */}
        <div className="space-y-6 min-w-0">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider mb-4">📌 Dados Cadastrais</h2>
          <p className="text-xs text-slate-500 mb-5">
            Apenas os campos preenchidos serão exibidos nas impressões.
          </p>

          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            {CAMPOS.map(({ key, label, placeholder, tipo, largo }) => (
              <div key={key} className={largo ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                  {label}
                </label>
                <input
                  type={tipo}
                  value={form[key]}
                  onChange={e => handleChange(key, e.target.value)}
                  placeholder={placeholder}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm
                             text-slate-800 placeholder-slate-300
                             focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent
                             transition-all"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Feedback */}
        {feedback && (
          <div className={`flex items-start gap-3 px-4 py-3 rounded-xl text-sm border
            ${feedback.tipo === 'ok'
              ? 'bg-green-50 border-green-200 text-green-700'
              : 'bg-red-50 border-red-200 text-red-700'}`}>
            {feedback.tipo === 'ok'
              ? <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5"/>
              : <AlertCircle  size={18} className="flex-shrink-0 mt-0.5"/>}
            {feedback.msg}
          </div>
        )}

        {/* Botão salvar */}
        <button
          type="submit"
          disabled={salvando}
          className="w-full flex items-center justify-center gap-2
                     bg-blue-600 hover:bg-blue-700 disabled:opacity-60
                     text-white font-bold py-3.5 rounded-xl transition-all
                     shadow-md shadow-blue-200 text-base"
        >
          {salvando
            ? <><span className="animate-spin inline-block w-5 h-5 border-2 border-white/30 border-t-white rounded-full"/> Salvando...</>
            : <><Save size={18}/> Salvar Dados da Empresa</>
          }
        </button>
        </div>

      </form>
    </div>
  );
}
