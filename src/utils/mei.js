// ============================================================
//  REGRAS DO MEI (conferidas nos textos oficiais em 27/12/2026)
//  - Teto: LC 123/2006, art. 18-A; LC 238/2026 (R$ 110 mil em 2027 e R$ 140 mil a partir de 2028);
//    Resolução CGSN 198/2026.
//  - O ano do MEI é de JANEIRO A DEZEMBRO, não o ano da loja (22/12 a 21/12).
//  - No ano de abertura, o teto é proporcional: cada mês vale 1/12, e o mês da abertura conta inteiro.
//  - Passou até 20%: comunica e paga a diferença. Passou mais de 20%: o desenquadramento volta ao começo.
//  Se a lei mudar o teto, mude só a tabela TETOS.
// ============================================================
// Data de abertura do CNPJ, conferida no Certificado MEI em 27/12/2026. A loja abriu dois dias antes (INICIO_LOJA).
export const ABERTURA_CNPJ = '2026-10-24';

const TETOS = [
  { desde: 2028, ano: 140000, mes: 11666.67 },
  { desde: 2027, ano: 110000, mes: 9166.67 },
  { desde: 2018, ano: 81000,  mes: 6750 },
];
// Valores do mês a partir dos quais o banco informa a movimentação à Receita (IN RFB 1.571/2015, art. 7º).
// Não é limite nem gera imposto: é só aviso.
export const PIX_INFORMADO = { cpf: 2000, cnpj: 6000 };

export const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const centavos = v => Math.round(v * 100) / 100;

// abertura: "AAAA-MM-DD" (data de abertura do CNPJ)
export function limiteMEI(ano, abertura) {
  const t = TETOS.find(x => ano >= x.desde) || TETOS[TETOS.length - 1];
  const [aAb, mAb] = String(abertura || '').split('-').map(Number);
  if (aAb > ano) return { teto: 0, meses: 0, tolerancia: 0, proporcional: false };
  const meses = aAb === ano ? 13 - mAb : 12;
  const teto = meses === 12 ? t.ano : centavos(t.mes * meses);
  return { teto, meses, tolerancia: centavos(teto * 1.2), proporcional: meses < 12 };
}

// Situação do ano. porMes: 12 valores (receita de cada mês). hoje: Date.
// nivel: ok | atencao (70% ou previsão acima do teto) | perigo (90%) | passou | passou20
export function situacaoMEI(ano, abertura, porMes, hoje = new Date()) {
  const lim = limiteMEI(ano, abertura);
  const total = centavos(porMes.reduce((s, v) => s + v, 0));
  const pct = lim.teto > 0 ? total / lim.teto * 100 : 0;

  // Previsão até 31/12: mantém o ritmo por dia. Só com 30 dias ou mais, para não chutar com pouca história.
  let previsao = null;
  if (ano === hoje.getFullYear() && lim.teto > 0) {
    const [aAb, mAb, dAb] = String(abertura).split('-').map(Number);
    const inicio = aAb === ano ? new Date(ano, mAb - 1, dAb) : new Date(ano, 0, 1);
    const dias = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000) + 1;
    const passados = dias(inicio, hoje);
    if (passados >= 30) previsao = centavos(total / passados * dias(inicio, new Date(ano, 11, 31)));
  }

  // Mês em que passou do teto → prazo para comunicar: último dia útil do mês seguinte
  let soma = 0, mesExcesso = null;
  if (lim.teto > 0) porMes.forEach((v, i) => { soma += v; if (mesExcesso === null && centavos(soma) > lim.teto) mesExcesso = i; });
  const prazo = mesExcesso === null ? null
    : `último dia útil de ${MESES[(mesExcesso + 1) % 12].toLowerCase()} de ${mesExcesso === 11 ? ano + 1 : ano}`;

  const nivel = lim.teto <= 0 ? 'ok'
    : total > lim.tolerancia ? 'passou20'
    : total > lim.teto ? 'passou'
    : pct >= 90 ? 'perigo'
    : pct >= 70 || (previsao !== null && previsao > lim.teto) ? 'atencao'
    : 'ok';
  return { ano, ...lim, total, pct, falta: Math.max(0, centavos(lim.teto - total)), previsao, nivel, prazo };
}

// O Relatório Mensal das Receitas Brutas foi revogado a partir de 01/01/2027 (Resolução CGSN 190/2026)
export const temRelatorioMensal = ano => ano <= 2026;

// Declaração anual (DASN-SIMEI) do ano que terminou: vence em 31 de maio (Resolução CGSN 140/2018, art. 109).
export function declaracaoPendente(abertura, entregues = {}, hoje = new Date()) {
  const ultimo = hoje.getFullYear() - 1;
  // A mais antiga que ainda não foi entregue: uma atrasada não some quando o ano vira
  let ano = Number(String(abertura || '').slice(0, 4)) || ultimo;
  while (ano <= ultimo && entregues[ano]) ano++;
  if (ano > ultimo) return null;
  const dias = Math.round((Date.UTC(ano + 1, 4, 31) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000);
  return { ano, dias, atrasada: dias < 0 };
}

// CNPJ tem 14 posições (a partir de 2026 pode ter letras); CPF tem 11
export const ehCNPJ = doc => String(doc || '').replace(/[^0-9A-Za-z]/g, '').length === 14;

const limparDoc = v => String(v || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
// Confere os dois dígitos finais do CNPJ (vale para o antigo, só com números, e para o novo, com letras)
export function cnpjValido(doc) {
  const c = limparDoc(doc);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1+$/.test(c)) return false;
  const digito = n => {
    let s = 0, p = 2;
    for (let i = n - 1; i >= 0; i--) { s += (c.charCodeAt(i) - 48) * p; p = p === 9 ? 2 : p + 1; }
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digito(12) === Number(c[12]) && digito(13) === Number(c[13]);
}
export const formatarCNPJ = doc => limparDoc(doc).replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');

// CPF: confere os dois dígitos finais
export function cpfValido(v) {
  const n = String(v || '').replace(/\D/g, '');
  if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
  const dig = t => { const r = (n.slice(0, t).split('').reduce((s, d, i) => s + d * (t + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  return dig(9) === Number(n[9]) && dig(10) === Number(n[10]);
}
