import { apagarSenhas } from '../senhas.js';
import { CANAIS, ehUsada, textoAprovacao } from '../../utils/textosLei.js';
import { sqDataRecebimento, RETORNO } from './relatorios.js';
import { limitesRanking } from '../previsao.js';
import { padronizarTipo } from '../../utils/tiposEquipamento.js';
import { sqDataServico } from './mei.js';
import { diaLocal, lerDatas, guardarDatas, aoFechar, erroNaSaida, erroNoPagamento } from '../datasFechamento.js';
import { levarAparelho } from '../trocarCliente.js';
import db from '../banco.js';
import { prazosDaOS } from '../selosClientes.js';
import { osEmGarantia, garantiaDaOS, definirRetorno } from '../garantia.js';
import { horasDeLoja, diasDeLoja } from '../../utils/horarioLoja.js';
import { situacaoDoAviso } from '../../utils/avisoRetirada.js';
import { ESPERA, inicioEspera, periodosDeEspera, horasSemEspera } from '../../utils/esperaCliente.js';
import { sqDesde } from '../espera.js';
import { lerNumeroBR } from '../../utils/numeroBR.js';
import { camposDiferentes, nomesDosCampos } from '../../utils/edicaoOS.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar, apenasAdmin } from '../middleware.js';
import { exigirPermissao, temPermissao } from '../middleware.js';
import Cupons from '../cupons.js';

const router = Router();
router.use(autenticar);

