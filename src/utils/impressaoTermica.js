// Página de impressão da bobina térmica pelo sistema (usada no cupom da OS e no comprovante de venda da Loja).
import { BOBINAS } from './escpos';
import { esc } from './escaparHtml';

// Tipografia da impressão via sistema, por bobina.
// Fonte sem serifa em negrito + preto puro: o driver da térmica converte tudo
// para preto/branco, e fonte fina (Courier) ou cinza vira pontilhado apagado.
const ESTILO_IMPRESSAO = {
  '58': { base: 8.5, titulo: 10.5, pequeno: 7.5, logoMm: 26 },
  '80': { base: 10,  titulo: 12.5, pequeno: 8.5, logoMm: 32 },
};

// Logo do cupom: versão preto e branco puro (sem cinza, que sai pontilhado na térmica).
// Já traz o nome da empresa, por isso o cabeçalho não repete o nome em texto.
export const LOGO_CUPOM = 'logo-cupom.png';

export const urlLogoCupom = () => new URL(LOGO_CUPOM, document.baseURI).href;

// HTML completo. A página tem a largura da bobina e a altura do conteúdo, então o driver não estica,
// não reduz e não deixa folha em branco. previa = sem a barra de instruções (para mostrar na tela).
export function paginaTermica({ titulo, corpo, bobina, previa }) {
  const b  = BOBINAS[bobina] || BOBINAS['58'];
  const st = ESTILO_IMPRESSAO[b.id];
  const lateralMm = (b.papelMm - b.areaMm) / 2;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8"/>
  <title>${esc(titulo)}</title>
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

${corpo}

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
</html>`.replace('</head>', previa ? '<style>#barra{display:none}@media screen{body{padding-top:0}}</style></head>' : '</head>');
}

export function imprimirTermica(dados) {
  const url = URL.createObjectURL(new Blob([paginaTermica(dados)], { type: 'text/html;charset=utf-8' }));
  if (!window.open(url, '_blank')) alert('Popup bloqueado. Permita popups para este site e tente novamente.');
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
