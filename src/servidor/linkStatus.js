// Link de acompanhamento da OS para o cliente.
// Publica no repositório PÚBLICO sistema-os-status um arquivo TRANCADO por OS
// (só abre com o código do link) + empresa.json (nome, telefone, logo da loja).
// Sem telefone, CPF, endereço do cliente nem senha do aparelho.
//
// Quando publica: ao abrir o sistema e depois de cada mudança feita NESTE aparelho
// (quem muda publica; o outro aparelho só recebe os dados).
// Validade: OS aberta → sempre; entregue → até 90 dias depois da entrega (garantia);
// sem reparo → 7 dias depois; cancelada → não tem link.
import db, { aoGravar, iniciarBanco } from './banco.js';
import { lerToken, conectado, aoMudarEstado } from './sincronizar';
import { registrarGravacao } from './gravacoes';
import { gerarCodigo, nomeArquivo, trancar, REPO_STATUS, URL_PAGINA_STATUS } from '../status/cripto';

export const DIAS_GARANTIA = 90;
export const DIAS_SEM_REPARO = 7;

export const estadoLink = { ultima: null, erro: null, arquivos: 0 };

// Datas no mesmo padrão do resto do sistema (CURRENT_TIMESTAMP do SQLite = UTC)
export function lerData(d) {
  if (!d) return null;
  const s = String(d).trim();
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (soData) return new Date(+soData[1], +soData[2] - 1, +soData[3]);
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) return new Date(s);
  if (s.includes(' ')) return new Date(s.replace(' ', 'T') + 'Z');
  return new Date(s);
}

const segredo = () => {
  try { return db.prepare("SELECT valor FROM configuracoes WHERE chave = 'link_status_segredo'").get()?.valor || null; }
  catch { return null; }
};

// Quando o link expira (null = não expira enquanto a OS estiver aberta). Devolve undefined se não tem link.
export function validadeDaOS(os, historico = []) {
  if (!os || os.status === 'cancelado') return undefined;
  if (os.status !== 'entregue' && os.status !== 'sem_reparo') {
    // Aguardando pagamento: o aparelho já saiu e está na garantia. O link não expira enquanto não pagar.
    const saiu = os.status === 'aguardando_pagamento' && lerData(os.data_saida);
    return { expiraEm: null, garantiaAte: saiu ? new Date(saiu.getFullYear(), saiu.getMonth(), saiu.getDate() + DIAS_GARANTIA, 23, 59, 59).toISOString() : null };
  }
  const ultimo = [...historico].reverse().find(h => h.status === os.status);
  const base = lerData(os.data_saida) || lerData(ultimo?.inicio) || lerData(os.updated_at) || new Date();
  const dias = os.status === 'entregue' ? DIAS_GARANTIA : DIAS_SEM_REPARO;
  const expira = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias, 23, 59, 59);   // o último dia vale inteiro
  return { expiraEm: expira.toISOString(), garantiaAte: os.status === 'entregue' ? expira.toISOString() : null };
}

// Link da OS (ou null se não tiver: cancelada, expirada ou sem a chave da loja)
export async function linkDaOS(os, historico = []) {
  const s = segredo();
  if (!s || !os?.created_at) return null;
  const v = validadeDaOS(os, historico);
  if (!v) return null;
  if (v.expiraEm && new Date(v.expiraEm) < new Date()) return { expirado: true, expiraEm: v.expiraEm };
  const codigo = await gerarCodigo(s, os);
  return { url: `${URL_PAGINA_STATUS}#${codigo}`, codigo, expiraEm: v.expiraEm };
}

const titulo = t => String(t || '').trim().toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

