// ============================================================
//  ✝ SÓ DEUS SABE DE TODAS AS COISAS.
//    NOSSA TOTAL ESPERANÇA E CONFIANÇA É SÓ NELE.
//    Esta previsão é apenas para controle: quem sabe como será cada mês é Deus.
// ============================================================
//  PREVISÃO DE ENTRADA DE OS  (modelo estatístico que aprende com o histórico)
//
//  Períodos: "ciclo" = mês da loja, do dia 22 ao dia 21 (dia do aluguel);
//            "calendario" = do dia 1º ao último dia do mês.
//  Um ciclo leva o nome do mês em que TERMINA: 22/11 a 21/12 = "Dez".
//
//  Modelo (Gamma-Poisson bayesiano, o padrão para prever contagens com pouco histórico):
//   1. Calendário: cada dia vale 1 dia útil, 0 nos feriados (nacionais, Páscoa e Piauí)
//      e 0,5 nas vésperas (24/12, 31/12, quarta de cinzas, Corpus Christi).
//   2. Dia da semana: parte do horário da loja (seg-sex 8:30-12 e 14-18 = 7h30; sáb 9:30-14:30 = 5h,
//      ou seja, sábado vale ~67% de um dia de semana; domingo fechado) e aprende com o histórico
//      quanto cada dia rende de verdade (ex.: segunda pode render mais que sexta).
//   3. Ritmo (OS por dia útil): média com "esquecimento" — o que aconteceu há 6 semanas
//      vale metade do que aconteceu hoje. Assim ele acompanha crescimento e queda.
//   4. Incerteza: a previsão sai com uma faixa (80% de chance de cair dentro), que leva em
//      conta tanto a variação natural do dia a dia quanto o pouco histórico.
//   5. Auto-avaliação: refaz a previsão que teria feito no meio de cada mês passado e mede o erro.
// ============================================================

export const DIA_VIRADA = 22;               // ciclo da loja: 22 a 21
export const INICIO_LOJA = '2026-10-22';    // entrada no ponto atual: o modelo aprende só daqui pra frente
const MEIA_VIDA = 42;                       // dias para um dado valer metade
// Horário da loja (horas decimais), domingo..sábado
export const HORARIO = [
  [],                                  // domingo fechado
  [[8.5, 12], [14, 18]], [[8.5, 12], [14, 18]], [[8.5, 12], [14, 18]], [[8.5, 12], [14, 18]], [[8.5, 12], [14, 18]],
  [[9.5, 14.5]],                       // sábado
];
export const horasAberta = k => HORARIO[k].reduce((s, [a, b]) => s + b - a, 0);
const PALPITE_SEMANA = HORARIO.map((_, k) => horasAberta(k) / horasAberta(1)); // seg-sex 1, sáb ~0,67, dom 0
const FORCA_PALPITE = 6;                    // o palpite vale como 6 dias de dado
// Quanto do expediente de hoje já passou (0 a 1)
function expedientePassado(agora) {
  const k = agora.getDay(), total = horasAberta(k);
  if (!total) return 1;
  const h = agora.getHours() + agora.getMinutes() / 60;
  return HORARIO[k].reduce((s, [a, b]) => s + Math.max(0, Math.min(h, b) - a), 0) / total;
}
const NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const SEMANA = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];

const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const deIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diaMes = d => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;

