// Análise Técnica com taxa de bancada (regra do dono em 26/12/2026).
// O cliente é avisado e concorda ANTES de deixar o aparelho; a OS já nasce marcada e todos os documentos repetem o aviso.
// Reparo aprovado e feito → a taxa já está dentro do valor total. Não aprovou, cancelou ou não teve reparo → paga só a taxa.
// Os textos ficam só aqui, para o cliente ler a mesma coisa no cupom, na folha A4, no WhatsApp e no link.
import { nomeItem, ehUsada } from './textosLei.js';

export const TAXA_BANCADA_PADRAO = 50;
export const VALIDADE_ORCAMENTO_DIAS = 10;   // CDC, art. 40, § 1º

const moeda = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');

export const taxaDaOS = os => Number(os?.taxa_bancada) || 0;
// Documento ainda é proposta para o cliente (e não serviço em andamento ou pago)
export const ehOrcamento = os => ['orcamento', 'aguardando_cliente'].includes(os?.status);
// Terminou sem o reparo: o que se paga é só a taxa
export const terminouSemReparo = os => ['sem_reparo', 'cancelado'].includes(os?.status);

export function textosTaxa(valor) {
  const v = moeda(valor);
  return {
    valor: v,
    titulo: `TAXA DE BANCADA: ${v}`,
    quandoPaga: 'Não aprovou, cancelou após o início da análise ou não teve reparo: paga só a taxa.',
    quandoInclui: 'Reparo aprovado e feito: a taxa já está incluída no total.',
    // Cupom térmico: o mínimo, para não gastar bobina (4 linhas na de 58 mm)
    cupomTitulo: `TAXA BANCADA: ${v}`,
    cupom: 'Só paga se não aprovar, cancelar após o início da análise ou não tiver reparo. Reparo feito: já inclusa.',
    assinatura: 'Ciente da taxa - assinatura',
    incluida: `Taxa de bancada de ${v} já incluída neste valor.`,
  };
}

// Mensagem do orçamento para o WhatsApp (itens, total, prazo, validade e taxa)
export function textoOrcamentoWhatsApp(os, itens, empresa = {}, link = '') {
  const taxa = taxaDaOS(os), t = textosTaxa(taxa), L = [];
  const primeiro = String(os.cliente_nome || '').trim().split(' ')[0];
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ');
  const loja = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  L.push(`Olá${primeiro ? `, ${primeiro}` : ''}! Aqui é da *${loja}*.`, '', `*ORÇAMENTO · ${os.numero}*`);
  if (equip) L.push(`Equipamento: ${equip}`);
  if (os.diagnostico) L.push(`Diagnóstico: ${os.diagnostico}`);
  L.push('');
  for (const i of itens || []) L.push(`• ${nomeItem(i) || 'Item'} (${i.quantidade}x): ${moeda(i.valor_total)}`);
  if (Number(os.valor_mao_obra) > 0) L.push(`• Mão de obra: ${moeda(os.valor_mao_obra)}`);
  if (Number(os.desconto) > 0) L.push(`• Desconto: -${moeda(os.desconto)}`);
  if (os.cupom && Number(os.valor_cupom) > 0) L.push(`• Cupom ${os.cupom.codigo}: -${moeda(os.valor_cupom)}`);
  L.push(`*TOTAL: ${moeda(os.valor_total)}*`);
  L.push('');
  L.push(`Início: após a sua aprovação`);
  L.push(`Previsão de término: ${os.data_previsao ? String(os.data_previsao).slice(0, 10).split('-').reverse().join('/') : 'a combinar'}`);
  L.push(`Pagamento: ${os.forma_pagamento || 'a combinar'}`);
  L.push(`Orçamento de ${new Date().toLocaleDateString('pt-BR')}, válido por ${VALIDADE_ORCAMENTO_DIAS} dias`, '');
  if ((itens || []).some(ehUsada)) L.push('Ao aprovar, você autoriza o uso da peça usada indicada acima.', '');
  if (taxa > 0) L.push(`*Taxa de bancada: ${t.valor}*`, t.quandoInclui, t.quandoPaga, '');
  if (link) L.push('Acompanhe sua OS:', link, '');
  L.push('Para seguir com o reparo, responda *APROVO*. Se não quiser, responda *NÃO APROVO*.');
  return L.join('\n');
}
