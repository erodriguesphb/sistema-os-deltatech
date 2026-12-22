// Escapa texto digitado (nome do cliente, problema, itens…) antes de montar o HTML de impressão.
// Sem isso, "tela <trincada>" sumia da folha e um texto malicioso podia rodar código na página.
export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Cópia do objeto com todos os textos escapados (números, datas e nulos ficam como estão)
export function escaparTextos(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = typeof v === 'string' ? esc(v) : v;
  return out;
}
