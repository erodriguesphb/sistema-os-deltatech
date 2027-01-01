import { sqPagoGuardado } from '../datasFechamento.js';
import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { exigirPermissao } from '../middleware.js';
import { lerContas } from './lembretes-contas.js';
import { calcularPrevisao, periodoDe, limitesPeriodo, sqlPeriodo, INICIO_LOJA, mesDaLojaDoIntervalo } from '../previsao.js';
import { horasDeLoja, HORAS_DIA } from '../../utils/horarioLoja.js';
import { ESPERA, deUtc, inicioEspera, periodosDeEspera, horasSemEspera } from '../../utils/esperaCliente.js';
import { sqDesde, sqHistorico } from '../espera.js';
import { retornosNoPeriodo } from '../garantia.js';

const router = Router();
router.use(autenticar);

// ─── SUBQUERY reutilizável: custo de itens por OS ─────────────────────────────
const sqCustoItens = `(SELECT COALESCE(SUM(io.valor_custo * io.quantidade),0) FROM itens_os io WHERE io.ordem_id = os.id)`;

// ─── Data em que o dinheiro entrou (hora local) ──────────────────────────────
// Usa a data de saída da OS; se vazia, cai na data de entrada.
// data_saida vem em dois formatos: ISO com "Z" (UTC, gerado automaticamente)
// ou "YYYY-MM-DDTHH:MM" (hora local, digitado no campo). data_entrada é UTC.
// Data do pagamento: a informada ao fechar ou corrigida depois (datasFechamento.js); senão, quando a OS entrou em "Entregue" (ou "Sem reparo"), pelo histórico de status.
// Sem histórico, usa a data de saída; sem ela, a data de entrada.
const sqEntrouNoStatus = `(SELECT MAX(h.inicio) FROM os_status_historico h WHERE h.ordem_id = os.id AND h.status = os.status)`;
// OS cancelada (orçamento não aprovado) em que o cliente pagou a taxa de bancada da Análise Técnica:
// o dinheiro que entra é só a taxa, no dia do cancelamento. Cancelada sem taxa recebida continua valendo zero.
const TAXA_CANCELADA = `(os.status = 'cancelado' AND EXISTS (SELECT 1 FROM os_taxa_bancada tb JOIN os_analise_cobrada ac ON ac.ordem_id = tb.ordem_id
  WHERE tb.ordem_id = os.id AND ac.valor > 0))`;
const sqDataRecebimento = `(CASE
  WHEN os.status IN ('entregue','sem_reparo','cancelado') AND ${sqPagoGuardado()} IS NOT NULL THEN datetime(${sqPagoGuardado()})
  WHEN os.status IN ('entregue','sem_reparo','cancelado') AND ${sqEntrouNoStatus} IS NOT NULL THEN datetime(${sqEntrouNoStatus}, 'localtime')
  WHEN os.data_saida IS NULL OR os.data_saida = '' THEN datetime(os.data_entrada, 'localtime')
  WHEN os.data_saida LIKE '%Z' THEN datetime(os.data_saida, 'localtime')
  ELSE datetime(os.data_saida)
END)`;

// Data de referência dos relatórios por período: OS paga (entregue / sem reparo) conta no dia
// em que foi paga; "Finalizado" é só pronto para retirada, ainda não entra no dinheiro; OS em aberto/cancelada conta no dia em que entrou.
const sqDataRef = `(CASE WHEN os.status IN ('entregue','sem_reparo') OR ${TAXA_CANCELADA}
  THEN ${sqDataRecebimento} ELSE datetime(os.data_entrada, 'localtime') END)`;
const noPeriodo = `date(${sqDataRef}) BETWEEN ? AND ?`;

// Fator que aplica o desconto da OS a cada item, proporcionalmente
// (valor_pecas = soma dos itens; o desconto vale para itens + mão de obra)
const sqFatorDesconto = `(CASE WHEN (os.valor_pecas + os.valor_mao_obra) > 0
  THEN os.valor_total * 1.0 / (os.valor_pecas + os.valor_mao_obra) ELSE 1 END)`;

