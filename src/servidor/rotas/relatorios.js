import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';
import { lerContas } from './lembretes-contas.js';

const router = Router();
router.use(autenticar);

// ─── SUBQUERY reutilizável: custo de itens por OS ─────────────────────────────
const sqCustoItens = `(SELECT COALESCE(SUM(io.valor_custo * io.quantidade),0) FROM itens_os io WHERE io.ordem_id = os.id)`;

// ─── Data em que o dinheiro entrou (hora local) ──────────────────────────────
// Usa a data de saída da OS; se vazia, cai na data de entrada.
// data_saida vem em dois formatos: ISO com "Z" (UTC, gerado automaticamente)
// ou "YYYY-MM-DDTHH:MM" (hora local, digitado no campo). data_entrada é UTC.
// Data do pagamento: quando a OS entrou em "Entregue" (ou "Sem reparo"), pelo histórico de status.
// Sem histórico, usa a data de saída; sem ela, a data de entrada.
const sqEntrouNoStatus = `(SELECT MAX(h.inicio) FROM os_status_historico h WHERE h.ordem_id = os.id AND h.status = os.status)`;
const sqDataRecebimento = `(CASE
  WHEN os.status IN ('entregue','sem_reparo') AND ${sqEntrouNoStatus} IS NOT NULL THEN datetime(${sqEntrouNoStatus}, 'localtime')
  WHEN os.data_saida IS NULL OR os.data_saida = '' THEN datetime(os.data_entrada, 'localtime')
  WHEN os.data_saida LIKE '%Z' THEN datetime(os.data_saida, 'localtime')
  ELSE datetime(os.data_saida)
END)`;

// Data de referência dos relatórios por período: OS paga (entregue / sem reparo) conta no dia
// em que foi paga; "Finalizado" é só pronto para retirada, ainda não entra no dinheiro; OS em aberto/cancelada conta no dia em que entrou.
const sqDataRef = `(CASE WHEN os.status IN ('entregue','sem_reparo')
  THEN ${sqDataRecebimento} ELSE datetime(os.data_entrada, 'localtime') END)`;
const noPeriodo = `date(${sqDataRef}) BETWEEN ? AND ?`;

// Fator que aplica o desconto da OS a cada item, proporcionalmente
// (valor_pecas = soma dos itens; o desconto vale para itens + mão de obra)
const sqFatorDesconto = `(CASE WHEN (os.valor_pecas + os.valor_mao_obra) > 0
  THEN os.valor_total * 1.0 / (os.valor_pecas + os.valor_mao_obra) ELSE 1 END)`;

const FINALIZADA = `os.status IN ('entregue','sem_reparo')`;

// ─── Valores financeiros só para admin ───────────────────────────────────────
// A tela já esconde, mas o servidor também não envia para o técnico.
const ehAdmin = req => req.usuario?.perfil === 'admin';
function semCampos(linhas, campos) {
  return linhas.map(l => {
    const c = { ...l };
    campos.forEach(k => delete c[k]);
    return c;
  });
}

// ─── Contas fixas (aluguel, luz) cadastradas em Lembretes de Contas ──────────
// Período que começa no dia 1 conta o mês inteiro de cada mês tocado;
// períodos curtos (hoje, semana) contam proporcional aos dias (mês = 30 dias).
function despesasFixas(inicio, fim) {
  const contas = lerContas()
    .filter(c => (parseFloat(c.valor) || 0) > 0)
    .map(c => ({ nome: c.nome, valor: parseFloat(c.valor) }));
  const mensal = contas.reduce((s, c) => s + c.valor, 0);

  const [ai, mi, di] = inicio.split('-').map(Number);
  const [af, mf, df] = fim.split('-').map(Number);
  let meses;
  if (di === 1) meses = (af - ai) * 12 + (mf - mi) + 1;
  else meses = (Date.UTC(af, mf - 1, df) - Date.UTC(ai, mi - 1, di)) / 86400000 / 30 + 1 / 30;
  meses = Math.max(0, meses);

  return { contas, mensal, meses, periodo: mensal * meses };
}

