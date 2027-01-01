// Tipos de equipamento: os padrão + os criados pelo usuário (guardados em configuracoes 'tipos_equipamento').
export const TIPOS_PADRAO = ['Celular', 'Notebook', 'Tablet', 'Videogame', 'Xbox', 'PS2', 'PS4', 'PS5', 'Smartwatch', 'TV', 'Monitor', 'CPU', 'CPU Mini', 'All in One', 'Placa mãe', 'Roteador/ONT'];

// Explicação mostrada na lista da Nova OS (o que fica gravado é só o nome)
export const EXPLICA_TIPO = { CPU: 'PC normal, grande', 'CPU Mini': 'PC pequeno', 'All in One': 'PC junto com o monitor' };

// Nomes diferentes da mesma coisa (regra do dono em 01/01/2027: Desktop é CPU). Só o nome inteiro conta.
export const MESMO_TIPO = {
  CPU: ['cpu', 'desktop', 'pc', 'computador', 'computador de mesa', 'pc desktop', 'gabinete'],
  'CPU Mini': ['cpu mini', 'mini cpu', 'mini pc', 'minipc', 'pc mini', 'mini computador', 'mini desktop'],
  'All in One': ['all in one', 'allinone', 'aio', 'pc all in one', 'cpu all in one', 'computador all in one'],
};
// Nome certo do tipo de computador; os outros tipos voltam como estavam
export function padronizarTipo(tipo) {
  const k = String(tipo ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  return Object.keys(MESMO_TIPO).find(nome => MESMO_TIPO[nome].includes(k)) || tipo;
}

// Lista final: padrão + criados (sem repetir, sem diferenciar maiúsculas) e "Outro" sempre no fim.
export function juntarTipos(criados = []) {
  const vistos = new Set(), lista = [];
  for (const t of [...TIPOS_PADRAO, ...criados]) {
    const nome = String(padronizarTipo(t) || '').trim();
    const k = nome.toLowerCase();
    if (!nome || k === 'outro' || vistos.has(k)) continue;
    vistos.add(k); lista.push(nome);
  }
  return [...lista, 'Outro'];
}
