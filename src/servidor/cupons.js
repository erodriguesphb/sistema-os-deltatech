// ============================================================
//  CUPONS DE DESCONTO — regras, cálculo, validação e automações
//  Quem calcula o desconto é SEMPRE o servidor (o navegador só mostra uma prévia).
// ============================================================
import db from './banco.js';

const ORIGENS = ['manual', 'lote', 'pessoal', 'retorno', 'aniversario', 'fidelidade', 'indicacao', 'recompensa'];
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I/L (evita confusão ao digitar)

// ─── Configuração das automações ─────────────────────────────────────────────
const CONFIG_PADRAO = {
  acumular_desconto_manual: true,
  fidelidade:  { ativo: false, tipo: 'percentual', valor: 10, validade_dias: 90, aplica_sobre: 'total', desconto_maximo: null, valor_minimo: null },
  retorno:     { tipo: 'percentual', valor: 15, validade_dias: 30, aplica_sobre: 'total', desconto_maximo: null, valor_minimo: null },
  aniversario: { tipo: 'percentual', valor: 10, validade_dias: 30, aplica_sobre: 'total', desconto_maximo: null, valor_minimo: null },
  pessoal:     { tipo: 'percentual', valor: 10, validade_dias: 30, aplica_sobre: 'total', desconto_maximo: null, valor_minimo: null },
  indicacao:   { ativo: false, tipo: 'percentual', valor: 10, recompensa_tipo: 'fixo', recompensa_valor: 20, validade_dias: 90 },
  mensagens: {
    pessoal:     'Olá {cliente}! 🎁\n\nPreparamos um presente para você: use o cupom *{codigo}* e ganhe {desconto} no seu próximo serviço.\n\nVálido até {validade}.\n\n{nome_empresa}',
    retorno:     'Olá {cliente}, sentimos sua falta! 👋\n\nPara você voltar, preparamos o cupom *{codigo}* com {desconto} de desconto no próximo serviço.\n\nVálido até {validade}.\n\n{nome_empresa}',
    aniversario: 'Feliz aniversário, {cliente}! 🎉🎂\n\nDe presente, use o cupom *{codigo}* e ganhe {desconto} no seu próximo serviço.\n\nVálido até {validade}.\n\n{nome_empresa}',
    fidelidade:  'Olá {cliente}, obrigado pela confiança! 🙏\n\nNa sua próxima visita, use o cupom *{codigo}* e ganhe {desconto}.\n\nVálido até {validade}.\n\n{nome_empresa}',
    indicacao:   'Olá {cliente}! 🤝\n\nIndique a {nome_empresa} para amigos: quem usar o seu código *{codigo}* ganha {desconto} no serviço, e você ganha {recompensa} quando o serviço for concluído!',
    recompensa:  'Olá {cliente}! 🎉\n\nUm amigo seu usou o seu código de indicação. Como agradecimento, use o cupom *{codigo}* e ganhe {desconto} no seu próximo serviço.\n\nVálido até {validade}.\n\n{nome_empresa}',
  },
};

function lerConfig() {
  try {
    const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'cupons_config'").get();
    if (row) {
      const s = JSON.parse(row.valor);
      const c = { ...CONFIG_PADRAO, ...s };
      for (const k of ['fidelidade', 'retorno', 'aniversario', 'pessoal', 'indicacao', 'mensagens']) {
        c[k] = { ...CONFIG_PADRAO[k], ...(s[k] || {}) };
      }
      return c;
    }
  } catch (_) {}
  return JSON.parse(JSON.stringify(CONFIG_PADRAO));
}

function salvarConfig(c) {
  db.prepare("INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES ('cupons_config', ?)").run(JSON.stringify(c));
}