function totaisPeriodo(inicio, fim) {
  const t = db.prepare(`
    SELECT
      COUNT(*) as total_os,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN 1 ELSE 0 END), 0) as finalizadas,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.valor_total ELSE 0 END), 0) as faturamento,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.valor_pecas ELSE 0 END), 0) as total_pecas,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.valor_mao_obra ELSE 0 END), 0) as total_mao_obra,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.desconto + COALESCE(os.valor_cupom, 0) ELSE 0 END), 0) as total_desconto,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.custo_mao_obra ELSE 0 END), 0) as custo_total_mao_obra,
      COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN ${sqCustoItens} ELSE 0 END), 0) as custo_total_itens
    FROM ordens_servico os
    WHERE ${noPeriodo}
  `).get(inicio, fim);

  const custo_total = t.custo_total_itens + t.custo_total_mao_obra;
  const lucro_bruto = t.faturamento - custo_total;
  const margem = t.faturamento > 0 ? (lucro_bruto / t.faturamento) * 100 : 0;
  const ticket_medio = t.finalizadas > 0 ? t.faturamento / t.finalizadas : 0;

  const fixas = despesasFixas(inicio, fim);
  const lucro_liquido = lucro_bruto - fixas.periodo;

  // Ponto de equilíbrio: só faz sentido quando o período é um único mês a partir do dia 1
  const umMes = inicio.endsWith('-01') && inicio.slice(0, 7) === fim.slice(0, 7);
  const equilibrio = umMes && fixas.mensal > 0
    ? { contas_mes: fixas.mensal, coberto: Math.min(fixas.mensal, Math.max(0, lucro_bruto)), falta: Math.max(0, fixas.mensal - lucro_bruto) }
    : null;

  return {
    ...t, custo_total, lucro_bruto, margem, ticket_medio,
    despesas_fixas: fixas.periodo, despesas_fixas_mensal: fixas.mensal,
    despesas_fixas_meses: fixas.meses, contas_fixas: fixas.contas,
    lucro_liquido, equilibrio,
  };
}

const CAMPOS_TOTAIS_VALOR = ['faturamento','total_pecas','total_mao_obra','total_desconto','custo_total_mao_obra',
  'custo_total_itens','custo_total','lucro_bruto','margem','ticket_medio','despesas_fixas','despesas_fixas_mensal',
  'despesas_fixas_meses','contas_fixas','lucro_liquido','equilibrio'];

// ─── GET /api/relatorios/dashboard ───────────────────────────────────────────
router.get('/dashboard', (req, res) => {
  const total_os    = db.prepare("SELECT COUNT(*) as total FROM ordens_servico").get().total;
  const os_abertas  = db.prepare("SELECT COUNT(*) as total FROM ordens_servico WHERE status NOT IN ('finalizado','entregue','sem_reparo','cancelado')").get().total;
  const os_hoje     = db.prepare("SELECT COUNT(*) as total FROM ordens_servico WHERE date(data_entrada, 'localtime') = date('now','localtime')").get().total;
  const total_clientes = db.prepare("SELECT COUNT(*) as total FROM clientes").get().total;

  // Faturamento e custos contam no mês/dia em que a OS foi finalizada/entregue (bate com o extrato)
  const noMes  = `strftime('%Y-%m', ${sqDataRecebimento}) = strftime('%Y-%m', 'now','localtime')`;
  const noDia  = `date(${sqDataRecebimento}) = date('now','localtime')`;

  const faturamento_mes = db.prepare(`
    SELECT COALESCE(SUM(os.valor_total),0) as total FROM ordens_servico os
    WHERE os.status IN ('entregue','sem_reparo') AND ${noMes}
  `).get().total;

  const faturamento_hoje = db.prepare(`
    SELECT COALESCE(SUM(os.valor_total),0) as total FROM ordens_servico os
    WHERE os.status IN ('entregue','sem_reparo') AND ${noDia}
  `).get().total;

  // Lucro do mês
  const custoMesItens = db.prepare(`
    SELECT COALESCE(SUM(io.valor_custo * io.quantidade), 0) AS total
    FROM itens_os io
    JOIN ordens_servico os ON os.id = io.ordem_id
    WHERE os.status IN ('entregue','sem_reparo') AND ${noMes}
  `).get().total;

  const custoMesMO = db.prepare(`
    SELECT COALESCE(SUM(os.custo_mao_obra), 0) AS total FROM ordens_servico os
    WHERE os.status IN ('entregue','sem_reparo') AND ${noMes}
  `).get().total;

  const lucro_mes = faturamento_mes - (custoMesItens + custoMesMO);

  const por_status = db.prepare(`
    SELECT status, COUNT(*) as quantidade FROM ordens_servico
    WHERE status NOT IN ('cancelado')
    GROUP BY status
  `).all();

  const ultimas_os = db.prepare(`
    SELECT os.id, os.numero, os.status, os.data_entrada, os.data_saida, os.updated_at, os.valor_total,
           c.nome AS cliente_nome, c.foto AS cliente_foto, c.telefone AS cliente_telefone, os.problema_descrito,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    ORDER BY os.id DESC
  `).all();

  const estoque_critico = db.prepare(`
    SELECT id, nome, estoque, estoque_minimo FROM produtos
    WHERE estoque <= estoque_minimo AND ativo = 1
    ORDER BY estoque ASC LIMIT 5
  `).all();

  res.json({
    total_os, os_abertas, os_hoje, total_clientes,
    faturamento_mes, faturamento_hoje, lucro_mes,
    por_status, ultimas_os, estoque_critico
  });
});

