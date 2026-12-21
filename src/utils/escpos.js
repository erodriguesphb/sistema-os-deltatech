/**
 * escpos.js — Utilitário ESC/POS para impressoras térmicas 58mm e 80mm
 * Compatível com: MobilePrinter 58mm e impressoras genéricas ESC/POS via BLE/USB
 *
 * Suporte:
 *  - Bluetooth: Chrome/Edge no Android e Desktop (via Web Bluetooth API)
 *  - USB:       Chrome/Edge no Desktop (via Web Serial API)
 *  - iOS/Safari: fallback via janela de impressão do sistema
 */

import { parseSQLiteDate } from './api';
import { matrizQR, bitmapQR } from './qrcode';

const ESC = 0x1B;
const GS  = 0x1D;
const LF  = 0x0A;

// UUIDs BLE comuns em impressoras térmicas 58mm genéricas
// O código tenta cada perfil em ordem até encontrar um funcional
export const BLE_PROFILES = [
  // MobilePrinter / impressoras genéricas chinesas (mais comum)
  { service: '000018f0-0000-1000-8000-00805f9b34fb', char: '00002af1-0000-1000-8000-00805f9b34fb' },
  // Perfil alternativo (muito usado em modelos de baixo custo)
  { service: '0000ff00-0000-1000-8000-00805f9b34fb', char: '0000ff02-0000-1000-8000-00805f9b34fb' },
  // Xprinter / Goojprt
  { service: 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', char: 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f' },
  // Inner Printi / 49535343 series
  { service: '49535343-fe7d-4ae5-8fa9-9fafd205e455', char: '49535343-8841-43f4-a8d4-ecbe34729bb3' },
];

// ---------------------------------------------------------------------------
// Tamanhos de bobina suportados
//  - colunas: caracteres por linha na fonte A (12x24) do ESC/POS
//  - areaMm:  largura útil de impressão (a cabeça térmica não cobre o papel todo)
// ---------------------------------------------------------------------------
export const BOBINAS = {
  '58': { id: '58', label: '57/58 mm', papelMm: 58, areaMm: 48, colunas: 32 },
  '80': { id: '80', label: '80 mm',    papelMm: 80, areaMm: 72, colunas: 48 },
};

const BOBINA_KEY = 'deltatech:bobina-termica';

export function carregarBobina() {
  try {
    const v = localStorage.getItem(BOBINA_KEY);
    if (v && BOBINAS[v]) return v;
  } catch { /* storage indisponível */ }
  return '58';
}

export function salvarBobina(id) {
  try { localStorage.setItem(BOBINA_KEY, id); } catch { /* storage indisponível */ }
}

// ---------------------------------------------------------------------------
// Transliteração de caracteres acentuados → ASCII
// (garante compatibilidade com firmware de impressoras genéricas)
// ---------------------------------------------------------------------------
function transliterate(str) {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')   // remove acentos
    .replace(/[^\x00-\x7F]/g, '?');    // substitui demais não-ASCII por '?'
}

// Formata valor monetário: 1234.5 → "R$1234,50"
function fmtMoeda(v) {
  return 'R$' + parseFloat(v || 0).toFixed(2).replace('.', ',');
}

// Trunca/preenche string para largura exata
function fixedWidth(str, width, align = 'left') {
  const s = String(str).substring(0, width);
  if (align === 'right')  return s.padStart(width);
  if (align === 'center') {
    const pad = width - s.length;
    return ' '.repeat(Math.floor(pad / 2)) + s + ' '.repeat(Math.ceil(pad / 2));
  }
  return s.padEnd(width);
}

// Quebra texto em linhas de até `width` caracteres (word-wrap)
function wordWrap(text, width) {
  const words = String(text).split(' ');
  const lines = [];
  let curr = '';
  words.forEach(w => {
    // palavra mais longa que a largura: força quebra
    while (w.length > width) {
      if (curr) { lines.push(curr); curr = ''; }
      lines.push(w.substring(0, width));
      w = w.substring(width);
    }
    if (!w) return;
    if (curr && (curr + ' ' + w).length > width) {
      lines.push(curr);
      curr = w;
    } else {
      curr = curr ? curr + ' ' + w : w;
    }
  });
  if (curr) lines.push(curr);
  return lines;
}

// ---------------------------------------------------------------------------
// Builder ESC/POS
// ---------------------------------------------------------------------------
export class EscPos {
  constructor(width = 32) {
    this.buf = [];
    this.width = width;
  }