// ─── Datas (sempre dia LOCAL, "YYYY-MM-DD") ──────────────────────────────────
const p2 = n => String(n).padStart(2, '0');
function hojeISO(d = new Date()) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
function somarDias(dias, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + (parseInt(dias, 10) || 0));
  return hojeISO(d);
}
const dataBR = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const numOuNull = v => (v === '' || v == null || !Number.isFinite(parseFloat(v)) || parseFloat(v) <= 0) ? null : parseFloat(v);
const intOuNull = v => (v === '' || v == null || !(parseInt(v, 10) > 0)) ? null : parseInt(v, 10);
const r2 = v => Math.round(v * 100) / 100;
const moeda = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// "10%", "R$ 30,00", "10% (até R$ 50,00)"
function textoDesconto(c) {
  let t = c.tipo === 'percentual' ? `${String(num(c.valor)).replace('.', ',')}%` : moeda(c.valor);
  const sobre = { mao_obra: ' na mão de obra', pecas: ' nas peças', servicos: ' nos serviços' }[c.aplica_sobre] || '';
  t += sobre;
  if (c.tipo === 'percentual' && c.desconto_maximo) t += ` (até ${moeda(c.desconto_maximo)})`;
  if (c.valor_minimo) t += ` em serviços acima de ${moeda(c.valor_minimo)}`;
  return t;
}

// ─── Código ──────────────────────────────────────────────────────────────────
function normalizarCodigo(c) { return String(c || '').trim().toUpperCase().replace(/\s+/g, ''); }
function codigoValido(c) { return /^[A-Z0-9][A-Z0-9_-]{2,29}$/.test(c); }
function codigoExiste(c) { return !!db.prepare('SELECT 1 FROM cupons WHERE codigo = ?').get(c); }

function gerarCodigo(prefixo = 'DT', tamanho = 5) {
  const pre = normalizarCodigo(prefixo).replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'DT';
  for (let tent = 0; tent < 200; tent++) {
    let s = '';
    for (let i = 0; i < tamanho; i++) s += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
    const cod = `${pre}-${s}`;
    if (!codigoExiste(cod)) return cod;
  }
  throw new Error('Não foi possível gerar um código único. Tente outro prefixo.');
}

// ─── Situação do cupom ───────────────────────────────────────────────────────
function usosDoCupom(cupomId, ignorarOrdemId = null) {
  return db.prepare('SELECT COUNT(*) n FROM cupom_usos WHERE cupom_id = ? AND ordem_id IS NOT ?').get(cupomId, ignorarOrdemId).n;
}

function situacao(c, usos = usosDoCupom(c.id)) {
  const hoje = hojeISO();
  if (!c.ativo) return 'pausado';
  if (c.data_fim && hoje > c.data_fim) return 'expirado';
  if (c.limite_total && usos >= c.limite_total) return 'esgotado';
  if (c.data_inicio && hoje < c.data_inicio) return 'agendado';
  return 'ativo';
}

// ─── Cálculo do desconto ─────────────────────────────────────────────────────
// dados = { status, valor_pecas, valor_mao_obra, desconto, itens: [{tipo, valor_total}] }
function calcularDesconto(cupom, dados) {
  if (!cupom) return { valor: 0 };
  if (dados.status === 'orcamento') return { valor: 0, aviso: 'O cupom vale quando o cliente aprovar o orçamento.' };
  const pecas = num(dados.valor_pecas), mo = num(dados.valor_mao_obra), desc = num(dados.desconto);
  const bruto = pecas + mo;
  if (cupom.valor_minimo && bruto < cupom.valor_minimo) {
    return { valor: 0, aviso: `Cupom vale para OS a partir de ${moeda(cupom.valor_minimo)}.` };
  }
  const itens = Array.isArray(dados.itens) ? dados.itens : [];
  const somaTipo = t => itens.filter(i => i.tipo === t).reduce((s, i) => s + num(i.valor_total), 0);
  let base;
  switch (cupom.aplica_sobre) {
    case 'mao_obra': base = mo; break;
    case 'pecas':    base = somaTipo('produto'); break;
    case 'servicos': base = somaTipo('servico'); break;
    default:         base = Math.max(0, bruto - desc);
  }
  let v = cupom.tipo === 'percentual' ? base * num(cupom.valor) / 100 : num(cupom.valor);
  if (cupom.desconto_maximo) v = Math.min(v, cupom.desconto_maximo);
  v = Math.max(0, Math.min(v, base, Math.max(0, bruto - desc)));
  return { valor: r2(v), aviso: v === 0 && base === 0 ? 'Não há valor para aplicar o cupom nesta OS.' : null };
}