// ─── GET /api/relatorios/caixa-mes ───────────────────────────────────────────
// As OS que formam o "Líquido do mês" do Painel (mesma regra), uma por linha, com data do pagamento.
// ?mes=AAAA-MM (padrão: mês atual)
router.get('/caixa-mes', apenasAdmin, (req, res) => {
  const mes = /^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : null;
  const filtroMes = mes ? `strftime('%Y-%m', ${sqDataRecebimento}) = ?` : `strftime('%Y-%m', ${sqDataRecebimento}) = strftime('%Y-%m', 'now','localtime')`;
  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.status, os.valor_total, os.custo_mao_obra, os.forma_pagamento,
           ${sqDataRecebimento} AS pago_em,
           c.nome AS cliente_nome, e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           COALESCE((SELECT SUM(io.valor_custo * io.quantidade) FROM itens_os io WHERE io.ordem_id = os.id), 0) AS custo_itens
      FROM ordens_servico os
      LEFT JOIN clientes c ON c.id = os.cliente_id
      LEFT JOIN equipamentos e ON e.id = os.equipamento_id
     WHERE os.status IN ('entregue','sem_reparo') AND ${filtroMes}
     ORDER BY pago_em DESC, os.id DESC
  `).all(...(mes ? [mes] : [])).map(o => ({
    ...o,
    custo_total: (o.custo_itens || 0) + (o.custo_mao_obra || 0),
    liquido: (o.valor_total || 0) - ((o.custo_itens || 0) + (o.custo_mao_obra || 0)),
  }));
  const bruto = ordens.reduce((t, o) => t + (o.valor_total || 0), 0);
  const custos = ordens.reduce((t, o) => t + o.custo_total, 0);
  res.json({ mes: mes || null, ordens, bruto, custos, liquido: bruto - custos });
});

// ─── Previsão de entrada de OS ───────────────────────────────────────────────
// Responde "quantas OS posso esperar por mês?" com base no ritmo RECENTE da loja.
//  • Início do registro contínuo: o 1º mês do trecho atual sem meses vazios (ex.: a loja
//    usou o sistema em abr/mai, parou e voltou em out). É detectado uma vez e fica salvo:
//    daí em diante um mês com 0 OS é real e CONTA na previsão.
//  • Esperado por mês: média dos últimos meses FECHADOS (até 6), com peso maior para os
//    mais recentes. Se ainda há menos de 3 meses fechados contínuos, completa com meses
//    antigos que tiveram OS e marca a previsão como "aprendendo".
//  • Mês atual: OS já abertas + o que falta do mês no ritmo esperado (mistura do ritmo
//    real do mês com o histórico, pesando mais o real conforme o mês avança).
const chaveMes = (a, m) => `${a}-${String(m).padStart(2, '0')}`;
function mesAnterior(chave, n = 1) {
  const [a, m] = chave.split('-').map(Number);
  const d = new Date(a, m - 1 - n, 1);
  return chaveMes(d.getFullYear(), d.getMonth() + 1);
}
function nomeMesCurto(chave) {
  const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const [a, m] = chave.split('-').map(Number);
  return `${nomes[m - 1]}/${String(a).slice(2)}`;
}

function previsaoOS(agora = new Date()) {
  const contagem = {};
  db.prepare(`SELECT strftime('%Y-%m', data_entrada, 'localtime') AS mes, COUNT(*) AS n
              FROM ordens_servico WHERE data_entrada IS NOT NULL GROUP BY mes`).all()
    .forEach(r => { contagem[r.mes] = r.n; });
  const qtd = k => contagem[k] || 0;
  const mesAtual = chaveMes(agora.getFullYear(), agora.getMonth() + 1);
  const comOS = Object.keys(contagem).filter(k => qtd(k) > 0 && k <= mesAtual).sort();
  if (comOS.length === 0) return null;

  // Início do registro contínuo (detectado uma vez, depois fica fixo)
  let inicio = null;
  try { inicio = JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'inicio_registro_continuo'").get()?.valor || 'null'); } catch (_) {}
  if (!inicio) {
    let k = qtd(mesAtual) > 0 ? mesAtual : mesAnterior(mesAtual);
    while (qtd(mesAnterior(k)) > 0) k = mesAnterior(k);
    inicio = qtd(k) > 0 ? k : comOS[comOS.length - 1];
    db.prepare("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('inicio_registro_continuo', ?)").run(JSON.stringify(inicio));
  }

  // Meses fechados do período contínuo (zeros contam), do mais recente para o mais antigo
  const fechados = [];
  for (let k = mesAnterior(mesAtual); k >= inicio && fechados.length < 6; k = mesAnterior(k)) fechados.push(k);
  const mesesContinuos = fechados.length;
  // Pouco histórico: completa com meses antigos que tiveram OS
  const base = [...fechados];
  for (let i = comOS.length - 1; i >= 0 && base.length < 3; i--) {
    if (comOS[i] < inicio) base.push(comOS[i]);
  }

  let esperado = null, faixa = null;
  if (base.length > 0) {
    // Peso por recência: o mês mais recente vale mais
    let soma = 0, pesos = 0;
    base.forEach((k, i) => { const p = base.length - i; soma += qtd(k) * p; pesos += p; });
    esperado = soma / pesos;
    // Faixa "normal": com 5+ meses ignora o melhor e o pior (um mês atípico não estica a faixa)
    let valores = base.map(qtd).sort((a, b) => a - b);
    if (valores.length >= 5) valores = valores.slice(1, -1);
    faixa = { min: valores[0], max: valores[valores.length - 1] };
  }

  // Tendência: últimos 3 meses fechados x os 3 anteriores (só com 6 meses contínuos)
  let tendencia = null;
  if (fechados.length >= 6) {
    const rec = fechados.slice(0, 3).reduce((s, k) => s + qtd(k), 0) / 3;
    const ant = fechados.slice(3, 6).reduce((s, k) => s + qtd(k), 0) / 3;
    const perc = ant > 0 ? ((rec - ant) / ant) * 100 : (rec > 0 ? 100 : 0);
    tendencia = { perc, direcao: perc > 10 ? 'subindo' : perc < -10 ? 'descendo' : 'estavel' };
  }

  // Projeção do mês atual
  const diasNoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
  const decorrido = Math.min(1, Math.max(0.03, (agora.getDate() - 1 + agora.getHours() / 24 + agora.getMinutes() / 1440) / diasNoMes));
  const ateAgora = qtd(mesAtual);
  const ritmoReal = ateAgora / decorrido;                         // OS/mês se continuar igual
  const ritmo = esperado == null ? ritmoReal : decorrido * ritmoReal + (1 - decorrido) * esperado;
  const projecao = ateAgora + (1 - decorrido) * ritmo;
  let situacao = null;
  if (esperado != null && esperado > 0) {
    const esperadoAteAgora = esperado * decorrido;
    situacao = ateAgora > esperadoAteAgora * 1.15 ? 'acima' : ateAgora < esperadoAteAgora * 0.85 ? 'abaixo' : 'dentro';
  }

  // Mesmo mês do ano passado (só se a loja já registrava nessa época)
  const mesAnoPassado = mesAnterior(mesAtual, 12);
  const anoPassado = (mesAnoPassado >= inicio || qtd(mesAnoPassado) > 0) ? qtd(mesAnoPassado) : null;

  return {
    inicio_registro: inicio,
    inicio_registro_nome: nomeMesCurto(inicio),
    esperado, faixa,
    base: base.map(k => ({ mes: k, nome: nomeMesCurto(k), total: qtd(k) })),
    meses_continuos: mesesContinuos,
    confianca: mesesContinuos >= 6 ? 'boa' : mesesContinuos >= 3 ? 'razoavel' : 'aprendendo',
    tendencia,
    mes_atual: {
      mes: mesAtual, nome: nomeMesCurto(mesAtual), ate_agora: ateAgora,
      decorrido, dia: agora.getDate(), dias_no_mes: diasNoMes,
      projecao, situacao,
      ano_passado: anoPassado,
    },
  };
}

// ─── GET /api/relatorios/os-por-mes?ano=YYYY ─────────────────────────────────
// data_entrada é gravada em UTC (CURRENT_TIMESTAMP) → 'localtime' evita que uma OS
// aberta depois das 21h do último dia do mês caia no mês seguinte.
// Retorna os 12 meses do ano (Jan-Dez) com contagem de OS, mês campeão e anos disponíveis.
// Se o ano não for informado, usa o ano corrente (reset automático a cada ano).
router.get('/os-por-mes', (req, res) => {
  const anoAtual = new Date().getFullYear();
  const ano = parseInt(req.query.ano) || anoAtual;

  // Contagem por mês e por status do ano inteiro
  const linhas = db.prepare(`
    SELECT
      CAST(strftime('%m', data_entrada, 'localtime') AS INTEGER) AS mes,
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('entregue','sem_reparo') THEN 1 ELSE 0 END) AS finalizadas,
      SUM(CASE WHEN status NOT IN ('finalizado','entregue','sem_reparo','cancelado') THEN 1 ELSE 0 END) AS abertas,
      SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS canceladas,
      0 AS faturamento
    FROM ordens_servico
    WHERE strftime('%Y', data_entrada, 'localtime') = ?
    GROUP BY mes
  `).all(String(ano));

  const mapa = {};
  linhas.forEach(l => { mapa[l.mes] = l; });

  // Faturamento entra no mês em que a OS foi paga (contagem de OS continua pelo mês de entrada)
  db.prepare(`
    SELECT CAST(strftime('%m', ${sqDataRecebimento}) AS INTEGER) AS mes, SUM(os.valor_total) AS faturamento
    FROM ordens_servico os
    WHERE os.status IN ('entregue','sem_reparo') AND strftime('%Y', ${sqDataRecebimento}) = ?
    GROUP BY mes
  `).all(String(ano)).forEach(f => {
    mapa[f.mes] = { ...(mapa[f.mes] || { total: 0, finalizadas: 0, abertas: 0, canceladas: 0 }), faturamento: f.faturamento };
  });

  const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const meses = [];
  for (let m = 1; m <= 12; m++) {
    const row = mapa[m] || { total: 0, finalizadas: 0, abertas: 0, canceladas: 0, faturamento: 0 };
    meses.push({
      mes: m,
      nome: nomes[m - 1],
      total: row.total || 0,
      finalizadas: row.finalizadas || 0,
      abertas: row.abertas || 0,
      canceladas: row.canceladas || 0,
      faturamento: row.faturamento || 0,
    });
  }

  // Mês campeão (maior total). Em caso de empate, pega o primeiro.
  let campeao = null;
  for (const m of meses) {
    if (m.total > 0 && (!campeao || m.total > campeao.total)) campeao = m;
  }

  // Total do ano e média mensal
  const total_ano = meses.reduce((s, m) => s + m.total, 0);
  // Média só dos meses com OS registrada: meses sem uso do sistema (e os que ainda
  // não chegaram) não entram como zero e não puxam a média para baixo.
  const mesesComOS = meses.filter(m => m.total > 0).length;
  const media = mesesComOS > 0 ? total_ano / mesesComOS : 0;

  // Mês mais fraco: só meses já fechados e com OS (mês corrente ainda pode crescer)
  const hojeD = new Date();
  const fechado = m => ano < anoAtual || (ano === anoAtual && m.mes < hojeD.getMonth() + 1);
  let mais_fraco = null;
  for (const m of meses) {
    if (m.total > 0 && fechado(m) && (!mais_fraco || m.total < mais_fraco.total)) mais_fraco = m;
  }

  // Anos disponíveis (para o seletor)
  const anosRows = db.prepare(`
    SELECT DISTINCT CAST(strftime('%Y', data_entrada, 'localtime') AS INTEGER) AS ano
    FROM ordens_servico
    WHERE data_entrada IS NOT NULL
    ORDER BY ano DESC
  `).all();
  const anos_disponiveis = anosRows.map(r => r.ano);
  if (!anos_disponiveis.includes(anoAtual)) anos_disponiveis.unshift(anoAtual);

  res.json({
    ano,
    ano_atual: anoAtual,
    meses,
    campeao,
    total_ano,
    media,
    mais_fraco,
    anos_disponiveis,
    // Previsão vale sempre para "agora" (a tela mostra só no ano atual)
    previsao: (() => { try { return previsaoOS(); } catch (e) { console.error('[Previsão OS]', e.message); return null; } })(),
  });
});

// ─── GET /api/relatorios/periodo?inicio=&fim= ────────────────────────────────
router.get('/periodo', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.status, os.data_entrada, os.data_saida,
           os.valor_pecas, os.valor_mao_obra, os.desconto, os.valor_total,
           os.custo_mao_obra, os.forma_pagamento,
           c.nome AS cliente_nome,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           u.nome AS tecnico_nome,
           ${sqCustoItens} AS custo_itens,
           ${sqDataRecebimento} AS data_recebimento
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    WHERE ${noPeriodo}
    ORDER BY os.data_entrada DESC
  `).all(inicio, fim);

  const totais = totaisPeriodo(inicio, fim);

  if (!ehAdmin(req)) {
    return res.json({
      ordens: semCampos(ordens, ['valor_pecas','valor_mao_obra','desconto','valor_total','custo_mao_obra','custo_itens','forma_pagamento']),
      totais: semCampos([totais], CAMPOS_TOTAIS_VALOR)[0],
    });
  }

  // Período anterior para comparação (calculado pela tela: mês passado, ano passado...)
  const { ant_inicio, ant_fim } = req.query;
  const anterior = ant_inicio && ant_fim ? { inicio: ant_inicio, fim: ant_fim, ...totaisPeriodo(ant_inicio, ant_fim) } : null;

  // Recebido por forma de pagamento — para bater com extrato/caixa
  const formas_pagamento = db.prepare(`
    SELECT COALESCE(NULLIF(TRIM(os.forma_pagamento), ''), 'Não informado') AS forma,
           COUNT(*) AS qtd, COALESCE(SUM(os.valor_total), 0) AS total
    FROM ordens_servico os
    WHERE ${FINALIZADA} AND ${noPeriodo}
    GROUP BY forma
    ORDER BY total DESC
  `).all(inicio, fim);

  // Meta do mês: só quando o período é um único mês a partir do dia 1
  let meta = null;
  const valorMeta = lerMeta();
  if (valorMeta > 0 && inicio.endsWith('-01') && inicio.slice(0, 7) === fim.slice(0, 7)) {
    const [a, m] = inicio.split('-').map(Number);
    const diasNoMes = new Date(a, m, 0).getDate();
    const hoje = new Date();
    const mesAtual = a === hoje.getFullYear() && m === hoje.getMonth() + 1;
    // Projeção: ritmo de hoje até o fim do mês (só para o mês corrente)
    const projecao = mesAtual ? totais.faturamento / hoje.getDate() * diasNoMes : null;
    meta = { valor: valorMeta, pct: totais.faturamento / valorMeta * 100, projecao,
             falta: Math.max(0, valorMeta - totais.faturamento),
             dias_restantes: mesAtual ? diasNoMes - hoje.getDate() : 0 };
  }

  res.json({ ordens, totais, anterior, formas_pagamento, meta });
});