const FINALIZADA = `os.status IN ('entregue','sem_reparo')`;   // concluída: o aparelho voltou para o cliente
// Dinheiro (regra do dono em 22/12/2026):
// - Entregue: entra o valor total da OS, com os custos.
// - Sem reparo: entra SÓ o valor cobrado pela análise (tabela os_analise_cobrada), sem custos.
//   Sem análise lançada (R$ 0), não entra nada — o valor do conserto que ficou na OS é ignorado.
const PAGA = `os.status = 'entregue'`;
// Retorno em garantia: OS aberta porque um aparelho voltou (tabela os_retornos_garantia).
// Não entra no "Total de OS" (só OS novas); tem contador próprio (regra do dono em 22/12/2026).
const RETORNO = `EXISTS (SELECT 1 FROM os_retornos_garantia rg WHERE rg.ordem_id = os.id)`;   // custos, peças, mão de obra e desconto: só de OS entregue
const sqAnalise = `COALESCE((SELECT a.valor FROM os_analise_cobrada a WHERE a.ordem_id = os.id), 0)`;
const sqRecebido = `(CASE WHEN os.status = 'entregue' THEN os.valor_total WHEN os.status = 'sem_reparo' OR ${TAXA_CANCELADA} THEN ${sqAnalise} ELSE 0 END)`;
const RECEBEU = `(os.status = 'entregue' OR (os.status = 'sem_reparo' AND ${sqAnalise} > 0) OR ${TAXA_CANCELADA})`;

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
// Período que começa no dia 22 (mês da loja) conta o mês inteiro de cada mês da loja tocado;
// o mesmo vale para período que começa no dia 1 (mês do calendário);
// os outros períodos (hoje, semana, datas livres) contam proporcional aos dias (mês = 30 dias).
// Só contam a partir de INICIO_LOJA (regra do dono em 27/12/2026): antes de 22/10/2026 a loja não estava no ponto.
// Período que começa antes disso vale como se começasse em 22/10, ou seja, meses da loja inteiros.
// parcial = atalho Hoje ou Semana: conta só os dias, mesmo que comece no dia 22 ou no dia 1º
function despesasFixas(inicio, fim, parcial = false) {
  const contas = lerContas()
    .filter(c => (parseFloat(c.valor) || 0) > 0)
    .map(c => ({ nome: c.nome, valor: parseFloat(c.valor) }));
  const mensal = contas.reduce((s, c) => s + c.valor, 0);

  if (fim < INICIO_LOJA) return { contas, mensal, meses: 0, periodo: 0 };
  if (inicio < INICIO_LOJA) inicio = INICIO_LOJA;
  const [ai, mi, di] = inicio.split('-').map(Number);
  const [af, mf, df] = fim.split('-').map(Number);
  let meses;
  if (parcial) meses = ((Date.UTC(af, mf - 1, df) - Date.UTC(ai, mi - 1, di)) / 86400000 + 1) / 30;
  else if (di === 22) {
    const pi = periodoDe(new Date(ai, mi - 1, di), 'ciclo'), pf = periodoDe(new Date(af, mf - 1, df), 'ciclo');
    meses = (pf.ano - pi.ano) * 12 + (pf.mes - pi.mes) + 1;
  } else if (di === 1) meses = (af - ai) * 12 + (mf - mi) + 1;
  else meses = (Date.UTC(af, mf - 1, df) - Date.UTC(ai, mi - 1, di)) / 86400000 / 30 + 1 / 30;
  meses = Math.max(0, meses);

  return { contas, mensal, meses, periodo: mensal * meses };
}

function totaisPeriodo(inicio, fim, parcial = false) {
  const t = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN ${RECEBEU} AND ${sqRecebido} > 0 THEN 1 ELSE 0 END), 0) as pagas,
      COALESCE(SUM(${sqRecebido}), 0) as faturamento,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN os.valor_pecas ELSE 0 END), 0) as total_pecas,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN os.valor_mao_obra WHEN os.status = 'sem_reparo' OR ${TAXA_CANCELADA} THEN ${sqAnalise} ELSE 0 END), 0) as total_mao_obra,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN os.desconto + COALESCE(os.valor_cupom, 0) ELSE 0 END), 0) as total_desconto,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN os.custo_mao_obra ELSE 0 END), 0) as custo_total_mao_obra,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN ${sqCustoItens} ELSE 0 END), 0) as custo_total_itens
    FROM ordens_servico os
    WHERE ${noPeriodo}
  `).get(inicio, fim);
  // Quantas OS entraram no período (pela data de entrada, igual ao gráfico "Entrada de OS por Mês").
  // Total = só OS novas; retornos em garantia à parte; concluídas = das novas que entraram, quantas já saíram.
  Object.assign(t, db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN ${RETORNO} THEN 0 ELSE 1 END), 0) AS total_os,
           COALESCE(SUM(CASE WHEN ${RETORNO} THEN 1 ELSE 0 END), 0) AS retornos,
           COALESCE(SUM(CASE WHEN ${FINALIZADA} AND NOT ${RETORNO} THEN 1 ELSE 0 END), 0) AS finalizadas
      FROM ordens_servico os
     WHERE date(os.data_entrada, 'localtime') BETWEEN ? AND ?
  `).get(inicio, fim));

  const custo_total = t.custo_total_itens + t.custo_total_mao_obra;
  const lucro_bruto = t.faturamento - custo_total;
  const margem = t.faturamento > 0 ? (lucro_bruto / t.faturamento) * 100 : 0;
  const ticket_medio = t.pagas > 0 ? t.faturamento / t.pagas : 0;

  const fixas = despesasFixas(inicio, fim, parcial);
  const lucro_liquido = lucro_bruto - fixas.periodo;

  // Ponto de equilíbrio: só faz sentido quando o período é um único mês (da loja, 22 a 21, ou do calendário)
  const umMes = !parcial && (!!mesDaLojaDoIntervalo(inicio, fim) || (inicio.endsWith('-01') && inicio.slice(0, 7) === fim.slice(0, 7)));
  const equilibrio = umMes && fixas.periodo > 0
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

// ─── Mês da loja (22 a 21): chave AAAA-MM, nome e datas ───────────────────────
function mesDaLoja(chave = null) {
  let ano, mes;
  if (chave) [ano, mes] = chave.split('-').map(Number);
  else ({ ano, mes } = periodoDe(new Date(), 'ciclo'));
  const [ini, fim] = limitesPeriodo(ano, mes, 'ciclo');
  const dm = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return { chave: `${ano}-${String(mes).padStart(2, '0')}`, ano, mes, inicio: dm(ini), fim: dm(fim) };
}