// ─── Validação para aplicar numa OS ──────────────────────────────────────────
function validarParaOS(cupom, os) {
  if (!cupom) return 'Cupom não encontrado.';
  if (['orcamento', 'cancelado'].includes(os.status)) return 'Não é possível aplicar cupom em OS de orçamento ou cancelada.';
  const sit = situacao(cupom, usosDoCupom(cupom.id, os.id));
  if (sit === 'pausado')  return 'Este cupom está pausado.';
  if (sit === 'expirado') return `Cupom expirado em ${dataBR(cupom.data_fim)}.`;
  if (sit === 'agendado') return `Cupom só vale a partir de ${dataBR(cupom.data_inicio)}.`;
  if (sit === 'esgotado') return 'Este cupom já atingiu o limite de usos.';
  if (cupom.limite_por_cliente && os.cliente_id) {
    const n = db.prepare('SELECT COUNT(*) n FROM cupom_usos WHERE cupom_id = ? AND cliente_id = ? AND ordem_id <> ?')
      .get(cupom.id, os.cliente_id, os.id).n;
    if (n >= cupom.limite_por_cliente) return 'Este cliente já usou este cupom o máximo de vezes permitido.';
  }
  if (cupom.restricao === 'cliente' && String(cupom.cliente_id) !== String(os.cliente_id)) {
    return 'Este cupom é exclusivo de outro cliente.';
  }
  if (cupom.restricao === 'novos') {
    const outra = db.prepare("SELECT 1 FROM ordens_servico WHERE cliente_id = ? AND id <> ? AND status <> 'cancelado' LIMIT 1")
      .get(os.cliente_id, os.id);
    if (outra) return 'Cupom válido só para clientes novos (primeira OS).';
  }
  if (cupom.indicador_cliente_id && String(cupom.indicador_cliente_id) === String(os.cliente_id)) {
    return 'O cliente não pode usar o próprio código de indicação.';
  }
  if (cupom.origem === 'indicacao' && !lerConfig().indicacao.ativo) return 'O programa de indicação está desativado.';
  return null;
}

const FECHADOS = ['entregue', 'sem_reparo', 'cancelado'];
const FECHADA = 'Esta OS está fechada. Para mudar o cupom, reabra a OS.';
function dadosOS(osId) {
  const os = db.prepare('SELECT * FROM ordens_servico WHERE id = ?').get(osId);
  if (!os) return null;
  os.itens = db.prepare('SELECT tipo, valor_total FROM itens_os WHERE ordem_id = ?').all(osId);
  return os;
}