// ── Períodos ──
export function periodoDe(data, modo) {
  let ano = data.getFullYear(), mes = data.getMonth() + 1;
  if (modo === 'ciclo' && data.getDate() >= DIA_VIRADA) { mes++; if (mes > 12) { mes = 1; ano++; } }
  return { ano, mes };
}
export function limitesPeriodo(ano, mes, modo) {
  if (modo === 'ciclo') return [new Date(ano, mes - 2, DIA_VIRADA), new Date(ano, mes - 1, DIA_VIRADA - 1)];
  return [new Date(ano, mes - 1, 1), new Date(ano, mes, 0)];
}
// Período dos rankings: 'mes' (mês da loja), '30' (dias), '2026' (ano da loja) ou tudo. Devolve [início, fim] em AAAA-MM-DD.
export function limitesRanking(periodo, hoje = new Date()) {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (periodo === 'mes') { const p = periodoDe(hoje, 'ciclo'); return limitesPeriodo(p.ano, p.mes, 'ciclo').map(iso); }
  if (/^20\d\d$/.test(periodo || '')) return [iso(limitesPeriodo(Number(periodo), 1, 'ciclo')[0]), iso(limitesPeriodo(Number(periodo), 12, 'ciclo')[1])];
  if (periodo === '30') return [iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29)), iso(hoje)];
  return ['0000-01-01', '9999-12-31'];
}
// Se o intervalo (AAAA-MM-DD) é UM mês da loja (começa no dia 22 e termina até o dia 21 seguinte),
// devolve { ano, mes, inicio, fim (Date), dias_total, dias_passados }. Senão, null.
export function mesDaLojaDoIntervalo(inicioIso, fimIso, agora = new Date()) {
  if (!inicioIso || !fimIso) return null;
  const ini = deIso(inicioIso), f = deIso(fimIso);
  if (ini.getDate() !== DIA_VIRADA || f < ini) return null;
  const p = periodoDe(ini, 'ciclo');
  const [a, b] = limitesPeriodo(p.ano, p.mes, 'ciclo');
  if (f > b) return null;
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const dias_total = Math.round((b - a) / 86400000) + 1;
  const dias_passados = hoje < a ? 0 : hoje > b ? dias_total : Math.round((hoje - a) / 86400000) + 1;
  return { ...p, inicio: a, fim: b, dias_total, dias_passados };
}

const proximoPeriodo = ({ ano, mes }, n = 1) => {
  const d = new Date(ano, mes - 1 + n, 1);
  return { ano: d.getFullYear(), mes: d.getMonth() + 1 };
};
const nomePeriodo = ({ ano, mes }) => `${NOMES[mes - 1]}/${String(ano).slice(2)}`;
// Expressão SQL que transforma uma data/hora local no período "AAAA-MM"
export const sqlPeriodo = (col, modo) => modo === 'ciclo'
  ? `strftime('%Y-%m', ${col}, '-${DIA_VIRADA - 1} days', 'start of month', '+1 month')`
  : `strftime('%Y-%m', ${col})`;

// ── Feriados ──
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}
const cacheFeriados = {};
function feriadosDoAno(ano) {
  if (cacheFeriados[ano]) return cacheFeriados[ano];
  const f = {};
  const fixo = (md, nome, fator = 0) => { f[`${ano}-${md}`] = { nome, fator }; };
  fixo('01-01', 'Confraternização Universal'); fixo('04-21', 'Tiradentes'); fixo('05-01', 'Dia do Trabalho');
  fixo('09-07', 'Independência'); fixo('10-12', 'N. Sra. Aparecida'); fixo('10-19', 'Dia do Piauí');
  fixo('11-02', 'Finados'); fixo('11-15', 'Proclamação da República'); fixo('11-20', 'Consciência Negra');
  fixo('12-25', 'Natal'); fixo('12-24', 'Véspera de Natal', 0.5); fixo('12-31', 'Véspera de Ano Novo', 0.5);
  const P = pascoa(ano);
  const movel = (n, nome, fator = 0) => { f[iso(somaDias(P, n))] = { nome, fator }; };
  movel(-48, 'Carnaval'); movel(-47, 'Carnaval'); movel(-46, 'Quarta de Cinzas', 0.5);
  movel(-2, 'Sexta-feira Santa'); movel(60, 'Corpus Christi', 0.5);
  return (cacheFeriados[ano] = f);
}
export const fatorCalendario = d => feriadosDoAno(d.getFullYear())[iso(d)]?.fator ?? 1;

