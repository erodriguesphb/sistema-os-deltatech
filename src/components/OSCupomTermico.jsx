/**
 * OSCupomTermico.jsx
 * Modal de preview + impressão do cupom térmico (bobina 57/58mm ou 80mm)
 *
 * Modos de impressão disponíveis:
 *  1. Bluetooth (Web Bluetooth API) → Chrome/Edge Android e Desktop
 *  2. Sistema   (window.print)      → Todos os dispositivos, inclusive iPhone/iPad
 *
 * Sem opção USB: a POS80 é instalada no Windows como impressora (porta USB001),
 * não como porta COM, então a Web Serial API não a enxerga. USB usa "Sistema".
 */

import { useEffect, useState } from 'react';
import { svgQR } from '../utils/qrcode';
import { linkDaOS } from '../servidor/linkStatus';
import CodigoBarras, { svgCodigoBarras } from './CodigoBarras';
import { X, Bluetooth, Printer, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { fmt, STATUS_LABELS, parseSQLiteDate } from '../utils/api';
import {
  BOBINAS,
  buildReceipt,
  carregarBobina,
  connectBluetooth,
  salvarBobina,
  supports,
} from '../utils/escpos';

// Escapa texto digitado pelo usuário antes de inserir no HTML de impressão
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const moedaHtml = (v) => 'R$' + parseFloat(v || 0).toFixed(2).replace('.', ',');

// Tipografia da impressão via sistema, por bobina.
// Fonte sem serifa em negrito + preto puro: o driver da térmica converte tudo
// para preto/branco, e fonte fina (Courier) ou cinza vira pontilhado apagado.
const ESTILO_IMPRESSAO = {
  '58': { base: 8.5, titulo: 10.5, pequeno: 7.5, logoMm: 26 },
  '80': { base: 10,  titulo: 12.5, pequeno: 8.5, logoMm: 32 },
};

// Logo do cupom: versão preto e branco puro (sem cinza, que sai pontilhado na térmica).
// Já traz o nome da empresa, por isso o cabeçalho não repete o nome em texto.
const LOGO_CUPOM = 'logo-cupom.png';

// Largura do preview em px, proporcional à área útil da bobina
const PREVIEW_PX = { '58': 220, '80': 310 };

// ---------------------------------------------------------------------------
// Helpers de formatação (usados só no preview visual)
// ---------------------------------------------------------------------------
// parseSQLiteDate corrige o fuso: data_entrada vem em UTC do SQLite e a previsão
// é só data (sem ele, a hora saía 3h adiantada e a previsão um dia antes).
const fmtData = (d) => {
  if (!d) return '—';
  try { return parseSQLiteDate(d).toLocaleDateString('pt-BR'); } catch { return d; }
};

function fmtDataHora(d) {
  if (!d) return '—';
  try {
    return parseSQLiteDate(d).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return d; }
}

// ---------------------------------------------------------------------------
// Ícone oficial do WhatsApp (SVG inline — não depende de library)
// ---------------------------------------------------------------------------
const WhatsAppIcon = ({ size = 18 }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);

// ---------------------------------------------------------------------------
// Limpa telefone e normaliza para formato wa.me (com código do Brasil)
// ---------------------------------------------------------------------------
function limparTelefoneWhatsApp(tel) {
  if (!tel) return '';
  let digits = String(tel).replace(/\D/g, '');
  // Se tiver 10 ou 11 dígitos (DDD + número) e não começar com 55, adiciona
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    digits = '55' + digits;
  }
  return digits;
}

