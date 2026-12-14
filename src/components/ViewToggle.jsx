/**
 * ViewToggle.jsx
 * Toggle entre modo "lista" e modo "blocos" (cards).
 *
 * Uso típico:
 *   const [modo, setModo] = useViewMode('clientes');
 *   <ViewToggle modo={modo} onChange={setModo}/>
 *   {modo === 'lista' ? <Tabela/> : <GridDeCards/>}
 *
 * A escolha é salva em localStorage por chave (uma chave por página),
 * independente por dispositivo (notebook, celular, iPad).
 */

import { useState, useEffect } from 'react';
import { List, LayoutGrid } from 'lucide-react';

// ─── Hook: lê / grava o modo em localStorage ──────────────────────────
export function useViewMode(chave, padrao = 'lista') {
  const storageKey = `viewMode:${chave}`;
  const [modo, setModo] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return (saved === 'lista' || saved === 'blocos') ? saved : padrao;
    } catch {
      return padrao;
    }
  });

  useEffect(() => {
    try { localStorage.setItem(storageKey, modo); } catch { /* ignora */ }
  }, [storageKey, modo]);

  return [modo, setModo];
}

// ─── UI do toggle ────────────────────────────────────────────────────
export default function ViewToggle({ modo, onChange, size = 15, className = '' }) {
  const btn = (val, Icon, title) => (
    <button
      type="button"
      onClick={() => onChange(val)}
      title={title}
      aria-label={title}
      aria-pressed={modo === val}
      className={`flex items-center justify-center px-2 py-1.5 rounded-md transition-colors ${
        modo === val
          ? 'bg-blue-600 text-white shadow-sm'
          : 'text-slate-500 hover:bg-slate-200'
      }`}
    >
      <Icon size={size}/>
    </button>
  );

  return (
    <div className={`inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg p-1 ${className}`}>
      {btn('lista',  List,       'Ver como lista')}
      {btn('blocos', LayoutGrid, 'Ver como blocos')}
    </div>
  );
}