// Número de OS excluída não volta a ser usado: o cliente pode ter o comprovante com ele
const ultimoExcluido = () => { try { return JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'os_ultimo_numero_excluido'").get()?.valor || '{}'); } catch { return {}; } };
function guardarNumeroExcluido(numero) {
  const [, ano, seq] = /^(?:OS|DT)-(\d{4})-(\d+)/.exec(numero || '') || [];
  const v = ultimoExcluido();
  if (!ano || (v[ano] || 0) >= Number(seq)) return;
  db.prepare("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('os_ultimo_numero_excluido', ?)").run(JSON.stringify({ ...v, [ano]: Number(seq) }));
}
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
// Itens com a condição da peça (nova, compatível ou usada), que fica em tabela própria
const itensDaOS = id => db.prepare(`SELECT i.*, (SELECT c.condicao FROM itens_condicao c WHERE c.item_os_id = i.id ORDER BY c.id DESC LIMIT 1) AS condicao
  FROM itens_os i WHERE i.ordem_id = ?`).all(id);
function gravarCondicao(ordemId, itemId, item) {
  const nova = item.tipo === 'produto' && ['compativel', 'usada'].includes(item.condicao) ? item.condicao : '';
  const atual = db.prepare('SELECT condicao FROM itens_condicao WHERE item_os_id = ? ORDER BY id DESC LIMIT 1').get(itemId)?.condicao || '';
  if (nova === atual) return;
  db.prepare('DELETE FROM itens_condicao WHERE item_os_id = ?').run(itemId);
  if (nova) db.prepare('INSERT INTO itens_condicao (ordem_id, item_os_id, condicao) VALUES (?, ?, ?)').run(ordemId, itemId, nova);
}
const lerEnvio = id => db.prepare('SELECT s.valor, s.criado_em AS enviado_em, u.nome AS enviado_por FROM os_orcamento_enviado s LEFT JOIN usuarios u ON u.id = s.usuario_id WHERE s.ordem_id = ?').get(id) || null;
const lerAprovacao = id => db.prepare('SELECT nome, dia, canal, valor, pecas_usadas FROM os_aprovacao WHERE ordem_id = ?').get(id) || null;
const semCusto = ({ valor_custo, ...i }) => i;   // custos não vão para o técnico

// Gera número sequencial da OS: OS-YYYY-NNNN
function gerarNumeroOS() {
  const ano = new Date().getFullYear();
  const maior = db.prepare(`SELECT numero FROM ordens_servico WHERE numero LIKE 'OS-${ano}%' OR numero LIKE 'DT-${ano}%'`).all()
    .reduce((m, o) => Math.max(m, parseInt(o.numero.split('-')[2], 10) || 0), ultimoExcluido()[ano] || 0);
  const seq = maior + 1;
  return `OS-${ano}-${String(seq).padStart(4, '0')}`;
}

// Registra a troca no histórico de status (só quando o status realmente muda)
function registrarStatus(ordemId, statusAnterior, statusNovo, usuarioId) {
  if (!statusNovo || statusNovo === statusAnterior) return;
  db.prepare('INSERT INTO os_status_historico (ordem_id, status, inicio, usuario_id) VALUES (?, ?, CURRENT_TIMESTAMP, ?)')
    .run(ordemId, statusNovo, usuarioId ?? null);
}
const STATUS_TERMINAIS = ['entregue', 'sem_reparo', 'cancelado'];

// Quem não pode mexer em valores (técnico sem "valores_os.editar") ou em custos (não-admin)
// pode salvar a OS normalmente, mas o servidor ignora os preços/custos que vieram do navegador:
// usa o que já estava na OS ou, para item novo, o preço do catálogo.
function normalizarItens(itens, itensAntigos, { travarPreco, travarCusto }) {
  const usados = new Set();
  const acharAntigo = item => {
    const porId = item.id ? itensAntigos.findIndex((a, i) => !usados.has(i) && String(a.id) === String(item.id) && a.tipo === item.tipo && String(a.item_id || '') === String(item.item_id || '')) : -1;
    if (porId !== -1) { usados.add(porId); return itensAntigos[porId]; }   // o mesmo item, mesmo que a descrição tenha sido corrigida
    const idx = itensAntigos.findIndex((a, i) => !usados.has(i) && a.tipo === item.tipo && (
      item.item_id ? String(a.item_id) === String(item.item_id) : (!a.item_id && a.descricao === item.descricao)
    ));
    if (idx === -1) return null;
    usados.add(idx);
    return itensAntigos[idx];
  };
  const catalogo = item => {
    if (!item.item_id) return null;
    if (item.tipo === 'servico') {
      const s = db.prepare('SELECT preco, preco_custo FROM servicos WHERE id = ?').get(item.item_id);
      return s && { preco: s.preco, custo: s.preco_custo };
    }
    if (item.tipo === 'produto') {
      const p = db.prepare('SELECT preco_venda, preco_custo FROM produtos WHERE id = ?').get(item.item_id);
      return p && { preco: p.preco_venda, custo: p.preco_custo };
    }
    return null;
  };
  return itens.map(item => {
    const antigo = acharAntigo(item);
    const cat = antigo ? null : catalogo(item);
    const novo = { ...item };
    if (travarPreco) {
      novo.valor_unitario = antigo ? antigo.valor_unitario : (cat?.preco || 0);
      novo.valor_total = (parseFloat(novo.quantidade) || 0) * (parseFloat(novo.valor_unitario) || 0);
    }
    if (travarCusto) novo.valor_custo = antigo ? antigo.valor_custo : (cat?.custo || 0);
    return novo;
  });
}
// Taxa de bancada da Análise Técnica (tabela os_taxa_bancada). Existir a linha = cliente avisado e de acordo.
function lerTaxa(ordemId) {
  const t = db.prepare(`SELECT t.valor, t.criado_em, u.nome FROM os_taxa_bancada t LEFT JOIN usuarios u ON u.id = t.usuario_id WHERE t.ordem_id = ?`).get(ordemId);
  return { taxa_bancada: t?.valor || 0, taxa_bancada_em: t?.criado_em || null, taxa_bancada_por: t?.nome || null };
}
function gravarTaxa(ordemId, valorDigitado, usuarioId) {
  const valor = Math.round(Math.max(0, lerNumeroBR(valorDigitado)) * 100) / 100;
  db.prepare('DELETE FROM os_taxa_bancada WHERE ordem_id = ?').run(ordemId);
  if (valor > 0) db.prepare('INSERT INTO os_taxa_bancada (ordem_id, valor, usuario_id) VALUES (?, ?, ?)').run(ordemId, valor, usuarioId || null);
}
const utc = s => new Date(String(s).replace(' ', 'T') + 'Z');

// GET /api/ordens/garantias-ativas?cliente_id=&ref=AAAA-MM-DD — OS do cliente na garantia (para marcar retorno)
// ?todas=1 — OS na garantia de todos os clientes (botão "Retorno em garantia" da Nova OS)
// IMPORTANTE: precisa vir ANTES de /:id
router.get('/garantias-ativas', (req, res) => {
  const cliente = Number(req.query.cliente_id);
  if (!cliente && req.query.todas !== '1') return res.json([]);
  res.json(osEmGarantia(cliente, req.query.ref || undefined, Number(req.query.excluir) || 0));
});

// GET /api/ordens/cobrancas — OSs com status aguardando_pagamento
// Retorna informações para o card do dashboard e o sino de notificações
// IMPORTANTE: precisa vir ANTES de /:id para o express não confundir
router.get('/cobrancas', (req, res) => {
  const cobrancas = db.prepare(`
    SELECT os.id, os.numero, os.status, os.valor_total,
           os.data_pagamento_prometida, os.obs_pagamento_cliente,
           os.problema_descrito,
           c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    WHERE os.status = 'aguardando_pagamento'
    ORDER BY
      CASE WHEN os.data_pagamento_prometida IS NULL THEN 1 ELSE 0 END,
      os.data_pagamento_prometida ASC
  `).all();

  // Calcula dias até/depois da data prometida usando a data LOCAL do servidor
  // (NÃO UTC) — caso contrário, depois das 21h em fuso UTC-3 o "hoje" vira o dia
  // seguinte e datas combinadas pra hoje aparecem como "atrasadas".
  const agora = new Date();
  const hoje  = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const enriquecidas = cobrancas.map(c => {
    if (!c.data_pagamento_prometida) return { ...c, dias_ate_pagamento: null, situacao: 'sem_data' };
    const [ay, am, ad] = c.data_pagamento_prometida.slice(0, 10).split('-').map(Number);
    const data = new Date(ay, am - 1, ad);
    const diff = Math.round((data - hoje) / 86400000);
    let situacao;
    if (diff < 0)        situacao = 'atrasado';
    else if (diff === 0) situacao = 'hoje';
    else if (diff === 1) situacao = 'amanha';
    else                 situacao = 'futuro';
    return { ...c, dias_ate_pagamento: diff, situacao };
  });

  res.json(enriquecidas);
});

// GET /api/ordens/prontas — OS Finalizadas (de qualquer mês) e se o cliente já foi avisado para retirar
// O aviso só vale se foi dado depois da última vez que a OS ficou pronta (voltou para reparo = avisar de novo).
// IMPORTANTE: precisa vir ANTES de /:id
router.get('/prontas', (req, res) => {
  const agora = new Date();
  const linhas = db.prepare(`
    SELECT os.id, os.numero, os.status, os.created_at, os.valor_total, c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           (SELECT MAX(h.inicio) FROM os_status_historico h WHERE h.ordem_id = os.id AND h.status = 'finalizado') AS pronto_em,
           a.criado_em AS aviso, u.nome AS aviso_por
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN os_avisos_retirada a ON a.ordem_id = os.id
    LEFT JOIN usuarios u ON u.id = a.usuario_id
    WHERE os.status = 'finalizado'
    ORDER BY pronto_em, os.id`).all();
  res.json(linhas.map(({ aviso, aviso_por, ...o }) => {
    const vale = aviso && (!o.pronto_em || aviso >= o.pronto_em);
    const dias_aviso = vale ? diasDeLoja(utc(aviso), agora) : null;
    return { ...o, dias_pronto: o.pronto_em ? diasDeLoja(utc(o.pronto_em), agora) : null, dias_aviso,
      avisado_em: vale ? aviso : null, avisado_por: vale ? aviso_por : null, situacao: situacaoDoAviso(vale, dias_aviso) };
  }));
});

// GET /api/ordens/abertas — tudo o que ainda não saiu da loja ou não foi pago, da mais parada para a mais nova.
// status_desde: desde quando está no status (ou desde quando espera o cliente, se a loja informou).
// IMPORTANTE: precisa vir ANTES de /:id
router.get('/abertas', (req, res) => {
  res.json(db.prepare(`
    SELECT * FROM (
      SELECT os.id, os.numero, os.status, os.created_at, os.data_entrada, os.data_previsao, os.data_pagamento_prometida, os.valor_total,
             COALESCE((SELECT COALESCE(${sqDesde}, h.inicio) FROM os_status_historico h WHERE h.ordem_id = os.id ORDER BY h.inicio DESC, h.id DESC LIMIT 1), os.data_entrada) AS status_desde,
             c.nome AS cliente_nome, c.telefone AS cliente_telefone,
             e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
      FROM ordens_servico os
      LEFT JOIN clientes c ON c.id = os.cliente_id
      LEFT JOIN equipamentos e ON e.id = os.equipamento_id
      WHERE os.status NOT IN ('entregue','sem_reparo','cancelado'))
    ORDER BY status_desde, id`).all());
});

// GET /api/ordens/ranking-aparelhos?por=tipo|marca|modelo&periodo= — aparelhos que mais chegam, pela data de entrada.
// Igual ao "Total de OS": conta toda OS nova, menos retorno em garantia. Só o Administrador vê (pedido do dono, 15.6).
// IMPORTANTE: precisa vir ANTES de /:id
router.get('/ranking-aparelhos', apenasAdmin, (req, res) => {
  const por = ['marca', 'modelo'].includes(req.query.por) ? req.query.por : 'tipo', outro = por === 'tipo' ? 'marca' : 'tipo';
  const [inicio, fim] = limitesRanking(req.query.periodo);
  const limpo = v => String(v || '').trim().replace(/\s+/g, ' ');
  const chave = v => limpo(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const vazio = v => /^(|-+|n\/?a|s\/?m|sem (marca|modelo)|nao informad[oa]|desconhecid[oa])$/.test(chave(v));
  const linhas = db.prepare(`SELECT e.tipo, e.marca, e.modelo FROM ordens_servico os LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    WHERE NOT ${RETORNO} AND date(os.data_entrada, 'localtime') BETWEEN ? AND ? ORDER BY os.id DESC`).all(inicio, fim);
  const soma = (m, v) => { const k = chave(v), p = m.get(k) || { k, nome: limpo(v), n: 0 }; p.n++; m.set(k, p); return p; };
  const maior = m => [...m.values()].sort((a, b) => b.n - a.n)[0]?.nome || null;
  const mapa = new Map(), dentro = new Map();
  let sem = 0;
  for (const l of linhas) {
    l.tipo = padronizarTipo(l.tipo);
    if (chave(padronizarTipo(l.marca)) === 'cpu') l.marca = '';   // "CPU" no campo da marca não é marca
    // O modelo leva a marca junto: "15" de duas marcas não é o mesmo aparelho
    if (por === 'modelo' && !vazio(l.modelo) && !vazio(l.marca) && !chave(l.modelo).startsWith(chave(l.marca))) l.modelo = `${limpo(l.marca)} ${l.modelo}`;
    if (vazio(l[por])) { sem++; continue; }
    const { k } = soma(mapa, l[por]);
    if (!dentro.has(k)) dentro.set(k, new Map());
    if (!vazio(l[outro])) soma(dentro.get(k), l[outro]);
  }
  res.json({ total: linhas.length, sem, lista: [...mapa.values()].map(p => ({ k: p.k, nome: p.nome, unidade: 'OS', quantidade: p.n, mais: maior(dentro.get(p.k)) }))
    .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome)) });
});

// GET /api/ordens?busca=&status=&periodo_inicio=&periodo_fim=&nf_pj=
router.get('/', (req, res) => {
  const { busca, status, periodo_inicio, periodo_fim, tecnico_id, cliente_id, nf_pj } = req.query;

  let sql = `
    SELECT os.id, os.numero, os.status, os.data_entrada, os.data_previsao, os.data_saida,
           os.valor_total, os.problema_descrito, os.updated_at,
           os.data_pagamento_prometida, os.nf_pj, ${RETORNO} AS retorno,
           c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           u.nome AS tecnico_nome,
           uc.nome AS criado_por_nome
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    LEFT JOIN usuarios uc ON uc.id = os.criado_por_id
    WHERE 1=1
  `;
  const params = [];

  if (busca) {
    // norm() ignora maiúsculas/minúsculas e acentos
    sql += ` AND (norm(os.numero) LIKE norm(?) OR norm(c.nome) LIKE norm(?)
                  OR norm(e.modelo) LIKE norm(?) OR norm(e.marca) LIKE norm(?) OR norm(e.tipo) LIKE norm(?))`;
    const like = `%${busca}%`;
    params.push(like, like, like, like, like);
  }
  if (status) {
    if (status === 'ativas') {
      // Filtro especial: todas as OS ainda em aberto (exclui finalizadas, entregues e canceladas)
      sql += ` AND os.status NOT IN ('finalizado','entregue','sem_reparo','cancelado')`;
    } else {
      sql += ` AND os.status = ?`;
      params.push(status);
    }
  }
  if (tecnico_id)  { sql += ` AND os.tecnico_id = ?`;  params.push(tecnico_id); }
  if (cliente_id)  { sql += ` AND os.cliente_id = ?`;  params.push(cliente_id); }
  if (nf_pj === '1') sql += ` AND os.nf_pj = 1`;
  if (nf_pj === '0') sql += ` AND COALESCE(os.nf_pj, 0) = 0`;
  // data_entrada é gravada em UTC → converte para hora local antes de comparar
  if (periodo_inicio) { sql += ` AND date(os.data_entrada, 'localtime') >= ?`; params.push(periodo_inicio); }
  if (periodo_fim) { sql += ` AND date(os.data_entrada, 'localtime') <= ?`; params.push(periodo_fim); }

  sql += ` ORDER BY os.id DESC`;

  const ordens = db.prepare(sql).all(...params);
  res.json(ordens);
});

// GET /api/ordens/:id - detalhes completos
router.get('/:id', (req, res) => {
  const os = db.prepare(`
    SELECT os.*,
           c.nome AS cliente_nome, c.telefone AS cliente_telefone,
           c.email AS cliente_email, c.cpf_cnpj AS cliente_cpf_cnpj,
           c.logradouro, c.numero AS end_numero, c.bairro, c.cidade, c.estado,
           e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo,
           e.numero_serie, e.imei, e.cor, e.acessorios,
           e.condicao_tela, e.condicao_carcaca, e.condicao_bateria,
           e.senha_aparelho, e.condicao_carregador, e.observacoes AS equip_obs,
           u.nome AS tecnico_nome,
           uc.nome AS criado_por_nome
    FROM ordens_servico os
    LEFT JOIN clientes c ON c.id = os.cliente_id
    LEFT JOIN equipamentos e ON e.id = os.equipamento_id
    LEFT JOIN usuarios u ON u.id = os.tecnico_id
    LEFT JOIN usuarios uc ON uc.id = os.criado_por_id
    WHERE os.id = ?
  `).get(req.params.id);

  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });

  let itens = itensDaOS(req.params.id);
  if (req.usuario.perfil !== 'admin') { itens = itens.map(semCusto); delete os.custo_mao_obra; }

  // Cupom aplicado (regras para a prévia na tela) e cupom de fidelidade gerado na entrega ("volte e ganhe")
  const cupom = os.cupom_id ? Cupons.resumoParaOS(Cupons.regraDaOS(os.id, os.cupom_id)) : null;
  const fid = db.prepare("SELECT * FROM cupons WHERE origem = 'fidelidade' AND origem_ordem_id = ? ORDER BY id DESC LIMIT 1").get(req.params.id);
  const cupom_fidelidade = fid
    ? { codigo: fid.codigo, texto: Cupons.textoDesconto(fid), validade: fid.data_fim, validade_br: Cupons.dataBR(fid.data_fim) }
    : null;
  const valor_analise = db.prepare('SELECT valor FROM os_analise_cobrada WHERE ordem_id = ?').get(os.id)?.valor || 0;
  // Data do pagamento (OS fechada) e as datas originais de uma OS reaberta, para já virem preenchidas ao fechar de novo
  const pago_em = FECHADOS.includes(os.status) ? diaDoPagamento(os.id) : null;
  res.json({ ...os, pago_em, fechamento_anterior: FECHADOS.includes(os.status) ? null : lerDatas(os.id), itens, cupom, cupom_codigo: cupom?.codigo || null, cupom_fidelidade, aprovacao: lerAprovacao(os.id), orcamento_enviado: lerEnvio(os.id), ...garantiaDaOS(os.id), valor_analise, ...lerTaxa(os.id) });
});

