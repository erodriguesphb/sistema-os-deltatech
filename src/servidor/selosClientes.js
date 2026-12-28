// Selos de pagamento dos clientes (só dentro do sistema; nunca vão para a página do cliente).
// - "mau"  = Mau pagador: chegou a 5 dias de atraso sem pagar, ou pagou com 5 dias ou mais de atraso.
// - "excelente" = Excelente pagador: pagou na hora da entrega (sem prazo, sem passar por "aguardando pagamento").
// - "bom"  = Cumpre o que promete: pagou até a data que prometeu.
// - Pagou de 1 a 4 dias atrasado: perde o "bom"/"excelente" (fica sem selo); se já era "mau", zera a contagem para limpar.
// - Fora do "mau", vale o jeito que o cliente pagou da última vez (na hora → excelente; no prazo → bom).
// - Quem está como "mau" só volta a "bom" depois de 3 pagamentos seguidos em dia.
// - O Administrador pode colocar/tirar o selo na mão (tabela cliente_selos); os acontecimentos
//   depois disso continuam valendo normalmente.
// De onde conta o atraso (regra pedida pelo dono em 21/12/2026):
// - Conta do 1º prazo que VENCEU sem pagamento. Se a loja só deu um novo prazo depois que o anterior
//   já tinha passado, a promessa foi quebrada: o novo prazo não apaga o atraso.
//   Ex.: prometeu 10/12, não pagou; em 18/12 a loja deu novo prazo para 20/12; pagou 20/12
//   → 10 dias de atraso do 1º prazo → "Mau pagador".
// - Adiar o prazo ANTES de vencer, ou corrigir a data no mesmo dia, não é promessa quebrada:
//   aí vale o prazo novo.
import { sqPagoGuardado } from './datasFechamento.js';
import db from './banco.js';

export const DIAS_TOLERANCIA = 5;
export const PAGAMENTOS_PARA_LIMPAR = 3;

