// Tipos de equipamento: os padrão + os criados pelo usuário (guardados em configuracoes 'tipos_equipamento').
export const TIPOS_PADRAO = ['Celular', 'Notebook', 'Tablet', 'Videogame', 'Xbox', 'PS2', 'PS4', 'PS5', 'Smartwatch', 'TV', 'Monitor', 'Desktop', 'Mini PC', 'Placa mãe', 'Roteador/ONT'];

// Lista final: padrão + criados (sem repetir, sem diferenciar maiúsculas) e "Outro" sempre no fim.
export function juntarTipos(criados = []) {
  const vistos = new Set(), lista = [];
  for (const t of [...TIPOS_PADRAO, ...criados]) {
    const nome = String(t || '').trim();
    const k = nome.toLowerCase();
    if (!nome || k === 'outro' || vistos.has(k)) continue;
    vistos.add(k); lista.push(nome);
  }
  return [...lista, 'Outro'];
}
