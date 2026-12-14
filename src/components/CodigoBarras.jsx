import { barras } from '../utils/code128';

// Desenha um código de barras Code 128 em SVG (nítido em qualquer tamanho e na impressão).
//  altura      → comprimento das barras (px)
//  modulo      → largura da barra mais fina (px). Para ler com leitor, use 2 ou mais.
//  vertical    → desenha "em pé" (barras deitadas), para caber no canhoto do ticket
//  texto       → mostra o código embaixo (só na horizontal)
//  cor / fundo → fundo branco com barras pretas é o que os leitores leem melhor
export default function CodigoBarras({ valor, altura = 60, modulo = 2, vertical = false, texto = false, cor = '#000', fundo = '#fff', className = '', style }) {
  const b = barras(String(valor || ''));
  if (!b) return null;
  const comprimento = b.total * modulo;          // tamanho no sentido da leitura
  const extraTexto = texto && !vertical ? 16 : 0;
  const w = vertical ? altura : comprimento;
  const h = vertical ? comprimento : altura + extraTexto;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Código de barras ${valor}`}
      className={className}
      style={style}
    >
      <rect width={w} height={h} fill={fundo} />
      {b.barras.map((r, i) => vertical
        ? <rect key={i} x={0} y={r.x * modulo} width={altura} height={r.w * modulo} fill={cor} />
        : <rect key={i} x={r.x * modulo} y={0} width={r.w * modulo} height={altura} fill={cor} />)}
      {extraTexto > 0 && (
        <text x={w / 2} y={altura + 13} textAnchor="middle" fontFamily="Consolas, monospace" fontSize="12" fontWeight="700" fill={cor}>
          {valor}
        </text>
      )}
    </svg>
  );
}

// Mesmo código como texto SVG (para janelas de impressão em HTML puro)
export function svgCodigoBarras(valor, { altura = 40, modulo = 1.6, cor = '#000' } = {}) {
  const b = barras(String(valor || ''));
  if (!b) return '';
  const largura = b.total * modulo;
  const rects = b.barras.map(r => `<rect x="${r.x * modulo}" y="0" width="${r.w * modulo}" height="${altura}" fill="${cor}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largura} ${altura}" style="width:100%;max-width:${largura}px;height:${altura}px;display:block;margin:0 auto" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${largura}" height="${altura}" fill="#fff"/>${rects}</svg>`;
}
