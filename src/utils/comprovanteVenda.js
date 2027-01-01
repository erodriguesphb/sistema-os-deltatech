// Comprovante de venda da Loja: a mesma folha para a térmica (sistema), o Bluetooth e o WhatsApp.
// NÃO é cupom fiscal. O cupom fiscal (NFC-e) só existe com autorização da Secretaria da Fazenda; o aviso não pode sair daqui.
import { fmt } from './api';
import { esc } from './escaparHtml';
import { BOBINAS, EscPos } from './escpos';
import { urlLogoCupom } from './impressaoTermica';
import { GARANTIA_PRODUTO, NAO_FISCAL } from './textosLei';

export const TITULO_VENDA = 'COMPROVANTE DE VENDA';
const qtd = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const num = v => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quando = c => fmt.dataHora(c.criado_em).replace(',', '').slice(0, 16);
export const soCodigo = d => String(d || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
export const ehCNPJ = d => soCodigo(d).length === 14;        // o CNPJ novo também tem letras
export function documentoFormatado(d) {
  const s = soCodigo(d);
  if (s.length === 11) return s.replace(/(...)(...)(...)(..)/, '$1.$2.$3-$4');
  if (s.length === 14) return s.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5');
  return String(d || '').trim();
}
export const trocoDe = c => c.forma_pagamento === 'Dinheiro' && c.recebido > c.total ? Math.round((c.recebido - c.total) * 100) / 100 : 0;
const nomeDa = e => e?.nome_fantasia || e?.razao_social || 'DELTATECH PHB';

// Linhas comuns aos três formatos
function partes(c, e = {}) {
  const troco = trocoDe(c);
  return {
    loja: [e.razao_social || nomeDa(e), e.cnpj && `CNPJ: ${e.cnpj}`, e.endereco, [e.telefone && `Tel: ${e.telefone}`, e.email].filter(Boolean).join(' · ')].filter(Boolean),
    venda: [['Venda nº', c.numero], ['Data', quando(c)], c.vendedor && ['Vendedor', c.vendedor]].filter(Boolean),
    itens: c.itens.map((i, n) => ({ titulo: `${String(n + 1).padStart(3, '0')} ${[i.codigo, i.nome].filter(Boolean).join(' ')}`, conta: `${qtd(i.quantidade)} ${i.unidade} x ${num(i.unitario)}`, total: num(i.bruto) })),
    contas: [['Qtd. de produtos', String(c.itens.length)], ...(c.desconto > 0 ? [['Subtotal', fmt.moeda(c.bruto)], ['Desconto', `- ${fmt.moeda(c.desconto)}`]] : [])],
    pagamento: [c.forma_pagamento && ['Forma de pagamento', c.forma_pagamento], troco > 0 && ['Valor recebido', fmt.moeda(c.recebido)], troco > 0 && ['Troco', fmt.moeda(troco)]].filter(Boolean),
    cliente: [c.cliente, c.documento && `${ehCNPJ(c.documento) ? 'CNPJ' : 'CPF'}: ${documentoFormatado(c.documento)}`].filter(Boolean),
  };
}

export function corpoComprovante(c, empresa) {
  const p = partes(c, empresa);
  const linha = ([a, b]) => `<div class="row"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
  return `<img src="${esc(urlLogoCupom())}" class="logo" alt="${esc(nomeDa(empresa))}"/>
${p.loja.map(l => `<div class="center peq">${esc(l)}</div>`).join('')}
<div class="divider-solid"></div>
<div class="center sec" style="font-size:1.1em;white-space:nowrap">${TITULO_VENDA}</div>
<div class="center peq">${NAO_FISCAL}</div>
<div class="divider"></div>
${p.venda.map(linha).join('')}
<div class="divider"></div>
<div class="row sec"><span>ITEM / QTD x PREÇO</span><span>TOTAL R$</span></div>
${p.itens.map(i => `<div style="margin-top:0.8mm;word-break:break-word">${esc(i.titulo)}</div>${linha([i.conta, i.total])}`).join('')}
<div class="divider"></div>
${p.contas.map(linha).join('')}
<div class="row total"><span>TOTAL</span><span>${esc(fmt.moeda(c.total))}</span></div>
${p.pagamento.length ? `<div class="divider"></div>${p.pagamento.map(linha).join('')}` : ''}
${p.cliente.length ? `<div class="divider"></div><div class="sec">CLIENTE</div>${p.cliente.map(l => `<div style="word-break:break-word">${esc(l)}</div>`).join('')}` : ''}
<div class="divider"></div>
<div class="peq">${esc(GARANTIA_PRODUTO)}</div>
<div class="peq" style="margin-top:0.8mm">Guarde este comprovante.</div>
<div class="divider-solid"></div>
<div class="center">Obrigado pela preferência!</div>`;
}

export function textoComprovante(c, empresa) {
  const p = partes(c, empresa), dupla = ([a, b]) => `${a}: ${b}`, traco = '━━━━━━━━━━━━━━━━';
  return [`*${nomeDa(empresa)}*`, ...p.loja, traco, `*${TITULO_VENDA}*`, `_${NAO_FISCAL}_`, ...p.venda.map(dupla), traco,
    ...p.itens.map(i => `${i.titulo}\n   ${i.conta} = R$ ${i.total}`), traco, ...p.contas.map(dupla), `*TOTAL: ${fmt.moeda(c.total)}*`, ...p.pagamento.map(dupla),
    ...(p.cliente.length ? ['', '*CLIENTE*', ...p.cliente] : []), '', GARANTIA_PRODUTO, '', 'Obrigado pela preferência!'].join('\n').replace(/\u00a0/g, ' ');
}

// A logo em pontos pretos, para o Bluetooth. Se a imagem não abrir, sai o nome da loja em texto.
async function logoEmPontos(largura) {
  const img = new Image();
  img.src = urlLogoCupom();
  await img.decode();
  const l = Math.floor(largura / 8) * 8, altura = Math.round(l * img.naturalHeight / img.naturalWidth);
  const tela = Object.assign(document.createElement('canvas'), { width: l, height: altura }), x = tela.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, l, altura); x.drawImage(img, 0, 0, l, altura);
  const px = x.getImageData(0, 0, l, altura).data, bytesLinha = l / 8, dados = new Uint8Array(bytesLinha * altura);
  for (let i = 0; i < l * altura; i++) if (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] < 384) dados[Math.floor(i / l) * bytesLinha + ((i % l) >> 3)] |= 0x80 >> (i % l & 7);
  return { bytesLinha, altura, dados };
}

export async function comprovanteBluetooth(c, empresa, bobina) {
  const b = BOBINAS[bobina] || BOBINAS['58'], p = partes(c, empresa), doc = new EscPos(b.colunas);
  const centro = t => doc.align(1).multiline(t).align(0), linha = ([a, v]) => doc.col2(a, v);
  doc.init().doubleStrike(true);
  try { doc.imagem(await logoEmPontos(b.id === '80' ? 256 : 208)); } catch { doc.centerBold(nomeDa(empresa)); }
  p.loja.forEach(centro);
  doc.divider('=').centerBold(TITULO_VENDA).center(NAO_FISCAL).divider();
  p.venda.forEach(linha);
  doc.divider().bold(true).col2('ITEM / QTD x PREÇO', 'TOTAL').bold(false);
  p.itens.forEach(i => doc.multiline(i.titulo).col2(`  ${i.conta}`, i.total));
  doc.divider();
  p.contas.forEach(linha);
  doc.bold(true).size(0x01).col2('TOTAL', fmt.moeda(c.total)).size(0).bold(false);
  if (p.pagamento.length) { doc.divider(); p.pagamento.forEach(linha); }
  if (p.cliente.length) { doc.divider().bold(true).line('CLIENTE').bold(false); p.cliente.forEach(l => doc.multiline(l)); }
  doc.divider().multiline(GARANTIA_PRODUTO).multiline('Guarde este comprovante.').divider('=');
  return doc.center('Obrigado pela preferência!').lf(4).cut();
}