// ─── GET /api/relatorios/dashboard ───────────────────────────────────────────
router.get('/dashboard', (req, res) => {
  const total_os    = db.prepare(`SELECT COUNT(*) as total FROM ordens_servico os WHERE NOT ${RETORNO}`).get().total;
  const total_retornos = db.prepare("SELECT COUNT(*) as total FROM os_retornos_garantia rg JOIN ordens_servico os ON os.id = rg.ordem_id").get().total;
  const os_abertas  = db.prepare("SELECT COUNT(*) as total FROM ordens_servico WHERE status NOT IN ('finalizado','entregue','sem_reparo','cancelado')").get().total;
  const os_hoje     = db.prepare(`SELECT COUNT(*) as total FROM ordens_servico os WHERE date(os.data_entrada, 'localtime') = date('now','localtime') AND NOT ${RETORNO}`).get().total;
  const total_clientes = db.prepare("SELECT COUNT(*) as total FROM clientes").get().total;

  // Faturamento e custos contam no mês/dia em que a OS foi paga (bate com o extrato).
  // "Mês" = mês da loja, do dia 22 ao 21 (dia do aluguel).
  const mesLoja = mesDaLoja();
  const noMes  = `${sqlPeriodo(sqDataRecebimento, 'ciclo')} = '${mesLoja.chave}'`;
  const noDia  = `date(${sqDataRecebimento}) = date('now','localtime')`;

  const faturamento_mes = db.prepare(`
    SELECT COALESCE(SUM(${sqRecebido}),0) as total FROM ordens_servico os
    WHERE ${RECEBEU} AND ${noMes}
  `).get().total;

  const faturamento_hoje = db.prepare(`
    SELECT COALESCE(SUM(${sqRecebido}),0) as total FROM ordens_servico os
    WHERE ${RECEBEU} AND ${noDia}
  `).get().total;

  // Lucro do mês
  const custoMesItens = db.prepare(`
    SELECT COALESCE(SUM(io.valor_custo * io.quantidade), 0) AS total
    FROM itens_os io
    JOIN ordens_servico os ON os.id = io.ordem_id
    WHERE os.status = 'entregue' AND ${noMes}
  `).get().total;

  const custoMesMO = db.prepare(`
    SELECT COALESCE(SUM(os.custo_mao_obra), 0) AS total FROM ordens_servico os
    WHERE os.status = 'entregue' AND ${noMes}
  `).get().total;

  const lucro_mes = faturamento_mes - (custoMesItens + custoMesMO);

  const por_status = db.prepare(`
    SELECT status, COUNT(*) as quantidade FROM ordens_servico
    GROUP BY status
  `).all();

  const ultimas_os = db.prepare(`
    SELECT os.id, os.numero, os.status, os.data_entrada, os.data_saida, os.updated_at, os.valor_total,
           os.data_previsao, os.data_pagamento_prometida, ${sqAnalise} AS valor_analise,
           (SELECT COALESCE(${sqDesde}, h.inicio) FROM os_status_historico h WHERE h.ordem_id = os.id ORDER BY h.inicio DESC, h.id DESC LIMIT 1) AS status_desde,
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
    ORDER BY estoque ASC, nome
  `).all();

  res.json({
    total_os, total_retornos, os_abertas, os_hoje, total_clientes,
    ...(ehAdmin(req) ? { faturamento_mes, faturamento_hoje, lucro_mes } : {}), mes_loja: mesLoja,
    por_status, ultimas_os, estoque_critico
  });
});

