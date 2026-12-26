import { escaparTextos } from '../utils/escaparHtml';
import { fmt, STATUS_LABELS } from '../utils/api';
import { svgQR } from '../utils/qrcode';
import { taxaDaOS, textosTaxa, ehOrcamento, terminouSemReparo, VALIDADE_ORCAMENTO_DIAS } from '../utils/taxaBancada';
import { linkDaOS } from '../servidor/linkStatus';

/**
 * Gera a impressão completa da OS em uma nova aba.
 * @param {object} os    — dados da OS (com campos do cliente/equipamento)
 * @param {array}  itens — itens da OS
 * @param {object} empresa — dados da empresa (opcional, usa fallback se omitido)
 */
export async function imprimirOS(os, itens, empresa = {}) {
  // Link de acompanhamento → QR Code no cabeçalho (sem link, a folha sai sem QR)
  const link = await linkDaOS(os).then(i => i?.url || null).catch(() => null);
  // Textos digitados escapados (nome, problema, itens…): "<" não some e nada vira código na folha
  os = escaparTextos(os); empresa = escaparTextos(empresa || {}); itens = (itens || []).map(escaparTextos);

  // Análise Técnica (taxa de bancada) e orçamento (CDC, art. 40)
  const taxa = taxaDaOS(os), tx = textosTaxa(taxa);
  const orcamento = ehOrcamento(os);
  const soTaxa = taxa > 0 && terminouSemReparo(os);   // não aprovou, cancelou ou sem reparo: o reparo não é cobrado
  const recebida = Number(os.valor_analise) || 0;
  const linhaTotal = soTaxa ? ['TAXA DE BANCADA', recebida > 0 ? `${fmt.moeda(recebida)} (paga)` : 'Dispensada']
    : [orcamento ? 'TOTAL DO ORÇAMENTO' : 'TOTAL', fmt.moeda(os.valor_total)];
  const autorizacao = taxa > 0 && os.status === 'aberto'
    ? `Autorizo a análise técnica do equipamento. Fui informado(a) da taxa de bancada de ${tx.valor} e estou de acordo com as condições acima.`
    : 'Autorizo a execução do serviço conforme orçamento acima, estando ciente das condições e garantia descritas neste documento.';
  const caixa = (titulo, linhas) => `
  <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px 16px;margin-bottom:12px;background:#f8fafc;page-break-inside:avoid">
    <p style="font-size:11px;font-weight:bold;color:#1e293b;margin-bottom:4px">${titulo}</p>
    ${linhas.map(l => `<p style="font-size:12px;color:#334155;line-height:1.5">${l}</p>`).join('')}
  </div>`;

  // Logo: usa base64 da empresa → /logo.png (se empresa não tiver logo)
  const logoSrc = empresa?.logo || new URL('logo.png', document.baseURI).href;

  // Nome exibido no cabeçalho
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';

  // Linha de info da empresa (só exibe campos preenchidos)
  const infoEmpresa = [
    empresa?.cnpj              ? `CNPJ: ${empresa.cnpj}`                     : null,
    empresa?.inscricao_estadual ? `IE: ${empresa.inscricao_estadual}`         : null,
    empresa?.endereco          ? empresa.endereco                              : null,
    empresa?.telefone          ? `Tel: ${empresa.telefone}`                   : null,
    empresa?.email             ? empresa.email                                 : null,
  ].filter(Boolean);

  const linhaItens = (itens || []).map(item => `
    <tr>
      <td style="padding:5px 8px;border:1px solid #ccc">${item.descricao || ''}</td>
      <td style="padding:5px 8px;border:1px solid #ccc;text-align:center">${item.quantidade}</td>
      <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${fmt.moeda(item.valor_unitario)}</td>
      <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${fmt.moeda(item.valor_total)}</td>
    </tr>`).join('');

  const secao = (label, valor) => valor ? `
    <p style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#555;margin:14px 0 4px">${label}</p>
    <div style="border:1px solid #ccc;border-radius:4px;padding:8px 10px;font-size:13px;white-space:pre-wrap">${valor}</div>` : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8"/>
  <title>OS ${os.numero}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 13px; color: #1e293b; background: #fff; }
    #btn-imprimir {
      position: fixed; top: 10px; right: 10px; z-index: 999;
      background: #1d4ed8; color: #fff; border: none; border-radius: 6px;
      padding: 10px 20px; font-size: 14px; font-weight: bold; cursor: pointer;
    }
    #btn-imprimir:hover { background: #1e40af; }
    #conteudo { padding: 20px; max-width: 800px; margin: 0 auto; }
    @media print {
      #btn-imprimir { display: none !important; }
      #conteudo { padding: 0; }
    }
  </style>