function montarConteudo() {
  const ordens = db.prepare(`
    SELECT o.id, o.numero, o.status, o.created_at, o.data_entrada, o.data_previsao, o.data_saida, o.updated_at,
           o.problema_descrito, o.diagnostico, o.solucao,
           c.nome AS cliente_nome, e.tipo AS equip_tipo, e.marca AS equip_marca, e.modelo AS equip_modelo
      FROM ordens_servico o
      LEFT JOIN clientes c     ON c.id = o.cliente_id
      LEFT JOIN equipamentos e ON e.id = o.equipamento_id`).all();
  const hist = {};
  for (const h of db.prepare('SELECT ordem_id, status, inicio FROM os_status_historico ORDER BY inicio, id').all()) {
    (hist[h.ordem_id] ||= []).push(h);
  }
  const agora = Date.now(), lista = [];
  for (const o of ordens) {
    const h = hist[o.id] || [];
    const v = validadeDaOS(o, h);
    if (!v || !o.created_at) continue;
    if (v.expiraEm && new Date(v.expiraEm).getTime() < agora) continue;
    // Linha do tempo: entrada + cada mudança de status (sem repetir o mesmo status seguido)
    const linha = [{ s: 'recebido', em: lerData(o.data_entrada || o.created_at)?.toISOString() }];
    let anterior = 'aberto';
    for (const x of h) {
      if (x.status === anterior) continue;
      linha.push({ s: x.status, em: lerData(x.inicio)?.toISOString() });
      anterior = x.status;
    }
    if (o.status !== anterior) linha.push({ s: o.status, em: lerData(o.updated_at)?.toISOString() });
    lista.push({
      chave: { created_at: o.created_at, numero: o.numero },
      dados: {
        v: 1,
        numero: o.numero,
        nome: titulo(o.cliente_nome),
        equipamento: [o.equip_tipo, o.equip_marca, o.equip_modelo].filter(Boolean).join(' ').trim(),
        status: o.status,
        entrada: lerData(o.data_entrada || o.created_at)?.toISOString() || null,
        previsao: o.data_previsao || null,
        problema: String(o.problema_descrito || '').trim() || null,
        diagnostico: String(o.diagnostico || '').trim() || null,
        taxa: db.prepare('SELECT valor FROM os_taxa_bancada WHERE ordem_id = ?').get(o.id)?.valor || null,
        analise: db.prepare('SELECT valor FROM os_analise_cobrada WHERE ordem_id = ?').get(o.id)?.valor || 0,
        solucao: String(o.solucao || '').trim() || null,
        motivo: o.status === 'sem_reparo' ? (db.prepare("SELECT motivo FROM os_motivos WHERE ordem_id = ? AND tipo = 'sem_reparo' ORDER BY criado_em DESC, id DESC LIMIT 1").get(o.id)?.motivo || null) : null,
        saida: lerData(o.data_saida)?.toISOString() || null,
        garantiaAte: v.garantiaAte,
        expiraEm: v.expiraEm,
        linha,
      },
    });
  }
  return lista;
}