// Regra congelada (Versão 10.9): vale a regra do dia em que o cupom foi aplicado. Mudar o cupom depois
// não muda o valor já combinado com o cliente.
const CAMPOS_REGRA = ['tipo', 'valor', 'aplica_sobre', 'desconto_maximo', 'valor_minimo'];
function congelarRegra(osId, cupom) {
  db.prepare('DELETE FROM os_cupom_regra WHERE ordem_id = ?').run(osId);
  db.prepare('INSERT INTO os_cupom_regra (ordem_id, cupom_id, regra) VALUES (?, ?, ?)')
    .run(osId, cupom.id, JSON.stringify(Object.fromEntries(CAMPOS_REGRA.map(c => [c, cupom[c] ?? null]))));
}
function regraDaOS(osId, cupomId) {
  const cupom = cupomId ? db.prepare('SELECT * FROM cupons WHERE id = ?').get(cupomId) : null;
  if (!cupom) return null;
  const g = db.prepare('SELECT regra FROM os_cupom_regra WHERE ordem_id = ? AND cupom_id = ?').get(osId, cupomId);
  try { return g ? { ...cupom, ...JSON.parse(g.regra) } : cupom; } catch { return cupom; }
}
// Antes de mudar um cupom: guarda a regra atual nas OS que já o usam
function congelarUsos(cupomId) {
  const cupom = db.prepare('SELECT * FROM cupons WHERE id = ?').get(cupomId);
  if (!cupom) return;
  db.prepare('SELECT id FROM ordens_servico WHERE cupom_id = ? AND id NOT IN (SELECT ordem_id FROM os_cupom_regra)').all(cupomId)
    .forEach(o => congelarRegra(o.id, cupom));
}
// Trocou o cliente da OS: o cupom serve para o novo cliente? (validade e limite total já foram conferidos ao aplicar)
function trocarClienteDoCupom(osId, cupomId, clienteId) {
  const c = db.prepare('SELECT * FROM cupons WHERE id = ?').get(cupomId);
  if (!c) return null;
  const outraOS = () => db.prepare("SELECT 1 FROM ordens_servico WHERE cliente_id = ? AND id <> ? AND status <> 'cancelado' LIMIT 1").get(clienteId, osId);
  const jaUsou = () => db.prepare('SELECT COUNT(*) n FROM cupom_usos WHERE cupom_id = ? AND cliente_id = ? AND ordem_id <> ?').get(c.id, clienteId, osId).n >= c.limite_por_cliente;
  if ((c.restricao === 'cliente' && String(c.cliente_id) !== String(clienteId)) || (c.restricao === 'novos' && outraOS())
      || String(c.indicador_cliente_id || '') === String(clienteId) || (c.limite_por_cliente && jaUsou())) {
    removerDaOS(osId);
    return `O cupom ${c.codigo} não vale para o novo cliente e foi tirado da OS. Confira o total.`;
  }
  db.prepare('UPDATE cupom_usos SET cliente_id = ? WHERE ordem_id = ?').run(clienteId, osId);
  return null;
}
// Presentes gerados por uma OS (fidelidade e recompensa): só valem enquanto ela está entregue
function pausarPresentes(osId, pausar = true) {
  db.prepare(`UPDATE cupons SET ativo = ? WHERE origem IN ('fidelidade', 'recompensa') AND origem_ordem_id = ?
    AND id NOT IN (SELECT cupom_id FROM cupom_usos)`).run(pausar ? 0 : 1, osId);
}

// Recalcula o cupom da OS e grava valor_cupom + valor_total. Retorna { valor, aviso } ou null.
function recalcularOS(osId) {
  const os = dadosOS(osId);
  if (!os || !os.cupom_id) return null;
  const cupom = regraDaOS(osId, os.cupom_id);
  const { valor, aviso } = calcularDesconto(cupom, os);
  const total = Math.max(0, r2(num(os.valor_pecas) + num(os.valor_mao_obra) - num(os.desconto) - valor));
  db.prepare('UPDATE ordens_servico SET valor_cupom = ?, valor_total = ? WHERE id = ?').run(valor, total, osId);
  db.prepare('UPDATE cupom_usos SET valor_desconto = ? WHERE ordem_id = ?').run(valor, osId);
  return { valor, aviso };
}