// ── Probabilidades (Poisson / Binomial Negativa) ──
function quantis(media, variancia, qs) {
  if (media <= 0) return qs.map(() => 0);
  const nb = variancia > media * 1.0001;
  const r = nb ? (media * media) / (variancia - media) : 0;
  let p = nb ? Math.exp(r * Math.log(r / (r + media))) : Math.exp(-media);
  let acum = p, k = 0;
  const res = [];
  for (const q of qs) {
    while (acum < q && k < 10000) {
      p = nb ? p * (k + r) / (k + 1) * media / (r + media) : p * media / (k + 1);
      k++; acum += p;
    }
    res.push(k);
  }
  return res;
}

// ── Treino ──
// contagem: { 'AAAA-MM-DD': n }. Usa os dias de `inicio` até `ate` (exclusive);
// fracaoHoje: parte do dia `ate` já passada (as OS de hoje entram proporcionais).
function ajustar(contagem, inicio, ate, fracaoHoje = 0) {
  const dias = [];
  for (let d = inicio; d < ate; d = somaDias(d, 1)) dias.push({ d, y: contagem[iso(d)] || 0, peso: 1 });
  if (fracaoHoje > 0 && ate >= inicio) dias.push({ d: ate, y: contagem[iso(ate)] || 0, peso: fracaoHoje });

  // 2. Força de cada dia da semana (só dias normais, sem feriado)
  const S = Array(7).fill(0), N = Array(7).fill(0);
  dias.forEach(({ d, y, peso }) => { if (fatorCalendario(d) === 1) { S[d.getDay()] += y; N[d.getDay()] += peso; } });
  const nUteis = [1, 2, 3, 4, 5].reduce((s, k) => s + N[k], 0);
  const rho = nUteis > 0 ? [1, 2, 3, 4, 5].reduce((s, k) => s + S[k], 0) / nUteis : 0;
  const forca = PALPITE_SEMANA.map((palp, k) => rho > 0
    ? (S[k] + FORCA_PALPITE * palp * rho) / ((N[k] + FORCA_PALPITE) * rho)
    : palp);
  const capacidade = d => {
    const f = fatorCalendario(d);
    return forca[d.getDay()] * f;
  };

  // 3. Ritmo com esquecimento (posterior Gamma)
  const decai = Math.pow(0.5, 1 / MEIA_VIDA);
  const B0 = 3;
  let a = B0 * (rho > 0 ? rho : 0.5), b = B0;
  const fim = dias.length ? dias[dias.length - 1].d : ate;
  dias.forEach(({ d, y, peso }) => {
    let c = capacidade(d) * peso;
    if (c < 0.2 * peso && y > 0) c = peso;     // loja abriu num dia "fechado": conta como dia normal
    const idade = Math.round((fim - d) / 86400000);
    const w = Math.pow(decai, idade);
    a += w * y; b += w * c;
  });
  const lambda = a / b;

  // 4. Variação além do esperado (dispersão de Pearson)
  let soma = 0, n = 0;
  dias.forEach(({ d, y, peso }) => {
    const mu = lambda * capacidade(d) * peso;
    if (mu > 0.05) { soma += (y - mu) ** 2 / mu; n++; }
  });
  const dispersao = n > 10 ? Math.min(4, Math.max(1, soma / (n - 1))) : 1.3;

  return { lambda, a, dispersao, forca, capacidade, diasTreino: dias.length };
}