</head>
<body>

<button id="btn-imprimir" onclick="window.print()">🖨️ Imprimir</button>

<div id="conteudo">

  <!-- Cabeçalho: tabela simples, sem flex -->
  <table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:3px solid #1d4ed8;padding-bottom:12px;margin-bottom:14px">
    <tr>
      <td style="vertical-align:middle">
        <table cellpadding="0" cellspacing="0">
          <tr>
            <td style="vertical-align:middle;padding-right:12px">
              <img src="${logoSrc}" width="90" height="90"
                   style="border-radius:50%;object-fit:contain;display:block"
                   onerror="this.style.display='none'"/>
            </td>
            <td style="vertical-align:middle">
              <p style="font-size:22px;font-weight:900;color:#1d4ed8;line-height:1;letter-spacing:1px">${nomeEmpresa}</p>
              ${empresa?.segmento ? `<p style="font-size:12px;color:#64748b;margin-top:4px">${empresa.segmento}</p>` : ''}
              ${infoEmpresa.map(l => `<p style="font-size:11px;color:#64748b;margin-top:2px">${l}</p>`).join('')}
            </td>
          </tr>
        </table>
      </td>
      <td style="text-align:right;vertical-align:middle">
        <p style="font-size:18px;font-weight:bold">OS: <span style="color:#1d4ed8">${os.numero}</span></p>
        <p style="font-size:11px;color:#64748b;margin-top:3px">Status: <strong>${STATUS_LABELS[os.status] || os.status}</strong></p>
      </td>
      ${link ? `<td style="width:96px;text-align:center;vertical-align:middle;padding-left:12px">
        <div style="display:inline-block">${svgQR(link, { tamanho: 84 })}</div>
        <p style="font-size:9px;color:#64748b;margin-top:2px;line-height:1.2">Acompanhe pelo<br/>celular</p>
      </td>` : ''}
    </tr>
  </table>

  <!-- Datas / Técnico -->
  <table width="100%" cellpadding="0" cellspacing="0"
         style="background:#f8fafc;padding:8px 12px;margin-bottom:14px;border-radius:4px;font-size:12px">
    <tr>
      <td style="padding:2px 10px 2px 0"><strong>Entrada:</strong> ${fmt.dataHora(os.data_entrada)}</td>
      <td style="padding:2px 10px"><strong>Previsão de entrega:</strong> ${os.data_previsao ? fmt.data(os.data_previsao) : '—'}</td>
      ${os.data_saida ? `<td style="padding:2px 10px"><strong>Saída:</strong> ${fmt.dataHora(os.data_saida)}</td>` : '<td></td>'}
      <td style="padding:2px 0 2px 10px"><strong>Técnico:</strong> ${os.tecnico_nome || '—'}</td>
    </tr>
  </table>

  <!-- Cliente / Equipamento lado a lado (tabela) -->
  <table width="100%" cellpadding="0" cellspacing="8" style="margin-bottom:14px">
    <tr>
      <td width="50%" style="border:1px solid #e2e8f0;border-radius:6px;padding:12px;vertical-align:top">
        <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#64748b;margin-bottom:6px;letter-spacing:.06em">CLIENTE</p>
        <p style="font-weight:bold;font-size:14px;margin-bottom:4px">${os.cliente_nome || '—'}</p>
        ${os.cliente_telefone ? `<p style="font-size:12px;margin-bottom:2px">Tel: ${os.cliente_telefone}</p>` : ''}
        ${os.cliente_email    ? `<p style="font-size:12px;margin-bottom:2px">Email: ${os.cliente_email}</p>` : ''}
        ${os.cliente_cpf_cnpj ? `<p style="font-size:12px;margin-bottom:2px">CPF/CNPJ: ${os.cliente_cpf_cnpj}</p>` : ''}
        ${os.logradouro ? `<p style="font-size:11px;color:#64748b">${os.logradouro}${os.end_numero ? ', '+os.end_numero : ''} — ${os.bairro||''}, ${os.cidade||''}/${os.estado||''}</p>` : ''}
      </td>
      <td width="8"></td>
      <td width="50%" style="border:1px solid #e2e8f0;border-radius:6px;padding:12px;vertical-align:top">
        <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#64748b;margin-bottom:6px;letter-spacing:.06em">EQUIPAMENTO</p>
        <p style="font-weight:bold;font-size:14px;margin-bottom:4px">${os.equip_tipo||''} ${os.equip_marca||''} ${os.equip_modelo||''}</p>
        ${os.numero_serie ? `<p style="font-size:12px;margin-bottom:2px">S/N: ${os.numero_serie}</p>` : ''}
        ${os.imei         ? `<p style="font-size:12px;margin-bottom:2px">IMEI: ${os.imei}</p>` : ''}
        ${os.cor          ? `<p style="font-size:12px;margin-bottom:2px">Cor: ${os.cor}</p>` : ''}
        ${os.acessorios   ? `<p style="font-size:12px;margin-bottom:2px">Acessórios: ${os.acessorios}</p>` : ''}
        <p style="font-size:11px;color:#64748b;margin-top:4px">
          Tela: <strong>${os.condicao_tela||'—'}</strong> &nbsp;
          Carcaça: <strong>${os.condicao_carcaca||'—'}</strong> &nbsp;
          Bateria: <strong>${os.condicao_bateria||'—'}</strong>
        </p>
      </td>
    </tr>
  </table>

  ${secao('PROBLEMA RELATADO PELO CLIENTE', os.problema_descrito)}
  ${secao('DIAGNÓSTICO TÉCNICO', os.diagnostico)}
  ${secao('SOLUÇÃO APLICADA', os.solucao)}

  <!-- Peças e Serviços -->
  ${linhaItens && !soTaxa ? `
  <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#64748b;letter-spacing:.06em;margin:14px 0 6px">${orcamento ? 'PEÇAS E SERVIÇOS DO ORÇAMENTO' : 'PEÇAS E SERVIÇOS UTILIZADOS'}</p>
  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
    <thead>
      <tr style="background:#f1f5f9">
        <th style="text-align:left;padding:6px 8px;border:1px solid #ccc">Descrição</th>
        <th style="text-align:center;padding:6px 8px;border:1px solid #ccc;width:55px">Qtd</th>
        <th style="text-align:right;padding:6px 8px;border:1px solid #ccc;width:90px">Vl. Unit.</th>
        <th style="text-align:right;padding:6px 8px;border:1px solid #ccc;width:90px">Total</th>
      </tr>
    </thead>
    <tbody>${linhaItens}</tbody>
  </table>` : ''}

  <!-- Totais (tabela alinhada à direita) -->
  <table cellpadding="0" cellspacing="0" align="right" style="margin:14px 0 20px;font-size:12px;min-width:220px;border-collapse:collapse">
    ${soTaxa ? '' : `<tr>
      <td style="padding:4px 10px;color:#64748b">Peças e Serviços:</td>
      <td style="padding:4px 10px;text-align:right">${fmt.moeda(os.valor_pecas)}</td>
    </tr>
    <tr>
      <td style="padding:4px 10px;color:#64748b">Mão de Obra:</td>
      <td style="padding:4px 10px;text-align:right">${fmt.moeda(os.valor_mao_obra)}</td>
    </tr>
    ${(os.desconto > 0) ? `
    <tr>
      <td style="padding:4px 10px;color:#dc2626">Desconto:</td>
      <td style="padding:4px 10px;text-align:right;color:#dc2626">- ${fmt.moeda(os.desconto)}</td>
    </tr>` : ''}
    ${(os.cupom_codigo && os.valor_cupom > 0) ? `
    <tr>
      <td style="padding:4px 10px;color:#059669">Cupom ${os.cupom_codigo}:</td>
      <td style="padding:4px 10px;text-align:right;color:#059669">- ${fmt.moeda(os.valor_cupom)}</td>
    </tr>` : ''}`}
    <tr style="border-top:2px solid #1d4ed8;background:#eff6ff">
      <td style="padding:7px 10px;font-weight:900;font-size:14px;color:#1d4ed8">${linhaTotal[0]}</td>
      <td style="padding:7px 10px;text-align:right;font-weight:900;font-size:16px;color:#1d4ed8">${linhaTotal[1]}</td>
    </tr>
  </table>

  <br style="clear:both"/>

  ${os.forma_pagamento && !orcamento ? `<p style="font-size:12px;color:#475569;margin-bottom:20px">Forma de Pagamento: <strong>${os.forma_pagamento}</strong></p>` : ''}

  ${taxa > 0 ? caixa(tx.titulo, soTaxa
    ? [recebida > 0 ? 'O reparo não foi realizado. Foi cobrada somente a taxa de bancada, combinada antes da análise.' : 'O reparo não foi realizado e a taxa de bancada foi dispensada. Nada foi cobrado.']
    : [`${Number(os.valor_total) > 0 ? `<strong>${tx.incluida}</strong> ` : ''}${tx.quandoInclui}`, tx.quandoPaga, tx.ciente]) : ''}
  ${orcamento ? caixa('CONDIÇÕES DO ORÇAMENTO', [
    `Início do serviço: após a aprovação do cliente. Previsão de término: ${os.data_previsao ? fmt.data(os.data_previsao) : 'a combinar'}.`,
    `Forma de pagamento: ${os.forma_pagamento || 'a combinar'}.`,
    `Validade: ${VALIDADE_ORCAMENTO_DIAS} dias a partir do recebimento pelo cliente (CDC, art. 40, § 1º).`,
    ...(taxa > 0 ? [`<strong>Se aprovar:</strong> paga ${fmt.moeda(os.valor_total)} no total, com o reparo feito. <strong>Se não aprovar:</strong> paga só a taxa de bancada de ${tx.valor}.`] : []),
  ]) : ''}

  ${soTaxa ? '' : `<!-- Autorização -->
  <div style="border:1px solid #e2e8f0;border-radius:6px;padding:12px 16px;margin-top:24px;margin-bottom:10px;background:#f8fafc">
    <p style="font-size:12px;font-style:italic;color:#334155;text-align:center">
      "${autorizacao}"
    </p>
  </div>

  <!-- Garantia -->
  <div style="border:1px solid #dbeafe;border-radius:6px;padding:10px 16px;margin-bottom:20px;background:#eff6ff">
    <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#1d4ed8;letter-spacing:.06em;margin-bottom:4px">GARANTIA</p>
    <p style="font-size:10.5px;color:#475569;line-height:1.55">
      Garantia de 90 dias conforme o Código de Defesa do Consumidor (Art. 26, II), válida para o serviço realizado e peças substituídas.
      Não cobre danos decorrentes de mau uso, quedas, líquidos, surtos elétricos ou intervenção de terceiros, conforme Art. 14, §3º.
    </p>
  </div>

  `}
  <!-- Assinaturas -->
  <table width="100%" cellpadding="0" cellspacing="0"
         style="border-top:1px solid #e2e8f0;margin-top:10px;padding-top:14px">
    <tr>
      <td width="45%" style="text-align:center;padding-top:44px">
        <div style="border-top:1px solid #94a3b8;padding-top:6px">
          <p style="font-size:11px;color:#64748b">Assinatura do Técnico</p>
          <p style="font-size:11px;color:#94a3b8;margin-top:2px">${os.tecnico_nome || ''}</p>
        </div>
      </td>
      <td width="10%"></td>
      <td width="45%" style="text-align:center;padding-top:44px">
        <div style="border-top:1px solid #94a3b8;padding-top:6px">
          <p style="font-size:11px;color:#64748b">Assinatura do Cliente</p>
          <p style="font-size:11px;color:#94a3b8;margin-top:2px">${os.cliente_nome || ''}</p>
        </div>
      </td>
    </tr>
  </table>

  <p style="text-align:center;font-size:10px;color:#cbd5e1;margin-top:20px">
    ${nomeEmpresa} — Sistema de Gestão de Assistência Técnica
  </p>

</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const novaAba = window.open(url, '_blank');

  if (!novaAba) {
    URL.revokeObjectURL(url);
    alert('Popup bloqueado pelo navegador.\nClique no ícone de popup na barra de endereço e permita para este site.');
    return;
  }

  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
