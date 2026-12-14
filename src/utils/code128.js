// Código de barras Code 128 (subconjunto B) — lido por qualquer leitor USB/Bluetooth comum.
// Os códigos de cupom usam só letras, números, "-" e "_", todos dentro do subconjunto B.
//
// codificar('NATAL10') → '11010010000…' (1 = barra preta, 0 = espaço), cada caractere = 1 módulo.
// Inclui o caractere de início, o dígito verificador e o de parada. A margem branca (zona
// quieta, 10 módulos de cada lado) fica por conta de quem desenha.

// Larguras (barra, espaço, barra, espaço, barra, espaço) dos símbolos 0–106 do padrão
const PADROES = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];
const INICIO_B = 104;
const PARADA = 106;

function padraoParaModulos(padrao) {
  let s = '';
  for (let i = 0; i < padrao.length; i++) s += (i % 2 === 0 ? '1' : '0').repeat(Number(padrao[i]));
  return s;
}

// Só caracteres ASCII imprimíveis (32–126) cabem no subconjunto B
export function podeCodificar(texto) {
  return typeof texto === 'string' && texto.length > 0 && /^[\x20-\x7E]+$/.test(texto);
}

export function codificar(texto) {
  if (!podeCodificar(texto)) return null;
  const valores = [INICIO_B, ...[...texto].map(c => c.charCodeAt(0) - 32)];
  // Dígito verificador: início + soma(valor × posição) mod 103
  let soma = INICIO_B;
  for (let i = 1; i < valores.length; i++) soma += valores[i] * i;
  valores.push(soma % 103, PARADA);
  return valores.map(v => padraoParaModulos(PADROES[v])).join('');
}

// Lista de barras pretas { x, w } em módulos (para desenhar em SVG ou canvas)
export function barras(texto, zonaQuieta = 10) {
  const mod = codificar(texto);
  if (!mod) return null;
  const lista = [];
  let i = 0;
  while (i < mod.length) {
    if (mod[i] === '1') {
      let j = i;
      while (j < mod.length && mod[j] === '1') j++;
      lista.push({ x: zonaQuieta + i, w: j - i });
      i = j;
    } else i++;
  }
  return { barras: lista, total: mod.length + zonaQuieta * 2 };
}