  // Bytes brutos
  raw(...bytes) { bytes.forEach(b => this.buf.push(b & 0xFF)); return this; }

  // Inicializa impressora
  init()         { return this.raw(ESC, 0x40); }

  // Double-strike: cada linha é "queimada" duas vezes → texto bem mais escuro
  doubleStrike(on) { return this.raw(ESC, 0x47, on ? 1 : 0); }

  // Alimentação de papel
  lf(n = 1)      { for (let i = 0; i < n; i++) this.raw(LF); return this; }

  // Alinhamento: 0=esq, 1=centro, 2=dir
  align(n)       { return this.raw(ESC, 0x61, n & 0x03); }

  // Negrito
  bold(on)       { return this.raw(ESC, 0x45, on ? 1 : 0); }

  // Tamanho: 0=normal, 0x11=duplo (altura e largura)
  size(n)        { return this.raw(GS, 0x21, n); }

  // Imprime texto (transliterado para ASCII seguro)
  text(str) {
    const ascii = transliterate(str);
    for (const c of ascii) this.raw(c.charCodeAt(0));
    return this;
  }

  // Imprime linha de texto + LF
  line(str) { return this.text(str).lf(); }

  // Linha divisória
  divider(char = '-') { return this.line(char.repeat(this.width)); }

  // Texto centralizado
  center(str) {
    return this.align(1).line(str).align(0);
  }

  // Texto em negrito centralizado
  centerBold(str) {
    return this.bold(true).center(str).bold(false);
  }

  // Duas colunas: label (esquerda) + valor (direita)
  col2(label, value) {
    const v = String(value);
    const maxLabel = this.width - v.length - 1;
    const l = String(label).substring(0, maxLabel).padEnd(maxLabel);
    return this.line(l + ' ' + v);
  }

  // Texto com quebra automática de linha
  multiline(str) {
    const lines = wordWrap(str, this.width);
    lines.forEach(l => this.line(l));
    return this;
  }

  // Código de barras Code 128 (subconjunto B) pelo comando nativo da impressora (GS k 73).
  // A própria impressora desenha as barras: nítido e lido por qualquer leitor.
  barcode128(str, altura = 64) {
    const dados = String(str || '').replace(/[^\x20-\x7E]/g, '');
    if (!dados) return this;
    const pontos = this.width >= 48 ? 576 : 384;              // 80mm ou 58mm
    const modulos = 11 * (dados.length + 3) + 2 + 20;          // símbolos + margens
    const larguraModulo = modulos * 2 <= pontos ? 2 : 1;
    this.align(1)
      .raw(GS, 0x68, Math.min(255, altura))                    // altura
      .raw(GS, 0x77, larguraModulo)                            // largura da barra fina
      .raw(GS, 0x48, 0)                                        // sem texto embaixo (já impresso à parte)
      .raw(GS, 0x6B, 73, dados.length + 2, 0x7B, 0x42);         // CODE128, subconjunto B ("{B")
    for (const c of dados) this.raw(c.charCodeAt(0));
    return this.lf().align(0);
  }

  // QR Code impresso como imagem (GS v 0): funciona em qualquer térmica, mesmo sem QR nativo
  qr(texto, escala) {
    if (!texto) return this;
    const pontos = this.width >= 48 ? 576 : 384;              // 80mm ou 58mm
    const { n } = matrizQR(texto);
    const esc = escala || Math.max(2, Math.min(6, Math.floor((pontos * 0.55) / (n + 4))));
    const b = bitmapQR(texto, esc);
    this.align(1).raw(GS, 0x76, 0x30, 0, b.bytesLinha & 0xFF, b.bytesLinha >> 8, b.altura & 0xFF, b.altura >> 8);
    for (let i = 0; i < b.dados.length; i++) this.buf.push(b.dados[i]);
    return this.lf().align(0);
  }

  // Corte do papel (parcial)
  cut() { return this.raw(GS, 0x56, 0x41, 0x10); }

  // Retorna Uint8Array final
  build() { return new Uint8Array(this.buf); }

  // Envia para característica BLE em chunks (MTU limit)
  async writeBluetooth(characteristic, chunkSize = 200) {
    const data = this.build();
    for (let i = 0; i < data.length; i += chunkSize) {
      await characteristic.writeValue(data.slice(i, i + chunkSize));
      await new Promise(r => setTimeout(r, 60));
    }
  }

  // Envia para porta serial (USB) em chunks
  async writeSerial(writer, chunkSize = 200) {
    const data = this.build();
    for (let i = 0; i < data.length; i += chunkSize) {
      await writer.write(data.slice(i, i + chunkSize));
      await new Promise(r => setTimeout(r, 30));
    }
  }
}

