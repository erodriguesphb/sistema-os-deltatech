// "Atualizar a OS" por voz: entende o que a pessoa quer mudar. Só contas, sem navegador, para dar para testar.
import { normalizar } from './texto.js';

// Campos que a voz preenche. Valores, custos, desconto e senha ficam de fora de propósito: só digitando.
export const CAMPOS_VOZ = {
  diagnostico: { nome: 'Diagnóstico', pede: 'Pode falar o diagnóstico.', longo: true },
  solucao: { nome: 'Solução', pede: 'Pode falar a solução aplicada.', longo: true },
  equip_obs: { nome: 'Obs. do aparelho', pede: 'Pode falar a observação.', longo: true },
  problema_descrito: { nome: 'Problema relatado', pede: 'Pode falar o problema que o cliente relatou.', longo: true },
  status: { nome: 'Status', pede: 'Qual é o novo status?' },
  item: { nome: 'Peça ou serviço', pede: 'Qual peça ou serviço?' },
  tecnico_id: { nome: 'Técnico', pede: 'Quem é o técnico responsável?' },
  acessorios: { nome: 'Acessórios', pede: 'Quais acessórios?', junta: ', ' },
  equip_marca: { nome: 'Marca', pede: 'Qual é a marca?' },
  equip_modelo: { nome: 'Modelo', pede: 'Qual é o modelo?' },
  cor: { nome: 'Cor', pede: 'Qual é a cor?' },
};
const FALAS = [
  ['diagnostico', '(?:diagnosticos?|laudo|levantamento)(?: tecnico)?'],
  ['solucao', 'solucao(?: aplicada| tecnica| do tecnico)?|servico (?:feito|realizado)|o que foi feito'],
  ['problema_descrito', '(?:problema|defeito) (?:relatado|descrito|do cliente)|relato(?: do cliente)?'],
  ['problema', 'problema|defeito'],
  ['equip_obs', 'observac(?:ao|oes)|obs'],
  ['status', 'status|situacao|etapa'],
  ['servico', 'servicos?'], ['produto', 'pecas?|produtos?'], ['item', '(?:pecas? e servicos?|itens|item)'],
  ['tecnico_id', 'tecnico(?: responsavel)?'],
  ['acessorios', 'acessorios?'], ['equip_marca', 'marca'], ['equip_modelo', 'modelo'], ['cor', 'cor'],
];
const VERBO = '(?:(?:quero|queria|vou|vamos|pode|preciso) )*(?:(?:atualiz|mud|alter|troc|preench|complet|edit|coloc|bot|anot|registr|adicion|acrescent|inclu|lanc|escrev|inform|p)\\w* )?(?:(?:mais|outr[oa]|um|uma|novo|nova|o|a|os|as|no|na|em|campo|d[oa]) )*';
const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
// Sem acento e no mesmo tamanho do original, para cortar no lugar certo
const plano = t => [...t].map(ch => { const n = normalizar(ch); return n.length === ch.length ? n : ch.toLowerCase(); }).join('');
export const arrumar = t => maiuscula(String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim());

const STATUS = [['aguardando_pagamento', /^aguardando (?:o )?pagamento$/], ['aguardando_peca', /^(?:aguardando|esperando) (?:a |as )?pecas?$/], ['aguardando_cliente', /^(?:aguardando|esperando) (?:o |a )?(?:resposta (?:do )?)?cliente$/],
  ['em_andamento', /^(?:andamento|bancada|reparo|conserto)$/], ['finalizado', /^(?:finaliz\w+|concluid[oa]|pronto para (?:retirada|entregar?))$/], ['entregue', /^entreg(?:ue|ar|ou)$/],
  ['sem_reparo', /^sem (?:reparo|conserto)$/], ['cancelado', /^cancelad[oa]$/], ['aberto', /^abert[oa]$/]];
export function statusFalado(texto) {
  const t = normalizar(texto).replace(/[.,!?]/g, '').trim().replace(/^(?:(?:quero|pode|vamos|mud\w+|alter\w+|troc\w+|coloc\w+|pass\w+|deix\w+|bot\w+|atualiz\w+|marc\w+|o|a|os|status|situacao|para|pra|como|em|no|na|esta|ficou|e|eh) )+/, '');
  return STATUS.find(([, re]) => re.test(t))?.[0] || null;
}

// { fim } | { trocar } | { desfazer } | { campo, valor?, tipo? } | { duvida: texto } (não disse onde anotar) | null
export function entenderAtualizacao(texto) {
  const orig = String(texto ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, ''), t = plano(orig);
  if (!t) return null;
  if (/^(?:nao|nada|mais nada|nao obrigad[oa]|so isso|e so|e so isso|isso|pronto|pronta|acabou|acabei|terminei|conclui\w*|(?:pode )?salv\w+(?: a os)?)$/.test(t)) return { fim: true };
  if (/^(?:troc\w+|substitu\w+)(?: (?:tudo|o texto|o antigo|o texto antigo|por est[ea]))*$/.test(t)) return { trocar: true };
  if (/^(?:desfa\w+|apag\w+|errado|esta errado|corrig\w+|volt\w+)(?: (?:isso|o ultimo|a ultima))?$/.test(t)) return { desfazer: true };
  const st = statusFalado(t);
  if (st) return { campo: 'status', valor: st };
  for (const [campo, fala] of FALAS) {
    const m = t.match(new RegExp(`^${VERBO}(?:${fala})(?: d(?:a|essa|esta) os| do (?:aparelho|equipamento))?(?=$|[\\s:,])[\\s:,]*(?:(?:e|eh|para|pra|que|foi|sou) )*(.*)$`));
    if (!m) continue;
    const resto = m[1] ? arrumar(orig.slice(orig.length - m[1].length)) : '';
    if (campo === 'problema') return resto ? { duvida: resto } : { campo: 'problema_descrito' };   // "o problema é a placa" pode ser o diagnóstico
    if (['servico', 'produto', 'item'].includes(campo)) return { campo: 'item', tipo: campo === 'item' ? null : campo, valor: resto };
    if (campo === 'status') return { campo, valor: statusFalado(resto) || '' };
    return { campo, valor: resto };
  }
  const item = t.match(/^(?:quero |vou |pode )?(?:adicion|acrescent|inclu|lanc)\w* (?:(?:um|uma|o|a|mais) )*(.+)$/);
  if (item) return { campo: 'item', tipo: null, valor: orig.slice(orig.length - item[1].length) };
  return { duvida: arrumar(orig) };
}

// O texto novo entra embaixo do que já estava escrito; campo curto troca
export function juntarTexto(campo, antes, novo) {
  const c = CAMPOS_VOZ[campo], velho = String(antes ?? '').trim();
  return !velho || (!c.longo && !c.junta) ? novo : `${velho}${c.junta || '\n'}${novo}`;
}
