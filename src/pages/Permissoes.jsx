import { useEffect, useState } from 'react';
import { ShieldCheck, Save } from 'lucide-react';
import api from '../utils/api';
import { usePermissoes } from '../context/PermissoesContext';

const MODULOS = [
  { key: 'clientes',   label: 'Clientes',          acoes: ['visualizar', 'criar', 'editar', 'excluir'] },
  { key: 'ordens',     label: 'Ordens de Serviço',  acoes: ['visualizar', 'criar', 'editar', 'excluir'] },
  { key: 'servicos',   label: 'Serviços',            acoes: ['visualizar', 'criar', 'editar', 'excluir'] },
  { key: 'produtos',   label: 'Peças / Estoque e Loja', acoes: ['visualizar', 'criar', 'editar', 'excluir'] },
  { key: 'vendas_loja', label: 'Vender na Loja (dar baixa no estoque)', acoes: ['criar'] },
  { key: 'relatorios', label: 'Relatórios',           acoes: ['visualizar'] },
  { key: 'valores_os', label: 'Valores nas OS',       acoes: ['editar'] },
  { key: 'cupons',     label: 'Cupons de desconto (gerenciar)', acoes: ['visualizar', 'criar', 'editar', 'excluir'] },
  { key: 'cupons_os',  label: 'Aplicar cupom na OS',  acoes: ['editar'] },
];

const ACAO_LABEL = {
  visualizar: 'Visualizar',
  criar:      'Criar',
  editar:     'Editar',
  excluir:    'Excluir',
};

const ACAO_COLOR = {
  visualizar: 'text-blue-600',
  criar:      'text-green-600',
  editar:     'text-yellow-600',
  excluir:    'text-red-600',
};

export default function Permissoes() {
  const { setPerms } = usePermissoes();
  const [form, setForm]       = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo]     = useState(false);

  useEffect(() => {
    api.get('/configuracoes/permissoes').then(r => setForm(r.data));
  }, []);

  function toggle(modulo, acao) {
    setForm(f => ({
      ...f,
      [modulo]: { ...f[modulo], [acao]: !f[modulo]?.[acao] }
    }));
  }

  async function salvar() {
    setSalvando(true);
    try {
      await api.put('/configuracoes/permissoes', form);
      setPerms(form); // atualiza contexto imediatamente
      setSalvo(true);
      setTimeout(() => setSalvo(false), 3000);
    } catch {
      alert('Erro ao salvar permissões.');
    } finally {
      setSalvando(false);
    }
  }

  if (!form) return (
    <div className="flex justify-center py-20">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-700" />
    </div>
  );

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="titulo-metal">
            <ShieldCheck size={22} /> Permissões dos Técnicos
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Defina o que os técnicos podem fazer no sistema. Administradores sempre têm acesso total.
          </p>
        </div>
        <button onClick={salvar} disabled={salvando} className="btn-primary">
          <Save size={15} />
          {salvando ? 'Salvando...' : salvo ? '✓ Salvo!' : 'Salvar'}
        </button>
      </div>

      <div className="card p-0 overflow-hidden">
        {/* Cabeçalho da tabela */}
        <div className="bg-slate-800 text-white grid grid-cols-12 px-5 py-3 text-xs font-semibold uppercase tracking-wide">
          <div className="col-span-4">Módulo</div>
          <div className="col-span-2 text-center text-blue-300">Visualizar</div>
          <div className="col-span-2 text-center text-green-300">Criar</div>
          <div className="col-span-2 text-center text-yellow-300">Editar</div>
          <div className="col-span-2 text-center text-red-300">Excluir</div>
        </div>

        {MODULOS.map((mod, idx) => (
          <div
            key={mod.key}
            className={`grid grid-cols-12 px-5 py-4 items-center ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'} border-b border-slate-100 last:border-0`}
          >
            <div className="col-span-4">
              <p className="font-semibold text-slate-700 text-sm">{mod.label}</p>
            </div>

            {['visualizar', 'criar', 'editar', 'excluir'].map(acao => {
              const temAcao = mod.acoes.includes(acao);
              const ativo   = temAcao && form[mod.key]?.[acao] === true;

              return (
                <div key={acao} className="col-span-2 flex justify-center">
                  {temAcao ? (
                    <button
                      type="button"
                      onClick={() => toggle(mod.key, acao)}
                      className={`w-12 h-6 rounded-full transition-all duration-200 relative ${ativo ? 'bg-blue-600' : 'bg-slate-200'}`}
                      title={`${ativo ? 'Desativar' : 'Ativar'} ${ACAO_LABEL[acao]}`}
                    >
                      <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all duration-200 ${ativo ? 'left-6' : 'left-0.5'}`} />
                    </button>
                  ) : (
                    <span className="text-slate-200 text-lg select-none">—</span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
        <strong>ℹ️ Atenção:</strong> As alterações entram em vigor imediatamente para todos os técnicos conectados. Administradores não são afetados por estas configurações.
      </div>
    </div>
  );
}