// ─── Meta mensal de faturamento ──────────────────────────────────────────────
function lerMeta() {
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'meta_faturamento_mensal'").get();
  return parseFloat(row?.valor) || 0;
}
router.get('/meta', apenasAdmin, (req, res) => res.json({ valor: lerMeta() }));
router.put('/meta', apenasAdmin, (req, res) => {
  const valor = Math.max(0, parseFloat(req.body?.valor) || 0);
  db.prepare("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('meta_faturamento_mensal', ?)").run(String(valor));
  res.json({ valor });
});

// ─── GET /api/relatorios/evolucao ────────────────────────────────────────────
// Últimos 12 meses (até o mês atual): faturamento, custo, lucro bruto e líquido.
// Contas fixas usam os valores atuais de Lembretes de Contas para todos os meses.
router.get('/evolucao', apenasAdmin, (req, res) => {
  const hoje = new Date();
  const meses = [];
  for (let n = 11; n >= 0; n--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - n, 1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const linhas = db.prepare(`
    SELECT strftime('%Y-%m', ${sqDataRecebimento}) AS mes,
           COUNT(*) AS finalizadas,
           COALESCE(SUM(os.valor_total), 0) AS faturamento,
           COALESCE(SUM(${sqCustoItens} + os.custo_mao_obra), 0) AS custo
    FROM ordens_servico os
    WHERE ${FINALIZADA} AND strftime('%Y-%m', ${sqDataRecebimento}) BETWEEN ? AND ?
    GROUP BY mes
  `).all(meses[0], meses[11]);
  const mapa = Object.fromEntries(linhas.map(l => [l.mes, l]));

  const fixasMensal = despesasFixas(`${meses[11]}-01`, `${meses[11]}-01`).mensal;
  const NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  res.json({
    despesas_fixas_mensal: fixasMensal,
    meses: meses.map(mes => {
      const l = mapa[mes] || { finalizadas: 0, faturamento: 0, custo: 0 };
      const lucro_bruto = l.faturamento - l.custo;
      return {
        mes, nome: `${NOMES[Number(mes.slice(5)) - 1]}/${mes.slice(2, 4)}`,
        finalizadas: l.finalizadas, faturamento: l.faturamento, custo: l.custo,
        lucro_bruto, lucro_liquido: lucro_bruto - fixasMensal,
      };
    }),
  });
});

// ─── GET /api/relatorios/operacional?inicio=&fim= ────────────────────────────
// Tempo de reparo (entrada → pagamento) das OS finalizadas no período
// e OS em aberto há muito tempo (independe do período).
// OS lançada no sistema depois de entregue tem pagamento antes da entrada → fica fora (NULL) das médias
const sqDiasReparoBruto = `(julianday(${sqDataRecebimento}) - julianday(datetime(os.data_entrada, 'localtime')))`;
const sqDiasReparo = `(CASE WHEN ${sqDiasReparoBruto} >= 0 THEN ${sqDiasReparoBruto} END)`;
router.get('/operacional', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const reparo = db.prepare(`
    SELECT COUNT(${sqDiasReparo}) AS qtd, COUNT(*) - COUNT(${sqDiasReparo}) AS ignoradas, AVG(${sqDiasReparo}) AS media, MIN(${sqDiasReparo}) AS minimo, MAX(${sqDiasReparo}) AS maximo
    FROM ordens_servico os
    WHERE ${FINALIZADA} AND ${noPeriodo}
  `).get(inicio, fim);

  const em_aberto = db.prepare(`
    SELECT os.id, os.numero, os.status, c.nome AS cliente_nome,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo, u.nome AS tecnico_nome,
           CAST(julianday('now') - julianday(os.data_entrada) AS INTEGER) AS dias_aberta,
           CAST(julianday('now') - julianday(COALESCE(os.updated_at, os.data_entrada)) AS INTEGER) AS dias_sem_mexer,
           CAST(julianday('now') - julianday(hu.inicio) AS INTEGER) AS dias_no_status,
           hu.parcial AS no_status_parcial
    FROM ordens_servico os
    LEFT JOIN os_status_historico hu ON hu.id = (
      SELECT h.id FROM os_status_historico h WHERE h.ordem_id = os.id ORDER BY h.inicio DESC, h.id DESC LIMIT 1)
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    WHERE os.status NOT IN ('finalizado','entregue','sem_reparo','cancelado','aguardando_pagamento')
    ORDER BY dias_aberta DESC
  `).all();

  res.json({ reparo, em_aberto, ...tempoPorEtapa(inicio, fim) });
});

