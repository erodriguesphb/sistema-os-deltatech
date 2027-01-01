// Janela padrão da Loja e dos rankings: título com ícone, fechar e conteúdo que rola por dentro
import { ShoppingCart, X } from 'lucide-react';

export default function Janela({ titulo, icone: Icone = ShoppingCart, larga, onFechar, children }) {
  return (
    <div className="fixed inset-0 !mt-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4" role="dialog" aria-label={titulo}>
      <div className={`bg-white rounded-2xl w-full ${larga} shadow-2xl flex flex-col max-h-[94vh] overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Icone size={18} className="text-green-700"/> {titulo}</h2>
          <button type="button" onClick={onFechar} className="text-slate-400 hover:text-slate-600" title="Fechar"><X size={20}/></button>
        </div>
        {children}
      </div>
    </div>
  );
}
