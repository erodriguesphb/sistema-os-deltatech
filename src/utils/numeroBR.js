// Lê valor em dinheiro do jeito brasileiro: "1.234,56" → 1234.56 · "1.200" → 1200 · "80,5" → 80.5 · "80.5" → 80.5
export function lerNumeroBR(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').trim().replace(/[R$\s]/g, '');
  if (!s) return 0;
  let n;
  if (s.includes(',')) n = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) n = s.replace(/\./g, '');
  else n = s;
  const x = parseFloat(n);
  return Number.isFinite(x) ? x : 0;
}
