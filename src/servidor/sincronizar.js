// ============================================================
//  SINCRONIZAÇÃO COM O GITHUB (repositório PRIVADO de dados)
//
//  Como os dados ficam no GitHub:
//    dados/<tabela>.json   → uma linha por registro (clientes, ordens_servico…)
//    arquivos/<código>.jpg → fotos e imagens (a logo também), fora das tabelas
//  Cada sincronização vira UM commit: o histórico do GitHub é o backup.
//
//  Como junta as mudanças de dois aparelhos (PC e celular):
//    guarda a "base" (como estava na última sincronização) e compara registro
//    por registro: o que só mudou aqui vem daqui, o que só mudou lá vem de lá.
//    Se os dois criaram registros com o mesmo número interno (estavam sem
//    internet), o daqui ganha um número novo — nada se perde.
// ============================================================
import db, { aoGravar, nomesTabelas, chaveDe, lerTabela, substituirTabelas, iniciarBanco, lerIDB, gravarIDB } from './banco.js';
import { registrarGravacao } from './gravacoes';

export const REPO = { dono: 'erodriguesphb', nome: 'sistema-os-dados', ramo: 'main' };
const CHAVE_TOKEN = 'sistema_os_github_token';
const PASTA_DADOS = 'dados/';
const PASTA_ARQ = 'arquivos/';

// ── Ligações entre tabelas (para renumerar sem quebrar nada) ──
const LIGACOES = {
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
  mei_receitas:        { usuario_id: 'usuarios' },
};

// ── Estado (a tela de Sincronização e o aviso no topo leem daqui) ──
export const estado = {
  situacao: 'desligado',  // desligado | sincronizando | ok | sem_internet | erro
  erro: null, ultima: null, enviados: 0, recebidos: 0,
};
const ouvintesEstado = new Set();
export function aoMudarEstado(fn) { ouvintesEstado.add(fn); fn({ ...estado }); return () => ouvintesEstado.delete(fn); }
function mudar(p) { Object.assign(estado, p); ouvintesEstado.forEach(fn => fn({ ...estado })); }

export const lerToken = () => { try { return localStorage.getItem(CHAVE_TOKEN) || ''; } catch { return ''; } };
export const conectado = () => !!lerToken();

// ── Conversões ──
const b64ParaTexto = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
const textoParaB64 = t => { const by = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < by.length; i += 0x8000) s += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(s); };

// Código curto e estável de um arquivo (mesma imagem → mesmo nome)
function codigo(str) {
  const h = seed => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  };
  return h(1) + h(7) + str.length.toString(16);
}
const EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'text/xml': 'xml', 'application/xml': 'xml' };
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf', xml: 'application/xml', bin: 'application/octet-stream' };
const RE_DATA = /data:([\w.+/-]+);base64,([A-Za-z0-9+/=]{800,})/g;
const RE_REF = /arq:arquivos\/([0-9a-f]{16,})\.(\w+)/g;

// Tira as imagens de dentro dos registros (vira "arq:arquivos/código.jpg")
function separarArquivos(texto, arquivos) {
  return texto.replace(RE_DATA, (_, mime, b64) => {
    const caminho = `${PASTA_ARQ}${codigo(b64)}.${EXT[mime] || 'bin'}`;
    arquivos.set(caminho, b64);
    return 'arq:' + caminho;
  });
}
// Põe as imagens de volta (o banco do aparelho guarda a imagem inteira)
function juntarArquivos(texto, arquivos) {
  return texto.replace(RE_REF, (ref, cod, ext) => {
    const b64 = arquivos.get(`${PASTA_ARQ}${cod}.${ext}`);
    return b64 ? `data:${MIME[ext] || MIME.bin};base64,${b64}` : ref;
  });
}

// Registro → texto estável (colunas em ordem alfabética)
const ordenar = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
const comoTexto = o => JSON.stringify(ordenar(o));

// Banco do aparelho → { tabela: { chave: textoDoRegistro } }, sem imagens dentro
function lerLocal(arquivos) {
  const dados = {}, chaves = {};
  for (const t of nomesTabelas()) {
    const k = chaveDe(t); chaves[t] = k;
    const m = {};
    for (const l of lerTabela(t)) m[String(l[k])] = separarArquivos(comoTexto(l), arquivos);
    dados[t] = m;
  }
  return { dados, chaves };
}

