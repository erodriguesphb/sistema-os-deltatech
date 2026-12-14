import axios from 'axios';

// Em desenvolvimento usa proxy do Vite; em produção usa a URL da env
const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000
});

// Interceptor: redireciona para login APENAS quando o token é inválido/expirado (401)
// ⚠️ 403 = autenticado mas sem permissão → NÃO faz logout, só rejeita a promise
// ⚠️ Não redireciona na rota de login (evita loop infinito)
api.interceptors.response.use(
  res => res,
  err => {
    const isLoginRoute = err.config?.url?.includes('/auth/login');
    if (!isLoginRoute && err.response?.status === 401) {
      localStorage.removeItem('deltatech_token');
      localStorage.removeItem('deltatech_usuario');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;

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