// ---------------------------------------------------------------------------
// Monta texto do cupom formatado para WhatsApp (*negrito*, _itálico_)
// ---------------------------------------------------------------------------
function montarTextoWhatsApp(os, itens, empresa) {
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB';
  const L = [];

  L.push(`*${nomeEmpresa}*`);
  if (empresa?.segmento) L.push(empresa.segmento);
  if (empresa?.telefone) L.push(`Tel: ${empresa.telefone}`);
  if (empresa?.endereco) L.push(empresa.endereco);
  L.push('━━━━━━━━━━━━━━━━');

  L.push(`*ORDEM DE SERVIÇO ${os.numero}*`);
  L.push(`Entrada: ${fmtDataHora(os.data_entrada)}`);
  if (os.data_previsao) L.push(`Previsão: ${fmtData(os.data_previsao)}`);
  if (os.tecnico_nome)  L.push(`Técnico: ${os.tecnico_nome}`);
  L.push('');

  L.push('*CLIENTE*');
  L.push(os.cliente_nome || '—');
  if (os.cliente_telefone) L.push(`Tel: ${os.cliente_telefone}`);
  L.push('');

  L.push('*EQUIPAMENTO*');
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ');
  L.push(equip || '—');
  if (os.numero_serie) L.push(`S/N: ${os.numero_serie}`);
  if (os.imei)         L.push(`IMEI: ${os.imei}`);
  L.push('');

  if (os.problema_descrito) {
    L.push('*PROBLEMA RELATADO*');
    L.push(os.problema_descrito);
    L.push('');
  }

  if (os.solucao) {
    L.push('*SOLUÇÃO APLICADA*');
    L.push(os.solucao);
    L.push('');
  }

  if (itens?.length > 0) {
    L.push('*PEÇAS E SERVIÇOS*');
    itens.forEach(item => {
      L.push(`• ${item.descricao || '?'} x${item.quantidade} — ${fmt.moeda(item.valor_total)}`);
    });
    L.push('');
  }

  if (parseFloat(os.valor_pecas)    > 0) L.push(`Peças/Serviços: ${fmt.moeda(os.valor_pecas)}`);
  if (parseFloat(os.valor_mao_obra) > 0) L.push(`Mão de Obra: ${fmt.moeda(os.valor_mao_obra)}`);
  if (parseFloat(os.desconto)       > 0) L.push(`Desconto: -${fmt.moeda(os.desconto)}`);
  if (os.cupom_codigo && parseFloat(os.valor_cupom) > 0) L.push(`Cupom ${os.cupom_codigo}: -${fmt.moeda(os.valor_cupom)}`);
  L.push(`*TOTAL: ${os.status === 'orcamento' ? 'GRÁTIS (orçamento)' : fmt.moeda(os.valor_total)}*`);
  if (os.forma_pagamento) L.push(`Pagamento: ${os.forma_pagamento}`);
  L.push('');

  if (os.cupom_fidelidade) {
    L.push(`🎁 *VOLTE E GANHE ${os.cupom_fidelidade.texto}*`);
    L.push(`Cupom: *${os.cupom_fidelidade.codigo}* — válido até ${os.cupom_fidelidade.validade_br}`);
    L.push('');
  }

  L.push('_Garantia: 90 dias (Art. 26 CDC)_');
  L.push(`Obrigado pela preferência!`);
  L.push(`*${nomeEmpresa}*`);

  return L.join('\n');
}

