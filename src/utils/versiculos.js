// Versículo do dia — uma palavra de incentivo para começar o dia na loja.
// ✝ Só Deus sabe de todas as coisas. Nossa total esperança e confiança é só nELE.
//
// - Mais de 1000 versículos de incentivo, sabedoria e esperança, em versiculos-bpm.json.
//   O texto é da Bíblia Portuguesa Mundial, que é de domínio público e foi baixada de bible-api.com.
// - Sorteio do dia: os versículos são embaralhados e sai um por dia, sem repetir até passar por
//   todos (uns 3 anos). Depois disso, a lista é embaralhada de novo, em outra ordem.
// - É o mesmo versículo em todos os aparelhos e muda à meia-noite.
// - O arquivo só é carregado quando o Painel abre, para não deixar o sistema mais lento.

// Gerador de números "aleatórios" com semente (sempre a mesma sequência para a mesma semente)
function aleatorio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Dia de hoje contado a partir de 22/12/2026, o início do ano da loja (pela data local do aparelho)
export function numeroDoDia(data = new Date()) {
  return Math.round((Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()) - Date.UTC(2026, 11, 22)) / 86400000);
}

// Posição na lista para um dia: embaralha a lista (Fisher-Yates) com a semente da "volta"
export function indiceDoDia(dia, total) {
  const volta = Math.floor(dia / total);
  const ordem = Array.from({ length: total }, (_, i) => i);
  const rnd = aleatorio(20261222 + volta * 7919);
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  }
  return ordem[((dia % total) + total) % total];
}

let lista = null;
export async function versiculoDoDia(data = new Date()) {
  if (!lista) lista = (await import('./versiculos-bpm.json')).default;
  const v = lista[indiceDoDia(numeroDoDia(data), lista.length)];
  return { texto: v.t, ref: v.r };
}
