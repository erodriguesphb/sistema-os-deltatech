// Documento A4 para o contador fazer a declaração anual do MEI (DASN-SIMEI).
// Vem de GET /mei?ano=. Só mostra números do sistema: não é a declaração nem documento fiscal.
import { esc } from './escaparHtml';
import { fmt } from './api';
import { MESES, ehCNPJ, formatarCNPJ, temRelatorioMensal } from './mei';

const dataBR = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—');
const $ = fmt.moeda;

const tabela = (cab, linhas, rodape) => `<table class="t"><thead><tr>${cab.map(([t, d]) => `<th class="${d ? 'd' : ''}">${t}</th>`).join('')}</tr></thead>
<tbody>${linhas.map(l => `<tr>${l.map((v, i) => `<td class="${cab[i][1] ? 'd' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody>
${rodape ? `<tfoot><tr>${rodape.map((v, i) => `<td class="${cab[i][1] ? 'd' : ''}">${v}</td>`).join('')}</tr></tfoot>` : ''}</table>`;

// Relatório Mensal das Receitas Brutas: modelo oficial (Anexo X da Resolução CGSN 140/2018), uma folha por mês já terminado
function relatoriosMensais(d, e) {
  if (!temRelatorioMensal(d.ano)) return '';
  const hoje = new Date(), n = v => Math.round(v * 100) / 100;
  const primeiro = d.abertura.startsWith(String(d.ano)) ? Number(d.abertura.slice(5, 7)) - 1 : 0;
  return d.meses.map((m, i) => {
    if (i < primeiro || new Date(d.ano, i + 1, 1) > hoje) return '';
    const linha = (t, v, tot) => `<tr${tot ? ' class="sm"' : ''}><td>${t}</td><td class="d">${$(v)}</td></tr>`;
    const grupo = t => `<tr><th colspan="2">${t}</th></tr>`;
    return `<section class="rm"><h2>RELATÓRIO MENSAL DAS RECEITAS BRUTAS</h2>
<table class="t"><tbody><tr><td colspan="2">CNPJ: <strong>${esc(e.cnpj || '')}</strong></td></tr>
<tr><td colspan="2">Empreendedor individual: <strong>${esc(e.razao_social || '')}</strong></td></tr>
<tr><td colspan="2">Período de apuração: <strong>${MESES[i]} de ${d.ano}</strong></td></tr>
${grupo('RECEITA BRUTA MENSAL - REVENDA DE MERCADORIAS (COMÉRCIO)')}
${linha('I - Revenda de mercadorias com dispensa de emissão de documento fiscal', m.comercio)}
${linha('II - Revenda de mercadorias com documento fiscal emitido', 0)}
${linha('III - Total das receitas com revenda de mercadorias (I + II)', m.comercio, 1)}
${grupo('RECEITA BRUTA MENSAL - VENDA DE PRODUTOS INDUSTRIALIZADOS (INDÚSTRIA)')}
${linha('IV - Venda de produtos industrializados com dispensa de emissão de documento fiscal', 0)}
${linha('V - Venda de produtos industrializados com documento fiscal emitido', 0)}
${linha('VI - Total das receitas com venda de produtos industrializados (IV + V)', 0, 1)}
${grupo('RECEITA BRUTA MENSAL - PRESTAÇÃO DE SERVIÇOS')}
${linha('VII - Receita com prestação de serviços com dispensa de emissão de documento fiscal', n(m.servico - m.servico_nota))}
${linha('VIII - Receita com prestação de serviços com documento fiscal emitido', m.servico_nota)}
${linha('IX - Total das receitas com prestação de serviços (VII + VIII)', m.servico, 1)}
${linha('X - Total geral das receitas brutas no mês (III + VI + IX)', m.total, 1)}</tbody></table>
<div class="ass"><p>LOCAL E DATA:</p><p>ASSINATURA DO EMPRESÁRIO:</p></div>
<p>ENCONTRAM-SE ANEXADOS A ESTE RELATÓRIO:</p>
<ul><li>Os documentos fiscais comprobatórios das entradas de mercadorias e serviços tomados referentes ao período;</li><li>As notas fiscais relativas às operações ou prestações realizadas eventualmente emitidas.</li></ul></section>`;
  }).join('');
}

export function montarDocumentoMEI(d, empresa = {}) {
  const e = empresa || {}, s = d.situacao, ano = d.ano;
  const parcial = ano >= new Date().getFullYear();
  const emp = d.config.empregado[ano];
  const semForma = d.formas.find(f => f.forma === 'Não informado');
  const campo = (rot, v) => `<tr><td class="rot">${rot}</td><td>${v ? esc(v) : '<em>não informado</em>'}</td></tr>`;
  const relatorios = relatoriosMensais(d, e);
  const recebido = Math.round((d.total - d.a_receber) * 100) / 100;

  // Nota para empresa com a OS no nome de outra pessoa: mostra a empresa e quem está na OS
  const quem = o => !o.nf_empresa ? esc(o.cliente_nome || '—')
    : esc(o.nf_empresa) + (o.cliente_nome && o.cliente_nome !== o.nf_empresa ? ` (OS em nome de ${esc(o.cliente_nome)})` : '');
  const semNota = d.clientes_cnpj.filter(o => !o.nf_empresa);
  const notaIncompleta = d.clientes_cnpj.filter(o => o.nf_empresa && !(o.nf_numero && (o.nf_cnpj || ehCNPJ(o.cliente_doc))));

  const conferir = [
    parcial && `O ano de ${ano} ainda não terminou. Os valores vão até ${new Date().toLocaleDateString('pt-BR')}.`,
    d.a_receber > 0 && `${$(d.a_receber)} são de serviços entregues que o cliente ainda não pagou. Estão no total.`,
    d.antes_cnpj.total > 0 && `${$(d.antes_cnpj.total)} (${d.antes_cnpj.qtd} ${d.antes_cnpj.qtd === 1 ? 'serviço ou venda' : 'serviços ou vendas'}) são de 22 e 23/10/2026, entre a abertura da loja e a do CNPJ. Estão no total.`,
    d.config.conta_pix === 'cpf' && 'O Pix da loja é recebido na conta do CPF do titular.',
    semForma && `${semForma.qtd} ${semForma.qtd === 1 ? 'recebimento' : 'recebimentos'} sem a forma de pagamento anotada (${$(semForma.total)}).`,
    semNota.length > 0 && `${semNota.length} ${semNota.length === 1 ? 'serviço' : 'serviços'} para cliente com CNPJ sem nota fiscal informada: ${semNota.map(o => esc(o.numero)).join(', ')}.`,
    notaIncompleta.length > 0 && `Falta o número da nota ou o CNPJ da empresa: ${notaIncompleta.map(o => esc(o.numero)).join(', ')}.`,
    ...d.ordens.filter(o => o.nf_empresa && o.comercio > 0).map(o => `${esc(o.numero)} tem nota de serviço e também ${$(o.comercio)} em peças. Conferir se a nota inclui as peças.`),
    s.nivel === 'passou' && `A receita passou do teto em até 20%. Prazo para comunicar: ${s.prazo}.`,
    s.nivel === 'passou20' && `A receita passou do teto em mais de 20%. Prazo para comunicar: ${s.prazo}.`,
    emp === undefined && 'O titular ainda não informou se teve empregado.',
  ].filter(Boolean);

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>MEI ${ano} - documento para o contador</title><style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;font-size:12px;color:#1e293b;background:#fff;line-height:1.4}
#c{max-width:800px;margin:0 auto;padding:20px}h1{font-size:19px;color:#1d4ed8}h2{font-size:13px;color:#1d4ed8;margin:20px 0 6px;break-after:avoid}
.topo{border-bottom:3px solid #1d4ed8;padding-bottom:10px;margin-bottom:12px}.sub{color:#64748b;font-size:11px}
table{width:100%;border-collapse:collapse}.t th,.t td{border:1px solid #cbd5e1;padding:4px 7px;text-align:left}.t th{background:#f1f5f9}.t tfoot td{font-weight:bold;background:#eff6ff}
.t th.d,.t td.d{text-align:right;white-space:nowrap}tr{break-inside:avoid}tfoot{display:table-row-group}
.rot{color:#64748b;width:190px;padding:2px 0}.dest{border:2px solid #1d4ed8;border-radius:6px;padding:10px 14px;background:#eff6ff}.dest td{padding:4px 0;font-size:13px}.dest td:last-child{text-align:right;font-weight:bold}
.dest .tot td{border-top:2px solid #1d4ed8;font-size:16px;font-weight:bold;color:#1d4ed8;padding-top:7px}ul{padding-left:18px}li{margin:3px 0}
.rm{break-before:page;border-top:1px dashed #cbd5e1;margin-top:28px;padding-top:4px}.rm h2{text-align:center;color:#1e293b}.rm .sm td{font-weight:bold;background:#f8fafc}.rm .t th{text-align:left}.ass{display:flex;gap:16px;margin:14px 0}.ass p{flex:1;border:1px solid #cbd5e1;padding:6px 8px;height:64px}
#b{position:fixed;top:10px;right:10px;background:#1d4ed8;color:#fff;border:0;border-radius:6px;padding:10px 18px;font-size:14px;font-weight:bold;cursor:pointer}
@page{size:A4;margin:14mm}@media print{#b{display:none}#c{padding:0;max-width:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media screen and (max-width:700px){#c{padding-top:60px;overflow-x:auto}}
</style></head><body><button id="b" onclick="window.print()">Imprimir ou salvar em PDF</button><div id="c">
<div class="topo"><h1>Receita do MEI em ${ano}${parcial ? ' (parcial)' : ''}</h1>
<p class="sub">Documento para a Declaração Anual do MEI (DASN-SIMEI) · gerado em ${new Date().toLocaleString('pt-BR')}</p></div>

<table>${campo('Razão social', e.razao_social)}${campo('Nome fantasia', e.nome_fantasia)}${campo('CNPJ', e.cnpj)}${campo('Data de abertura do CNPJ', dataBR(d.abertura))}${campo('Endereço', e.endereco)}${campo('Contato', [e.telefone, e.email].filter(Boolean).join(' · '))}</table>

<h2>1. Valores para a declaração</h2>
<div class="dest"><table>
<tr><td>Receita de comércio (venda de peças e produtos)</td><td>${$(d.comercio)}</td></tr>
<tr><td>Receita de serviços</td><td>${$(d.servico)}</td></tr>
<tr class="tot"><td>Receita bruta total</td><td>${$(d.total)}</td></tr>
<tr><td>Teve empregado em ${ano}?</td><td>${emp === undefined ? 'a confirmar' : emp ? 'Sim' : 'Não'}</td></tr></table></div>
<p class="sub" style="margin-top:6px">Critério: data em que o serviço foi entregue, paga ou não. Já com os descontos dados ao cliente. Custos e taxas de cartão não foram abatidos. Do total, ${$(recebido)} já foram recebidos.</p>

<h2>2. Pontos para o contador conferir</h2>
${conferir.length ? `<ul>${conferir.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p>Nenhuma pendência encontrada no sistema.</p>'}

<h2>3. Teto do MEI</h2>
<p>Teto de ${ano}: <strong>${$(s.teto)}</strong>${s.proporcional ? ` (proporcional a ${s.meses} ${s.meses === 1 ? 'mês' : 'meses'})` : ''}. Usado: <strong>${s.pct.toFixed(1).replace('.', ',')}%</strong>. Limite com 20% de tolerância: ${$(s.tolerancia)}.</p>

<h2>4. Receita mês a mês</h2>
${tabela([['Mês'], ['Comércio', 1], ['Serviços', 1], ['Total', 1]], d.meses.map((m, i) => [MESES[i], $(m.comercio), $(m.servico), $(m.total)]), ['Total', $(d.comercio), $(d.servico), $(d.total)])}

<h2>5. Como foi recebido</h2>
${tabela([['Forma'], ['Quantidade', 1], ['Valor', 1]], d.formas.map(f => [esc(f.forma), f.qtd, $(f.total)]), ['Total', d.formas.reduce((t, f) => t + f.qtd, 0), $(d.total)])}

<h2>6. Serviços para empresas e notas fiscais</h2>
${d.clientes_cnpj.length ? tabela([['OS'], ['Empresa'], ['CNPJ'], ['Nota fiscal'], ['Recebido'], ['Valor', 1]], d.clientes_cnpj.map(o => [esc(o.numero), quem(o), esc(formatarCNPJ(o.nf_cnpj || o.cliente_doc)) || 'a informar',
  !o.nf_empresa ? 'não informada' : `${o.nf_numero ? `nº ${esc(o.nf_numero)}` : 'emitida, falta o número'}${o.nf_data ? `, ${dataBR(o.nf_data)}` : ''}`, o.a_receber ? 'a receber' : `${dataBR(o.pago_em)}, ${esc(o.forma_pagamento || 'forma não informada')}`, $(o.valor)])) : '<p>Nenhum serviço para empresa neste ano.</p>'}

<h2>7. Despesas anotadas no sistema</h2>
<p>Peças usadas nas OS: <strong>${$(d.custos.pecas)}</strong>. Outros custos das OS: <strong>${$(d.custos.servicos)}</strong>.${d.contas_fixas.length ? ` Contas do mês (valor atual): ${d.contas_fixas.map(c => `${esc(c.nome)} ${$(c.valor)}`).join(', ')}.` : ''}</p>
<p class="sub">Só para informação: não reduzem a receita bruta e podem não ter todas as compras da loja.</p>

<h2>8. O que levar junto</h2>
<ul><li>Extratos bancários de ${ano}: conta do CNPJ e conta do CPF, se ela recebeu dinheiro da loja.</li><li>Relatório da maquininha de cartão.</li><li>Comprovantes dos boletos mensais do MEI (DAS).</li><li>Notas fiscais emitidas e notas das peças compradas.</li>${relatorios ? '<li>Relatórios mensais das receitas brutas, no fim deste documento: assinar e guardar com as notas.</li>' : ''}${emp ? '<li>Folha de pagamento e documentos do empregado.</li>' : ''}</ul>

<h2>9. Lista completa</h2>
${tabela([['Data'], ['Origem'], ['Cliente ou descrição'], ['Recebido em'], ['Forma'], ['Comércio', 1], ['Serviços', 1], ['Total', 1]],
  [...d.ordens.map(o => ({ data: o.data, l: [dataBR(o.data), esc(o.numero), quem(o), o.a_receber ? 'a receber' : dataBR(o.pago_em), o.a_receber ? '—' : esc(o.forma_pagamento || 'Não informado'), $(o.comercio), $(o.servico), $(o.valor)] })),
   ...d.receitas.map(r => ({ data: r.data, l: [dataBR(r.data), 'Sem OS', esc(r.descricao), dataBR(r.data), esc(r.forma_pagamento || 'Não informado'), $(r.tipo === 'comercio' ? r.valor : 0), $(r.tipo === 'servico' ? r.valor : 0), $(r.valor)] }))]
    .sort((a, b) => a.data.localeCompare(b.data)).map(x => x.l),
  ['Total', '', '', '', '', $(d.comercio), $(d.servico), $(d.total)])}
<p class="sub" style="margin-top:16px">Controle interno da loja, feito com o que foi lançado no sistema. Não é documento fiscal e não substitui a declaração.</p>
${relatorios}
</div></body></html>`;
}

export function abrirDocumentoMEI(d, empresa) {
  const url = URL.createObjectURL(new Blob([montarDocumentoMEI(d, empresa)], { type: 'text/html;charset=utf-8' }));
  if (!window.open(url, '_blank')) {
    URL.revokeObjectURL(url);
    alert('O navegador bloqueou a janela do documento.\nPermita pop-ups para este site e tente de novo.');
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