// GET /api/ordens/:id/historico-status - linha do tempo com quanto tempo ficou em cada status
router.get('/:id/historico-status', (req, res) => {
  const linhas = db.prepare(`
    SELECT h.id, h.status, h.inicio, h.parcial, ${sqDesde} AS desde, u.nome AS usuario_nome
    FROM os_status_historico h
    LEFT JOIN usuarios u ON u.id = h.usuario_id
    WHERE h.ordem_id = ?
    ORDER BY h.inicio, h.id
  `).all(req.params.id);

  const agora = new Date();
  const esperas = periodosDeEspera(linhas, agora);   // o tempo do cliente não conta nas etapas da loja
  res.json(linhas.map((l, i) => {
    const proxima = linhas[i + 1];
    const emCurso = !proxima && !STATUS_TERMINAIS.includes(l.status);
    const fim = proxima ? utc(proxima.inicio) : emCurso ? agora : null;
    return { ...l, fim: proxima?.inicio || null, em_curso: emCurso,
             horas: !fim ? null : l.status === ESPERA ? horasDeLoja(inicioEspera(l), fim) : horasSemEspera(utc(l.inicio), fim, esperas) };   // só o tempo de loja aberta
  }));
});

// PUT /api/ordens/:id/espera-cliente { desde: 'AAAA-MM-DD' | '' } — desde quando a OS espera o cliente de verdade.
// Serve para quando a espera começou antes de alguém mudar o status para "Aguardando cliente". Vazio volta à data da troca.
router.put('/:id/espera-cliente', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare("SELECT id, status, date(data_entrada, 'localtime') AS entrada FROM ordens_servico WHERE id = ?").get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  const h = db.prepare("SELECT status, inicio, date(inicio, 'localtime') AS dia FROM os_status_historico WHERE ordem_id = ? ORDER BY inicio DESC, id DESC LIMIT 1").get(os.id);
  if (os.status !== ESPERA || h?.status !== ESPERA) return res.status(400).json({ erro: 'A OS precisa estar em "Aguardando cliente".' });
  const desde = String(req.body?.desde || '').trim();
  if (desde) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || isNaN(new Date(`${desde}T00:00:00`))) return res.status(400).json({ erro: 'Data inválida.' });
    if (desde < os.entrada) return res.status(400).json({ erro: 'A espera não pode começar antes da entrada da OS.' });
    if (desde > h.dia) return res.status(400).json({ erro: 'A espera não pode começar depois do dia em que o status mudou.' });
  }
  db.prepare('DELETE FROM os_espera_cliente WHERE ordem_id = ? AND inicio_status = ?').run(os.id, h.inicio);
  if (desde) db.prepare('INSERT INTO os_espera_cliente (ordem_id, inicio_status, desde, usuario_id) VALUES (?, ?, ?, ?)').run(os.id, h.inicio, desde, req.usuario.id);
  res.json({ desde: desde || null });
});

// Guarda cada prazo de pagamento dado ao cliente (1º prazo, 2º prazo...).
// Se a OS já tinha uma data de antes desta função existir, registra ela primeiro.
function registrarPrazoPagamento(ordemId, anterior, nova, atualizadoEm, usuarioId) {
  const d = v => (v ? String(v).slice(0, 10) : '');
  if (!d(nova) || d(nova) === d(anterior)) return;
  const temRegistro = db.prepare('SELECT 1 FROM os_prazos_pagamento WHERE ordem_id=? LIMIT 1').get(ordemId);
  if (!temRegistro && d(anterior)) {
    db.prepare('INSERT INTO os_prazos_pagamento (ordem_id, data_prometida, registrado_em, usuario_id) VALUES (?, ?, ?, NULL)')
      .run(ordemId, d(anterior), atualizadoEm || null);
  }
  db.prepare('INSERT INTO os_prazos_pagamento (ordem_id, data_prometida, usuario_id) VALUES (?, ?, ?)').run(ordemId, d(nova), usuarioId || null);
}