// Tempo médio em cada status das OS finalizadas no período, a partir do histórico de status.
// Etapas sem início real (parcial) e a etapa final (sem fim) ficam de fora.
const ORDEM_ETAPAS = ['orcamento','aberto','em_andamento','aguardando_peca','aguardando_cliente','finalizado','aguardando_pagamento'];
function tempoPorEtapa(inicio, fim) {
  const linhas = db.prepare(`
    SELECT h.ordem_id, h.status, h.inicio, h.parcial
    FROM os_status_historico h
    WHERE h.ordem_id IN (SELECT os.id FROM ordens_servico os WHERE ${FINALIZADA} AND ${noPeriodo})
    ORDER BY h.ordem_id, h.inicio, h.id
  `).all(inicio, fim);

  const utc = s => new Date(String(s).replace(' ', 'T') + 'Z');
  const porOS = {};   // ordem_id → { status → dias }
  linhas.forEach((l, i) => {
    const prox = linhas[i + 1];
    if (!prox || prox.ordem_id !== l.ordem_id || l.parcial) return;
    const dias = (utc(prox.inicio) - utc(l.inicio)) / 86400000;
    const os = (porOS[l.ordem_id] ||= {});
    os[l.status] = (os[l.status] || 0) + dias;
  });

  const etapas = {};
  Object.values(porOS).forEach(os => Object.entries(os).forEach(([status, dias]) => {
    const e = (etapas[status] ||= { status, soma: 0, os: 0 });
    e.soma += dias;
    e.os += 1;
  }));
  const por_etapa = Object.values(etapas)
    .map(e => ({ status: e.status, os: e.os, media: e.soma / e.os }))
    .sort((a, b) => ORDEM_ETAPAS.indexOf(a.status) - ORDEM_ETAPAS.indexOf(b.status));

  return { por_etapa, os_com_historico: Object.keys(porOS).length };
}