// ---------------------------------------------------------------------------
// Monta conteúdo do cupom térmico a partir dos dados da OS
// ---------------------------------------------------------------------------
export function buildReceipt(os, itens = [], empresa = {}, bobina = '58') {
  const W = (BOBINAS[bobina] || BOBINAS['58']).colunas;
  const doc = new EscPos(W);
  const nomeEmpresa = transliterate(empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB');

  const fmtData = (d) => {
    if (!d) return '—';
    try {
      return parseSQLiteDate(d).toLocaleDateString('pt-BR');
    } catch { return d; }
  };
  const fmtDataHora = (d) => {
    if (!d) return '—';
    try {
      return parseSQLiteDate(d).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch { return d; }
  };

  doc.init().doubleStrike(true).lf();

  // ── Cabeçalho ──────────────────────────────────────────────────────────────
  doc.centerBold(nomeEmpresa);
  doc.center('Assistencia Tecnica');
  if (empresa?.telefone) doc.center(transliterate('Tel: ' + empresa.telefone));
  if (empresa?.email)    doc.center(transliterate(empresa.email));
  if (empresa?.cnpj)     doc.center(transliterate('CNPJ: ' + empresa.cnpj));
  doc.divider('=');

  // ── OS ─────────────────────────────────────────────────────────────────────
  doc.bold(true).center(`OS: ${os.numero}`).bold(false);
  doc.col2('Entrada:', fmtDataHora(os.data_entrada));
  if (os.data_previsao) doc.col2('Previsao entrega:', fmtData(os.data_previsao));
  if (os.tecnico_nome)  doc.col2('Tecnico:', os.tecnico_nome.substring(0, W - 14));
  doc.divider();

  // ── Cliente ────────────────────────────────────────────────────────────────
  doc.bold(true).line('CLIENTE').bold(false);
  doc.multiline(os.cliente_nome || '—');
  if (os.cliente_telefone) doc.line(`Tel: ${os.cliente_telefone}`);
  doc.divider();

  // ── Equipamento ────────────────────────────────────────────────────────────
  doc.bold(true).line('EQUIPAMENTO').bold(false);
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo]
    .filter(Boolean).join(' ');
  if (equip) doc.multiline(equip);
  if (os.numero_serie) doc.line(`S/N: ${os.numero_serie}`);
  if (os.imei)         doc.line(`IMEI: ${os.imei}`);
  doc.divider();

  // ── Problema ───────────────────────────────────────────────────────────────
  if (os.problema_descrito) {
    doc.bold(true).line('PROBLEMA RELATADO').bold(false);
    doc.multiline(os.problema_descrito);
    doc.divider();
  }

  // ── Solução (só aparece se preenchida) ────────────────────────────────────
  if (os.solucao) {
    doc.bold(true).line('SOLUCAO APLICADA').bold(false);
    doc.multiline(os.solucao);
    doc.divider();
  }

  // ── Peças e Serviços ──────────────────────────────────────────────────────
  if (itens.length > 0) {
    doc.bold(true).line('PECAS E SERVICOS').bold(false);
    itens.forEach(item => {
      const qty   = parseFloat(item.quantidade) || 1;
      const total = fmtMoeda(item.valor_total);
      const desc  = `${item.descricao || '?'} x${qty}`;
      const maxD  = Math.max(4, W - total.length - 1);
      doc.line(desc.substring(0, maxD).padEnd(maxD) + ' ' + total);
    });
    doc.divider();
  }

  // ── Totais ─────────────────────────────────────────────────────────────────
  if (parseFloat(os.valor_pecas) > 0)
    doc.col2('Pecas/Servicos:', fmtMoeda(os.valor_pecas));
  if (parseFloat(os.valor_mao_obra) > 0)
    doc.col2('Mao de Obra:', fmtMoeda(os.valor_mao_obra));
  if (parseFloat(os.desconto) > 0)
    doc.col2('Desconto:', '-' + fmtMoeda(os.desconto));
  if (os.cupom_codigo && parseFloat(os.valor_cupom) > 0)
    doc.col2('Cupom ' + os.cupom_codigo + ':', '-' + fmtMoeda(os.valor_cupom));

  doc.divider('-');
  doc.bold(true).col2('TOTAL:', os.status === 'orcamento' ? 'GRATIS (orcamento)' : fmtMoeda(os.valor_total)).bold(false);

  if (os.forma_pagamento)
    doc.col2('Pagamento:', os.forma_pagamento.substring(0, W - 11));

  doc.divider('=');

  // ── Volte e ganhe (cupom de fidelidade) ────────────────────────────────────
  if (os.cupom_fidelidade) {
    doc.bold(true).center('VOLTE E GANHE ' + os.cupom_fidelidade.texto).bold(false);
    doc.bold(true).center(os.cupom_fidelidade.codigo).bold(false);
    doc.barcode128(os.cupom_fidelidade.codigo);
    doc.center('Valido ate ' + os.cupom_fidelidade.validade_br);
    doc.divider('=');
  }

  // ── QR Code do link de acompanhamento ─────────────────────────────────────
  if (os.link_acompanhamento) {
    doc.bold(true).center('ACOMPANHE SEU APARELHO').bold(false);
    doc.qr(os.link_acompanhamento);
    doc.center('Aponte a camera do celular');
    doc.divider('=');
  }

  // ── Rodapé ─────────────────────────────────────────────────────────────────
  doc.center('Garantia: 90 dias');
  doc.center('(Art. 26 CDC)');
  doc.lf();
  doc.center('Obrigado pela preferencia!');
  doc.center(nomeEmpresa);
  doc.lf(4);
  doc.cut();

  return doc;
}

// ---------------------------------------------------------------------------
// Etiqueta do aparelho: nº da OS grande, cliente, aparelho, entrada e código de barras.
// Sai curta na mesma bobina do cupom, para colar no aparelho ou no saquinho.
// (Sem telefone e sem senha do aparelho: a etiqueta fica à vista.)
// ---------------------------------------------------------------------------
export function buildEtiqueta(os, empresa = {}, bobina = '58') {
  const W = (BOBINAS[bobina] || BOBINAS['58']).colunas;
  const doc = new EscPos(W);
  const data = d => { try { return d ? parseSQLiteDate(d).toLocaleDateString('pt-BR') : ''; } catch { return ''; } };
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ');

  doc.init().doubleStrike(true);
  doc.align(1).size(0x11).bold(true).line(os.numero || '').size(0).bold(false).align(0);
  doc.divider('-');
  doc.bold(true);
  wordWrap(os.cliente_nome || '-', W).slice(0, 2).forEach(l => doc.center(l));
  doc.bold(false);
  if (equip) wordWrap(equip, W).slice(0, 2).forEach(l => doc.center(l));
  const datas = ['Entrada ' + data(os.data_entrada), os.data_previsao ? 'Prev. ' + data(os.data_previsao) : ''].filter(Boolean).join('  ');
  doc.center(datas);
  doc.barcode128(os.numero || '', 56);
  doc.center(transliterate(empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECH PHB'));
  doc.lf(3);
  doc.cut();
  return doc;
}

// ---------------------------------------------------------------------------
// Conexão Bluetooth (Web Bluetooth API)
// ---------------------------------------------------------------------------
export async function connectBluetooth() {
  if (!navigator.bluetooth) {
    throw new Error(
      'Web Bluetooth não disponível.\n' +
      'Use Chrome ou Edge no Android/Desktop.\n' +
      'No iPhone/iPad, use "Imprimir via Sistema".'
    );
  }

  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: BLE_PROFILES.map(p => p.service),
  });

  const server = await device.gatt.connect();

  // Tenta cada perfil BLE conhecido
  for (const profile of BLE_PROFILES) {
    try {
      const service = await server.getPrimaryService(profile.service);
      const char    = await service.getCharacteristic(profile.char);
      return { device, char };
    } catch {
      // tenta o próximo
    }
  }

  throw new Error(
    'Impressora conectada via Bluetooth, mas o perfil de impressão não foi reconhecido.\n' +
    'Certifique-se de que é uma impressora ESC/POS genérica.'
  );
}

// ---------------------------------------------------------------------------
// Conexão USB (Web Serial API)
// ---------------------------------------------------------------------------
export async function connectUSB() {
  if (!navigator.serial) {
    throw new Error(
      'Web Serial não disponível.\n' +
      'Use Chrome ou Edge no Desktop.'
    );
  }

  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: 9600 });
  const writer = port.writable.getWriter();

  return { port, writer };
}

// ---------------------------------------------------------------------------
// Detecção de suporte
// ---------------------------------------------------------------------------
export const supports = {
  bluetooth: () => typeof navigator !== 'undefined' && !!navigator.bluetooth,
  serial:    () => typeof navigator !== 'undefined' && !!navigator.serial,
};
