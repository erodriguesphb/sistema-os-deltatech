// Valor em reais por extenso — ex.: 1286.5 → "mil duzentos e oitenta e seis reais e cinquenta centavos"
const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

// 0..999
function ate999(n) {
  if (n === 0) return '';
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), resto = n % 100;
  const partes = [];
  if (c) partes.push(CENTENAS[c]);
  if (resto < 20) { if (resto) partes.push(UNIDADES[resto]); }
  else {
    const d = Math.floor(resto / 10), u = resto % 10;
    partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
  }
  return partes.join(' e ');
}

// Inteiro até 999.999.999
function inteiro(n) {
  if (n === 0) return 'zero';
  const grupos = [
    { valor: Math.floor(n / 1e6) % 1000, sing: 'milhão', plur: 'milhões' },
    { valor: Math.floor(n / 1e3) % 1000, sing: 'mil', plur: 'mil' },
    { valor: n % 1000 },
  ];
  const partes = [];
  grupos.forEach((g, i) => {
    if (!g.valor) return;
    if (i === 1 && g.valor === 1) { partes.push('mil'); return; }
    const txt = ate999(g.valor);
    partes.push(g.sing ? `${txt} ${g.valor === 1 ? g.sing : g.plur}` : txt);
  });
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: "mil e duzentos", "mil e cinquenta")
  if (partes.length > 1) {
    const ult = grupos.map(g => g.valor).filter(Boolean).pop();   // último grupo que existe (1.200.000 → 200)
    if (ult < 100 || ult % 100 === 0) {
      return partes.slice(0, -1).join(' ') + ' e ' + partes[partes.length - 1];
    }
  }
  return partes.join(' ');
}

export function valorPorExtenso(valor) {
  const centavosTotais = Math.round((Number(valor) || 0) * 100);
  const reais = Math.floor(centavosTotais / 100);
  const centavos = centavosTotais % 100;
  const partes = [];
  if (reais) {
    // "um milhão de reais", "dois milhões de reais"
    const redondoMilhao = reais >= 1e6 && reais % 1e6 === 0;
    partes.push(`${inteiro(reais)}${redondoMilhao ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`);
  }
  if (centavos) partes.push(`${inteiro(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  return partes.length ? partes.join(' e ') : 'zero real';
}