const dia = v => (v ? String(v).slice(0, 10) : '');
function hojeLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function somarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const x = new Date(Date.UTC(a, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}
function diasEntre(de, ate) {
  const [a1, m1, d1] = de.split('-').map(Number), [a2, m2, d2] = ate.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}
// "2026-12-10 18:30:00" (UTC do SQLite) → dia local "2026-12-10"
function diaLocalDeSQLite(v) {
  if (!v) return '';
  const t = String(v);
  const dt = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(' ', 'T') + 'Z');
  if (isNaN(dt)) return dia(t);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

// Situação de pagamento de cada OS que teve data prometida
function situacoesDasOS(clienteId) {
  const filtro = clienteId ? 'AND o.cliente_id = ?' : '';
  const ordens = db.prepare(`
    SELECT o.id, o.numero, o.cliente_id, o.status, o.valor_total, o.data_pagamento_prometida,
           COALESCE((SELECT a.valor FROM os_analise_cobrada a WHERE a.ordem_id = o.id), 0) AS analise,
           ${sqPagoGuardado('o')} AS pago_guardado
      FROM ordens_servico o
     WHERE o.status <> 'cancelado' AND (COALESCE(o.data_pagamento_prometida, '') <> ''
        -- Data apagada depois: a promessa feita continua valendo
        OR (EXISTS (SELECT 1 FROM os_prazos_pagamento p WHERE p.ordem_id = o.id)
            AND EXISTS (SELECT 1 FROM os_status_historico h WHERE h.ordem_id = o.id AND h.status = 'aguardando_pagamento'))) ${filtro}
  `).all(...(clienteId ? [clienteId] : []));
  if (!ordens.length) return [];

  const ids = ordens.map(o => o.id);
  const marcas = ids.map(() => '?').join(',');
  const hist = {};
  for (const h of db.prepare(`SELECT ordem_id, status, inicio FROM os_status_historico WHERE ordem_id IN (${marcas}) ORDER BY inicio, id`).all(...ids)) {
    (hist[h.ordem_id] ||= []).push(h);
  }
  const prazos = {};
  for (const p of db.prepare(`SELECT ordem_id, data_prometida, registrado_em FROM os_prazos_pagamento WHERE ordem_id IN (${marcas}) ORDER BY registrado_em, id`).all(...ids)) {
    (prazos[p.ordem_id] ||= []).push({ data: dia(p.data_prometida), em: p.registrado_em });
  }

  const hoje = hojeLocal();
  return ordens.map(o => {
    const prometida = dia(o.data_pagamento_prometida) || prazos[o.id].at(-1).data;
    // Pago = saiu de "aguardando pagamento" para Entregue (ou Sem reparo com análise cobrada).
    // Voltar para "em andamento"/"finalizado" (retrabalho) ou Sem reparo sem cobrança NÃO é pagamento.
    const h = hist[o.id] || [];
    let pagoEm = null, pagoEmTs = null;
    const ultAguard = h.map(x => x.status).lastIndexOf('aguardando_pagamento');
    const prox = ultAguard >= 0 ? h[ultAguard + 1] : null;
    const proxPaga = prox && (prox.status === 'entregue' || (prox.status === 'sem_reparo' && o.analise > 0));
    if (o.status !== 'aguardando_pagamento') {
      if (proxPaga) { pagoEm = diaLocalDeSQLite(prox.inicio); pagoEmTs = String(prox.inicio); }
      if (proxPaga && o.pago_guardado) { pagoEm = o.pago_guardado; pagoEmTs = `${o.pago_guardado} 15:00:00`; }   // data do pagamento informada
      else if (['entregue', 'finalizado'].includes(o.status) && ultAguard < 0) pagoEm = null; // sem registro: não dá para saber
    }
    let lista = prazos[o.id] || [];
    if (!lista.length || lista[lista.length - 1].data !== prometida) lista = [...lista, { data: prometida, em: null }];

    // Prazo de referência: o 1º que venceu sem pagamento (o prazo seguinte só foi dado depois da data dele)
    let referencia = prometida, prazoQuebrado = null;
    for (let i = 0; i < lista.length - 1; i++) {
      const novoPrazoEm = diaLocalDeSQLite(lista[i + 1].em);
      if (novoPrazoEm && diaLocalDeSQLite(lista[i].em) === novoPrazoEm) continue;   // corrigida no mesmo dia (ex.: ano errado): nunca foi promessa
      if (novoPrazoEm && novoPrazoEm > lista[i].data) { referencia = lista[i].data; prazoQuebrado = i; break; }
    }
    const limite = somarDias(referencia, DIAS_TOLERANCIA);

    let resultado, quando, diasAtraso = 0;
    if (pagoEm) {
      diasAtraso = Math.max(0, diasEntre(referencia, pagoEm));
      // 'quando' = momento do pagamento (data e hora), para contar só os pagamentos em dia DEPOIS de quitar um atraso
      if (pagoEm <= referencia) { resultado = 'em_dia'; quando = pagoEmTs; }
      else if (diasAtraso >= DIAS_TOLERANCIA) { resultado = 'atrasou'; quando = pagoEmTs; }
      else { resultado = 'pouco_atraso'; quando = pagoEmTs; }
    } else if (o.status === 'aguardando_pagamento') {
      diasAtraso = Math.max(0, diasEntre(referencia, hoje));
      if (hoje >= limite) { resultado = 'atrasado'; quando = limite + ' 03:00:00'; }
      else if (hoje > referencia) { resultado = 'vencido'; quando = null; }
      else { resultado = 'no_prazo'; quando = null; }
    } else {
      resultado = 'sem_info'; quando = null;
    }
    return {
      ordem_id: o.id, numero: o.numero, cliente_id: o.cliente_id, valor: o.valor_total || 0,
      prometida, referencia, prazoQuebrado, prazos: lista, pagoEm, diasAtraso, resultado, quando,
      diasParaSelo: resultado === 'vencido' ? diasEntre(hoje, limite) : null,
    };
  });
}

// OS pagas na hora da entrega: Entregue/Sem reparo com valor, sem data prometida e que nunca ficaram em "aguardando pagamento"
function pagamentosNaHora(clienteId) {
  const filtro = clienteId ? 'AND o.cliente_id = ?' : '';
  return db.prepare(`
    SELECT o.id, o.numero, o.cliente_id,
           COALESCE(${sqPagoGuardado('o')} || ' 15:00:00', (SELECT MAX(h.inicio) FROM os_status_historico h WHERE h.ordem_id = o.id AND h.status = o.status),
                    o.data_saida, o.data_entrada) AS pago_em
      FROM ordens_servico o
     WHERE ((o.status = 'entregue' AND COALESCE(o.valor_total, 0) > 0)   -- "Sem reparo" só é pagamento se cobrou a análise
        OR (o.status = 'sem_reparo' AND EXISTS (SELECT 1 FROM os_analise_cobrada a WHERE a.ordem_id = o.id AND a.valor > 0)))
       AND COALESCE(o.data_pagamento_prometida, '') = ''
       AND NOT EXISTS (SELECT 1 FROM os_status_historico h WHERE h.ordem_id = o.id AND h.status = 'aguardando_pagamento') ${filtro}
  `).all(...(clienteId ? [clienteId] : []))
    .map(o => ({ tipo: 'na_hora', data: String(o.pago_em || '').replace('T', ' ').slice(0, 19), numero: o.numero, cliente_id: o.cliente_id }));
}

// Junta os acontecimentos em ordem e decide o selo
function decidir(eventos, situacoes = []) {
  let selo = 'nenhum', seguidos = 0, motivo = '', manual = null;
  eventos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  for (const e of eventos) {
    if (e.tipo === 'manual') {
      selo = e.selo; seguidos = 0; manual = e;
      motivo = e.motivo ? `Definido pelo Administrador: ${e.motivo}` : 'Definido pelo Administrador';
    } else if (e.tipo === 'mau') {
      selo = 'mau'; seguidos = 0;
      motivo = `${e.numero}: ${e.texto}`;
    } else if (e.tipo === 'pouco_atraso') {
      // Pagou de 1 a 4 dias depois do prazo: não cumpriu o que prometeu
      if (selo === 'mau') seguidos = 0;
      else { selo = 'nenhum'; motivo = ''; }
    } else if (e.tipo === 'bom' || e.tipo === 'na_hora') {
      if (selo === 'mau') {
        seguidos++;
        if (seguidos >= PAGAMENTOS_PARA_LIMPAR) { selo = 'bom'; seguidos = 0; motivo = `Pagou ${PAGAMENTOS_PARA_LIMPAR} vezes seguidas em dia`; }
      } else if (e.tipo === 'na_hora') { selo = 'excelente'; motivo = `${e.numero}: pagou na hora da entrega`; }
      else { selo = 'bom'; motivo = `${e.numero}: pagou em dia, no prazo combinado`; }
    }
  }
  // Enquanto houver dívida com 5+ dias de atraso em aberto, continua "mau" (a não ser que o Administrador mude depois)
  const aberta = situacoes.find(x => x.resultado === 'atrasado' && !(manual && manual.data >= x.quando));
  const forcar = !!aberta;
  if (forcar) {
    if (selo !== 'mau') motivo = `${aberta.numero}: ${aberta.diasAtraso} dias de atraso, ainda sem pagar`;
    selo = 'mau'; seguidos = 0;
  }
  return { selo, motivo, pagamentosEmDiaParaLimpar: selo === 'mau' ? PAGAMENTOS_PARA_LIMPAR - seguidos : 0, manual, dividaAberta: forcar ? aberta.numero : null };
}

function eventosDe(situacoes, manuais) {
  const ev = [];
  for (const s of situacoes) {
    if (s.resultado === 'em_dia') ev.push({ tipo: 'bom', data: s.quando, numero: s.numero });
    if (s.resultado === 'pouco_atraso') ev.push({ tipo: 'pouco_atraso', data: s.quando, numero: s.numero });
    if (s.resultado === 'atrasou') ev.push({ tipo: 'mau', data: s.quando, numero: s.numero, texto: `pagou com ${s.diasAtraso} dias de atraso` });
    if (s.resultado === 'atrasado') ev.push({ tipo: 'mau', data: s.quando, numero: s.numero, texto: `${s.diasAtraso} dias de atraso, ainda sem pagar` });
  }
  for (const m of manuais) ev.push({ tipo: 'manual', data: String(m.criado_em), selo: m.selo, motivo: m.motivo, em: m.criado_em });
  return ev;
}

// { cliente_id: { selo, motivo } } de todos os clientes que têm selo
export function selosDeTodos() {
  const porCliente = {};
  for (const s of situacoesDasOS()) (porCliente[s.cliente_id] ||= { sit: [], man: [] }).sit.push(s);
  for (const m of db.prepare('SELECT * FROM cliente_selos ORDER BY criado_em, id').all()) (porCliente[m.cliente_id] ||= { sit: [], man: [] }).man.push(m);
  for (const e of pagamentosNaHora()) ((porCliente[e.cliente_id] ||= { sit: [], man: [] }).hora ||= []).push(e);
  const out = {};
  for (const [id, { sit, man, hora }] of Object.entries(porCliente)) {
    const r = decidir([...eventosDe(sit, man), ...(hora || [])], sit);
    if (r.selo !== 'nenhum') out[id] = { selo: r.selo, motivo: r.motivo };
  }
  return out;
}

// Detalhe de um cliente: selo + histórico de pagamentos com os prazos
export function seloDoCliente(clienteId) {
  const sit = situacoesDasOS(clienteId);
  const man = db.prepare('SELECT s.*, u.nome AS usuario_nome FROM cliente_selos s LEFT JOIN usuarios u ON u.id = s.usuario_id WHERE s.cliente_id = ? ORDER BY s.criado_em, s.id').all(clienteId);
  const r = decidir([...eventosDe(sit, man), ...pagamentosNaHora(clienteId)], sit);
  return {
    selo: r.selo, motivo: r.motivo, pagamentosEmDiaParaLimpar: r.pagamentosEmDiaParaLimpar, dividaAberta: r.dividaAberta,
    pagamentos: sit.sort((a, b) => (a.prometida < b.prometida ? 1 : -1)),
    manuais: man,
  };
}

export function prazosDaOS(ordemId) {
  return situacoesDasOS(null).find(s => s.ordem_id === Number(ordemId)) || null;
}
