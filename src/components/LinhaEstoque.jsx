import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChevronUp, Package } from 'lucide-react';

// Linha fina do estoque, no alto da coluna direita do Painel. Some quando não há peça no mínimo.
// "Em falta" = zerada ou negativa; "estoque baixo" = ainda tem, mas chegou no mínimo.
const pecas = n => `${n} ${n === 1 ? 'peça' : 'peças'}`;

export default function LinhaEstoque({ produtos }) {
  const [aberto, setAberto] = useState(false);
  if (!produtos?.length) return null;
  const falta = produtos.filter(p => p.estoque <= 0).length, baixo = produtos.length - falta;
  const texto = [falta && `${pecas(falta)} em falta`, baixo && `${falta ? baixo : pecas(baixo)} com estoque baixo`].filter(Boolean).join(' · ');
  return (
    <div className="rounded-xl border border-orange-200 bg-orange-50 overflow-hidden">
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
        className="w-full flex items-center gap-2 px-3 py-2 text-sm text-orange-800 hover:bg-orange-100 transition-colors text-left">
        <Package size={15} className="flex-shrink-0" />
        <span className="flex-1 min-w-0 font-semibold">{texto}</span>
        <span className="text-xs">{aberto ? 'fechar' : 'ver'}</span>
        {aberto ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {aberto && (
        <div className="bg-white border-t border-orange-100 px-3 py-2.5">
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {produtos.map(p => (
              <div key={p.id} className="flex justify-between gap-2 text-sm">
                <span className="text-slate-700 truncate" title={p.nome}>{p.nome}</span>
                <span className="font-bold text-orange-700 whitespace-nowrap">{p.estoque} un</span>
              </div>
            ))}
          </div>
          <Link to="/produtos" className="text-orange-700 text-xs mt-2.5 inline-flex items-center gap-1 hover:underline">Gerenciar estoque <ArrowRight size={10} /></Link>
        </div>
      )}
    </div>
  );
}
