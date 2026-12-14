// Gera um .csv que o Excel (pt-BR) abre direto: separador ";", vírgula decimal
// e BOM UTF-8 para os acentos aparecerem certos.
// colunas: [[cabeçalho, linha => valor], ...]
export function baixarCSV(nomeArquivo, colunas, linhas) {
  const esc = v => {
    if (v == null) return '';
    const s = typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    colunas.map(([titulo]) => esc(titulo)).join(';'),
    ...linhas.map(l => colunas.map(([, valor]) => esc(valor(l))).join(';')),
  ].join('\r\n');

  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}