// ── API do GitHub (Git Data API: vários arquivos num commit só) ──
function api(token) {
  const base = `https://api.github.com/repos/${REPO.dono}/${REPO.nome}`;
  const chamar = async (metodo, caminho, corpo) => {
    const r = await fetch(base + caminho, {
      method: metodo, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.status === 401) throw Object.assign(new Error('A chave do GitHub está errada ou venceu.'), { fatal: true });
    if (r.status === 403 || r.status === 404) {
      const j = await r.json().catch(() => ({}));
      if (/rate limit/i.test(j.message || '')) throw new Error('Limite de uso do GitHub atingido. Tenta de novo em alguns minutos.');
      throw Object.assign(new Error('Sem acesso ao repositório de dados. Confira se a chave tem permissão de "Contents: Read and write" no sistema-os-dados.'), { fatal: true });
    }
    if (!r.ok) throw Object.assign(new Error(`GitHub respondeu ${r.status}`), { status: r.status });
    if (metodo !== 'GET') registrarGravacao();   // conta gravações para a tela Uso do GitHub
    return r.json();
  };
  return {
    lerRef: async () => (await chamar('GET', `/git/ref/heads/${REPO.ramo}`)).object.sha,
    lerArvore: async commitSha => {
      const c = await chamar('GET', `/git/commits/${commitSha}`);
      const t = await chamar('GET', `/git/trees/${c.tree.sha}?recursive=1`);
      return { arvore: c.tree.sha, arquivos: Object.fromEntries(t.tree.filter(e => e.type === 'blob').map(e => [e.path, e.sha])) };
    },
    lerBlob: async sha => (await chamar('GET', `/git/blobs/${sha}`)).content,
    criarBlob: async (conteudo, tipo) => (await chamar('POST', '/git/blobs', { content: conteudo, encoding: tipo })).sha,
    criarArvore: async (baseArvore, itens) => (await chamar('POST', '/git/trees', { base_tree: baseArvore, tree: itens })).sha,
    criarCommit: async (mensagem, arvore, pai) => (await chamar('POST', '/git/commits', { message: mensagem, tree: arvore, parents: [pai] })).sha,
    moverRef: async sha => {
      try { await chamar('PATCH', `/git/refs/heads/${REPO.ramo}`, { sha, force: false }); return true; }
      catch (e) { if (e.status === 422 || e.status === 409) return false; throw e; }   // outro aparelho gravou antes
    },
  };
}
// Para os testes: troca o GitHub de verdade por um simulado
let fabricaApi = api;
export function usarApiDeTeste(f) { fabricaApi = f || api; }

// ── Base (como estava na última sincronização), guardada no aparelho ──
const CHAVE_BASE = 'sync_base';
const lerBase = () => lerIDB(CHAVE_BASE).catch(() => null);
const gravarBase = b => gravarIDB(CHAVE_BASE, b);
export const esquecerBase = () => gravarIDB(CHAVE_BASE, null);

// Lê as tabelas do GitHub (só baixa os arquivos que mudaram desde a base)
async function lerRemoto(gh, commitSha, base) {
  const { arvore, arquivos } = await gh.lerArvore(commitSha);
  const dados = {}, shas = {};
  for (const [caminho, sha] of Object.entries(arquivos)) {
    if (!caminho.startsWith(PASTA_DADOS) || !caminho.endsWith('.json')) continue;
    const t = caminho.slice(PASTA_DADOS.length, -5);
    shas[t] = sha;
    if (base && base.shas?.[t] === sha && base.dados[t]) { dados[t] = base.dados[t]; continue; }
    const linhas = JSON.parse(b64ParaTexto(await gh.lerBlob(sha)));
    dados[t] = Object.fromEntries(linhas.map(l => [String(l.__chave), comoTexto(semChave(l))]));
  }
  return { arvore, arquivos, dados, shas };
}
const semChave = l => { const { __chave, ...resto } = l; return resto; };
function arquivoDaTabela(m) {
  const linhas = Object.entries(m)
    .sort(([a], [b]) => (isNaN(a) || isNaN(b)) ? a.localeCompare(b) : a - b)
    .map(([k, txt]) => JSON.stringify({ __chave: isNaN(k) ? k : Number(k), ...JSON.parse(txt) }));
  return '[\n' + linhas.join(',\n') + '\n]\n';
}

// ── Renumerar registros novos que bateram com registros novos do outro aparelho ──
function renumerar(base, local, remoto, chaves) {
  const trocas = {};   // tabela → { idVelho: idNovo }
  for (const t of Object.keys(local)) {
    const L = local[t], R = remoto[t] || {}, B = base[t] || {};
    if (chaves[t] !== 'id') continue;
    let maior = Math.max(0, ...[L, R, B].flatMap(m => Object.keys(m).map(Number)).filter(n => !isNaN(n)));
    for (const k of Object.keys(L)) {
      if (B[k] === undefined && R[k] !== undefined && R[k] !== L[k]) (trocas[t] ||= {})[k] = String(++maior);
    }
  }
  if (!Object.keys(trocas).length) return { local, trocas };
  const novo = {};
  for (const [t, m] of Object.entries(local)) {
    const lig = LIGACOES[t] || {};
    novo[t] = {};
    for (const [k, txt] of Object.entries(m)) {
      let o = null;
      const pegar = () => (o ||= JSON.parse(txt));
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

// ── Juntar base + aparelho + GitHub, registro por registro ──
function juntar(base, local, remoto) {
  const res = {};
  const tabelas = new Set([...Object.keys(local), ...Object.keys(remoto)]);
  for (const t of tabelas) {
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
      else v = maisNovo(l, r);           // editado nos dois: fica o mais recente
      if (v !== undefined) m[k] = v;
    }
    res[t] = m;
  }
  return res;
}
function maisNovo(l, r) {
  const ul = JSON.parse(l).updated_at, ur = JSON.parse(r).updated_at;
  return ul && ur && ur > ul ? r : l;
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

  // Tabelas com uma linha por OS (UNIQUE ordem_id): se os dois aparelhos gravaram para a mesma OS,
  // fica só a mais recente. Antes a gravação no banco batia no UNIQUE e a sincronização travava de vez.
  for (const [t, colData] of [['os_analise_cobrada', 'criado_em'], ['os_taxa_bancada', 'criado_em'], ['os_retornos_garantia', 'criado_em'], ['os_nota_empresa', 'criado_em'], ['cupom_usos', 'usado_em']]) {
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

// ── Sincronizar ─────────────────────────────────────────────
let sujo = false, rodando = null, timer = null, intervalo = null;

export function sincronizar(motivo = '') {
  if (!conectado()) { mudar({ situacao: 'desligado' }); return Promise.resolve(); }
  if (rodando) { sujo = sujo || motivo === 'gravou'; return rodando; }
  rodando = (async () => {
    // A conferência do relógio é silenciosa, para o aviso do topo não ficar piscando a cada 10 s
    if (motivo !== 'relogio' || estado.situacao !== 'ok') mudar({ situacao: 'sincronizando', erro: null });
    try {
      await iniciarBanco();
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        if (await umaRodada()) { mudar({ situacao: 'ok', ultima: new Date().toISOString() }); return; }
      }
      throw new Error('Outro aparelho está gravando ao mesmo tempo. Tentando de novo daqui a pouco.');
    } catch (e) {
      console.error('[sincronizar]', e);
      const offline = !navigator.onLine || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message));
      mudar({ situacao: offline ? 'sem_internet' : 'erro', erro: offline ? null : e.message });
    } finally {
      rodando = null;
      if (sujo && estado.situacao === 'ok') agendar(1500);
    }
  })();
  return rodando;
}

// "Pix / Dinheiro em espécie" saiu das opções e todas essas OS foram Pix (o dono confirmou em 27/12/2026).
// Fica aqui para a correção ir ao GitHub e valer em todos os aparelhos, inclusive se um em versão antiga gravar a opção de novo.
// Não mexe em updated_at: OS sem data de saída conta a garantia por ele.
function corrigirFormaPagamento() {
  const antiga = 'Pix / Dinheiro em espécie';
  if (!db.prepare('SELECT 1 FROM ordens_servico WHERE forma_pagamento = ? LIMIT 1').get(antiga)) return;
  db.prepare("UPDATE ordens_servico SET forma_pagamento = 'Pix' WHERE forma_pagamento = ?").run(antiga);
  sujo = true;
  window.dispatchEvent(new Event('dados-sincronizados'));
  window.dispatchEvent(new Event('os-atualizada'));
}

// Uma tentativa completa. Devolve false se outro aparelho gravou no meio (tenta de novo).
async function umaRodada() {
  corrigirFormaPagamento();
  const gh = fabricaApi(lerToken());
  const base = await lerBase();
  const cabeca = await gh.lerRef();
  if (base && base.commit === cabeca && !sujo) return true;   // nada mudou em lugar nenhum

  const remoto = await lerRemoto(gh, cabeca, base);
  const temDadosNoGitHub = Object.keys(remoto.dados).length > 0;

  // Imagens que existem no GitHub e ainda não estão neste aparelho
  const arquivos = new Map();
  lerLocal(arquivos);
  const faltam = new Set();
  for (const m of Object.values(remoto.dados)) for (const txt of Object.values(m)) {
    for (const [, cod, ext] of txt.matchAll(RE_REF)) { const c = `${PASTA_ARQ}${cod}.${ext}`; if (!arquivos.has(c) && remoto.arquivos[c]) faltam.add(c); }
  }
  for (const c of faltam) arquivos.set(c, (await gh.lerBlob(remoto.arquivos[c])).replace(/\s/g, ''));

  // ── daqui até "aplicar" não há espera: nenhuma gravação da tela fica de fora ──
  sujo = false;
  const { dados: localAgora, chaves } = lerLocal(arquivos);
  let juntos;
  if (!base) {
    // Primeira vez neste aparelho: se o GitHub já tem dados, eles valem (este aparelho recebe tudo)
    juntos = temDadosNoGitHub ? remoto.dados : localAgora;
  } else {
    const { local, trocas } = renumerar(base.dados, localAgora, remoto.dados, chaves);
    juntos = juntar(base.dados, local, remoto.dados);
    corrigirRepetidos(juntos, trocas);
  }

  // Aplica no banco do aparelho o que mudou
  const mudouAqui = {};
  for (const t of Object.keys(juntos)) {
    if (!localAgora[t]) continue;   // tabela que este aparelho não conhece (versão antiga): ignora
    if (!igual(juntos[t], localAgora[t])) mudouAqui[t] = Object.values(juntos[t]).map(txt => JSON.parse(juntarArquivos(txt, arquivos)));
  }
  if (Object.keys(mudouAqui).length) {
    await substituirTabelas(mudouAqui);
    estado.recebidos++;
    window.dispatchEvent(new Event('dados-sincronizados'));
    window.dispatchEvent(new Event('os-atualizada'));
  }

  // Envia ao GitHub o que mudou (um commit só)
  const itens = [], novosShas = { ...remoto.shas };
  for (const t of Object.keys(juntos)) {
    if (remoto.dados[t] && igual(juntos[t], remoto.dados[t])) continue;
    const sha = await gh.criarBlob(arquivoDaTabela(juntos[t]), 'utf-8');
    itens.push({ path: `${PASTA_DADOS}${t}.json`, mode: '100644', type: 'blob', sha });
    novosShas[t] = sha;
  }
  if (itens.length) {
    const usados = new Set();
    for (const m of Object.values(juntos)) for (const txt of Object.values(m)) for (const [, cod, ext] of txt.matchAll(RE_REF)) usados.add(`${PASTA_ARQ}${cod}.${ext}`);
    for (const c of usados) {
      if (remoto.arquivos[c] || !arquivos.has(c)) continue;
      itens.push({ path: c, mode: '100644', type: 'blob', sha: await gh.criarBlob(arquivos.get(c), 'base64') });
    }
    const arvore = await gh.criarArvore(remoto.arvore, itens);
    const commit = await gh.criarCommit(`Dados atualizados (${nomeAparelho()})`, arvore, cabeca);
    if (!(await gh.moverRef(commit))) return false;   // outro aparelho gravou antes: junta de novo
    estado.enviados++;
    await gravarBase({ commit, dados: juntos, shas: novosShas });
  } else {
    await gravarBase({ commit: cabeca, dados: juntos, shas: remoto.shas });
  }
  return true;
}

function igual(a, b) {
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}
function nomeAparelho() {
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'celular' : 'computador';
}

function agendar(ms) { clearTimeout(timer); timer = setTimeout(() => sincronizar('agendado'), ms); }

// ── Ligar / desligar ──
let ouvindo = false;
export function iniciarSincronizacao() {
  if (!ouvindo) {
    ouvindo = true;
    aoGravar(() => { sujo = true; if (conectado()) agendar(1000); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar('voltou'); });
    window.addEventListener('online', () => sincronizar('internet'));
  }
  if (!conectado()) { mudar({ situacao: 'desligado' }); return; }
  sincronizar('abriu');
  clearInterval(intervalo);
  // Confere a cada 5 s se outro aparelho mandou algo (só com o sistema na tela)
  intervalo = setInterval(() => { if (document.visibilityState === 'visible') sincronizar('relogio'); }, 5 * 1000);
}

export async function conectar(token) {
  token = String(token || '').trim();
  if (!/^(github_pat_|ghp_)/.test(token)) throw new Error('Essa não parece uma chave do GitHub (ela começa com github_pat_).');
  const gh = fabricaApi(token);
  await gh.lerRef();   // testa a chave antes de guardar
  localStorage.setItem(CHAVE_TOKEN, token);
  await esquecerBase();
  iniciarSincronizacao();
  await sincronizar('conectou');
  if (estado.situacao === 'erro') throw new Error(estado.erro);
}
// Troca os dados deste aparelho pelos que estão no GitHub (mantém a chave).
// Com a base esquecida, a rodada trata como "primeira vez": o GitHub vale.
export async function receberTudo() {
  if (!conectado()) throw new Error('Este aparelho não está conectado.');
  if (rodando) await rodando;
  await esquecerBase();
  sujo = false;
  await sincronizar('receber_tudo');
  if (estado.situacao === 'erro') throw new Error(estado.erro);
}
export async function desconectar() {
  localStorage.removeItem(CHAVE_TOKEN);
  await esquecerBase();
  clearInterval(intervalo);
  mudar({ situacao: 'desligado', erro: null });
}