// ─── GET /api/relatorios/equipamentos?inicio=&fim= ───────────────────────────
// O que dá mais resultado: por tipo de equipamento e por marca (OS finalizadas no período).
router.get('/equipamentos', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const agrupar = (expr) => db.prepare(`
    SELECT MIN(${expr}) AS nome,
           COUNT(*) AS total_os,
           COALESCE(SUM(os.valor_total), 0) AS faturamento,
           COALESCE(SUM(${sqCustoItens} + os.custo_mao_obra), 0) AS custo,
           AVG(${sqDiasReparo}) AS dias_reparo
    FROM ordens_servico os
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    WHERE ${FINALIZADA} AND ${noPeriodo}
    GROUP BY norm(${expr})
    ORDER BY faturamento DESC
  `).all(inicio, fim).map(r => ({ ...r, lucro: r.faturamento - r.custo, ticket: r.faturamento / r.total_os }));

  let por_tipo  = agrupar(`COALESCE(NULLIF(TRIM(e.tipo), ''), 'Não informado')`);
  let por_marca = agrupar(`COALESCE(NULLIF(TRIM(e.marca), ''), 'Não informada')`);
  if (!ehAdmin(req)) {
    const valores = ['faturamento','custo','lucro','ticket'];
    por_tipo = semCampos(por_tipo, valores);
    por_marca = semCampos(por_marca, valores);
  }
  res.json({ por_tipo, por_marca });
});