// Nas OS antigas a data de saída foi trocada pela do pagamento: ao reabrir, guarda o dia em que o aparelho saiu mesmo
function saidaDeVerdade(os) {
  const v = db.prepare(`SELECT ${sqDataServico} AS d FROM ordens_servico os WHERE os.id = ?`).get(os.id)?.d;
  if (!v || !os.data_saida) return os.data_saida || null;
  const real = new Date(v.replace(' ', 'T')), gravada = new Date(os.data_saida);
  return real.toDateString() === gravada.toDateString() ? os.data_saida : real.toISOString();
}
const diaDoPagamento = id => db.prepare(`SELECT date(${sqDataRecebimento}) AS d FROM ordens_servico os WHERE os.id = ?`).get(id)?.d || null;
// Status em que o aparelho já saiu da loja: OS fechada, só muda pelo Reabrir
const FECHADOS = ['entregue', 'sem_reparo', 'cancelado'];
// Dinheiro recebido precisa da forma de pagamento (regra do dono em 27/12/2026)
const textoForma = v => String(v || '').trim().slice(0, 60);
const FALTA_FORMA = 'Informe a forma de pagamento para fechar a OS.';

// Estoque (regra do dono em 22/12/2026): a peça fica fora do estoque enquanto a OS a usa.
// Cancelado e Sem reparo devolvem as peças; reabrir a OS tira de novo. Estoque pode ficar negativo (falta de peça visível).
const SEM_BAIXA = ['cancelado', 'sem_reparo'];
const temBaixa = st => !SEM_BAIXA.includes(st);
function moverEstoque(itens, sinal) {   // sinal +1 devolve, -1 tira
  const up = db.prepare('UPDATE produtos SET estoque = COALESCE(estoque, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
  for (const it of itens) if (it.tipo === 'produto' && it.item_id) up.run(sinal * (Number(it.quantidade) || 0), it.item_id);
}
function estoqueAoMudarStatus(ordemId, anterior, novo) {
  if (temBaixa(anterior) === temBaixa(novo)) return;
  moverEstoque(db.prepare('SELECT tipo, item_id, quantidade FROM itens_os WHERE ordem_id = ?').all(ordemId), temBaixa(novo) ? -1 : +1);
}
// Status que guardam a data de saída
// (Finalizado = pronto, mas ainda na loja: sem data de saída e sem garantia)
const COM_SAIDA = ['aguardando_pagamento', 'entregue', 'sem_reparo', 'cancelado'];

// GET /api/ordens/:id/motivos — motivos registrados (sem reparo, cancelamento, reabertura)
router.get('/:id/motivos', (req, res) => {
  res.json(db.prepare('SELECT m.*, u.nome AS usuario_nome FROM os_motivos m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.ordem_id = ? ORDER BY m.criado_em DESC, m.id DESC').all(req.params.id));
});

// POST /api/ordens/:id/reabrir — volta a OS para o status anterior (com motivo)
// Finalizada / aguardando pagamento: quem pode editar OS. Entregue / sem reparo / cancelada: só o Administrador.
router.post('/:id/reabrir', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare('SELECT id, status, data_saida FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (!['finalizado', ...FECHADOS].includes(os.status)) return res.status(400).json({ erro: os.status === 'aguardando_pagamento' ? 'Aguardando pagamento não se reabre: quando o cliente pagar, clique em "Cliente pagou".' : 'Esta OS já está aberta.' });
  if (FECHADOS.includes(os.status) && req.usuario.perfil !== 'admin') return res.status(403).json({ erro: 'Só o Administrador pode reabrir uma OS fechada.' });
  const motivo = String(req.body?.motivo || '').trim();
  if (!motivo) return res.status(400).json({ erro: 'Informe o motivo da reabertura.' });
  // Volta para o último status diferente do atual que não seja de fechamento
  const hist = db.prepare('SELECT status FROM os_status_historico WHERE ordem_id = ? ORDER BY inicio DESC, id DESC').all(os.id);
  let destino = hist.map(h => h.status).find(s => s !== os.status && !FECHADOS.includes(s));
  if (!destino || destino === 'orcamento') destino = 'em_andamento';
  if (os.status === 'finalizado' && destino === 'aguardando_pagamento') destino = 'em_andamento';
  const manterSaida = destino === 'aguardando_pagamento';
  guardarDatas(os.id, { status: os.status, pago_em: diaDoPagamento(os.id), saida: saidaDeVerdade(os) }, req.usuario.id);
  db.prepare('UPDATE ordens_servico SET status = ?, data_saida = ' + (manterSaida ? 'data_saida' : 'NULL') + ', updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(destino, os.id);
  // Reabriu: a análise ou taxa recebida sai do caixa. Se terminar sem reparo de novo, é preciso informar outra vez.
  const analise = db.prepare('SELECT valor FROM os_analise_cobrada WHERE ordem_id = ?').get(os.id)?.valor || 0;
  db.prepare('DELETE FROM os_analise_cobrada WHERE ordem_id = ?').run(os.id);
  if (os.status === 'entregue') Cupons.pausarPresentes(os.id);   // os presentes desta OS voltam quando ela for entregue de novo
  registrarStatus(os.id, os.status, destino, req.usuario.id);
  estoqueAoMudarStatus(os.id, os.status, destino);   // reabriu cancelada/sem reparo: as peças saem do estoque de novo
  db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(os.id, 'reaberta', os.status, destino, motivo.slice(0, 300) + (analise > 0 ? ` (análise recebida antes: R$ ${analise.toFixed(2).replace('.', ',')})` : ''), req.usuario.id);
  res.json({ status: destino });
});

// GET /api/ordens/:id/prazos-pagamento — prazos dados e situação do pagamento
router.get('/:id/prazos-pagamento', (req, res) => { res.json(prazosDaOS(req.params.id)); });

// POST /api/ordens - abre nova OS
router.post('/', exigirPermissao('ordens','criar'), (req, res) => {
  const {
    cliente_id, equipamento_id, tecnico_id, criado_por_id,
    problema_descrito, data_previsao, observacoes, retorno_de, taxa_bancada,
    // Equipamento inline (cria junto se não tem id)
    equip_tipo, equip_marca, equip_modelo, equip_serie, equip_imei, equip_cor,
    equip_senha, equip_acessorios, equip_tela, equip_carcaca, equip_bateria, equip_carregador, equip_obs
  } = req.body;

  if (!cliente_id) return res.status(400).json({ erro: 'Cliente é obrigatório.' });

  let equipId = equipamento_id;

  // Cria equipamento se não informado ID
  if (!equipId && equip_tipo) {
    const eq = db.prepare(`
      INSERT INTO equipamentos (cliente_id, tipo, marca, modelo, numero_serie, imei, cor, senha_aparelho,
        acessorios, condicao_tela, condicao_carcaca, condicao_bateria, condicao_carregador, observacoes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cliente_id, padronizarTipo(equip_tipo), equip_marca, equip_modelo, equip_serie, equip_imei, equip_cor,
      equip_senha, equip_acessorios, equip_tela||'bom', equip_carcaca||'bom', equip_bateria||'bom',
      equip_carregador||'nao_informado', equip_obs
    );
    equipId = eq.lastInsertRowid;
  } else if (equipId && equip_acessorios !== undefined) {
    // Aparelho que já veio antes: valem os acessórios de agora, e não os da outra visita
    db.prepare('UPDATE equipamentos SET acessorios = ?, senha_aparelho = COALESCE(?, senha_aparelho) WHERE id = ?')
      .run(String(equip_acessorios || '').trim() || null, String(equip_senha || '').trim() || null, equipId);
  }

  const numero = gerarNumeroOS();
  const result = db.prepare(`
    INSERT INTO ordens_servico (numero, cliente_id, equipamento_id, tecnico_id, criado_por_id, problema_descrito, data_previsao, observacoes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(numero, cliente_id, equipId, tecnico_id || criado_por_id || req.usuario.id, criado_por_id || req.usuario.id, problema_descrito, data_previsao, observacoes);

  // 1ª etapa do histórico começa na entrada da OS
  db.prepare(`
    INSERT INTO os_status_historico (ordem_id, status, inicio, usuario_id)
    SELECT id, status, data_entrada, ? FROM ordens_servico WHERE id = ?
  `).run(req.usuario.id, result.lastInsertRowid);

  // Retorno em garantia: liga à OS original (só se ela estava mesmo na garantia)
  if (retorno_de) definirRetorno(result.lastInsertRowid, retorno_de, req.usuario.id);
  // Análise Técnica: retorno em garantia nunca paga taxa
  else if (taxa_bancada) gravarTaxa(result.lastInsertRowid, taxa_bancada, req.usuario.id);

  res.status(201).json({ id: result.lastInsertRowid, numero, mensagem: 'OS criada com sucesso.' });
});

// PUT /api/ordens/:id/taxa-bancada { valor } — marca a Análise Técnica (valor > 0) ou volta para orçamento gratuito (0)
router.put('/:id/taxa-bancada', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare('SELECT id, status FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (FECHADOS.includes(os.status)) return res.status(400).json({ erro: 'Esta OS está fechada: a taxa de bancada não pode mais mudar.' });
  if (lerNumeroBR(req.body?.valor) > 0 && garantiaDaOS(os.id).retorno_de) return res.status(400).json({ erro: 'Retorno em garantia não tem taxa de bancada.' });
  gravarTaxa(os.id, req.body?.valor, req.usuario.id);
  res.json(lerTaxa(os.id));
});

// PUT /api/ordens/:id/analise { valor } — quanto foi cobrado pela análise numa OS "Sem reparo".
// É o único dinheiro que uma OS sem reparo conta nos relatórios (o valor do conserto que ficou na OS é ignorado).
router.put('/:id/analise', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare('SELECT id, status, forma_pagamento FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  const taxa = lerTaxa(os.id).taxa_bancada;
  if (os.status !== 'sem_reparo' && !(os.status === 'cancelado' && taxa > 0)) return res.status(400).json({ erro: 'Só OS "Sem reparo", ou cancelada com taxa de bancada, têm valor de análise.' });
  const valor = Math.round(Math.max(0, lerNumeroBR(req.body?.valor)) * 100) / 100;
  if (taxa > 0 && valor > taxa) return res.status(400).json({ erro: `O cliente concordou com uma taxa de R$ ${taxa.toFixed(2).replace('.', ',')}. Não dá para cobrar mais que isso.` });
  const antes = db.prepare('SELECT valor FROM os_analise_cobrada WHERE ordem_id = ?').get(os.id)?.valor || 0;
  if (antes > 0 && antes !== valor && req.usuario.perfil !== 'admin') return res.status(403).json({ erro: 'Só o Administrador pode mudar um valor já recebido.' });
  const forma = textoForma(req.body?.forma_pagamento) || textoForma(os.forma_pagamento);
  if (valor > 0 && !forma) return res.status(400).json({ erro: 'Escolha a forma de pagamento.' });
  if (valor > 0 && forma !== os.forma_pagamento) db.prepare('UPDATE ordens_servico SET forma_pagamento = ? WHERE id = ?').run(forma, os.id);
  db.prepare('DELETE FROM os_analise_cobrada WHERE ordem_id = ?').run(os.id);
  if (valor > 0) db.prepare('INSERT INTO os_analise_cobrada (ordem_id, valor, usuario_id) VALUES (?, ?, ?)').run(os.id, valor, req.usuario.id);
  if (antes !== valor) {
    const br = v => `R$ ${v.toFixed(2).replace('.', ',')}`;
    db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(os.id, 'analise', os.status, os.status, `${br(antes)} → ${br(valor)}`, req.usuario.id);
  }
  res.json({ valor_analise: valor });
});

// PUT /api/ordens/:id/forma-pagamento { forma_pagamento } — completa a forma de uma OS já paga e fechada, sem reabrir.
// Só preenche o que está vazio. Sem data de saída, a garantia conta de updated_at: nesse caso ele não muda.
router.put('/:id/forma-pagamento', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare('SELECT id, status, forma_pagamento FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  const forma = textoForma(req.body?.forma_pagamento);
  if (!forma) return res.status(400).json({ erro: 'Escolha a forma de pagamento.' });
  if (!FECHADOS.includes(os.status)) return res.status(400).json({ erro: 'Esta OS ainda não foi paga.' });
  if (textoForma(os.forma_pagamento)) return res.status(400).json({ erro: `Esta OS já tem forma de pagamento: ${os.forma_pagamento}.` });
  db.prepare("UPDATE ordens_servico SET forma_pagamento = ?, updated_at = CASE WHEN NULLIF(data_saida, '') IS NULL THEN updated_at ELSE CURRENT_TIMESTAMP END WHERE id = ?").run(forma, os.id);
  res.json({ forma_pagamento: forma });
});

// PUT /api/ordens/:id/datas { pago_em, data_saida, motivo } — corrige as datas de uma OS fechada sem reabrir (só Administrador)
router.put('/:id/datas', exigirPermissao('ordens','editar'), (req, res) => {
  if (req.usuario.perfil !== 'admin') return res.status(403).json({ erro: 'Só o Administrador pode corrigir as datas de uma OS fechada.' });
  const os = db.prepare('SELECT id, status, data_entrada, data_saida FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (!FECHADOS.includes(os.status)) return res.status(400).json({ erro: 'Esta correção é só para OS fechada.' });
  const motivo = String(req.body?.motivo || '').trim().slice(0, 200);
  if (motivo.length < 5) return res.status(400).json({ erro: 'Escreva o motivo da correção.' });
  const antes = diaDoPagamento(os.id), pago = req.body?.pago_em || antes, saida = req.body?.data_saida || os.data_saida;
  const erro = (pago !== antes && erroNoPagamento(pago, os.data_entrada)) || (saida && saida !== os.data_saida && erroNaSaida(saida, os.data_entrada));
  if (erro) return res.status(400).json({ erro });
  if (pago === antes && saida === os.data_saida) return res.status(400).json({ erro: 'As datas são as mesmas.' });
  const br = d => (d ? String(d).split('-').reverse().join('/') : 'vazia');
  const brSaida = v => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'vazia');
  const mudou = [pago !== antes && `Pagamento: ${br(antes)} → ${br(pago)}`, saida !== os.data_saida && `Saída: ${brSaida(os.data_saida)} → ${brSaida(saida)}`].filter(Boolean).join('; ');
  db.exec('BEGIN');
  try {
    // 'saida' na tabela = saída confirmada à mão (o MEI usa); corrigir só o pagamento não confirma a saída
    const confirmada = saida !== os.data_saida || lerDatas(os.id)?.saida === saida ? saida : null;
    guardarDatas(os.id, { status: os.status, pago_em: pago, saida: confirmada }, req.usuario.id);
    db.prepare('UPDATE ordens_servico SET data_saida = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(saida || null, os.id);
    db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(os.id, 'datas_corrigidas', os.status, os.status, `${mudou}. ${motivo}`, req.usuario.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  res.json({ pago_em: pago, data_saida: saida });
});

// PUT /api/ordens/:id/itens/:itemId/servico { descricao, motivo } — item de OS entregue lançado como peça por engano vira serviço.
// Não reabre a OS: status, valores, data do pagamento e estoque ficam iguais. O motivo fica no histórico da OS.
router.put('/:id/itens/:itemId/servico', exigirPermissao('ordens','editar'), (req, res) => {
  if (req.usuario.perfil !== 'admin') return res.status(403).json({ erro: 'Só o Administrador pode corrigir um item de OS entregue.' });
  const os = db.prepare('SELECT id, status FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (os.status !== 'entregue') return res.status(400).json({ erro: 'Esta correção é só para OS entregue. Nas outras, mude o item na própria OS.' });
  const item = db.prepare("SELECT * FROM itens_os WHERE id = ? AND ordem_id = ? AND tipo = 'produto'").get(req.params.itemId, os.id);
  if (!item) return res.status(404).json({ erro: 'Peça não encontrada nesta OS.' });
  const descricao = String(req.body?.descricao || '').trim().slice(0, 200), motivo = String(req.body?.motivo || '').trim().slice(0, 200);
  if (!descricao || motivo.length < 5) return res.status(400).json({ erro: 'Informe qual foi o serviço e o motivo da correção.' });
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE itens_os SET tipo = 'servico', item_id = NULL, descricao = ? WHERE id = ?").run(descricao, item.id);
    db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(os.id, 'item_corrigido', os.status, os.status, `"${item.descricao}" era peça e virou serviço "${descricao}": ${motivo}`, req.usuario.id);
    db.prepare("UPDATE ordens_servico SET updated_at = CASE WHEN NULLIF(data_saida, '') IS NULL THEN updated_at ELSE CURRENT_TIMESTAMP END WHERE id = ?").run(os.id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  res.json({ mensagem: 'Item corrigido.' });
});

// PUT /api/ordens/:id/retorno-garantia { origem_id } — marca/desmarca a OS como retorno em garantia
router.put('/:id/retorno-garantia', exigirPermissao('ordens','editar'), (req, res) => {
  const erro = definirRetorno(Number(req.params.id), req.body?.origem_id || null, req.usuario.id);
  if (erro) return res.status(400).json({ erro });
  if (req.body?.origem_id) gravarTaxa(Number(req.params.id), 0);   // virou garantia: sem taxa de bancada
  res.json(garantiaDaOS(Number(req.params.id)));
});

// PUT /api/ordens/:id/aviso-retirada — "Já avisei": o cliente sabe que o aparelho está pronto. DELETE desfaz.
// Só anota o aviso, não muda a OS: basta poder ver as ordens.
router.put('/:id/aviso-retirada', exigirPermissao('ordens', 'visualizar', 'editar'), (req, res) => {
  const os = db.prepare('SELECT id, status FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (os.status !== 'finalizado') return res.status(400).json({ erro: 'Esta OS não está mais como Finalizado.' });
  db.prepare('DELETE FROM os_avisos_retirada WHERE ordem_id = ?').run(os.id);
  db.prepare('INSERT INTO os_avisos_retirada (ordem_id, usuario_id) VALUES (?, ?)').run(os.id, req.usuario.id);
  res.json({ ok: true });
});
router.delete('/:id/aviso-retirada', exigirPermissao('ordens', 'visualizar', 'editar'), (req, res) => {
  db.prepare('DELETE FROM os_avisos_retirada WHERE ordem_id = ?').run(req.params.id);
  res.json({ ok: true });
});

// PUT /api/ordens/:id/orcamento-enviado — "Já enviei": o cliente recebeu o orçamento, no valor que está gravado. DELETE desfaz.
router.put('/:id/orcamento-enviado', exigirPermissao('ordens', 'editar'), (req, res) => {
  const os = db.prepare('SELECT id, status, valor_total FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (!['orcamento', 'aguardando_cliente'].includes(os.status)) return res.status(400).json({ erro: 'Esta OS não está mais em orçamento.' });
  if (!(os.valor_total > 0)) return res.status(400).json({ erro: 'O orçamento ainda está sem valor.' });
  db.prepare('DELETE FROM os_orcamento_enviado WHERE ordem_id = ?').run(os.id);
  db.prepare('INSERT INTO os_orcamento_enviado (ordem_id, valor, usuario_id) VALUES (?, ?, ?)').run(os.id, os.valor_total, req.usuario.id);
  res.json(lerEnvio(os.id));
});
router.delete('/:id/orcamento-enviado', exigirPermissao('ordens', 'editar'), (req, res) => {
  db.prepare('DELETE FROM os_orcamento_enviado WHERE ordem_id = ?').run(req.params.id);
  res.json({ ok: true });
});

// PUT /api/ordens/:id/aprovacao { nome, dia, canal } — o cliente aprovou o orçamento, no valor que está gravado
router.put('/:id/aprovacao', exigirPermissao('ordens','editar'), (req, res) => {
  const os = db.prepare('SELECT id, status, valor_total FROM ordens_servico WHERE id = ?').get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  if (FECHADOS.includes(os.status)) return res.status(400).json({ erro: 'Esta OS está fechada.' });
  const nome = String(req.body?.nome || '').trim().slice(0, 100), { dia, canal } = req.body || {};
  if (!nome) return res.status(400).json({ erro: 'Informe quem aprovou.' });
  if (!CANAIS.includes(canal)) return res.status(400).json({ erro: 'Informe como o cliente aprovou.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || dia > diaLocal(new Date())) return res.status(400).json({ erro: 'Confira o dia da aprovação.' });
  if (!(os.valor_total > 0)) return res.status(400).json({ erro: 'O orçamento ainda está sem valor.' });
  const usadas = itensDaOS(os.id).some(ehUsada) ? 1 : 0;
  db.prepare('DELETE FROM os_aprovacao WHERE ordem_id = ?').run(os.id);
  db.prepare('INSERT INTO os_aprovacao (ordem_id, nome, dia, canal, valor, pecas_usadas, usuario_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(os.id, nome, dia, canal, os.valor_total, usadas, req.usuario.id);
  const aprovacao = lerAprovacao(os.id);
  db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)').run(os.id, 'aprovacao', os.status, os.status, textoAprovacao(aprovacao), req.usuario.id);
  res.json(aprovacao);
});

// PUT /api/ordens/:id - atualiza OS
router.put('/:id', exigirPermissao('ordens','editar'), (req, res) => {
  const atual = db.prepare('SELECT * FROM ordens_servico WHERE id=?').get(req.params.id);
  if (!atual) return res.status(404).json({ erro: 'OS não encontrada.' });

  let {
    valor_pecas, valor_mao_obra, desconto, valor_total, forma_pagamento, custo_mao_obra, itens
  } = req.body;
  const travarPreco = !temPermissao(req.usuario, 'valores_os', 'editar');
  const travarCusto = req.usuario?.perfil !== 'admin';
  // OS fechada: valores e itens não mudam por aqui, só reabrindo
  const jaFechada = FECHADOS.includes(atual.status);
  if (jaFechada) { ({ valor_pecas, valor_mao_obra, desconto, valor_total, forma_pagamento, custo_mao_obra } = atual); itens = undefined; }
  const negativo = Array.isArray(itens) && itens.find(i => ['quantidade', 'valor_unitario', 'valor_custo'].some(c => Number(i[c]) < 0));
  if (negativo) return res.status(400).json({ erro: `"${negativo.descricao || 'Item'}": quantidade e valores não podem ser negativos.` });
  if (!jaFechada && [valor_mao_obra, desconto, custo_mao_obra].some(v => Number(v) < 0)) return res.status(400).json({ erro: 'Mão de obra, desconto e custo não podem ser negativos.' });
  if (travarCusto) custo_mao_obra = atual.custo_mao_obra;
  if (travarPreco || travarCusto) {
    const itensAntigos = itensDaOS(req.params.id);
    if (Array.isArray(itens)) itens = normalizarItens(itens, itensAntigos, { travarPreco, travarCusto });
    if (travarPreco) {
      valor_mao_obra  = atual.valor_mao_obra;
      desconto        = atual.desconto;
      // Quem fecha a OS informa como o cliente pagou, mesmo sem permissão para mexer nos valores
      if (!(req.body.status === 'entregue' && atual.status !== 'entregue')) forma_pagamento = atual.forma_pagamento;
    }
  }
  // O servidor sempre refaz o total, em centavos exatos. O cupom é descontado depois (Cupons.recalcularOS).
  if (!jaFechada) {
    if (Array.isArray(itens)) itens = itens.map(i => ({ ...i, valor_total: r2(r2(i.valor_unitario) * (Number(i.quantidade) || 0)), valor_unitario: r2(i.valor_unitario) }));
    const lista = Array.isArray(itens) ? itens : db.prepare('SELECT valor_total FROM itens_os WHERE ordem_id = ?').all(req.params.id);
    valor_mao_obra = r2(valor_mao_obra); desconto = r2(desconto); custo_mao_obra = r2(custo_mao_obra);
    valor_pecas = r2(lista.reduce((s, i) => s + (Number(i.valor_total) || 0), 0));
    valor_total = Math.max(0, r2(valor_pecas + valor_mao_obra - desconto - (atual.cupom_id ? 0 : Number(atual.valor_cupom) || 0)));
  }

  let {
    cliente_id, equipamento_id, tecnico_id, criado_por_id, status,
    data_previsao, data_saida,
    problema_descrito, diagnostico, solucao,
    observacoes,
    data_pagamento_prometida, obs_pagamento_cliente, nf_pj,
    // Campos do equipamento (editáveis na OS)
    equip_tipo, equip_marca, equip_modelo, numero_serie, imei, cor, acessorios,
    condicao_tela, condicao_carcaca, condicao_bateria,
    senha_aparelho, condicao_carregador, equip_obs
  } = req.body;
  tecnico_id = tecnico_id || null;   // "— selecione —" chega vazio, e o banco só aceita técnico que existe ou nenhum

  // O status escolhido vale sempre. A data de saída só fica nos status de saída
  // (finalizado, aguardando pagamento, entregue, sem reparo, cancelado); nos outros ela é apagada.
  const statusFinal = status;
  const statusAnterior = db.prepare('SELECT status FROM ordens_servico WHERE id=?').get(req.params.id)?.status;
  // OS fechada (entregue, sem reparo, cancelada) só muda de status pelo botão Reabrir
  if (FECHADOS.includes(statusAnterior) && statusFinal !== statusAnterior) {
    return res.status(400).json({ erro: 'Esta OS está fechada. Use o botão "Reabrir OS" para alterar o status.' });
  }

  // A tela manda junto a versão que ela tinha aberto (_base). Se outro aparelho mudou a OS depois disso,
  // não grava por cima: a tela avisa e deixa juntar as duas versões.
  const aparelhoAtual = atual.equipamento_id
    ? db.prepare(`SELECT tipo AS equip_tipo, marca AS equip_marca, modelo AS equip_modelo, numero_serie, imei, cor, senha_aparelho, acessorios,
        condicao_tela, condicao_carcaca, condicao_bateria, condicao_carregador, observacoes AS equip_obs FROM equipamentos WHERE id = ?`).get(atual.equipamento_id)
    : null;
  if (req.body._base) {
    const itensAtuais = itensDaOS(req.params.id);
    // O técnico não recebe os custos, então eles não entram na comparação
    const lim = o => (travarCusto ? { ...o, custo_mao_obra: undefined, itens: (o.itens || []).map(semCusto) } : o);
    const mudou = camposDiferentes(lim(req.body._base), lim({ ...atual, ...aparelhoAtual, itens: itensAtuais }));
    if (mudou.length) return res.status(409).json({ erro: `Não foi salvo: esta OS mudou depois que você abriu a tela (${nomesDosCampos(mudou)}). Use o aviso no topo da OS para trazer as mudanças sem perder o que escreveu.` });
  }
  if (aparelhoAtual?.equip_tipo && equip_tipo !== undefined && !String(equip_tipo || '').trim()) {
    return res.status(400).json({ erro: 'O tipo do aparelho não pode ficar vazio (ex.: Notebook, Celular).' });
  }
  if (COM_SAIDA.includes(statusFinal) && statusFinal === statusAnterior && atual.data_saida && data_saida !== undefined && !data_saida) {
    return res.status(400).json({ erro: 'A data de saída não pode ficar vazia: a garantia de 90 dias conta a partir dela. Corrija a data em vez de apagar.' });
  }

  // Análise Técnica que termina sem o reparo: é preciso dizer se a taxa foi recebida ou dispensada
  const taxaDevida = ['sem_reparo', 'cancelado'].includes(statusFinal) && statusFinal !== statusAnterior ? lerTaxa(req.params.id).taxa_bancada : 0;
  if (taxaDevida > 0 && typeof req.body.taxa_recebida !== 'boolean') {
    return res.status(400).json({ erro: 'Informe se a taxa de bancada foi recebida ou dispensada.' });
  }
  if (taxaDevida > 0 && req.body.taxa_recebida && !textoForma(req.body.taxa_forma)) return res.status(400).json({ erro: FALTA_FORMA });
  // Entregue = pago. O total acima ainda não tem o cupom descontado.
  const aReceber = (Number(valor_total) || 0) - (atual.cupom_id ? Number(atual.valor_cupom) || 0 : 0);
  if (statusFinal === 'entregue' && statusAnterior !== 'entregue' && aReceber > 0 && !textoForma(forma_pagamento)) return res.status(400).json({ erro: FALTA_FORMA });

  // Datas digitadas: não aceita saída nem pagamento antes da entrada ou no futuro
  const saidaMudou = COM_SAIDA.includes(statusFinal) && data_saida && data_saida !== atual.data_saida;
  const erroData = (saidaMudou && erroNaSaida(data_saida, atual.data_entrada))
    || (statusFinal === 'entregue' && statusAnterior !== 'entregue' && req.body.pago_em && erroNoPagamento(req.body.pago_em, atual.data_entrada));
  if (erroData) return res.status(400).json({ erro: erroData });

  // Orçamento guarda os valores propostos ao cliente (regra desde 26/12/2026). Só entra no caixa quando a OS é paga.
  // Voltar para orçamento tira o cupom (Cupons.aoMudarStatus), por isso o desconto manual não conflita.
  if (atual.cupom_id && statusFinal !== 'orcamento' && statusFinal !== 'cancelado' && (parseFloat(desconto) || 0) > 0
      && !Cupons.lerConfig().acumular_desconto_manual) {
    return res.status(400).json({ erro: 'Esta OS tem cupom e o cupom não acumula com desconto manual. Zere o desconto ou remova o cupom.' });
  }

  // Data de saída = quando o aparelho sai da loja (é dela que conta a garantia de 90 dias).
  // Ao sair agora (ex.: Finalizado → Entregue), vale o momento atual, a não ser que a data tenha sido digitada na mão.
  // Entregue depois de "Aguardando pagamento" mantém a data em que o cliente levou o aparelho.
  const saiuAgora = statusFinal !== statusAnterior && COM_SAIDA.includes(statusFinal) && statusAnterior !== 'aguardando_pagamento';
  // Data digitada no campo vem sem fuso ("2026-12-22T01:30", hora local): guarda em UTC como o resto do sistema
  if (data_saida && !/[Zz]$|[+-]\d\d:?\d\d$/.test(data_saida) && !isNaN(new Date(data_saida))) data_saida = new Date(data_saida).toISOString();
  const digitadaNaMao = (data_saida || '') !== (atual.data_saida || '');
  const dataSaidaFinal = !COM_SAIDA.includes(statusFinal) ? null
    : (saiuAgora && !digitadaNaMao) ? new Date().toISOString()
    : (data_saida || atual.data_saida || new Date().toISOString());

  // OS passou para outro cliente: o aparelho vai junto (era do cliente anterior) e a ligação de garantia sai,
  // porque retorno em garantia só vale entre OS do mesmo cliente.
  if (cliente_id && String(cliente_id) !== String(atual.cliente_id)) {
    equipamento_id = levarAparelho(req.params.id, equipamento_id, cliente_id);
    definirRetorno(Number(req.params.id), null);
  }

  db.prepare(`
    UPDATE ordens_servico SET
      cliente_id=?, equipamento_id=?, tecnico_id=?, status=?,
      data_previsao=?, data_saida=?,
      problema_descrito=?, diagnostico=?, solucao=?,
      valor_pecas=?, valor_mao_obra=?, desconto=?, valor_total=?,
      forma_pagamento=?, observacoes=?, custo_mao_obra=?,
      data_pagamento_prometida=?, obs_pagamento_cliente=?, nf_pj=?,
      updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(
    cliente_id, equipamento_id, tecnico_id, statusFinal,
    data_previsao, dataSaidaFinal,
    problema_descrito, diagnostico, solucao,
    valor_pecas||0, valor_mao_obra||0, desconto||0, valor_total||0,
    forma_pagamento, observacoes, custo_mao_obra||0,
    data_pagamento_prometida || null, obs_pagamento_cliente || null, nf_pj ? 1 : 0,
    req.params.id
  );
  // Versão GitHub: "Aberta por" pode ser trocado na tela
  if (criado_por_id) db.prepare('UPDATE ordens_servico SET criado_por_id=? WHERE id=?').run(criado_por_id, req.params.id);
  registrarStatus(req.params.id, statusAnterior, statusFinal, req.usuario.id);
  if (statusFinal !== statusAnterior) aoFechar(req.params.id, statusFinal, statusFinal === 'entregue' ? req.body.pago_em : null, req.usuario.id);
  if (statusFinal !== statusAnterior && req.body.motivo_status) {
    db.prepare('INSERT INTO os_motivos (ordem_id, tipo, status_de, status_para, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.params.id, statusFinal, statusAnterior, statusFinal, String(req.body.motivo_status).trim().slice(0, 300), req.usuario.id);
  }
  if (taxaDevida > 0) {
    db.prepare('DELETE FROM os_analise_cobrada WHERE ordem_id = ?').run(req.params.id);
    if (req.body.taxa_recebida) {
      db.prepare('INSERT INTO os_analise_cobrada (ordem_id, valor, usuario_id) VALUES (?, ?, ?)').run(req.params.id, taxaDevida, req.usuario.id);
      if (req.body.taxa_forma) db.prepare('UPDATE ordens_servico SET forma_pagamento = ? WHERE id = ?').run(String(req.body.taxa_forma).slice(0, 60), req.params.id);
    }
  }
  registrarPrazoPagamento(req.params.id, atual.data_pagamento_prometida, data_pagamento_prometida, atual.updated_at, req.usuario.id);

  // Atualiza equipamento se vinculado.
  // Marca, modelo, senha e observação apagados na tela ficam vazios; só mantém o antigo se o campo nem veio no pedido.
  if (equipamento_id) {
    db.prepare(`
      UPDATE equipamentos SET
        tipo=COALESCE(?,tipo),
        marca=CASE WHEN ? THEN ? ELSE marca END,
        modelo=CASE WHEN ? THEN ? ELSE modelo END,
        senha_aparelho=CASE WHEN ? THEN ? ELSE senha_aparelho END,
        observacoes=CASE WHEN ? THEN ? ELSE observacoes END,
        condicao_carregador=COALESCE(?,condicao_carregador),
        numero_serie=?, imei=?, cor=?, acessorios=?,
        condicao_tela=COALESCE(?,condicao_tela),
        condicao_carcaca=COALESCE(?,condicao_carcaca),
        condicao_bateria=COALESCE(?,condicao_bateria)
      WHERE id=?
    `).run(
      padronizarTipo((equip_tipo||'').trim())||null,
      equip_marca !== undefined ? 1 : 0, (equip_marca||'').trim()||null,
      equip_modelo !== undefined ? 1 : 0, (equip_modelo||'').trim()||null,
      senha_aparelho !== undefined ? 1 : 0, senha_aparelho||null,
      equip_obs !== undefined ? 1 : 0, (equip_obs||'').trim()||null,
      condicao_carregador||null,
      numero_serie||null, imei||null, cor||null, acessorios||null,
      condicao_tela||null, condicao_carcaca||null, condicao_bateria||null,
      equipamento_id
    );
  }

  // Atualiza itens: remove os antigos e reinsere, controlando estoque
  if (Array.isArray(itens)) {
    db.exec('BEGIN');
    try {
      // 1. Devolve estoque dos itens antigos (produto)
      const itensAntigos = itensDaOS(req.params.id);
      if (temBaixa(statusAnterior)) moverEstoque(itensAntigos, +1);

      // 2. Cada item mantém o número interno dele: atualiza os que continuam, inclui os novos e tira os removidos.
      // Antes todos eram apagados e criados de novo, e a OS salva em dois aparelhos ficava com os itens em dobro.
      const ids = new Set(itensAntigos.map(i => i.id)), ficam = new Set();
      const insItem = db.prepare(`
        INSERT INTO itens_os (ordem_id, tipo, item_id, descricao, quantidade, valor_unitario, valor_total, valor_custo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updItem = db.prepare('UPDATE itens_os SET tipo=?, item_id=?, descricao=?, quantidade=?, valor_unitario=?, valor_total=?, valor_custo=? WHERE id=?');
      for (const item of itens) {
        const dados = [item.tipo, item.item_id || null, item.descricao, item.quantidade, item.valor_unitario, item.valor_total, item.valor_custo || 0];
        const idItem = Number(item.id);
        if (ids.has(idItem) && !ficam.has(idItem)) { updItem.run(...dados, idItem); ficam.add(idItem); gravarCondicao(req.params.id, idItem, item); }
        else { const novoId = Number(insItem.run(req.params.id, ...dados).lastInsertRowid); ficam.add(novoId); gravarCondicao(req.params.id, novoId, item); }
      }
      for (const i of ids) if (!ficam.has(i)) db.prepare('DELETE FROM itens_os WHERE id = ?').run(i);
      // Tira do estoque exatamente o que devolveu acima (sem "piso" em zero, que criava peça que não existe)
      if (temBaixa(statusFinal)) moverEstoque(itens, -1);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } else {
    // Sem lista de itens: só a troca de status mexe no estoque (cancelar/sem reparo devolve, reabrir tira)
    estoqueAoMudarStatus(req.params.id, statusAnterior, statusFinal);
  }

  // Cupom: cancelamento/orçamento devolve o uso, entrega dispara as automações;
  // depois recalcula o desconto do cupom com os valores que acabaram de ser salvos.
  const trocouCliente = cliente_id && String(cliente_id) !== String(atual.cliente_id);
  const aviso = trocouCliente && atual.cupom_id && !jaFechada ? Cupons.trocarClienteDoCupom(req.params.id, atual.cupom_id, cliente_id) : null;
  Cupons.aoMudarStatus(req.params.id, statusAnterior, statusFinal, req.usuario.id);
  const cupomCalc = jaFechada ? null : Cupons.recalcularOS(req.params.id);   // OS fechada: o valor cobrado não muda mais

  apagarSenhas();
  res.json({ mensagem: 'OS atualizada.', cupom: cupomCalc, aviso });
});

// PATCH /api/ordens/:id/status - muda apenas o status
router.patch('/:id/status', exigirPermissao('ordens','editar'), (req, res) => {
  const { status } = req.body;
  const validos = ['orcamento','aberto','em_andamento','aguardando_peca','aguardando_cliente','finalizado','aguardando_pagamento','entregue','sem_reparo','cancelado'];
  if (!validos.includes(status)) return res.status(400).json({ erro: 'Status inválido.' });

  const salva = db.prepare('SELECT status, valor_total, forma_pagamento FROM ordens_servico WHERE id=?').get(req.params.id);
  const statusAnterior = salva?.status;
  if (status === 'entregue' && statusAnterior !== 'entregue' && salva?.valor_total > 0 && !textoForma(salva.forma_pagamento)) return res.status(400).json({ erro: FALTA_FORMA });
  const updates = { status };
  // Saída = quando o aparelho saiu; Entregue depois de "Aguardando pagamento" mantém a data em que ele saiu
  if (COM_SAIDA.includes(status) && !COM_SAIDA.includes(statusAnterior)) {
    updates.data_saida = new Date().toISOString();
  }

  if (FECHADOS.includes(statusAnterior) && status !== statusAnterior) return res.status(400).json({ erro: 'Esta OS está fechada. Use o botão "Reabrir OS".' });
  db.prepare('UPDATE ordens_servico SET status=?, data_saida=COALESCE(?,data_saida), updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(status, updates.data_saida || null, req.params.id);
  if (!COM_SAIDA.includes(status)) db.prepare('UPDATE ordens_servico SET data_saida=NULL WHERE id=?').run(req.params.id);
  registrarStatus(req.params.id, statusAnterior, status, req.usuario.id);
  if (status !== statusAnterior) aoFechar(req.params.id, status, null, req.usuario.id);
  Cupons.aoMudarStatus(req.params.id, statusAnterior, status, req.usuario.id);
  estoqueAoMudarStatus(req.params.id, statusAnterior, status);

  apagarSenhas();
  res.json({ mensagem: 'Status atualizado.' });
});

// DELETE /api/ordens/:id
router.delete('/:id', exigirPermissao('ordens','excluir'), (req, res) => {
  // Devolve estoque dos produtos usados na OS antes de excluir
  // (OS cancelada ou sem reparo já devolveu as peças: não devolve de novo)
  const os = db.prepare(`SELECT os.status, os.numero, os.valor_total, COALESCE((SELECT a.valor FROM os_analise_cobrada a WHERE a.ordem_id = os.id), 0) AS analise,
      (SELECT o.numero FROM os_retornos_garantia r JOIN ordens_servico o ON o.id = r.ordem_id WHERE r.origem_id = os.id LIMIT 1) AS retorno
    FROM ordens_servico os WHERE os.id = ?`).get(req.params.id);
  if (!os) return res.status(404).json({ erro: 'OS não encontrada.' });
  const st = os.status;
  if ((['entregue', 'aguardando_pagamento'].includes(st) && os.valor_total > 0) || os.analise > 0) {
    return res.status(409).json({ erro: `A ${os.numero} tem dinheiro no caixa ou a receber e não pode ser excluída. Se foi lançada por engano, ${st === 'aguardando_pagamento' ? 'mude para Cancelado' : 'reabra e cancele'}, com o motivo.` });
  }
  if (os.retorno) return res.status(409).json({ erro: `A ${os.retorno} é retorno em garantia desta OS. Desmarque o retorno antes de excluir.` });
  guardarNumeroExcluido(os.numero);
  if (temBaixa(st)) moverEstoque(itensDaOS(req.params.id), +1);
  db.prepare('DELETE FROM os_status_historico WHERE ordem_id = ?').run(req.params.id);
  db.prepare('DELETE FROM ordens_servico WHERE id = ?').run(req.params.id);
  res.json({ mensagem: 'OS excluída.' });
});

export default router;
