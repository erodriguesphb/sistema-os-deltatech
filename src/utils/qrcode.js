// QR Code do link de acompanhamento (e de qualquer texto).
// Usa a biblioteca qrcode-generator (MIT, sem dependências) só para calcular os quadradinhos;
// o desenho é feito aqui: SVG para as impressões em HTML e imagem (raster) para a impressora térmica.
import qrcode from 'qrcode-generator';

// Matriz do QR: { n, escuro(linha, coluna) }. Correção "M" (aguenta ~15% de sujeira/amassado).
export function matrizQR(texto, correcao = 'M') {
  const qr = qrcode(0, correcao);
  qr.addData(String(texto || ''), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return { n, escuro: (l, c) => qr.isDark(l, c) };
}

// SVG pronto para colocar no HTML de impressão (tamanho em px ou mm, ex.: '28mm')
export function svgQR(texto, { tamanho = 120, margem = 2 } = {}) {
  if (!texto) return '';
  const { n, escuro } = matrizQR(texto);
  const total = n + margem * 2;
  let d = '';
  for (let l = 0; l < n; l++) {
    for (let c = 0; c < n; c++) {
      if (escuro(l, c)) d += `M${c + margem},${l + margem}h1v1h-1z`;
    }
  }
  const t = typeof tamanho === 'number' ? `${tamanho}px` : tamanho;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${t}" height="${t}" shape-rendering="crispEdges" style="display:block"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// Bitmap 1-bit do QR para a impressora térmica (comando GS v 0).
// escala = pontos por quadradinho (58mm ≈ 384 pontos de largura; 80mm ≈ 576).
export function bitmapQR(texto, escala = 5, margem = 2) {
  const { n, escuro } = matrizQR(texto);
  const lado = (n + margem * 2) * escala;
  const bytesLinha = Math.ceil(lado / 8);
  const dados = new Uint8Array(bytesLinha * lado);
  for (let y = 0; y < lado; y++) {
    const l = Math.floor(y / escala) - margem;
    for (let x = 0; x < lado; x++) {
      const c = Math.floor(x / escala) - margem;
      if (l >= 0 && c >= 0 && l < n && c < n && escuro(l, c)) dados[y * bytesLinha + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { largura: lado, altura: lado, bytesLinha, dados };
}