// ─── GET /api/relatorios/clientes-sumidos?dias=180 ───────────────────────────
// Clientes cuja última OS foi há mais de N dias — para chamar de volta com promoção.
router.get('/clientes-sumidos', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const dias = Math.max(1, parseInt(req.query.dias, 10) || 180);
  let rows = db.prepare(`
    SELECT c.id, c.nome, c.telefone,
           COUNT(os.id) AS total_os,
           COALESCE(SUM(CASE WHEN ${FINALIZADA} THEN os.valor_total ELSE 0 END), 0) AS total_gasto,
           MAX(datetime(os.data_entrada, 'localtime')) AS ultima_os,
           CAST(julianday('now') - julianday(MAX(os.data_entrada)) AS INTEGER) AS dias
    FROM clientes c
    JOIN ordens_servico os ON os.cliente_id = c.id
    GROUP BY c.id
    HAVING dias >= ?
    ORDER BY total_gasto DESC, dias DESC
  `).all(dias);
  if (!ehAdmin(req)) rows = semCampos(rows, ['total_gasto']);
  res.json(rows);
});

// ─── GET /api/relatorios/a-receber ───────────────────────────────────────────
// OS aguardando pagamento (independe do período): quem deve, quanto e há quanto tempo.
router.get('/a-receber', apenasAdmin, (req, res) => {
  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.valor_total, os.data_pagamento_prometida, os.obs_pagamento_cliente,
           c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           CAST(julianday(date('now','localtime')) - julianday(date(${sqDataRecebimento})) AS INTEGER) AS dias,
           CASE WHEN COALESCE(os.data_pagamento_prometida, '') <> ''
                 AND date(os.data_pagamento_prometida) < date('now','localtime') THEN 1 ELSE 0 END AS atrasado
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    WHERE os.status = 'aguardando_pagamento'
    ORDER BY atrasado DESC, dias DESC
  `).all();

  const total = ordens.reduce((s, o) => s + (o.valor_total || 0), 0);
  const total_atrasado = ordens.filter(o => o.atrasado).reduce((s, o) => s + (o.valor_total || 0), 0);
  res.json({ ordens, total, total_atrasado });
});

// ─── GET /api/relatorios/por-dia?inicio=&fim= ────────────────────────────────
router.get('/por-dia', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const dias = db.prepare(`
    SELECT
      date(${sqDataRef}) as dia,
      COUNT(os.id) as total_os,
      SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN 1 ELSE 0 END) as finalizadas,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN os.valor_total ELSE 0 END), 0) as faturamento,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN os.custo_mao_obra ELSE 0 END), 0) as custo_mo,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN COALESCE(ci.custo_itens,0) ELSE 0 END), 0) as custo_itens
    FROM ordens_servico os
    LEFT JOIN (
      SELECT ordem_id, SUM(valor_custo * quantidade) as custo_itens FROM itens_os GROUP BY ordem_id
    ) ci ON ci.ordem_id = os.id
    WHERE ${noPeriodo}
    GROUP BY dia
    ORDER BY dia DESC
  `).all(inicio, fim);

  res.json(ehAdmin(req) ? dias : semCampos(dias, ['faturamento','custo_mo','custo_itens']));
});

// Itens (serviços/peças) só de OS finalizadas/entregues — OS em aberto, aguardando
// pagamento ou cancelada ainda não é dinheiro recebido. Receita já com o desconto rateado.
function itensUsados(tipo, tabela, colsExtras, inicio, fim) {
  return db.prepare(`
    SELECT
      COALESCE(x.nome, io.descricao) as nome,
      COALESCE(x.categoria, '—') as categoria,
      ${colsExtras}
      SUM(io.quantidade) as quantidade,
      SUM(io.valor_total * ${sqFatorDesconto}) as receita_total,
      SUM(io.valor_custo * io.quantidade) as custo_total,
      SUM(io.valor_total * ${sqFatorDesconto} - io.valor_custo * io.quantidade) as lucro_total,
      COUNT(DISTINCT io.ordem_id) as num_os
    FROM itens_os io
    LEFT JOIN ${tabela} x ON x.id = io.item_id
    JOIN ordens_servico os ON os.id = io.ordem_id
    WHERE io.tipo = ?
      AND ${FINALIZADA}
      AND ${noPeriodo}
    GROUP BY io.item_id, io.descricao
    ORDER BY receita_total DESC
  `).all(tipo, inicio, fim);
}
const CAMPOS_ITENS_VALOR = ['receita_total','custo_total','lucro_total'];

// ─── GET /api/relatorios/servicos-usados?inicio=&fim= ────────────────────────
router.get('/servicos-usados', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const rows = itensUsados('servico', 'servicos', '', inicio, fim)
    .map(({ quantidade, ...r }) => ({ ...r, total_executado: quantidade }));

  res.json(ehAdmin(req) ? rows : semCampos(rows, CAMPOS_ITENS_VALOR));
});

// ─── GET /api/relatorios/pecas-usadas?inicio=&fim= ───────────────────────────
router.get('/pecas-usadas', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const rows = itensUsados('produto', 'produtos', `COALESCE(x.codigo, '') as codigo,`, inicio, fim)
    .map(({ quantidade, ...r }) => ({ ...r, total_usado: quantidade }));

  res.json(ehAdmin(req) ? rows : semCampos(rows, CAMPOS_ITENS_VALOR));
});

// ─── GET /api/relatorios/tecnicos?inicio=&fim= ───────────────────────────────
router.get('/tecnicos', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;

  let where = '';
  const params = [];
  if (inicio && fim) {
    where = `WHERE ${noPeriodo}`;
    params.push(inicio, fim);
  }

  const rows = db.prepare(`
    SELECT
      u.id, u.nome AS tecnico,
      COUNT(os.id) AS total_os,
      SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN 1 ELSE 0 END) AS finalizadas,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN os.valor_total ELSE 0 END),0) AS faturamento,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN COALESCE(ci.custo_itens,0) + os.custo_mao_obra ELSE 0 END),0) AS custo_total
    FROM usuarios u
    LEFT JOIN ordens_servico os ON os.tecnico_id = u.id
    LEFT JOIN (
      SELECT ordem_id, SUM(valor_custo * quantidade) as custo_itens FROM itens_os GROUP BY ordem_id
    ) ci ON ci.ordem_id = os.id
    ${where}
    GROUP BY u.id ORDER BY faturamento DESC
  `).all(...params);

  res.json(ehAdmin(req) ? rows : semCampos(rows, ['faturamento','custo_total']));
});

// ─── GET /api/relatorios/top-clientes?inicio=&fim= ───────────────────────────
router.get('/top-clientes', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const rows = db.prepare(`
    SELECT
      c.id, c.nome, c.telefone,
      COUNT(os.id) as total_os,
      SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN 1 ELSE 0 END) as finalizadas,
      COALESCE(SUM(CASE WHEN os.status IN ('entregue','sem_reparo') THEN os.valor_total ELSE 0 END), 0) as total_gasto,
      MAX(os.data_entrada) as ultima_os
    FROM ordens_servico os
    JOIN clientes c ON c.id = os.cliente_id
    WHERE ${noPeriodo}
    GROUP BY os.cliente_id
    ORDER BY total_gasto DESC
    LIMIT 20
  `).all(inicio, fim);

  res.json(ehAdmin(req) ? rows : semCampos(rows, ['total_gasto']));
});

export default router;
export { previsaoOS };