// ─── GET /api/relatorios/caixa-mes ───────────────────────────────────────────
// As OS que formam o "Líquido do mês" do Painel (mesma regra), uma por linha, com data do pagamento.
// ?mes=AAAA-MM = mês da loja (Dez/2026 = 22/11 a 21/12). Padrão: mês da loja atual.
router.get('/caixa-mes', apenasAdmin, (req, res) => {
  const mesLoja = mesDaLoja(/^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : null);
  const mes = mesLoja.chave;
  const filtroMes = `${sqlPeriodo(sqDataRecebimento, 'ciclo')} = ?`;
  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.status, ${sqRecebido} AS valor_total,
           (CASE WHEN ${PAGA} THEN os.custo_mao_obra ELSE 0 END) AS custo_mao_obra, os.forma_pagamento,
           ${sqDataRecebimento} AS pago_em,
           c.nome AS cliente_nome, e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           (CASE WHEN ${PAGA} THEN COALESCE((SELECT SUM(io.valor_custo * io.quantidade) FROM itens_os io WHERE io.ordem_id = os.id), 0) ELSE 0 END) AS custo_itens
      FROM ordens_servico os
      LEFT JOIN clientes c ON c.id = os.cliente_id
      LEFT JOIN equipamentos e ON e.id = os.equipamento_id
     WHERE ${RECEBEU} AND ${filtroMes}
     ORDER BY pago_em DESC, os.id DESC
  `).all(mes).map(o => ({
    ...o,
    custo_total: (o.custo_itens || 0) + (o.custo_mao_obra || 0),
    liquido: (o.valor_total || 0) - ((o.custo_itens || 0) + (o.custo_mao_obra || 0)),
  }));
  const bruto = ordens.reduce((t, o) => t + (o.valor_total || 0), 0);
  const custos = ordens.reduce((t, o) => t + o.custo_total, 0);
  res.json({ mes, mes_loja: mesLoja, ordens, bruto, custos, liquido: bruto - custos });
});

// ─── Previsão de entrada de OS ───────────────────────────────────────────────
// O modelo fica em ../previsao.js. Aqui só lemos as OS por dia e o início do uso contínuo:
// o 1º mês do trecho atual sem meses vazios (ex.: a loja usou o sistema em abr/mai, parou
// e voltou em out). É detectado uma vez e fica salvo: daí em diante um dia sem OS é real e conta.
const chaveMes = (a, m) => `${a}-${String(m).padStart(2, '0')}`;
function mesAnterior(chave, n = 1) {
  const [a, m] = chave.split('-').map(Number);
  const d = new Date(a, m - 1 - n, 1);
  return chaveMes(d.getFullYear(), d.getMonth() + 1);
}

function previsaoOS(modo = 'ciclo', agora = new Date()) {
  const porDia = {}, porMes = {};
  // Só OS novas: retorno em garantia não é procura nova (tem contador próprio)
  db.prepare(`SELECT date(os.data_entrada, 'localtime') AS dia, COUNT(*) AS n
              FROM ordens_servico os WHERE os.data_entrada IS NOT NULL AND NOT ${RETORNO} GROUP BY dia`).all()
    .forEach(r => { porDia[r.dia] = r.n; const k = r.dia.slice(0, 7); porMes[k] = (porMes[k] || 0) + r.n; });
  const qtd = k => porMes[k] || 0;
  const mesAtual = chaveMes(agora.getFullYear(), agora.getMonth() + 1);
  const comOS = Object.keys(porMes).filter(k => k <= mesAtual).sort();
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
  // Primeiro dia com OS a partir desse mês — mas nunca antes da entrada na loja atual
  // (antes disso o movimento era outro e puxaria a previsão para baixo)
  let primeiroDia = Object.keys(porDia).filter(d => d >= `${inicio}-01`).sort()[0];
  if (!primeiroDia) return null;
  if (primeiroDia < INICIO_LOJA) primeiroDia = INICIO_LOJA;
  const [a, m, d] = primeiroDia.split('-').map(Number);
  return calcularPrevisao(porDia, new Date(a, m - 1, d), modo, agora);
}

// ─── GET /api/relatorios/os-por-mes?ano=YYYY&modo=ciclo|calendario ───────────
// modo "ciclo" (padrão): mês da loja, do dia 22 ao 21 — leva o nome do mês em que termina.
// modo "calendario": do dia 1º ao último dia do mês.
// data_entrada é gravada em UTC → 'localtime' evita que uma OS aberta à noite caia no dia seguinte.
// Faturamento entra no período em que a OS foi paga (contagem de OS continua pela entrada).
router.get('/os-por-mes', (req, res) => {
  const modo = req.query.modo === 'calendario' ? 'calendario' : 'ciclo';
  const atual = periodoDe(new Date(), modo);
  const anoAtual = atual.ano;
  const ano = parseInt(req.query.ano) || anoAtual;
  const perEntrada = sqlPeriodo(`datetime(data_entrada, 'localtime')`, modo);
  const perPago = sqlPeriodo(sqDataRecebimento, modo);

  const linhas = db.prepare(`
    SELECT
      CAST(substr(${perEntrada}, 6, 2) AS INTEGER) AS mes,
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('entregue','sem_reparo') THEN 1 ELSE 0 END) AS finalizadas,
      SUM(CASE WHEN status NOT IN ('finalizado','entregue','sem_reparo','cancelado') THEN 1 ELSE 0 END) AS abertas,
      SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS canceladas,
      0 AS faturamento
    FROM ordens_servico os
    WHERE data_entrada IS NOT NULL AND NOT ${RETORNO} AND substr(${perEntrada}, 1, 4) = ?
    GROUP BY mes
  `).all(String(ano));

  const mapa = {};
  linhas.forEach(l => { mapa[l.mes] = l; });

  db.prepare(`
    SELECT CAST(substr(${perPago}, 6, 2) AS INTEGER) AS mes, SUM(${sqRecebido}) AS faturamento
    FROM ordens_servico os
    WHERE ${RECEBEU} AND substr(${perPago}, 1, 4) = ?
    GROUP BY mes
  `).all(String(ano)).forEach(f => {
    mapa[f.mes] = { ...(mapa[f.mes] || { total: 0, finalizadas: 0, abertas: 0, canceladas: 0 }), faturamento: f.faturamento };
  });

  const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const dm = dt => `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
  const meses = [];
  for (let m = 1; m <= 12; m++) {
    const row = mapa[m] || { total: 0, finalizadas: 0, abertas: 0, canceladas: 0, faturamento: 0 };
    const [ini, fim] = limitesPeriodo(ano, m, modo);
    meses.push({
      mes: m,
      nome: nomes[m - 1],
      inicio: dm(ini), fim: dm(fim),
      total: row.total || 0,
      finalizadas: row.finalizadas || 0,
      abertas: row.abertas || 0,
      canceladas: row.canceladas || 0,
      ...(ehAdmin(req) ? { faturamento: row.faturamento || 0 } : {}),
    });
  }

  // Mês campeão (maior total). Em caso de empate, pega o primeiro.
  let campeao = null;
  for (const m of meses) {
    if (m.total > 0 && (!campeao || m.total > campeao.total)) campeao = m;
  }

  // Total do ano e média mensal (só meses com OS: meses sem uso do sistema não puxam a média)
  const total_ano = meses.reduce((s, m) => s + m.total, 0);
  const mesesComOS = meses.filter(m => m.total > 0).length;
  const media = mesesComOS > 0 ? total_ano / mesesComOS : 0;

  // Mês mais fraco: só meses já fechados e com OS (mês corrente ainda pode crescer)
  const fechado = m => ano < anoAtual || (ano === anoAtual && m.mes < atual.mes);
  let mais_fraco = null;
  for (const m of meses) {
    if (m.total > 0 && fechado(m) && (!mais_fraco || m.total < mais_fraco.total)) mais_fraco = m;
  }

  // Anos disponíveis (para o seletor)
  const anos_disponiveis = db.prepare(`
    SELECT DISTINCT CAST(substr(${perEntrada}, 1, 4) AS INTEGER) AS ano
    FROM ordens_servico WHERE data_entrada IS NOT NULL ORDER BY ano DESC
  `).all().map(r => r.ano);
  if (!anos_disponiveis.includes(anoAtual)) anos_disponiveis.unshift(anoAtual);
  anos_disponiveis.sort((x, y) => y - x);

  // Onde marcar "Loja aberta" no gráfico: período e quanto dele já tinha passado
  const [li, lm, ld] = INICIO_LOJA.split('-').map(Number);
  const dLoja = new Date(li, lm - 1, ld);
  const pLoja = periodoDe(dLoja, modo);
  const [lIni, lFim] = limitesPeriodo(pLoja.ano, pLoja.mes, modo);
  const inicio_loja = { ano: pLoja.ano, mes: pLoja.mes, data: dm(dLoja),
    fracao: (dLoja - lIni) / ((lFim - lIni) + 86400000) };

  res.json({
    modo,
    inicio_loja,
    ano,
    ano_atual: anoAtual,
    mes_atual: atual.mes,
    meses,
    campeao,
    total_ano,
    media,
    mais_fraco,
    anos_disponiveis,
    // Previsão vale sempre para "agora" (a tela mostra só no ano atual)
    previsao: (() => { try { return previsaoOS(modo); } catch (e) { console.error('[Previsão OS]', e.message); return null; } })(),
  });
});

