import { escaparTextos } from '../utils/escaparHtml';
import { fmt, parseSQLiteDate } from '../utils/api';
import { taxaDaOS, textosTaxa } from '../utils/taxaBancada';
import { valorPorExtenso } from '../utils/extenso';

/**
 * Recibo de pagamento da OS (A4), no mesmo visual da impressão da OS.
 * Texto conforme Código Civil, arts. 319 e 320 (quitação: valor, espécie da dívida,
 * devedor, tempo e lugar do pagamento e assinatura de quem recebe).
 * Recibo NÃO é documento fiscal — o aviso sai no rodapé.
 */
export function imprimirRecibo(os, itens, empresa = {}) {
  // Textos digitados escapados (nome, problema, itens…): "<" não some e nada vira código na folha
  os = escaparTextos(os); empresa = escaparTextos(empresa || {}); itens = (itens || []).map(escaparTextos);
  // Sem reparo: o recibo é só da análise cobrada (o valor do conserto que ficou na OS não foi pago)
  // Cancelada com taxa de bancada recebida (Análise Técnica): recibo só da taxa
  const taxa = taxaDaOS(os);
  const soAnalise = os.status === 'sem_reparo' || (os.status === 'cancelado' && taxa > 0);
  const total = soAnalise ? (Number(os.valor_analise) || 0) : (Number(os.valor_total) || 0);

  if (os.status === 'orcamento' || (os.status === 'cancelado' && !soAnalise)) {
    alert('Não há recibo para OS em orçamento ou cancelada.');
    return;
  }
  if (total <= 0) {
    alert(taxa > 0 && soAnalise ? 'A taxa de bancada desta OS foi dispensada — não há valor a dar recibo.' : os.status === 'sem_reparo'
      ? 'Esta OS sem reparo não tem valor de análise cobrado — não há valor a dar recibo.\nSe cobrou a análise, lance o valor em "Cobrado pela análise" na OS.'
      : 'Esta OS está com valor total R$ 0,00 — não há valor a dar recibo.');
    return;
  }
  if (os.status === 'aguardando_pagamento' &&
      !confirm('Esta OS ainda está "Aguardando pagamento".\nO recibo declara que o valor FOI RECEBIDO. Emitir mesmo assim?')) {
    return;
  }

  const logoSrc = empresa?.logo || new URL('logo.png', document.baseURI).href;
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  const razaoSocial = empresa?.razao_social || nomeEmpresa;

  const infoEmpresa = [
    empresa?.cnpj              ? `CNPJ: ${empresa.cnpj}`             : null,
    empresa?.inscricao_estadual ? `IE: ${empresa.inscricao_estadual}` : null,
    empresa?.endereco          ? empresa.endereco                      : null,
    empresa?.telefone          ? `Tel: ${empresa.telefone}`           : null,
    empresa?.email             ? empresa.email                         : null,
  ].filter(Boolean);

  // Data do pagamento: saída da OS (quando foi encerrada) ou hoje
  const dataPagto = parseSQLiteDate(os.data_saida) || new Date();
  const dataExtenso = dataPagto.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

  const equipamento = [os.equip_tipo, os.equip_marca, os.equip_modelo].map(v => (v || '').trim()).filter(Boolean).join(' ');
  const docCliente = os.cliente_cpf_cnpj ? `, inscrito(a) no CPF/CNPJ sob o nº <strong>${os.cliente_cpf_cnpj}</strong>` : '';
  const semReparo = soAnalise;
  const desfecho = os.status === 'cancelado' ? 'orçamento não aprovado / serviço cancelado' : 'equipamento devolvido sem reparo';
  const referente = semReparo
    ? `${taxa > 0 ? 'taxa de bancada (análise técnica / diagnóstico)' : 'análise técnica / diagnóstico'} (${desfecho})`
    : 'prestação de serviço de assistência técnica';

  const linhaItens = (soAnalise ? [] : (itens || [])).map(item => `
    <tr>
      <td style="padding:5px 8px;border:1px solid #ccc">${item.descricao || ''}</td>
      <td style="padding:5px 8px;border:1px solid #ccc;text-align:center">${item.quantidade}</td>
      <td style="padding:5px 8px;border:1px solid #ccc;text-align:right">${fmt.moeda(item.valor_total)}</td>
    </tr>`).join('');

  const linhaTotal = (label, valor, cor = '#64748b') => `
    <tr>
      <td style="padding:4px 10px;color:${cor}">${label}</td>
      <td style="padding:4px 10px;text-align:right;color:${cor === '#64748b' ? '#1e293b' : cor}">${valor}</td>
    </tr>`;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8"/>
  <title>Recibo ${os.numero}</title>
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

  <!-- Cabeçalho (igual ao da OS) -->
  <table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:3px solid #1d4ed8;padding-bottom:12px;margin-bottom:18px">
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
        <p style="font-size:24px;font-weight:900;color:#1d4ed8;letter-spacing:2px">RECIBO</p>
        <p style="font-size:12px;color:#64748b;margin-top:3px">Referente à OS <strong style="color:#1d4ed8">${os.numero}</strong></p>
      </td>
    </tr>
  </table>

  <!-- Valor em destaque -->
  <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:18px">
    <tr>
      <td></td>
      <td style="text-align:right">
        <span style="display:inline-block;border:2px solid #1d4ed8;background:#eff6ff;border-radius:6px;padding:8px 18px;font-size:20px;font-weight:900;color:#1d4ed8">
          VALOR: ${fmt.moeda(total)}
        </span>
      </td>
    </tr>
  </table>

  <!-- Declaração de quitação -->
  <div style="border:1px solid #e2e8f0;border-radius:6px;padding:16px 18px;background:#f8fafc;font-size:14px;line-height:1.8;text-align:justify">
    Recebi(emos) de <strong>${os.cliente_nome || '________________________________'}</strong>${docCliente},
    a importância de <strong>${fmt.moeda(total)}</strong> (<em>${valorPorExtenso(total)}</em>),
    referente à ${referente}, conforme Ordem de Serviço nº <strong>${os.numero}</strong>${equipamento ? `, no equipamento <strong>${equipamento}</strong>` : ''}${os.numero_serie ? ` (S/N ${os.numero_serie})` : ''}${os.imei ? ` (IMEI ${os.imei})` : ''}${os.forma_pagamento ? `, pago por meio de <strong>${os.forma_pagamento}</strong>` : ''}.
    <br/><br/>
    Pelo que damos plena, geral e irrevogável quitação do valor acima, para nada mais reclamar a esse título,
    nos termos dos arts. 319 e 320 do Código Civil (Lei nº 10.406/2002).
  </div>

  <!-- Discriminação -->
  ${linhaItens ? `
  <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#64748b;letter-spacing:.06em;margin:18px 0 6px">DISCRIMINAÇÃO</p>
  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
    <thead>
      <tr style="background:#f1f5f9">
        <th style="text-align:left;padding:6px 8px;border:1px solid #ccc">Descrição</th>
        <th style="text-align:center;padding:6px 8px;border:1px solid #ccc;width:55px">Qtd</th>
        <th style="text-align:right;padding:6px 8px;border:1px solid #ccc;width:100px">Total</th>
      </tr>
    </thead>
    <tbody>${linhaItens}</tbody>
  </table>` : ''}

  <table cellpadding="0" cellspacing="0" align="right" style="margin:14px 0 20px;font-size:12px;min-width:240px;border-collapse:collapse">
    ${semReparo ? linhaTotal(taxa > 0 ? 'Taxa de bancada:' : 'Análise técnica:', fmt.moeda(total)) : `
    ${linhaTotal('Peças e Serviços:', fmt.moeda(os.valor_pecas))}
    ${linhaTotal('Mão de Obra:', fmt.moeda(os.valor_mao_obra))}
    ${os.desconto > 0 ? linhaTotal('Desconto:', `- ${fmt.moeda(os.desconto)}`, '#dc2626') : ''}
    ${(os.cupom_codigo && os.valor_cupom > 0) ? linhaTotal(`Cupom ${os.cupom_codigo}:`, `- ${fmt.moeda(os.valor_cupom)}`, '#059669') : ''}`}
    <tr style="border-top:2px solid #1d4ed8;background:#eff6ff">
      <td style="padding:7px 10px;font-weight:900;font-size:14px;color:#1d4ed8">TOTAL PAGO</td>
      <td style="padding:7px 10px;text-align:right;font-weight:900;font-size:16px;color:#1d4ed8">${fmt.moeda(total)}</td>
    </tr>
  </table>

  <br style="clear:both"/>
  ${taxa > 0 && !semReparo ? `<p style="font-size:11px;color:#475569;text-align:right;margin-bottom:12px">${textosTaxa(taxa).incluida}</p>` : ''}

  <!-- Garantia (só quando houve reparo) -->
  ${semReparo ? `
  <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px 16px;margin:6px 0 20px;background:#f8fafc">
    <p style="font-size:10.5px;color:#475569;line-height:1.55">
      Equipamento devolvido ao cliente <strong>sem reparo</strong>. O valor acima refere-se exclusivamente à análise técnica / diagnóstico realizado.
    </p>
  </div>` : `
  <div style="border:1px solid #dbeafe;border-radius:6px;padding:10px 16px;margin:6px 0 20px;background:#eff6ff">
    <p style="font-size:9px;font-weight:bold;text-transform:uppercase;color:#1d4ed8;letter-spacing:.06em;margin-bottom:4px">GARANTIA</p>
    <p style="font-size:10.5px;color:#475569;line-height:1.55">
      Garantia de 90 dias, contados da entrega do equipamento, conforme o Código de Defesa do Consumidor (Lei nº 8.078/1990, art. 26, II),
      válida para o serviço realizado e peças substituídas. Não cobre danos decorrentes de mau uso, quedas, líquidos,
      surtos elétricos ou intervenção de terceiros (art. 14, §3º). Guarde este recibo: ele comprova o pagamento e a data do serviço.
    </p>
  </div>`}

  <!-- Local e data -->
  <p style="font-size:13px;margin-top:10px;text-align:right">
    ${empresa?.endereco ? `${empresa.endereco}, ` : '______________________, '}${dataExtenso}.
  </p>

  <!-- Assinatura de quem recebe -->
  <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">
    <tr>
      <td width="25%"></td>
      <td width="50%" style="text-align:center;padding-top:60px">
        <div style="border-top:1px solid #94a3b8;padding-top:6px">
          <p style="font-size:12px;font-weight:bold;color:#334155">${razaoSocial}</p>
          ${empresa?.cnpj ? `<p style="font-size:11px;color:#64748b;margin-top:2px">CNPJ: ${empresa.cnpj}</p>` : ''}
          <p style="font-size:11px;color:#94a3b8;margin-top:2px">Assinatura do emitente (recebedor)</p>
        </div>
      </td>
      <td width="25%"></td>
    </tr>
  </table>

  <p style="text-align:center;font-size:10px;color:#64748b;margin-top:28px">
    Este recibo comprova o pagamento, mas não substitui a Nota Fiscal (documento fiscal).
  </p>
  <p style="text-align:center;font-size:10px;color:#cbd5e1;margin-top:6px">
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