function aplicarNaOS(osId, codigo, usuarioId) {
  const os = dadosOS(osId);
  if (!os) return { erro: 'OS não encontrada.', status: 404 };
  if (FECHADOS.includes(os.status)) return { erro: FECHADA, status: 400 };
  const cupom = db.prepare('SELECT * FROM cupons WHERE codigo = ?').get(normalizarCodigo(codigo));
  const erro = validarParaOS(cupom, os);
  if (erro) return { erro, status: 400 };
  if (!lerConfig().acumular_desconto_manual && num(os.desconto) > 0) {
    return { erro: 'Cupom não acumula com desconto manual. Zere o desconto da OS e salve antes de aplicar.', status: 400 };
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM cupom_usos WHERE ordem_id = ?').run(osId);
    db.prepare('INSERT INTO cupom_usos (cupom_id, ordem_id, cliente_id, usuario_id) VALUES (?, ?, ?, ?)')
      .run(cupom.id, osId, os.cliente_id, usuarioId ?? null);
    congelarRegra(osId, cupom);
    db.prepare('UPDATE ordens_servico SET cupom_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cupom.id, osId);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  const calc = recalcularOS(osId);
  return { cupom: resumoParaOS(cupom), ...calc };
}

function removerDaOS(osId) {
  const os = db.prepare('SELECT valor_pecas, valor_mao_obra, desconto, status FROM ordens_servico WHERE id = ?').get(osId);
  if (!os) return;
  db.prepare('DELETE FROM cupom_usos WHERE ordem_id = ?').run(osId);
  db.prepare('DELETE FROM os_cupom_regra WHERE ordem_id = ?').run(osId);
  const total = Math.max(0, r2(num(os.valor_pecas) + num(os.valor_mao_obra) - num(os.desconto)));
  db.prepare('UPDATE ordens_servico SET cupom_id = NULL, valor_cupom = 0, valor_total = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(total, osId);
}

// O que o navegador precisa para mostrar a prévia do desconto
function resumoParaOS(c) {
  if (!c) return null;
  return {
    id: c.id, codigo: c.codigo, descricao: c.descricao, tipo: c.tipo, valor: c.valor,
    aplica_sobre: c.aplica_sobre, desconto_maximo: c.desconto_maximo, valor_minimo: c.valor_minimo,
    origem: c.origem, texto: textoDesconto(c),
  };
}

// ─── Criação ─────────────────────────────────────────────────────────────────
// Lê e valida os campos vindos da tela. Retorna { campos } ou { erro }.
function lerCampos(b, { exigirCodigo = true } = {}) {
  const tipo = b.tipo === 'fixo' ? 'fixo' : 'percentual';
  const valor = num(b.valor);
  if (!(valor > 0)) return { erro: 'Informe o valor do desconto.' };
  if (tipo === 'percentual' && valor > 100) return { erro: 'A porcentagem não pode passar de 100%.' };
  const aplica_sobre = ['total', 'mao_obra', 'pecas', 'servicos'].includes(b.aplica_sobre) ? b.aplica_sobre : 'total';
  const restricao = ['todos', 'cliente', 'novos'].includes(b.restricao) ? b.restricao : 'todos';
  const cliente_id = restricao === 'cliente' ? (parseInt(b.cliente_id, 10) || null) : null;
  if (restricao === 'cliente' && !cliente_id) return { erro: 'Escolha o cliente do cupom exclusivo.' };
  const data_inicio = /^\d{4}-\d{2}-\d{2}$/.test(b.data_inicio || '') ? b.data_inicio : null;
  const data_fim    = /^\d{4}-\d{2}-\d{2}$/.test(b.data_fim || '') ? b.data_fim : null;
  if (data_inicio && data_fim && data_fim < data_inicio) return { erro: 'A data final é anterior à data inicial.' };
  const campos = {
    descricao: String(b.descricao || '').trim().slice(0, 200) || null,
    tipo, valor, aplica_sobre,
    desconto_maximo: tipo === 'percentual' ? numOuNull(b.desconto_maximo) : null,
    valor_minimo: numOuNull(b.valor_minimo),
    data_inicio, data_fim,
    limite_total: intOuNull(b.limite_total),
    limite_por_cliente: intOuNull(b.limite_por_cliente),
    restricao, cliente_id,
  };
  if (exigirCodigo) {
    const codigo = normalizarCodigo(b.codigo);
    if (!codigoValido(codigo)) return { erro: 'Código inválido: use de 3 a 30 letras, números, - ou _ (sem espaços).' };
    campos.codigo = codigo;
  }
  return { campos };
}

function inserir(c) {
  const r = db.prepare(`
    INSERT INTO cupons (codigo, descricao, tipo, valor, aplica_sobre, desconto_maximo, valor_minimo,
      data_inicio, data_fim, limite_total, limite_por_cliente, restricao, cliente_id, indicador_cliente_id,
      origem, lote, origem_ordem_id, ativo, criado_por_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(c.codigo, c.descricao ?? null, c.tipo, c.valor, c.aplica_sobre || 'total', c.desconto_maximo ?? null, c.valor_minimo ?? null,
    c.data_inicio ?? null, c.data_fim ?? null, c.limite_total ?? null, c.limite_por_cliente ?? null,
    c.restricao || 'todos', c.cliente_id ?? null, c.indicador_cliente_id ?? null,
    ORIGENS.includes(c.origem) ? c.origem : 'manual', c.lote ?? null, c.origem_ordem_id ?? null, c.ativo === 0 ? 0 : 1, c.criado_por_id ?? null);
  return db.prepare('SELECT * FROM cupons WHERE id = ?').get(r.lastInsertRowid);
}

// Cupom pessoal de um cliente a partir de um modelo da configuração (pessoal/retorno/aniversario/fidelidade)
function criarPessoal(clienteId, origem, { usuarioId = null, ordemId = null, sobrescrever = {} } = {}) {
  const cfg = lerConfig();
  const modelo = { ...(cfg[origem] || cfg.pessoal), ...sobrescrever };
  const prefixo = { retorno: 'VOLTA', aniversario: 'NIVER', fidelidade: 'VOLTE', recompensa: 'GANHOU' }[origem] || 'DT';
  const tipo = modelo.tipo === 'fixo' ? 'fixo' : 'percentual';
  if (!(num(modelo.valor) > 0)) throw Object.assign(new Error('O valor do desconto está vazio. Preencha em Cupons → Automações.'), { regra: true });
  if (tipo === 'percentual' && num(modelo.valor) > 100) throw Object.assign(new Error('A porcentagem não pode passar de 100%.'), { regra: true });
  return inserir({
    codigo: gerarCodigo(prefixo),
    descricao: { pessoal: 'Cupom pessoal', retorno: 'Cupom de retorno', aniversario: 'Presente de aniversário',
                 fidelidade: 'Fidelidade pós-entrega', recompensa: 'Recompensa por indicação' }[origem] || 'Cupom pessoal',
    tipo, valor: num(modelo.valor),
    aplica_sobre: modelo.aplica_sobre || 'total',
    desconto_maximo: tipo === 'percentual' ? numOuNull(modelo.desconto_maximo) : null,
    valor_minimo: numOuNull(modelo.valor_minimo),
    data_inicio: hojeISO(),
    data_fim: somarDias(parseInt(modelo.validade_dias, 10) || 30),
    limite_total: 1, limite_por_cliente: 1,
    restricao: 'cliente', cliente_id: clienteId,
    origem, origem_ordem_id: ordemId, criado_por_id: usuarioId,
  });
}

// Código de indicação do cliente (um por cliente, sem validade, usos ilimitados)
function codigoIndicacao(clienteId, { criar = false, usuarioId = null } = {}) {
  let c = db.prepare("SELECT * FROM cupons WHERE origem = 'indicacao' AND indicador_cliente_id = ? ORDER BY id LIMIT 1").get(clienteId);
  if (c || !criar) return c || null;
  const cfg = lerConfig().indicacao;
  const cli = db.prepare('SELECT nome FROM clientes WHERE id = ?').get(clienteId);
  const primeiroNome = String(cli?.nome || 'AMIGO').normalize('NFD').replace(/[^\w\s]/g, '').split(/\s+/)[0].toUpperCase().slice(0, 8) || 'AMIGO';
  return inserir({
    codigo: gerarCodigo(primeiroNome, 4),
    descricao: `Indicação de ${cli?.nome || 'cliente'}`,
    tipo: cfg.tipo === 'fixo' ? 'fixo' : 'percentual', valor: num(cfg.valor), aplica_sobre: 'total',
    limite_por_cliente: 1, restricao: 'novos',
    indicador_cliente_id: clienteId, origem: 'indicacao', criado_por_id: usuarioId,
  });
}

// ─── Mensagens de WhatsApp ───────────────────────────────────────────────────
function nomeEmpresa() {
  try {
    const e = JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'dados_empresa'").get()?.valor || '{}');
    return e.nome_fantasia || e.razao_social || e.nome_sistema || 'DELTATECHPHB';
  } catch (_) { return 'DELTATECHPHB'; }
}

function montarMensagem(origem, cupom, cliente) {
  const cfg = lerConfig();
  const tpl = cfg.mensagens[origem] || cfg.mensagens.pessoal;
  const recompensa = cfg.indicacao.recompensa_tipo === 'fixo'
    ? moeda(cfg.indicacao.recompensa_valor) : `${num(cfg.indicacao.recompensa_valor)}%`;
  const mapa = {
    cliente: String(cliente?.nome || 'cliente').split(' ')[0],
    codigo: cupom.codigo,
    desconto: textoDesconto(cupom),
    validade: cupom.data_fim ? dataBR(cupom.data_fim) : 'sem data de validade',
    nome_empresa: nomeEmpresa(),
    recompensa,
  };
  return tpl.replace(/\{(\w+)\}/g, (m, k) => mapa[k] != null ? mapa[k] : m);
}

// ─── Automações ligadas à troca de status da OS ──────────────────────────────
function aoMudarStatus(osId, anterior, novo, usuarioId) {
  if (!novo || novo === anterior) return;
  const os = db.prepare('SELECT id, cliente_id, cupom_id FROM ordens_servico WHERE id = ?').get(osId);
  if (!os) return;

  // Cancelou, voltou para orçamento ou terminou sem reparo (nada cobrado) → devolve o uso do cupom
  if (['cancelado', 'orcamento', 'sem_reparo'].includes(novo) && os.cupom_id) removerDaOS(osId);

  if (['cancelado', 'sem_reparo'].includes(novo)) pausarPresentes(osId);
  if (novo !== 'entregue' || !os.cliente_id) return;
  recalcularOS(osId);
  pausarPresentes(osId, false);   // entregue de novo: os presentes que já existem voltam a valer
  // OS de R$ 0,00 (garantia, cortesia) não gera presente (regra do dono em 27/12/2026)
  if (!(num(db.prepare('SELECT valor_total FROM ordens_servico WHERE id = ?').get(osId)?.valor_total) > 0)) return;
  const cfg = lerConfig();

  // Fidelidade: cupom para a próxima visita (um por OS)
  if (cfg.fidelidade.ativo) {
    const ja = db.prepare("SELECT 1 FROM cupons WHERE origem = 'fidelidade' AND origem_ordem_id = ?").get(osId);
    if (!ja) {
      try { criarPessoal(os.cliente_id, 'fidelidade', { usuarioId, ordemId: osId }); }
      catch (e) { console.error('[Cupons] Falha ao gerar cupom de fidelidade:', e.message); }
    }
  }

  // Indicação: o indicado concluiu o serviço → recompensa para quem indicou (uma vez por OS)
  if (os.cupom_id && cfg.indicacao.ativo) {
    const uso = db.prepare(`SELECT u.id, u.recompensa_cupom_id, c.indicador_cliente_id, c.origem
                            FROM cupom_usos u JOIN cupons c ON c.id = u.cupom_id WHERE u.ordem_id = ?`).get(osId);
    if (uso && uso.origem === 'indicacao' && uso.indicador_cliente_id && !uso.recompensa_cupom_id
        && !db.prepare("SELECT 1 FROM cupons WHERE origem = 'recompensa' AND origem_ordem_id = ?").get(osId)) {
      try {
        const rec = criarPessoal(uso.indicador_cliente_id, 'recompensa', {
          usuarioId, ordemId: osId,
          sobrescrever: { tipo: cfg.indicacao.recompensa_tipo, valor: cfg.indicacao.recompensa_valor, validade_dias: cfg.indicacao.validade_dias },
        });
        db.prepare('UPDATE cupom_usos SET recompensa_cupom_id = ? WHERE id = ?').run(rec.id, uso.id);
      } catch (e) { console.error('[Cupons] Falha ao gerar recompensa de indicação:', e.message); }
    }
  }
}

export default {
  ORIGENS, CONFIG_PADRAO, lerConfig, salvarConfig, hojeISO, somarDias, dataBR, textoDesconto,
  normalizarCodigo, codigoValido, codigoExiste, gerarCodigo, usosDoCupom, situacao,
  calcularDesconto, validarParaOS, recalcularOS, aplicarNaOS, removerDaOS, resumoParaOS,
  regraDaOS, congelarUsos, trocarClienteDoCupom, pausarPresentes, FECHADOS, FECHADA,
  lerCampos, inserir, criarPessoal, codigoIndicacao, montarMensagem, aoMudarStatus,
};
