// Utilitários para enviar lembrete de pagamento via WhatsApp (link wa.me).
// Cada função recebe a OS, o template e os dados da empresa, monta a mensagem
// e devolve o link ou abre direto.

import api from './api';

// Cache simples (por sessão) para evitar requisitar templates múltiplas vezes
let templatesCache = null;
let templatesPromise = null;

export async function carregarTemplates() {
  if (templatesCache) return templatesCache;
  if (templatesPromise) return templatesPromise;
  templatesPromise = api.get('/configuracoes/whatsapp-templates')
    .then(r => { templatesCache = r.data; return templatesCache; })
    .catch(() => ({ um_dia_antes: '', no_dia: '', atrasado: '' }))
    .finally(() => { templatesPromise = null; });
  return templatesPromise;
}

export function invalidarCacheTemplates() {
  templatesCache = null;
}

// Mensagens editadas em outro aparelho chegam pela sincronização: limpa o cache para usar o texto novo
if (typeof window !== 'undefined') window.addEventListener('dados-sincronizados', invalidarCacheTemplates);

// Formata número brasileiro para o padrão wa.me: somente dígitos com DDI 55
export function normalizarTelefone(telefone) {
  if (!telefone) return '';
  const so_digitos = String(telefone).replace(/\D/g, '');
  if (!so_digitos) return '';
  // Se já tem DDI 55 e tamanho compatível
  if (so_digitos.startsWith('55') && (so_digitos.length === 12 || so_digitos.length === 13)) {
    return so_digitos;
  }
  // Caso contrário, prefixa 55
  return '55' + so_digitos;
}

// Formata data ISO YYYY-MM-DD para DD/MM/YYYY
export function dataBR(iso) {
  if (!iso) return '';
  const partes = iso.slice(0, 10).split('-');
  if (partes.length !== 3) return iso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

// Substitui variáveis {variavel} no template
export function montarMensagem(template, dados) {
  if (!template) return '';
  const equipamento = [dados.equip_marca, dados.equip_modelo].filter(Boolean).join(' ')
                   || dados.equip_tipo || 'Equipamento';
  const valor = (dados.valor_total != null)
    ? Number(dados.valor_total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : '—';
  const mapa = {
    cliente:         dados.cliente_nome || 'cliente',
    numero_os:       dados.numero || '',
    valor_total:     valor,
    data_pagamento:  dataBR(dados.data_pagamento_prometida),
    equipamento:     equipamento,
    problema:        dados.problema_descrito || '—',
    nome_empresa:    dados.nome_empresa || 'DELTATECHPHB',
  };
  return template.replace(/\{(\w+)\}/g, (m, k) => mapa[k] != null ? mapa[k] : m);
}

// Pagamento com data mais adiante ou sem data combinada: não pode dizer "é hoje"
const NEUTRO = {
  futuro: 'Olá {cliente}, tudo bem?\n\nLembrete do pagamento da {numero_os} ({equipamento}), no valor de {valor_total}, combinado para {data_pagamento}.\n\nQualquer dúvida, estou à disposição.\n{nome_empresa}',
  sem_data: 'Olá {cliente}, tudo bem?\n\nA {numero_os} ({equipamento}), no valor de {valor_total}, está com o pagamento em aberto. Podemos combinar uma data?\n\nQualquer dúvida, estou à disposição.\n{nome_empresa}',
};

// Monta a mensagem e o link wa.me do lembrete. Retorna { msg, url } ou null se não houver telefone.
export async function montarLembrete(os, tipoTemplate, nomeEmpresa) {
  const tel = normalizarTelefone(os.cliente_telefone);
  if (!tel) return null;
  const tpls = await carregarTemplates();
  const tpl = NEUTRO[tipoTemplate] || tpls[tipoTemplate] || NEUTRO.sem_data;
  let msg = montarMensagem(tpl, { ...os, nome_empresa: nomeEmpresa });
  // Cobrança precisa ter nome, endereço e CNPJ da loja (CDC, art. 42-A)
  const e = await api.get('/configuracoes/empresa').then(r => r.data || {}).catch(() => ({}));
  const so = t => String(t || '').replace(/\D/g, '');
  const quem = [e.razao_social || nomeEmpresa, e.cnpj && `CNPJ ${e.cnpj}`, e.endereco].filter(Boolean).join(' · ');
  if (e.cnpj && !so(msg).includes(so(e.cnpj))) msg += `\n\n${quem}`;
  return { msg, url: `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` };
}

// Abre o WhatsApp com a mensagem pronta. tipoTemplate: 'um_dia_antes' | 'no_dia' | 'atrasado'
export async function abrirWhatsAppLembrete(os, tipoTemplate, nomeEmpresa) {
  const lembrete = await montarLembrete(os, tipoTemplate, nomeEmpresa);
  if (!lembrete) {
    alert('Cliente sem telefone cadastrado. Cadastre o número antes de enviar o lembrete.');
    return;
  }
  window.open(lembrete.url, '_blank', 'noopener');
}

// Decide automaticamente qual template usar com base na situação da cobrança
export function tipoTemplatePorSituacao(situacao) {
  if (situacao === 'amanha')   return 'um_dia_antes';
  if (situacao === 'hoje')     return 'no_dia';
  if (situacao === 'atrasado') return 'atrasado';
  return situacao === 'futuro' ? 'futuro' : 'sem_data';
}
