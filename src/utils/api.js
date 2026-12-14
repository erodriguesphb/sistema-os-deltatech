// ============================================================
//  "api" da versão GitHub
//  As telas continuam chamando api.get('/ordens'), api.post(...) como antes,
//  mas em vez de ir para o servidor do PC, a chamada é atendida aqui mesmo,
//  no navegador (src/servidor). A resposta tem o mesmo formato do axios:
//  sucesso → { data, status }; erro → err.response = { status, data }.
// ============================================================
import { despachar, iniciarBanco } from '../servidor/index.js';

function montarUrl(url, params) {
  if (!params) return url;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) q.append(k, v);
  const s = q.toString();
  return s ? url + (url.includes('?') ? '&' : '?') + s : url;
}

async function chamar(metodo, url, corpo, config = {}) {
  await iniciarBanco();
  try {
    const r = await despachar(metodo, montarUrl(url, config.params), corpo);
    return { data: r.data, status: r.status, config: { url } };
  } catch (e) {
    const err = new Error(e.message);
    err.config = { url };
    err.response = { status: e.status || 500, data: e.data || { erro: e.message } };
    throw err;
  }
}

const api = {
  get:    (url, config)        => chamar('GET', url, undefined, config),
  delete: (url, config)        => chamar('DELETE', url, undefined, config),
  post:   (url, corpo, config) => chamar('POST', url, corpo, config),
  put:    (url, corpo, config) => chamar('PUT', url, corpo, config),
  patch:  (url, corpo, config) => chamar('PATCH', url, corpo, config),
  defaults: { headers: { common: {} } },
  interceptors: { response: { use() {} }, request: { use() {} } },
};

export default api;

// Endereço de uma imagem/arquivo salvo. Na versão GitHub o próprio campo já é
// a imagem ("data:..."); nomes antigos de arquivo apontam para a pasta uploads.
export function urlUpload(pasta, valor) {
  if (!valor) return '';
  if (/^(data:|blob:|https?:)/.test(valor)) return valor;
  return `uploads/${pasta}/${valor}`;
}

// Converte string do SQLite (UTC sem fuso) para Date corretamente
// SQLite armazena "YYYY-MM-DD HH:MM:SS" em UTC sem indicador de fuso.
// Sem o "Z", o JS interpreta como horário local e mostra 3h adiantado no Brasil.
//
// Só data ("2026-11-13", ex.: previsão de entrega) é um dia do calendário, não um
// instante: precisa virar meia-noite LOCAL. Com new Date("2026-11-13") o JS lê como
// meia-noite UTC, que no Brasil é 21h do dia anterior (saía 12/11 no lugar de 13/11).
export function parseSQLiteDate(d) {
  if (!d) return null;
  if (d instanceof Date) return d;
  const s = String(d).trim();
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (soData) return new Date(+soData[1], +soData[2] - 1, +soData[3]);
  // Já tem indicador de fuso (Z ou ±HH:MM no fim) → deixa como está
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) return new Date(s);
  // "YYYY-MM-DD HH:MM:SS" (com espaço) é o CURRENT_TIMESTAMP do SQLite → UTC
  if (s.includes(' ')) return new Date(s.replace(' ', 'T') + 'Z');
  // "YYYY-MM-DDTHH:MM" sem fuso vem do campo datetime-local → já é hora local
  return new Date(s);
}

// Helpers de formatação
export const fmt = {
  moeda: (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0),
  data:     (d) => { const dt = parseSQLiteDate(d); return dt ? dt.toLocaleDateString('pt-BR')  : '—'; },
  dataHora: (d) => { const dt = parseSQLiteDate(d); return dt ? dt.toLocaleString('pt-BR')      : '—'; },
};

export const STATUS_LABELS = {
  orcamento:             'Orçamento',
  aberto:                'Aberto',
  em_andamento:          'Em andamento',
  aguardando_peca:       'Aguardando peça',
  aguardando_cliente:    'Aguardando cliente',
  finalizado:            'Finalizado',
  aguardando_pagamento:  'Aguardando pagamento',
  entregue:              'Entregue',
  sem_reparo:            'Sem reparo',
  cancelado:             'Cancelado'
};

export const STATUS_COLORS = {
  orcamento:             'badge-orcamento',
  aberto:                'badge-aberto',
  em_andamento:          'badge-em_andamento',
  aguardando_peca:       'badge-aguardando_peca',
  aguardando_cliente:    'badge-aguardando_cliente',
  finalizado:            'badge-finalizado',
  aguardando_pagamento:  'badge-aguardando_pagamento',
  entregue:              'badge-entregue',
  sem_reparo:            'badge-sem_reparo',
  cancelado:             'badge-cancelado'
};