// ─── GET /api/relatorios/periodo?inicio=&fim= ────────────────────────────────
router.get('/periodo', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });

  const ordens = db.prepare(`
    SELECT os.id, os.numero, os.status, os.data_entrada, os.data_saida,
           os.valor_pecas, os.valor_mao_obra, os.desconto, os.valor_total,
           os.custo_mao_obra, os.forma_pagamento, COALESCE(os.valor_cupom, 0) AS valor_cupom,
           c.nome AS cliente_nome,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           u.nome AS tecnico_nome,
           ${sqCustoItens} AS custo_itens,
           ${sqAnalise} AS valor_analise, ${TAXA_CANCELADA} AS taxa_cancelada,
           ${sqDataRecebimento} AS data_recebimento,
           CASE WHEN os.status IN ('cancelado','sem_reparo') THEN (SELECT m.motivo FROM os_motivos m WHERE m.ordem_id = os.id AND m.tipo = os.status
             ORDER BY m.criado_em DESC, m.id DESC LIMIT 1) END AS motivo_fim
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    WHERE ${noPeriodo}
    ORDER BY os.data_entrada DESC
  `).all(inicio, fim).map(o => o.status !== 'sem_reparo' && !o.taxa_cancelada ? o : {
    // Sem reparo (ou cancelada com taxa de bancada paga): o dinheiro é só a análise cobrada; o valor do conserto que ficou na OS não conta
    ...o, valor_total: o.valor_analise, valor_pecas: 0, valor_mao_obra: o.valor_analise, desconto: 0, valor_cupom: 0, custo_mao_obra: 0, custo_itens: 0,
  });

  const parcial = ['hoje', 'semana'].includes(req.query.tipo) || (req.query.tipo === 'custom' && inicio === fim);
  const totais = totaisPeriodo(inicio, fim, parcial);
  // Retornos em garantia (qualidade do reparo): não tem valor em dinheiro, aparece para todos
  const retornos = retornosNoPeriodo(inicio, fim);

  if (!ehAdmin(req)) {
    return res.json({
      ordens: semCampos(ordens, ['valor_pecas','valor_mao_obra','desconto','valor_total','custo_mao_obra','custo_itens','forma_pagamento','valor_cupom','valor_analise']),
      totais: semCampos([totais], CAMPOS_TOTAIS_VALOR)[0],
      retornos,
    });
  }

  // Período anterior para comparação (calculado pela tela: mês passado, ano passado...)
  const { ant_inicio, ant_fim } = req.query;
  const anterior = ant_inicio && ant_fim ? { inicio: ant_inicio, fim: ant_fim, ...totaisPeriodo(ant_inicio, ant_fim, parcial) } : null;

  // Recebido por forma de pagamento — para bater com extrato/caixa
  const formas_pagamento = db.prepare(`
    SELECT COALESCE(NULLIF(TRIM(os.forma_pagamento), ''), 'Não informado') AS forma,
           COUNT(*) AS qtd, COALESCE(SUM(${sqRecebido}), 0) AS total
    FROM ordens_servico os
    WHERE ${RECEBEU} AND ${sqRecebido} > 0 AND ${noPeriodo}
    GROUP BY forma
    ORDER BY total DESC
  `).all(inicio, fim);

  // Meta do mês: quando o período é um único mês da loja (22 a 21) — ou do calendário (1º ao último dia)
  let meta = null;
  const valorMeta = parcial ? 0 : lerMeta();
  const ciclo = mesDaLojaDoIntervalo(inicio, fim);
  if (valorMeta > 0 && ciclo) {
    const mesAtual = ciclo.dias_passados > 0 && ciclo.dias_passados < ciclo.dias_total;
    const projecao = mesAtual ? totais.faturamento / ciclo.dias_passados * ciclo.dias_total : null;
    meta = { valor: valorMeta, pct: totais.faturamento / valorMeta * 100, projecao,
             falta: Math.max(0, valorMeta - totais.faturamento),
             dias_restantes: mesAtual ? ciclo.dias_total - ciclo.dias_passados : 0 };
  } else if (valorMeta > 0 && inicio.endsWith('-01') && inicio.slice(0, 7) === fim.slice(0, 7)) {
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

  res.json({ ordens, totais, anterior, formas_pagamento, meta, retornos });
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
// Últimos 12 meses da loja (22 a 21), pelo dia do pagamento
router.get('/evolucao', apenasAdmin, (req, res) => {
  const atual = periodoDe(new Date(), 'ciclo');
  const meses = [];
  for (let n = 11; n >= 0; n--) {
    const d = new Date(atual.ano, atual.mes - 1 - n, 1);
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const perPago = sqlPeriodo(sqDataRecebimento, 'ciclo');

  const linhas = db.prepare(`
    SELECT ${perPago} AS mes,
           COALESCE(SUM(CASE WHEN ${RECEBEU} AND ${sqRecebido} > 0 THEN 1 ELSE 0 END), 0) AS finalizadas,
           COALESCE(SUM(${sqRecebido}), 0) AS faturamento,
           COALESCE(SUM(CASE WHEN ${PAGA} THEN ${sqCustoItens} + os.custo_mao_obra ELSE 0 END), 0) AS custo
    FROM ordens_servico os
    WHERE (${FINALIZADA} OR ${TAXA_CANCELADA}) AND ${perPago} BETWEEN ? AND ?
    GROUP BY mes
  `).all(meses[0], meses[11]);
  const mapa = Object.fromEntries(linhas.map(l => [l.mes, l]));

  const fixasMensal = despesasFixas(`${meses[11]}-01`, `${meses[11]}-01`).mensal;
  const primeiro = periodoDe(new Date(`${INICIO_LOJA}T00:00:00`), 'ciclo');   // 1º mês da loja no ponto: antes dele não há contas fixas
  const mesInicial = `${primeiro.ano}-${String(primeiro.mes).padStart(2, '0')}`;
  const NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  res.json({
    despesas_fixas_mensal: fixasMensal,
    meses: meses.map(mes => {
      const l = mapa[mes] || { finalizadas: 0, faturamento: 0, custo: 0 };
      const lucro_bruto = l.faturamento - l.custo;
      const [ini, fim] = limitesPeriodo(Number(mes.slice(0, 4)), Number(mes.slice(5)), 'ciclo');
      const dm = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      return {
        mes, nome: `${NOMES[Number(mes.slice(5)) - 1]}/${mes.slice(2, 4)}`, periodo: `${dm(ini)} a ${dm(fim)}`,
        finalizadas: l.finalizadas, faturamento: l.faturamento, custo: l.custo,
        lucro_bruto, lucro_liquido: lucro_bruto - (mes >= mesInicial ? fixasMensal : 0),
      };
    }),
  });
});

// ─── GET /api/relatorios/operacional?inicio=&fim= ────────────────────────────
// Tempo de reparo (entrada → pagamento) das OS finalizadas no período
// e OS em aberto há muito tempo (independe do período).
// OS lançada no sistema depois de entregue tem pagamento antes da entrada → fica fora (NULL) das médias
const sqDiasReparoBruto = `(julianday(${sqDataRecebimento}) - julianday(datetime(os.data_entrada, 'localtime')))`;
// Em dias de trabalho (7h30 de loja aberta): domingo, feriado, noite e o tempo em "Aguardando cliente" não contam
const sqDiasReparo = `(CASE WHEN ${sqDiasReparoBruto} >= 0 THEN dias_reparo(datetime(os.data_entrada, 'localtime'), ${sqDataRecebimento}, ${sqHistorico}) END)`;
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
           dias_loja_sem_espera(datetime(os.data_entrada, 'localtime'), datetime('now', 'localtime'), ${sqHistorico}) AS dias_aberta,
           dias_loja(datetime(COALESCE(os.updated_at, os.data_entrada), 'localtime'), datetime('now', 'localtime')) AS dias_sem_mexer,
           dias_loja(COALESCE(hu.desde || ' 00:00:00', datetime(hu.inicio, 'localtime')), datetime('now', 'localtime')) AS dias_no_status,
           COALESCE(hu.desde, date(hu.inicio, 'localtime')) AS status_desde,
           CASE WHEN hu.desde IS NULL THEN hu.parcial ELSE 0 END AS no_status_parcial
    FROM ordens_servico os
    LEFT JOIN (SELECT h.id, h.inicio, h.parcial, ${sqDesde} AS desde FROM os_status_historico h) hu ON hu.id = (
      SELECT h.id FROM os_status_historico h WHERE h.ordem_id = os.id ORDER BY h.inicio DESC, h.id DESC LIMIT 1)
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    WHERE os.status NOT IN ('finalizado','entregue','sem_reparo','cancelado','aguardando_pagamento')
    ORDER BY dias_aberta DESC
  `).all();

  // Quem espera o cliente fica em lista própria: não é OS parada na loja
  res.json({ reparo, em_aberto: em_aberto.filter(o => o.status !== ESPERA),
             esperando: em_aberto.filter(o => o.status === ESPERA).sort((a, b) => b.dias_no_status - a.dias_no_status), ...tempoPorEtapa(inicio, fim) });
});

// Tempo médio em cada status das OS finalizadas no período, a partir do histórico de status.
// Etapas sem início real (parcial) e a etapa final (sem fim) ficam de fora.
const ORDEM_ETAPAS = ['orcamento','aberto','em_andamento','aguardando_peca','aguardando_cliente','finalizado','aguardando_pagamento'];
function tempoPorEtapa(inicio, fim) {
  const linhas = db.prepare(`
    SELECT h.id, h.ordem_id, h.status, h.inicio, h.parcial, ${sqDesde} AS desde
    FROM os_status_historico h
    WHERE h.ordem_id IN (SELECT os.id FROM ordens_servico os WHERE ${FINALIZADA} AND ${noPeriodo})
    ORDER BY h.ordem_id, h.inicio, h.id
  `).all(inicio, fim);

  const historico = {};   // ordem_id → linhas em ordem
  linhas.forEach(l => (historico[l.ordem_id] ||= []).push(l));
  const porOS = {};   // ordem_id → { status → dias }
  Object.entries(historico).forEach(([ordemId, hist]) => {
    const esperas = periodosDeEspera(hist, new Date());
    hist.forEach((l, i) => {
      const prox = hist[i + 1];
      if (!prox || (l.parcial && !l.desde)) return;
      const fim = deUtc(prox.inicio);
      const horas = l.status === ESPERA ? horasDeLoja(inicioEspera(l), fim) : horasSemEspera(deUtc(l.inicio), fim, esperas);
      const os = (porOS[ordemId] ||= {});
      os[l.status] = (os[l.status] || 0) + horas / HORAS_DIA;
    });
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
           COALESCE(SUM(${sqRecebido}), 0) AS faturamento,
           COALESCE(SUM(CASE WHEN ${PAGA} THEN ${sqCustoItens} + os.custo_mao_obra ELSE 0 END), 0) AS custo,
           AVG(${sqDiasReparo}) AS dias_reparo
    FROM ordens_servico os
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    WHERE (${FINALIZADA} OR ${TAXA_CANCELADA}) AND ${noPeriodo}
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
           COALESCE(SUM(${sqRecebido}), 0) AS total_gasto,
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

// ─── GET /api/relatorios/sem-forma-pagamento ─────────────────────────────────
// OS já pagas sem a forma de pagamento, de qualquer período (para completar na tela)
router.get('/sem-forma-pagamento', apenasAdmin, (req, res) => {
  res.json(db.prepare(`
    SELECT os.id, os.numero, c.nome AS cliente_nome, ${sqRecebido} AS recebido, ${sqDataRecebimento} AS pago_em
    FROM ordens_servico os LEFT JOIN clientes c ON c.id = os.cliente_id
    WHERE ${RECEBEU} AND ${sqRecebido} > 0 AND COALESCE(TRIM(os.forma_pagamento), '') = ''
    ORDER BY pago_em DESC
  `).all());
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
// Entradas contam pela data de entrada; dinheiro e "pagas", pela data do pagamento (igual ao Resumo).
// Junta as duas contagens pela chave (dia, técnico ou cliente).
const ENTRADAS = `SUM(CASE WHEN NOT ${RETORNO} THEN 1 ELSE 0 END) AS total_os,
      SUM(CASE WHEN ${FINALIZADA} AND NOT ${RETORNO} THEN 1 ELSE 0 END) AS finalizadas`;
const DINHEIRO = `SUM(CASE WHEN ${RECEBEU} AND ${sqRecebido} > 0 THEN 1 ELSE 0 END) AS pagas,
      COALESCE(SUM(${sqRecebido}), 0) AS faturamento,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN os.custo_mao_obra ELSE 0 END), 0) AS custo_mo,
      COALESCE(SUM(CASE WHEN ${PAGA} THEN ${sqCustoItens} ELSE 0 END), 0) AS custo_itens`;
function entradasEDinheiro(chaveEntrada, chaveDinheiro, inicio, fim) {
  const mapa = new Map();
  const por = k => { if (!mapa.has(k)) mapa.set(k, { chave: k, total_os: 0, finalizadas: 0, pagas: 0, faturamento: 0, custo_mo: 0, custo_itens: 0 }); return mapa.get(k); };
  db.prepare(`SELECT ${chaveEntrada} AS chave, ${ENTRADAS}, MAX(os.data_entrada) AS ultima_os FROM ordens_servico os
    WHERE date(os.data_entrada, 'localtime') BETWEEN ? AND ? GROUP BY 1`).all(inicio, fim).forEach(l => Object.assign(por(l.chave), l));
  db.prepare(`SELECT ${chaveDinheiro} AS chave, ${DINHEIRO} FROM ordens_servico os
    WHERE ${RECEBEU} AND ${noPeriodo} GROUP BY 1`).all(inicio, fim).forEach(l => Object.assign(por(l.chave), l));
  return [...mapa.values()].filter(l => l.total_os || l.pagas || l.faturamento || l.custo_mo || l.custo_itens);
}

router.get('/por-dia', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });
  const dias = entradasEDinheiro("date(os.data_entrada, 'localtime')", `date(${sqDataRef})`, inicio, fim)
    .map(({ chave, ...l }) => ({ dia: chave, ...l })).sort((a, b) => (a.dia < b.dia ? 1 : -1));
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
      AND ${PAGA}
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

// ─── GET /api/relatorios/ranking-itens?tipo=servico|produto&periodo=mes|30|tudo|2026 (ano da loja) ───
// Botão "ranking" de Serviços e de Peças / Estoque, juntando por cadastro. Peça conta por unidade;
// serviço conta uma vez por OS, mesmo com vários aparelhos (ex.: 10 ONTs numa OS = 1 reparo, regra do dono em 01/01/2027).
router.get('/ranking-itens', apenasAdmin, (req, res) => {
  const tipo = req.query.tipo === 'produto' ? 'produto' : 'servico', tabela = tipo === 'produto' ? 'produtos' : 'servicos';
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoje = new Date();
  let inicio = '0000-01-01', fim = '9999-12-31';
  if (req.query.periodo === 'mes') { const p = periodoDe(hoje, 'ciclo'); [inicio, fim] = limitesPeriodo(p.ano, p.mes, 'ciclo').map(iso); }
  if (/^20\d\d$/.test(req.query.periodo || '')) { const a = Number(req.query.periodo); inicio = iso(limitesPeriodo(a, 1, 'ciclo')[0]); fim = iso(limitesPeriodo(a, 12, 'ciclo')[1]); }
  if (req.query.periodo === '30') { inicio = iso(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29)); fim = iso(hoje); }
  const m = new Map();
  for (const r of itensUsados(tipo, tabela, `x.id AS id, ${tipo === 'produto' ? 'x.unidade' : "'OS'"} AS unidade, GROUP_CONCAT(DISTINCT io.ordem_id) AS ordens,`, inicio, fim)) {
    if (!r.id && !String(r.nome || '').trim() && !r.receita_total) continue;   // linha em branco, de R$ 0,00, não é serviço
    const k = r.id || `avulso ${String(r.nome || '').trim().toLowerCase()}`;
    const p = m.get(k) || { k, id: r.id, nome: r.nome, categoria: r.categoria, unidade: r.unidade || 'un', quantidade: 0, entrou: 0, ordens: new Set() };
    String(r.ordens).split(',').forEach(o => p.ordens.add(o));
    p.quantidade = tipo === 'servico' ? p.ordens.size : p.quantidade + r.quantidade; p.entrou += r.receita_total;
    m.set(k, p);
  }
  const { n } = db.prepare(`SELECT COUNT(DISTINCT os.id) AS n FROM itens_os io JOIN ordens_servico os ON os.id = io.ordem_id WHERE io.tipo = ? AND ${PAGA} AND ${noPeriodo}`).get(tipo, inicio, fim);
  res.json({ total: n, lista: [...m.values()].map(({ ordens, ...p }) => p).sort((a, b) => b.quantidade - a.quantidade || b.entrou - a.entrou || String(a.nome).localeCompare(String(b.nome))) });
});

// ─── GET /api/relatorios/tecnicos?inicio=&fim= ───────────────────────────────
router.get('/tecnicos', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio = '0000-01-01', fim = '9999-12-31' } = req.query;
  const nomes = Object.fromEntries(db.prepare('SELECT id, nome FROM usuarios').all().map(u => [u.id, u.nome]));
  const rows = entradasEDinheiro('os.tecnico_id', 'os.tecnico_id', inicio, fim)
    .map(({ chave, ...l }) => ({ id: chave, tecnico: nomes[chave] || 'Sem técnico', ...l, custo_total: l.custo_mo + l.custo_itens }))
    .sort((a, b) => b.faturamento - a.faturamento);
  res.json(ehAdmin(req) ? rows : semCampos(rows, ['faturamento','custo_total','custo_mo','custo_itens']));
});

// ─── GET /api/relatorios/top-clientes?inicio=&fim= ───────────────────────────
router.get('/top-clientes', exigirPermissao('relatorios','visualizar'), (req, res) => {
  const { inicio, fim } = req.query;
  if (!inicio || !fim) return res.status(400).json({ erro: 'Informe inicio e fim.' });
  const ultima = db.prepare('SELECT MAX(data_entrada) AS d FROM ordens_servico WHERE cliente_id = ?');
  const cli = db.prepare('SELECT id, nome, telefone FROM clientes WHERE id = ?');
  const rows = entradasEDinheiro('os.cliente_id', 'os.cliente_id', inicio, fim)
    .sort((a, b) => b.faturamento - a.faturamento || b.total_os - a.total_os).slice(0, 20)
    .map(l => ({ ...cli.get(l.chave), total_os: l.total_os, finalizadas: l.finalizadas, pagas: l.pagas, total_gasto: l.faturamento, ultima_os: l.ultima_os || ultima.get(l.chave)?.d }));
  res.json(ehAdmin(req) ? rows : semCampos(rows, ['total_gasto']));
});

export default router;
export { previsaoOS, sqDataRecebimento, sqRecebido, RECEBEU, PAGA, sqFatorDesconto };
