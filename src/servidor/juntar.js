// ============================================================
//  JUNTAR AS MUDANÇAS DE DOIS APARELHOS (Versão 10.8)
//  Só contas, sem banco e sem internet. Cada parte é { tabela: { chave: textoDoRegistro } }:
//    base   = como estava na última sincronização
//    local  = este aparelho
//    remoto = GitHub
//  - Registro mudado num lado só: vale esse lado.
//  - Mudado nos dois: junta campo por campo. O mesmo campo mudado nos dois: vale o mais recente,
//    e a OS ganha uma ocorrência dizendo o que conferir e o que ficou de fora.
//  - Estoque: soma as baixas dos dois aparelhos.
//  - Editar vence excluir, e o registro volta com tudo o que era dele.
// ============================================================
import { CAMPOS_OS } from '../utils/edicaoOS.js';

// Registro → texto estável (colunas em ordem alfabética)
const ordenar = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
export const comoTexto = o => JSON.stringify(ordenar(o));
const ler = t => JSON.parse(t);
const eq = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

// ── Ligações entre tabelas (para renumerar sem quebrar nada) ──
export const LIGACOES = {
  equipamentos:        { cliente_id: 'clientes' },
  itens_os:            { ordem_id: 'ordens_servico', item_id: l => l.tipo === 'produto' ? 'produtos' : 'servicos' },
  os_fotos:            { ordem_id: 'ordens_servico' },
  os_notas_fiscais:    { ordem_id: 'ordens_servico' },
  os_status_historico: { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  cupons:              { cliente_id: 'clientes', indicador_cliente_id: 'clientes', origem_ordem_id: 'ordens_servico', criado_por_id: 'usuarios' },
  cupom_usos:          { cupom_id: 'cupons', ordem_id: 'ordens_servico', cliente_id: 'clientes', usuario_id: 'usuarios', recompensa_cupom_id: 'cupons' },
  ordens_servico:      { cliente_id: 'clientes', equipamento_id: 'equipamentos', tecnico_id: 'usuarios', criado_por_id: 'usuarios', cupom_id: 'cupons' },
  os_prazos_pagamento: { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  cliente_selos:       { cliente_id: 'clientes', usuario_id: 'usuarios' },
  os_motivos:          { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_retornos_garantia: { ordem_id: 'ordens_servico', origem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_espera_cliente:   { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_taxa_bancada:     { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_analise_cobrada:  { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_nota_empresa:     { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  itens_condicao:      { ordem_id: 'ordens_servico', item_os_id: 'itens_os' },
  os_aprovacao:        { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_avisos_retirada:  { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  os_orcamento_enviado: { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  cliente_promocoes:   { cliente_id: 'clientes', usuario_id: 'usuarios' },
  os_cupom_regra: { ordem_id: 'ordens_servico', cupom_id: 'cupons' },
  os_datas_fechamento: { ordem_id: 'ordens_servico', usuario_id: 'usuarios' },
  mei_receitas:        { usuario_id: 'usuarios' },
  produto_fotos:       { produto_id: 'produtos', usuario_id: 'usuarios' },
  produto_codigos:     { produto_id: 'produtos' },
  servico_codigos:     { servico_id: 'servicos' },
  loja_vendas:         { produto_id: 'loja_produtos', usuario_id: 'usuarios', desfeita_por: 'usuarios' },
  loja_venda_comprovante: { usuario_id: 'usuarios' },
  loja_venda_valores:  { venda_id: 'loja_vendas' },
  loja_codigos:        { produto_id: 'loja_produtos' },
  loja_detalhes:       { produto_id: 'loja_produtos' },
  loja_fotos:          { produto_id: 'loja_produtos', usuario_id: 'usuarios' },
};

// ── O mesmo registro, criado aqui, já está no GitHub? ──
// Acontece quando o envio deu certo mas a resposta se perdeu. Antes virava uma OS repetida.
const RELOGIOS = ['created_at', 'criado_em', 'usado_em', 'registrado_em', 'inicio'];
function mesmoRegistro(t, a, b) {
  if (t === 'itens_os') return ['ordem_id', 'tipo', 'item_id', 'descricao'].every(c => eq(a[c], b[c]));
  const relogio = RELOGIOS.find(c => a[c]);
  if (!relogio || a[relogio] !== b[relogio]) return false;
  const fixos = { ordens_servico: ['numero', 'data_entrada', 'criado_por_id', 'problema_descrito'], cupons: ['codigo'], produto_fotos: ['produto_id', 'foto'], loja_fotos: ['produto_id', 'foto'], loja_produtos: ['nome'], loja_detalhes: ['produto_id'], loja_codigos: ['uid'], loja_vendas: ['grupo', 'produto_id'], loja_venda_valores: ['grupo', 'venda_id'], loja_venda_comprovante: ['grupo'], servico_codigos: ['uid'], produto_codigos: ['uid'], os_status_historico: ['status', 'ordem_id'] }[t] || ['ordem_id'];
  return fixos.every(c => eq(a[c], b[c]));
}

// ── Renumerar registros novos que bateram com registros novos do outro aparelho ──
function renumerar(base, local, remoto, chaves) {
  const trocas = {};   // tabela → { idVelho: idNovo }
  // A OS vem primeiro: se ela ganha outro número interno, os itens e o histórico dela também ganham
  const ordem = Object.keys(local).sort((a, b) => (b === 'ordens_servico') - (a === 'ordens_servico'));
  for (const t of ordem) {
    const L = local[t], R = remoto[t] || {}, B = base[t] || {};
    if (chaves[t] !== 'id') continue;
    let maior = Math.max(0, ...[L, R, B].flatMap(m => Object.keys(m).map(Number)).filter(n => !isNaN(n)));
    for (const k of Object.keys(L)) {
      if (B[k] !== undefined || R[k] === undefined) continue;
      const l = ler(L[k]);
      const paiMudou = LIGACOES[t]?.ordem_id && trocas.ordens_servico?.[String(l.ordem_id)];
      if (!paiMudou && (R[k] === L[k] || mesmoRegistro(t, l, ler(R[k])))) continue;
      (trocas[t] ||= {})[k] = String(++maior);
    }
  }
  if (!Object.keys(trocas).length) return { local, trocas };
  const novo = {};
  for (const [t, m] of Object.entries(local)) {
    const lig = LIGACOES[t] || {};
    novo[t] = {};
    for (const [k, txt] of Object.entries(m)) {
      let o = null;
      const pegar = () => (o ||= ler(txt));
      for (const [col, alvo] of Object.entries(lig)) {
        const ob = pegar(); const tab = typeof alvo === 'function' ? alvo(ob) : alvo;
        const v = ob[col]; if (v != null && trocas[tab]?.[String(v)]) ob[col] = Number(trocas[tab][String(v)]);
      }
      const nk = trocas[t]?.[k] ?? k;
      if (nk !== k) pegar().id = Number(nk);
      novo[t][nk] = o ? comoTexto(o) : txt;
    }
  }
  return { local: novo, trocas };
}

// ── Configurações: cada uma é um JSON. Junta chave por chave (e as listas item por item) ──
const ehObj = v => v && typeof v === 'object' && !Array.isArray(v);
export function juntarJSON(b, l, r) {
  if (eq(l, r) || eq(r, b)) return l;
  if (eq(l, b)) return r;
  if (ehObj(l) && ehObj(r)) {
    const B = ehObj(b) ? b : {}, out = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) { const v = juntarJSON(B[k], l[k], r[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    const B = Array.isArray(b) ? b : [], todos = [...l, ...r, ...B];
    if (todos.every(v => typeof v !== 'object')) return [...r.filter(x => l.includes(x) || !B.includes(x)), ...l.filter(x => !r.includes(x) && !B.includes(x))];
    const c = ['chave', 'id'].find(k => todos.every(v => v?.[k] != null));
    if (c) { const m = a => Object.fromEntries(a.map(v => ['k' + v[c], v])); return Object.values(juntarJSON(m(B), m(l), m(r))); }
  }
  return l === undefined ? r : l;
}
function juntarConfig(chave, b, l, r) {
  if (chave === 'link_status_segredo') return r;   // os links já enviados aos clientes usam a chave que está no GitHub
  const L = ler(l), R = ler(r);
  try {
    const v = juntarJSON(b ? ler(ler(b).valor) : undefined, ler(L.valor), ler(R.valor));
    return comoTexto({ ...R, valor: eq(v, ler(R.valor)) ? R.valor : JSON.stringify(v) });
  } catch { return l; }
}

// ── Junta um registro mudado nos dois lados, campo por campo ──
// Campos que só fazem sentido juntos: se os dois mexeram, o grupo inteiro vem do mais recente
const GRUPOS = { ordens_servico: [['status', 'data_saida', 'forma_pagamento'], ['cliente_id', 'equipamento_id'], ['cupom_id', 'valor_cupom']] };
function maisNovoEhRemoto(L, R) { return !!(L.updated_at && R.updated_at && R.updated_at > L.updated_at); }
function juntarRegistro(t, b, l, r, remotoGanha, aoBrigar) {
  const B = ler(b), L = ler(l), R = ler(r), res = {};
  const cols = [...new Set([...Object.keys(L), ...Object.keys(R)])];
  const grupos = GRUPOS[t] || [], juntos = new Set(grupos.flat());
  for (const g of [...grupos, ...cols.filter(c => !juntos.has(c)).map(c => [c])]) {
    const mudouL = g.some(c => !eq(L[c], B[c])), mudouR = g.some(c => !eq(R[c], B[c]));
    const c0 = g[0];
    if (c0 === 'updated_at') { res[c0] = remotoGanha ? R[c0] : L[c0]; continue; }
    if ((t === 'produtos' || t === 'loja_produtos') && c0 === 'estoque') { res.estoque = (Number(L.estoque) || 0) + (Number(R.estoque) || 0) - (Number(B.estoque) || 0); continue; }
    const usarR = mudouR && (!mudouL || remotoGanha);
    for (const c of g) { const v = usarR ? R[c] : L[c]; if (v !== undefined) res[c] = v; }
    if (mudouL && mudouR) for (const c of g) if (!eq(L[c], R[c])) aoBrigar?.(c, usarR ? L[c] : R[c]);
  }
  return comoTexto(res);
}

// ── Juntar base + aparelho + GitHub, registro por registro ──
const FECHADOS = ['entregue', 'sem_reparo', 'cancelado'];
function juntar(base, local, remoto) {
  const res = {}, conflitos = {};   // conflitos: OS → [[campo, valor que ficou de fora]]
  const osL = local.ordens_servico || {}, osR = remoto.ordens_servico || {}, osB = base.ordens_servico || {};
  // OS mexida nos dois lados (nela mesma ou só nos itens dela)
  const itensPorOS = p => { const m = {}; for (const k of Object.keys(p.itens_os || {})) { const x = p.itens_os[k]; (m[ler(x).ordem_id] ||= []).push(x); } return m; };
  const iB = itensPorOS(base), iL = itensPorOS(local), iR = itensPorOS(remoto);
  const versao = (os, it, k) => os[k] + (it[k] || []).join();
  const nosDois = k => {
    if (osB[k] === undefined || osL[k] === undefined || osR[k] === undefined) return false;
    const b = versao(osB, iB, k), l = versao(osL, iL, k), r = versao(osR, iR, k);
    return l !== b && r !== b && l !== r;
  };
  for (const t of new Set([...Object.keys(local), ...Object.keys(remoto)])) {
    // Tabela que este aparelho ainda não tem (versão antiga): não mexe, fica como está no GitHub.
    // Antes, a falta da tabela aqui parecia "apagado aqui" e as linhas sumiam em todos os aparelhos.
    if (local[t] === undefined) { if (remoto[t] !== undefined) res[t] = remoto[t]; continue; }
    const B = base[t] || {}, L = local[t] || {}, R = remoto[t] || {};
    const m = {};
    for (const k of new Set([...Object.keys(L), ...Object.keys(R), ...Object.keys(B)])) {
      const b = B[k], l = L[k], r = R[k];
      let v;
      if (l === r) v = l;
      else if (l === b) v = r;           // só mudou no GitHub
      else if (r === b) v = l;           // só mudou aqui
      else if (l === undefined) v = r;   // apagado aqui, editado lá: mantém a edição
      else if (r === undefined) v = l;   // apagado lá, editado aqui: mantém a edição
      else if (t === 'configuracoes') v = juntarConfig(k, b, l, r);
      else {                             // mudou nos dois
        let Lo = ler(l), Ro = ler(r);
        // Item não tem data de edição: vale a da OS dele
        if (t === 'itens_os' && osL[Lo.ordem_id] && osR[Lo.ordem_id]) { Lo = ler(osL[Lo.ordem_id]); Ro = ler(osR[Ro.ordem_id] || osR[Lo.ordem_id]); }
        const remotoGanha = maisNovoEhRemoto(Lo, Ro);
        v = b === undefined ? (remotoGanha ? r : l)
          : juntarRegistro(t, b, l, r, remotoGanha, t === 'ordens_servico' ? (c, fora) => { if (CAMPOS_OS[c]) (conflitos[k] ||= []).push([c, fora]); } : null);
      }
      if (v !== undefined) m[k] = v;
    }
    res[t] = m;
  }
  restaurarLigados(res, base, local, remoto);
  for (const k of Object.keys(osB)) if (nosDois(k) && res.ordens_servico?.[k]) acertarOS(k, res, base, local, remoto, conflitos);
  anotarConflitos(res, base, local, remoto, conflitos);
  return res;
}

// Excluído num aparelho e usado no outro: o registro fica, e volta com tudo o que era dele
function restaurarLigados(res, base, local, remoto) {
  // 1. O dono (OS, cliente ou aparelho) de um registro que mudou
  for (let volta = 0; volta < 3; volta++) for (const [t, lig] of Object.entries(LIGACOES)) for (const col of ['ordem_id', 'equipamento_id', 'cliente_id']) {
    const tab = lig[col]; if (!tab || !res[t] || !res[tab] || !base[tab]) continue;
    for (const [k, txt] of Object.entries(res[t])) {
      if (base[t]?.[k] === txt) continue;
      const id = ler(txt)[col];
      if (id != null && res[tab][id] === undefined && base[tab][id] !== undefined) res[tab][id] = local[tab]?.[id] ?? remoto[tab]?.[id] ?? base[tab][id];
    }
  }
  // 2. Os itens, o histórico e o resto da OS que só um lado tinha excluído
  const osL = local.ordens_servico || {}, osR = remoto.ordens_servico || {};
  for (const [t, lig] of Object.entries(LIGACOES)) {
    if (!lig.ordem_id || !base[t] || !res[t]) continue;
    for (const k of Object.keys(base[t])) {
      if (res[t][k] !== undefined) continue;
      const os = ler(base[t][k]).ordem_id;
      if (res.ordens_servico?.[os] === undefined || (osL[os] === undefined) === (osR[os] === undefined)) continue;
      const v = (osL[os] === undefined ? remoto : local)[t]?.[k];
      if (v !== undefined) res[t][k] = v;
    }
  }
}

// OS mudada nos dois aparelhos: o total tem de bater com os itens
function acertarOS(k, res, base, local, remoto, conflitos) {
  const itensDe = p => Object.entries(p.itens_os || {}).filter(([, x]) => String(ler(x).ordem_id) === String(k));
  const texto = p => JSON.stringify(itensDe(p).sort(([a], [b]) => a - b));
  const os = ler(res.ordens_servico[k]);
  const fechouL = FECHADOS.includes(ler(local.ordens_servico[k]).status), fechouR = FECHADOS.includes(ler(remoto.ordens_servico[k]).status);
  const mexeramItens = texto(local) !== texto(base) && texto(remoto) !== texto(base) && texto(local) !== texto(remoto);
  const colsDinheiro = ['valor_pecas', 'valor_mao_obra', 'desconto', 'valor_total', 'cupom_id', 'valor_cupom', 'custo_mao_obra'];
  if (FECHADOS.includes(os.status) && fechouL !== fechouR) {
    // Um aparelho fechou a OS: vale o que foi cobrado nele
    const dono = fechouL ? local : remoto, fora = fechouL ? remoto : local;
    const D = ler(dono.ordens_servico[k]);
    for (const c of colsDinheiro) if (D[c] !== undefined) os[c] = D[c];
    if (texto(fora) !== texto(base) && texto(fora) !== texto(dono)) (conflitos[k] ||= []).push(['itens', itensDe(fora).map(([, x]) => ler(x).descricao).join(', ')]);
    if (res.itens_os) {
      for (const [i] of itensDe(res)) delete res.itens_os[i];
      for (const [i, x] of itensDe(dono)) res.itens_os[i] = x;
    }
  } else {
    if (mexeramItens) (conflitos[k] ||= []).push(['itens', '']);
    os.valor_pecas = r2(itensDe(res).reduce((s, [, x]) => s + (Number(ler(x).valor_total) || 0), 0));
    os.valor_total = Math.max(0, r2(os.valor_pecas + (Number(os.valor_mao_obra) || 0) - (Number(os.desconto) || 0) - (Number(os.valor_cupom) || 0)));
  }
  res.ordens_servico[k] = comoTexto(os);
}

// Deixa escrito na OS o que os dois aparelhos mudaram (aparece em "Ocorrências")
function anotarConflitos(res, base, local, remoto, conflitos) {
  if (!res.os_motivos) return;
  let id = Math.max(0, ...[res, base, local, remoto].flatMap(p => Object.keys(p.os_motivos || {}).map(Number)));
  for (const [os, lista] of Object.entries(conflitos)) {
    if (!res.ordens_servico?.[os]) continue;
    const nomes = [...new Set(lista.map(([c]) => (c === 'itens' ? 'Peças e serviços' : CAMPOS_OS[c])))].join(', ');
    const fora = lista.filter(([c, v]) => v && !/_id$|^senha/.test(c)).map(([c, v]) => `${c === 'itens' ? 'Peças e serviços' : CAMPOS_OS[c]}: "${String(v).slice(0, 200)}"`).join(' · ');
    id++;
    res.os_motivos[id] = comoTexto({
      id, ordem_id: Number(os), tipo: 'dois_aparelhos', status_de: null, status_para: null, usuario_id: null,
      motivo: `Confira ${nomes}.${fora ? ` Ficou de fora: ${fora}` : ''}`,
      criado_em: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });
  }
}

// Campos que não podem repetir: número da OS e código de cupom
function corrigirRepetidos(dados, trocas) {
  const ajustar = (t, col, novoValor) => {
    const m = dados[t]; if (!m) return;
    const usados = new Map();
    for (const [k, txt] of Object.entries(m)) {
      const o = JSON.parse(txt); const v = String(o[col] ?? '').toLowerCase();
      if (!v) continue;
      if (!usados.has(v)) { usados.set(v, k); continue; }
      // repetido: troca o do registro que foi renumerado (o criado aqui)
      const alvo = trocas[t] && Object.values(trocas[t]).includes(k) ? k : usados.get(v);
      const oa = JSON.parse(m[alvo]); oa[col] = novoValor(oa, m, col); m[alvo] = comoTexto(oa);
      usados.set(v, alvo === k ? usados.get(v) : k);
    }
  };
  ajustar('ordens_servico', 'numero', (o, m) => {
    const ano = (/OS-(\d{4})/.exec(o.numero) || [])[1] || new Date().getFullYear();
    const seqs = Object.values(m).map(t => (new RegExp(`(?:OS|DT)-${ano}-(\\d+)`).exec(JSON.parse(t).numero) || [])[1]).filter(Boolean).map(Number);
    return `OS-${ano}-${String(Math.max(0, ...seqs) + 1).padStart(4, '0')}`;
  });
  ajustar('cupons', 'codigo', o => `${o.codigo}-2`);
  // Mesmo e-mail cadastrado nos dois aparelhos: sem isto a sincronização travava de vez no UNIQUE
  ajustar('usuarios', 'email', o => `repetido-${o.id}.${o.email}`);

  // Tabelas com uma linha por OS (UNIQUE ordem_id): se os dois aparelhos gravaram para a mesma OS,
  // fica só a mais recente. Antes a gravação no banco batia no UNIQUE e a sincronização travava de vez.
  for (const [t, colData] of [['os_analise_cobrada', 'criado_em'], ['os_taxa_bancada', 'criado_em'], ['os_retornos_garantia', 'criado_em'], ['os_nota_empresa', 'criado_em'], ['os_datas_fechamento', 'criado_em'], ['os_cupom_regra', 'criado_em'], ['os_aprovacao', 'criado_em'], ['os_avisos_retirada', 'criado_em'], ['os_orcamento_enviado', 'criado_em'], ['cupom_usos', 'usado_em']]) {
    const m = dados[t]; if (!m) continue;
    const porOS = new Map();
    for (const [k, txt] of Object.entries(m)) {
      const o = JSON.parse(txt); const os = o.ordem_id; if (os == null) continue;
      const ja = porOS.get(os);
      if (!ja) { porOS.set(os, { k, d: String(o[colData] || ''), n: Number(k) }); continue; }
      const novo = { k, d: String(o[colData] || ''), n: Number(k) };
      const ganha = (novo.d > ja.d || (novo.d === ja.d && novo.n > ja.n)) ? novo : ja;
      delete m[ganha === novo ? ja.k : k];
      porOS.set(os, ganha);
    }
  }
}

// Cupom de um uso usado nos dois aparelhos sem internet, e presente gerado em dobro para a mesma OS
function conferirCupons(dados) {
  const cupons = dados.cupons, usos = dados.cupom_usos;
  if (!cupons || !usos) return;
  const porCupom = {}, presentes = new Set();
  for (const u of Object.values(usos).map(ler)) (porCupom[u.cupom_id] ||= []).push(u);
  for (const [k, txt] of Object.entries(cupons)) {
    const c = ler(txt);
    if (!['fidelidade', 'recompensa'].includes(c.origem) || !c.origem_ordem_id || !c.ativo) continue;
    const chave = `${c.origem}|${c.origem_ordem_id}`;
    if (!presentes.has(chave)) presentes.add(chave);
    else if (!porCupom[k]) cupons[k] = comoTexto({ ...c, ativo: 0 });   // o segundo presente fica pausado
  }
  if (!dados.os_motivos) return;
  const motivos = Object.values(dados.os_motivos).map(ler);
  let id = Math.max(0, ...Object.keys(dados.os_motivos).map(Number));
  for (const [k, lista] of Object.entries(porCupom)) {
    const c = cupons[k] && ler(cupons[k]);
    if (!c?.limite_total || lista.length <= c.limite_total) continue;
    for (const u of lista.sort((a, b) => String(a.usado_em).localeCompare(String(b.usado_em))).slice(c.limite_total)) {
      if (!dados.ordens_servico?.[u.ordem_id] || motivos.some(m => m.tipo === 'cupom_repetido' && m.ordem_id === u.ordem_id)) continue;
      id++;
      dados.os_motivos[id] = comoTexto({ id, ordem_id: u.ordem_id, tipo: 'cupom_repetido', status_de: null, status_para: null, usuario_id: null,
        motivo: `O cupom ${c.codigo} já tinha sido usado em outra OS, em outro aparelho. Confira o desconto.`,
        criado_em: new Date().toISOString().slice(0, 19).replace('T', ' ') });
    }
  }
}

// Tudo de uma vez: renumera, junta e tira os repetidos
export function juntarTudo(base, local, remoto, chaves) {
  const r = renumerar(base, local, remoto, chaves);
  const juntos = juntar(base, r.local, remoto);
  corrigirRepetidos(juntos, r.trocas);
  conferirCupons(juntos);
  return juntos;
}