// Previsão da soma de OS em uma lista de dias (com capacidades)
function prever(modelo, capacidadeTotal) {
  const media = modelo.lambda * capacidadeTotal;
  const variancia = media * modelo.dispersao + (media * media) / modelo.a;
  const [min, mediana, max] = quantis(media, variancia, [0.1, 0.5, 0.9]);
  return { media, mediana, min, max };
}
const capacidadeEntre = (modelo, de, ate) => { // inclusive
  let c = 0;
  for (let d = de; d <= ate; d = somaDias(d, 1)) c += modelo.capacidade(d);
  return c;
};
// Dias de loja aberta (seg-sáb, sem feriado) e quantos são sábados
const contarDiasAbertos = (de, ate) => {
  let dias = 0, sabados = 0;
  for (let d = de; d <= ate; d = somaDias(d, 1)) {
    if (d.getDay() !== 0 && fatorCalendario(d) > 0) { dias++; if (d.getDay() === 6) sabados++; }
  }
  return { dias, sabados };
};
const somaContagem = (contagem, de, ate) => {
  let n = 0;
  for (let d = de; d <= ate; d = somaDias(d, 1)) n += contagem[iso(d)] || 0;
  return n;
};
const feriadosEntre = (de, ate) => {
  const r = [];
  for (let d = de; d <= ate; d = somaDias(d, 1)) {
    const f = feriadosDoAno(d.getFullYear())[iso(d)];
    if (f && d.getDay() !== 0) r.push({ data: diaMes(d), nome: f.nome, meio: f.fator > 0 });
  }
  return r;
};

/**
 * contagem: { 'AAAA-MM-DD': quantidade de OS que entraram no dia }
 * inicioRegistro: Date — 1º dia do uso contínuo do sistema
 */