// Logo pequena para a página do cliente abrir rápido no celular (até 192 px)
let logoCache = { de: null, para: null };
async function reduzirLogo(dataUrl) {
  if (!dataUrl) return '';
  if (logoCache.de === dataUrl) return logoCache.para;
  try {
    const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const escala = Math.min(1, 192 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    logoCache = { de: dataUrl, para: c.toDataURL('image/png') };
  } catch { logoCache = { de: dataUrl, para: '' }; }
  return logoCache.para;
}

async function empresaPublica() {
  let e = {};
  try { e = JSON.parse(db.prepare("SELECT valor FROM configuracoes WHERE chave = 'dados_empresa'").get()?.valor || '{}'); } catch { /* vazio */ }
  return {
    nome: e.nome_fantasia || e.razao_social || 'Assistência Técnica',
    segmento: e.segmento || 'Assistência Técnica',
    telefone: e.telefone || '',
    endereco: e.endereco || '',
    logo: typeof e.logo === 'string' && e.logo.startsWith('data:') ? await reduzirLogo(e.logo) : '',
  };
}

// ── GitHub (repositório público de status) ──
async function gh(metodo, caminho, corpo) {
  const r = await fetch(`https://api.github.com/repos/${REPO_STATUS.dono}/${REPO_STATUS.nome}${caminho}`, {
    method: metodo, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${lerToken()}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 403 || r.status === 404) {
    const j = await r.json().catch(() => ({}));
    if (/rate limit/i.test(j.message || '')) throw new Error('Limite de uso do GitHub atingido. Tenta de novo em alguns minutos.');
    throw Object.assign(new Error('A chave deste aparelho ainda não tem acesso ao repositório sistema-os-status.'), { semAcesso: true });
  }
  if (!r.ok) throw Object.assign(new Error(`GitHub respondeu ${r.status}`), { status: r.status });
  if (metodo !== 'GET') registrarGravacao();
  return r.json();
}

// SHA do git para um texto (para saber se o arquivo mudou sem baixar)
async function shaGit(texto) {
  const corpo = new TextEncoder().encode(texto);
  const cab = new TextEncoder().encode(`blob ${corpo.length}\0`);
  const tudo = new Uint8Array(cab.length + corpo.length); tudo.set(cab); tudo.set(corpo, cab.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', tudo))].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function publicarStatus() {
  if (!conectado()) return { mudou: 0 };
  await iniciarBanco();
  const s = segredo();
  if (!s) return { mudou: 0 };

  const desejados = {};
  for (const os of montarConteudo()) {
    const codigo = await gerarCodigo(s, os.chave);
    desejados['s/' + await nomeArquivo(codigo)] = await trancar(codigo, os.dados);
  }
  desejados['empresa.json'] = JSON.stringify(await empresaPublica()) + '\n';

  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const ref = (await gh('GET', `/git/ref/heads/${REPO_STATUS.ramo}`)).object.sha;
    const commit = await gh('GET', `/git/commits/${ref}`);
    const arvore = await gh('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
    const atuais = Object.fromEntries(arvore.tree.filter(e => e.type === 'blob').map(e => [e.path, e.sha]));

    const itens = [];
    for (const [caminho, texto] of Object.entries(desejados)) {
      if (atuais[caminho] !== await shaGit(texto)) itens.push({ path: caminho, mode: '100644', type: 'blob', content: texto });
    }
    for (const caminho of Object.keys(atuais)) {
      if (caminho.startsWith('s/') && !(caminho in desejados)) itens.push({ path: caminho, mode: '100644', type: 'blob', sha: null });
    }
    estadoLink.arquivos = Object.keys(desejados).length - 1;
    if (!itens.length) return { mudou: 0 };

    const novaArvore = await gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree: itens });
    const novoCommit = await gh('POST', '/git/commits', { message: 'Status das OS atualizado', tree: novaArvore.sha, parents: [ref] });
    try {
      await gh('PATCH', `/git/refs/heads/${REPO_STATUS.ramo}`, { sha: novoCommit.sha });
      return { mudou: itens.length };
    } catch (e) {
      // Outro aparelho publicou no meio, ou o GitHub ainda não mostra o envio anterior: espera e tenta de novo
      if (e.status === 422 || e.status === 409) { await new Promise(r => setTimeout(r, 2000 * (tentativa + 1))); continue; }
      throw e;
    }
  }
  throw new Error('Outro aparelho está publicando ao mesmo tempo. Tento de novo depois.');
}

// ── Quando publicar ──
let sujo = true, timer = null, rodando = false, ligado = false;
function agendar() { clearTimeout(timer); timer = setTimeout(rodar, 3000); }
async function rodar() {
  if (rodando) { agendar(); return; }
  rodando = true; sujo = false;
  try {
    await publicarStatus();
    estadoLink.ultima = new Date().toISOString(); estadoLink.erro = null;
  } catch (e) {
    console.warn('[link de status]', e.message);
    estadoLink.erro = e.message;
    // Não desiste: marca como pendente e tenta de novo daqui a 1 minuto (antes ficava esperando a próxima gravação)
    if (!e.semAcesso) { sujo = true; clearTimeout(timer); timer = setTimeout(rodar, 60000); }
  } finally {
    rodando = false;
  }
}
export function iniciarLinkStatus() {
  if (ligado) return;
  ligado = true;
  aoGravar(() => { sujo = true; });
  aoMudarEstado(st => { if (st.situacao === 'ok' && sujo) agendar(); });
}