// ---------------------------------------------------------------------------
// Componente de preview visual do cupom (simula papel térmico)
// ---------------------------------------------------------------------------
function PreviewCupom({ os, itens, empresa = {}, bobina = '58' }) {
  const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB';

  const linha = (l, r, bold = false) => (
    <div key={l} style={{ display: 'flex', justifyContent: 'space-between', margin: '1px 0', fontWeight: bold ? 700 : 400 }}>
      <span>{l}</span><span>{r}</span>
    </div>
  );
  const divider = (c = '─') => (
    <div style={{ borderTop: '1px dashed #999', margin: '5px 0' }} />
  );
  const sec = (title) => (
    <div style={{ fontWeight: 700, marginTop: 4 }}>{title}</div>
  );

  return (
    <div style={{
      width: PREVIEW_PX[bobina] || 220, fontFamily: '"Courier New", Courier, monospace',
      fontSize: bobina === '80' ? 12 : 11, lineHeight: 1.5, color: '#111', background: '#fff',
      padding: '12px 10px', margin: '0 auto',
      boxShadow: '0 2px 12px rgba(0,0,0,.15)',
      borderRadius: 4,
    }}>
      {/* Cabeçalho */}
      <div style={{ textAlign: 'center', marginBottom: 4 }}>
        <img src={LOGO_CUPOM} alt={nomeEmpresa} style={{ width: '55%', height: 'auto', display: 'inline-block' }} />
      </div>
      {empresa?.segmento && <div style={{ textAlign: 'center', fontSize: 10, color: '#555' }}>{empresa.segmento}</div>}
      {empresa?.telefone && <div style={{ textAlign: 'center', fontSize: 10, color: '#555' }}>Tel: {empresa.telefone}</div>}
      {empresa?.email    && <div style={{ textAlign: 'center', fontSize: 10, color: '#555' }}>{empresa.email}</div>}
      <div style={{ borderTop: '2px solid #111', margin: '5px 0' }} />

      {/* OS */}
      <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 12 }}>OS: {os.numero}</div>
      {linha('Entrada:', fmtDataHora(os.data_entrada))}
      {os.data_previsao && linha('Previsão:', fmtData(os.data_previsao))}
      {os.tecnico_nome  && linha('Técnico:', os.tecnico_nome)}
      {divider()}

      {/* Cliente */}
      {sec('CLIENTE')}
      <div>{os.cliente_nome || '—'}</div>
      {os.cliente_telefone && <div>Tel: {os.cliente_telefone}</div>}
      {divider()}

      {/* Equipamento */}
      {sec('EQUIPAMENTO')}
      <div>{[os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ') || '—'}</div>
      {os.numero_serie && <div>S/N: {os.numero_serie}</div>}
      {os.imei          && <div>IMEI: {os.imei}</div>}
      {divider()}

      {/* Problema */}
      {os.problema_descrito && (
        <>
          {sec('PROBLEMA RELATADO')}
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{os.problema_descrito}</div>
          {divider()}
        </>
      )}

      {/* Solução */}
      {os.solucao && (
        <>
          {sec('SOLUÇÃO APLICADA')}
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{os.solucao}</div>
          {divider()}
        </>
      )}

      {/* Itens */}
      {itens.length > 0 && (
        <>
          {sec('PEÇAS E SERVIÇOS')}
          {itens.map((item, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
              <span style={{ flex: 1, marginRight: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.descricao || '?'} x{item.quantidade}
              </span>
              <span style={{ flexShrink: 0 }}>{fmt.moeda(item.valor_total)}</span>
            </div>
          ))}
          {divider()}
        </>
      )}

      {/* Totais */}
      {parseFloat(os.valor_pecas)   > 0 && linha('Peças/Serviços:', fmt.moeda(os.valor_pecas))}
      {parseFloat(os.valor_mao_obra) > 0 && linha('Mão de Obra:', fmt.moeda(os.valor_mao_obra))}
      {parseFloat(os.desconto)       > 0 && linha('Desconto:', '-' + fmt.moeda(os.desconto))}
      {os.cupom_codigo && parseFloat(os.valor_cupom) > 0 && linha(`Cupom ${os.cupom_codigo}:`, '-' + fmt.moeda(os.valor_cupom))}
      <div style={{ borderTop: '1px solid #111', margin: '4px 0' }} />
      {linha('TOTAL:', os.status === 'orcamento' ? 'GRÁTIS (orçamento)' : fmt.moeda(os.valor_total), true)}
      {os.forma_pagamento && linha('Pagamento:', os.forma_pagamento)}
      <div style={{ borderTop: '2px solid #111', margin: '5px 0' }} />

      {/* Volte e ganhe (cupom de fidelidade gerado na entrega) */}
      {os.cupom_fidelidade && (
        <div style={{ border: '2px dashed #111', borderRadius: 4, padding: '4px 6px', margin: '4px 0 6px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700 }}>VOLTE E GANHE {os.cupom_fidelidade.texto}</div>
          <div style={{ fontWeight: 900, fontSize: 15, letterSpacing: 1, margin: '2px 0' }}>{os.cupom_fidelidade.codigo}</div>
          <CodigoBarras valor={os.cupom_fidelidade.codigo} altura={36} modulo={1.2} style={{ maxWidth: '100%', height: 'auto', display: 'block', margin: '2px auto' }} />
          <div style={{ fontSize: 10 }}>Válido até {os.cupom_fidelidade.validade_br}</div>
        </div>
      )}

      {/* QR Code do link de acompanhamento */}
      {os.link_acompanhamento && (
        <div style={{ textAlign: 'center', margin: '2px 0 6px' }}>
          <div style={{ fontWeight: 700 }}>ACOMPANHE SEU APARELHO</div>
          <div style={{ display: 'flex', justifyContent: 'center', margin: '3px 0' }} dangerouslySetInnerHTML={{ __html: svgQR(os.link_acompanhamento, { tamanho: 112 }) }} />
          <div style={{ fontSize: 10 }}>Aponte a câmera do celular</div>
          <div style={{ borderTop: '2px solid #111', margin: '5px 0 0' }} />
        </div>
      )}

      {/* Rodapé */}
      <div style={{ textAlign: 'center', fontSize: 10, color: '#555' }}>Garantia: 90 dias (Art. 26 CDC)</div>
      <div style={{ textAlign: 'center', fontWeight: 700, marginTop: 4 }}>Obrigado!</div>
      <div style={{ textAlign: 'center', fontWeight: 700 }}>{nomeEmpresa}</div>

      {/* Marcas de corte */}
      <div style={{ borderTop: '1px dashed #aaa', marginTop: 10, paddingTop: 4, textAlign: 'center', fontSize: 9, color: '#aaa', letterSpacing: 4 }}>
        ✂ · · · · · · · · ✂
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modal principal
// ---------------------------------------------------------------------------
export default function OSCupomTermico({ os: osOriginal, itens, onClose, empresa = {} }) {
  // Link de acompanhamento (vira QR Code no cupom). Sem link (cancelada/expirada/sem chave), sai sem QR.
  const [link, setLink] = useState(null);
  useEffect(() => {
    let vivo = true;
    linkDaOS(osOriginal).then(i => { if (vivo) setLink(i?.url || null); }).catch(() => {});
    return () => { vivo = false; };
  }, [osOriginal]);
  const os = link ? { ...osOriginal, link_acompanhamento: link } : osOriginal;

  const [status, setStatus]   = useState('idle');   // idle | connecting | printing | success | error
  const [mensagem, setMensagem] = useState('');
  const [bobina, setBobina]   = useState(carregarBobina);

  function escolherBobina(id) {
    setBobina(id);
    salvarBobina(id);
  }

  const temBluetooth = supports.bluetooth();

  function setErro(msg) {
    setStatus('error');
    setMensagem(msg);
  }

  // ── Impressão via Bluetooth ────────────────────────────────────────────────
  async function imprimirBluetooth() {
    setStatus('connecting');
    setMensagem('Aguardando seleção da impressora...');
    try {
      const { device, char } = await connectBluetooth();
      setStatus('printing');
      setMensagem(`Imprimindo em "${device.name || 'Impressora'}"...`);

      const doc = buildReceipt(os, itens, empresa, bobina);
      await doc.writeBluetooth(char);

      setStatus('success');
      setMensagem('Cupom impresso com sucesso!');
      setTimeout(onClose, 2000);
    } catch (err) {
      if (err.name === 'NotFoundError') {
        // Usuário cancelou a seleção — não é um erro real
        setStatus('idle');
      } else {
        setErro(err.message || 'Erro ao imprimir via Bluetooth.');
      }
    }
  }

  // ── Impressão via sistema (window.print) — funciona no iOS/iPad ───────────
  function imprimirSistema() {
    const logoSrc    = new URL(LOGO_CUPOM, document.baseURI).href;
    const nomeEmpresa = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB';

    const b  = BOBINAS[bobina] || BOBINAS['58'];
    const st = ESTILO_IMPRESSAO[b.id];
    const lateralMm = (b.papelMm - b.areaMm) / 2;

    // A página tem a largura da bobina e a altura do conteúdo (calculada no
    // script abaixo depois que tudo carrega), então o driver não estica,
    // não reduz e não deixa folha em branco.
    const htmlCupom = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8"/>
  <title>Cupom ${esc(os.numero)}</title>
  <style id="page-size">@page { size: ${b.papelMm}mm 297mm; margin: 0; }</style>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: #fff; }
    body {
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      font-size: ${st.base}pt;
      font-weight: 700;
      color: #000;
      line-height: 1.2;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      -webkit-font-smoothing: none;
      text-rendering: geometricPrecision;
    }
    #cupom {
      width: ${b.areaMm}mm;
      margin: 0 ${lateralMm}mm;
      padding: 1mm 0 4mm;
    }
    #barra { position:fixed;top:0;left:0;right:0;z-index:999;background:#f1f5f9;
             border-bottom:1px solid #cbd5e1;padding:10px 12px;font:13px/1.4 Arial,sans-serif;
             color:#334155;font-weight:400; }
    #barra button { background:#1d4ed8;color:#fff;border:none;border-radius:6px;
                    padding:8px 16px;font-size:13px;font-weight:bold;cursor:pointer;margin-bottom:6px; }
    #barra b { font-weight:700; }
    @media screen { body { padding-top: 140px; } }
    @media print  { #barra { display:none!important; } }
    .center { text-align: center; }
    .titulo { font-size: ${st.titulo}pt; font-weight: 900; }
    .peq    { font-size: ${st.pequeno}pt; }
    .sec    { font-weight: 900; margin-top: 0.5mm; }
    .divider       { border-top: 1.5px dashed #000; margin: 1mm 0; }
    .divider-solid { border-top: 2px solid #000;    margin: 1mm 0; }
    .row { display:flex; justify-content:space-between; gap: 2mm; }
    .row span:first-child { flex:1; overflow:hidden; word-break:break-word; }
    .row span:last-child  { flex-shrink:0; text-align:right; }
    .total { font-size: ${st.titulo}pt; font-weight: 900; }
    .logo { width:${st.logoMm}mm;height:auto;display:block;margin:0 auto 1mm; }
    .cut  { border-top:1.5px dashed #000;margin-top:3mm; }
    pre { font-family:inherit;font-size:inherit;font-weight:inherit;
          white-space:pre-wrap;word-break:break-word; }
  </style>
</head>
<body>

<div id="barra">
  <button onclick="window.print()">🖨️ Imprimir</button><br/>
  Bobina <b>${b.label}</b>. No diálogo de impressão use:
  <b>Margens: Nenhuma</b> · <b>Escala: Padrão / 100%</b> ·
  desmarque <b>Cabeçalhos e rodapés</b>. Nas preferências da impressora,
  escolha o papel de <b>${b.papelMm}mm</b>.
</div>

<div id="cupom">

<!-- Cabeçalho -->
<img src="${esc(logoSrc)}" class="logo" alt=""
     onerror="this.style.display='none';document.getElementById('nome-fallback').style.display='block'"/>
<div id="nome-fallback" class="center titulo" style="display:none">${esc(nomeEmpresa)}</div>
${empresa?.segmento ? `<div class="center peq">${esc(empresa.segmento)}</div>` : ''}
${empresa?.telefone ? `<div class="center peq">Tel: ${esc(empresa.telefone)}</div>` : ''}
${empresa?.email    ? `<div class="center peq">${esc(empresa.email)}</div>` : ''}
${empresa?.cnpj     ? `<div class="center peq">CNPJ: ${esc(empresa.cnpj)}</div>` : ''}
${empresa?.endereco ? `<div class="center peq">${esc(empresa.endereco)}</div>` : ''}
<div class="divider-solid"></div>

<!-- OS -->
<div class="center titulo">OS: ${esc(os.numero)}</div>
<div class="row"><span>Entrada:</span><span>${esc(fmtDataHora(os.data_entrada))}</span></div>
${os.data_previsao ? `<div class="row"><span>Previsão:</span><span>${esc(fmtData(os.data_previsao))}</span></div>` : ''}
${os.tecnico_nome  ? `<div class="row"><span>Técnico:</span><span>${esc(os.tecnico_nome)}</span></div>` : ''}
<div class="divider"></div>

<!-- Cliente -->
<div class="sec">CLIENTE</div>
<div>${esc(os.cliente_nome || '—')}</div>
${os.cliente_telefone ? `<div>Tel: ${esc(os.cliente_telefone)}</div>` : ''}
<div class="divider"></div>

<!-- Equipamento -->
<div class="sec">EQUIPAMENTO</div>
<div>${esc([os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ') || '—')}</div>
${os.numero_serie ? `<div>S/N: ${esc(os.numero_serie)}</div>` : ''}
${os.imei          ? `<div>IMEI: ${esc(os.imei)}</div>` : ''}
<div class="divider"></div>

${os.problema_descrito ? `
<!-- Problema -->
<div class="sec">PROBLEMA RELATADO</div>
<pre>${esc(os.problema_descrito)}</pre>
<div class="divider"></div>` : ''}

${os.solucao ? `
<!-- Solução -->
<div class="sec">SOLUÇÃO APLICADA</div>
<pre>${esc(os.solucao)}</pre>
<div class="divider"></div>` : ''}

${itens.length > 0 ? `
<!-- Itens -->
<div class="sec">PEÇAS E SERVIÇOS</div>
${itens.map(item => `
<div class="row">
  <span>${esc(item.descricao || '?')} x${esc(item.quantidade)}</span>
  <span>${moedaHtml(item.valor_total)}</span>
</div>`).join('')}
<div class="divider"></div>` : ''}

<!-- Totais -->
${parseFloat(os.valor_pecas)    > 0 ? `<div class="row"><span>Peças/Serviços:</span><span>${moedaHtml(os.valor_pecas)}</span></div>` : ''}
${parseFloat(os.valor_mao_obra) > 0 ? `<div class="row"><span>Mão de Obra:</span><span>${moedaHtml(os.valor_mao_obra)}</span></div>` : ''}
${parseFloat(os.desconto)       > 0 ? `<div class="row"><span>Desconto:</span><span>-${moedaHtml(os.desconto)}</span></div>` : ''}
${os.cupom_codigo && parseFloat(os.valor_cupom) > 0 ? `<div class="row"><span>Cupom ${esc(os.cupom_codigo)}:</span><span>-${moedaHtml(os.valor_cupom)}</span></div>` : ''}
<div class="divider-solid"></div>
<div class="row total"><span>TOTAL:</span><span>${os.status === 'orcamento' ? 'GRÁTIS (orçamento)' : moedaHtml(os.valor_total)}</span></div>
${os.forma_pagamento ? `<div class="row"><span>Pagamento:</span><span>${esc(os.forma_pagamento)}</span></div>` : ''}
<div class="divider-solid"></div>
${os.cupom_fidelidade ? `
<div style="border:0.5mm dashed #000;padding:1mm 1.5mm;margin:1mm 0 2mm;text-align:center">
  <div style="font-weight:700">VOLTE E GANHE ${esc(os.cupom_fidelidade.texto)}</div>
  <div style="font-weight:900;font-size:1.3em;letter-spacing:0.5mm;margin:0.5mm 0">${esc(os.cupom_fidelidade.codigo)}</div>
  <div style="margin:1mm 0">${svgCodigoBarras(os.cupom_fidelidade.codigo, { altura: 40, modulo: 1.6 })}</div>
  <div class="peq">Válido até ${esc(os.cupom_fidelidade.validade_br)}</div>
</div>` : ''}

${os.link_acompanhamento ? `
<div class="center" style="margin:1mm 0 2mm">
  <div style="font-weight:700">ACOMPANHE SEU APARELHO</div>
  <div style="display:flex;justify-content:center;margin:1mm 0">${svgQR(os.link_acompanhamento, { tamanho: '30mm' })}</div>
  <div class="peq">Aponte a câmera do celular</div>
</div>
<div class="divider-solid"></div>` : ''}

<!-- Rodapé -->
<div class="center peq">Garantia: 90 dias (Art. 26 CDC)</div>
<div class="center" style="margin-top:1mm">Obrigado pela preferência!</div>
<div class="center">${esc(nomeEmpresa)}</div>

<div class="cut"></div>
</div>

<script>
  // Ajusta a altura da página ao conteúdo real do cupom (px → mm a 96dpi)
  function ajustarPagina() {
    var el = document.getElementById('cupom');
    var alturaMm = Math.ceil(el.getBoundingClientRect().height * 25.4 / 96) + 2;
    document.getElementById('page-size').textContent =
      '@page { size: ${b.papelMm}mm ' + alturaMm + 'mm; margin: 0; }';
  }
  window.addEventListener('load', ajustarPagina);
  window.addEventListener('beforeprint', ajustarPagina);
</script>
</body>
</html>`;

    const blob = new Blob([htmlCupom], { type: 'text/html;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const win  = window.open(url, '_blank');
    if (!win) {
      alert('Popup bloqueado. Permita popups para este site e tente novamente.');
    }
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // ── Compartilhar via WhatsApp ─────────────────────────────────────────────
  // Usa o link universal wa.me — funciona em PC, notebook, iPhone, iPad e Android
  //   • Com telefone do cliente → abre direto a conversa
  //   • Sem telefone            → abre o WhatsApp para o usuário escolher o contato
  function compartilharWhatsApp() {
    const texto      = montarTextoWhatsApp(os, itens, empresa);
    const telefone   = limparTelefoneWhatsApp(os.cliente_telefone);
    const textoEncoded = encodeURIComponent(texto);
    const url = telefone
      ? `https://wa.me/${telefone}?text=${textoEncoded}`
      : `https://wa.me/?text=${textoEncoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  const telefoneLimpo = limparTelefoneWhatsApp(os.cliente_telefone);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm flex flex-col max-h-[90vh]">

        {/* Título */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="font-bold text-slate-800 flex items-center gap-2">
            <Printer size={16} className="text-blue-600"/>
            Cupom Térmico
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X size={18}/>
          </button>
        </div>

        {/* Seletor de bobina */}
        <div className="px-4 py-3 border-b border-slate-100">
          <p className="text-xs font-semibold text-slate-500 mb-1.5">Largura da bobina</p>
          <div className="grid grid-cols-2 gap-2">
            {Object.values(BOBINAS).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => escolherBobina(opt.id)}
                disabled={status === 'connecting' || status === 'printing'}
                className={`rounded-lg border py-2 text-sm font-semibold transition-colors disabled:opacity-50
                  ${bobina === opt.id
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Preview */}
        <div className="overflow-y-auto flex-1 py-4 px-2 bg-slate-100">
          <p className="text-center text-xs text-slate-400 mb-3">Preview do cupom ({BOBINAS[bobina].label})</p>
          <PreviewCupom os={os} itens={itens} empresa={empresa} bobina={bobina}/>
        </div>

        {/* Feedback de status */}
        {status !== 'idle' && (
          <div className={`mx-4 mt-3 px-3 py-2 rounded-lg text-sm flex items-start gap-2
            ${status === 'success' ? 'bg-green-50 text-green-700 border border-green-200' :
              status === 'error'   ? 'bg-red-50 text-red-700 border border-red-200' :
                                     'bg-blue-50 text-blue-700 border border-blue-200'}`}>
            {status === 'success' && <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0"/>}
            {status === 'error'   && <AlertCircle  size={16} className="mt-0.5 flex-shrink-0"/>}
            {(status === 'connecting' || status === 'printing') &&
              <Loader2 size={16} className="mt-0.5 flex-shrink-0 animate-spin"/>}
            <span className="whitespace-pre-line">{mensagem}</span>
          </div>
        )}

        {/* Botões de impressão */}
        <div className="p-4 space-y-2 border-t border-slate-100 mt-2">

          {/* WhatsApp — funciona em PC, notebook, iPhone, iPad e Android */}
          <button
            onClick={compartilharWhatsApp}
            disabled={status === 'connecting' || status === 'printing'}
            className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1DA851] disabled:opacity-50 text-white font-semibold rounded-xl py-2.5 text-sm transition-colors shadow-sm"
          >
            <WhatsAppIcon size={18}/>
            Compartilhar via WhatsApp
          </button>
          <p className="text-center text-[11px] text-slate-400 pb-1">
            {telefoneLimpo
              ? <>Abrirá conversa direta com <strong>{os.cliente_nome || 'o cliente'}</strong></>
              : 'Abrirá o WhatsApp para escolher o contato'}
          </p>

          {/* Bluetooth — apenas se o navegador suportar */}
          {temBluetooth && (
            <button
              onClick={imprimirBluetooth}
              disabled={status === 'connecting' || status === 'printing'}
              className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl py-2.5 text-sm transition-colors"
            >
              <Bluetooth size={16}/>
              Imprimir via Bluetooth
            </button>
          )}

          {/* Sistema / iOS — sempre disponível */}
          <button
            onClick={imprimirSistema}
            disabled={status === 'connecting' || status === 'printing'}
            className="w-full flex items-center justify-center gap-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-semibold rounded-xl py-2.5 text-sm transition-colors"
          >
            <Printer size={16}/>
            {!temBluetooth ? 'Imprimir' : 'Imprimir via Sistema'}
          </button>

          {/* Aviso para iOS */}
          {!temBluetooth && (
            <p className="text-center text-xs text-slate-400 pt-1">
              📱 iPhone/iPad: use <strong>Imprimir via Sistema</strong> com a impressora pareada nas configurações do iOS.
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