export function calcularPrevisao(contagem, inicioRegistro, modo = 'ciclo', agora = new Date()) {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (!inicioRegistro || inicioRegistro > hoje) return null;
  const passadoHoje = expedientePassado(agora);

  const modelo = ajustar(contagem, inicioRegistro, hoje, passadoHoje);
  const diasHistorico = Math.round((hoje - inicioRegistro) / 86400000) + 1;

  // ── Período atual ──
  const atual = periodoDe(hoje, modo);
  const [ini, fim] = limitesPeriodo(atual.ano, atual.mes, modo);
  const ateAgora = somaContagem(contagem, ini, hoje);
  const capRestante = modelo.capacidade(hoje) * (1 - passadoHoje) + capacidadeEntre(modelo, somaDias(hoje, 1), fim);
  const resto = prever(modelo, capRestante);
  const diasTotal = contarDiasAbertos(ini, fim);
  const restam = contarDiasAbertos(passadoHoje < 1 ? hoje : somaDias(hoje, 1), fim);

  // Situação: comparado ao que o modelo esperava ANTES do período começar
  let situacao = null;
  if (ini > inicioRegistro && (ini - inicioRegistro) / 86400000 >= 21) {
    const antes = ajustar(contagem, inicioRegistro, ini);
    const capFeita = capacidadeEntre(antes, ini, somaDias(hoje, -1)) + antes.capacidade(hoje) * passadoHoje;
    if (capFeita >= 1) {
      const esp = prever(antes, capFeita);
      situacao = ateAgora > esp.max ? 'acima' : ateAgora < esp.min ? 'abaixo' : 'dentro';
    }
  }

  // ── Próximo período ──
  const prox = proximoPeriodo(atual);
  const [pIni, pFim] = limitesPeriodo(prox.ano, prox.mes, modo);
  const pPrev = prever(modelo, capacidadeEntre(modelo, pIni, pFim));

  // ── Mês típico: média da capacidade dos próximos 12 períodos ──
  let capTipica = 0;
  for (let i = 1; i <= 12; i++) {
    const p = proximoPeriodo(atual, i);
    const [a, b] = limitesPeriodo(p.ano, p.mes, modo);
    capTipica += capacidadeEntre(modelo, a, b) / 12;
  }
  const tipico = prever(modelo, capTipica);

  // ── Tendência: ritmo de hoje x ritmo de 8 semanas atrás ──
  let tendencia = null;
  const corte = somaDias(hoje, -56);
  if ((corte - inicioRegistro) / 86400000 >= 28) {
    const antigo = ajustar(contagem, inicioRegistro, corte).lambda;
    if (antigo > 0) {
      const perc = (modelo.lambda - antigo) / antigo * 100;
      tendencia = { perc, direcao: perc > 10 ? 'subindo' : perc < -10 ? 'descendo' : 'estavel' };
    }
  }

  // ── Auto-avaliação: previsão feita no meio de cada período fechado x o que aconteceu ──
  const testes = [];
  for (let i = 1; i <= 6; i++) {
    const p = proximoPeriodo(atual, -i);
    const [a, b] = limitesPeriodo(p.ano, p.mes, modo);
    const meio = somaDias(a, Math.floor((b - a) / 86400000 / 2));
    if ((meio - inicioRegistro) / 86400000 < 14) break;
    const m = ajustar(contagem, inicioRegistro, meio);
    const feito = somaContagem(contagem, a, somaDias(meio, -1));
    const real = somaContagem(contagem, a, b);
    const prev = feito + prever(m, capacidadeEntre(m, meio, b)).media;
    testes.push({ nome: nomePeriodo(p), previsto: Math.round(prev), real });
  }
  const acerto = testes.length ? {
    meses: testes.length,
    erro_medio: testes.reduce((s, t) => s + Math.abs(t.previsto - t.real), 0) / testes.length,
    erro_perc: testes.reduce((s, t) => s + Math.abs(t.previsto - t.real), 0) / Math.max(1, testes.reduce((s, t) => s + t.real, 0)) * 100,
    testes,
  } : null;

  let confianca = diasHistorico < 60 ? 'aprendendo' : diasHistorico < 150 ? 'razoavel' : 'boa';
  if (acerto && acerto.erro_perc > 35 && confianca === 'boa') confianca = 'razoavel';

  // Mesmo período do ano passado
  const [aIni, aFim] = limitesPeriodo(atual.ano - 1, atual.mes, modo);
  const anoPassado = aFim >= inicioRegistro || somaContagem(contagem, aIni, aFim) > 0 ? somaContagem(contagem, aIni, aFim) : null;

  // Força dos dias da semana em relação à média de seg-sex
  const mediaUtil = [1, 2, 3, 4, 5].reduce((s, k) => s + modelo.forca[k], 0) / 5;
  const semana = modelo.forca.map((f, k) => ({ dia: SEMANA[k], forca: f / mediaUtil, por_dia: modelo.lambda * f }));

  return {
    modo,
    inicio_registro: iso(inicioRegistro),
    inicio_registro_nome: diaMes(inicioRegistro) + '/' + String(inicioRegistro.getFullYear()).slice(2),
    dias_historico: diasHistorico,
    confianca,
    por_dia_util: modelo.lambda * mediaUtil,
    semana,
    esperado: tipico.media,
    faixa: { min: tipico.min, max: tipico.max },
    dias_uteis_tipico: Math.round(capTipica / mediaUtil),
    tendencia,
    acerto,
    mes_atual: {
      ano: atual.ano, mes: atual.mes, nome: nomePeriodo(atual),
      inicio: diaMes(ini), fim: diaMes(fim),
      ate_agora: ateAgora,
      projecao: ateAgora + resto.media,
      min: ateAgora + resto.min, max: ateAgora + resto.max,
      dias_abertos_total: diasTotal.dias, dias_abertos_restantes: restam.dias, sabados_restantes: restam.sabados,
      feriados: feriadosEntre(hoje, fim),
      situacao, ano_passado: anoPassado,
    },
    proximo: {
      ano: prox.ano, mes: prox.mes, nome: nomePeriodo(prox),
      inicio: diaMes(pIni), fim: diaMes(pFim),
      previsao: pPrev.media, min: pPrev.min, max: pPrev.max,
      dias_abertos: contarDiasAbertos(pIni, pFim).dias,
      feriados: feriadosEntre(pIni, pFim),
    },
  };
}
