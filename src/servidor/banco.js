// ============================================================
//  BANCO DE DADOS NO NAVEGADOR (versão GitHub)
//  - Usa o mesmo SQLite do sistema antigo, compilado para rodar no navegador (sql.js).
//  - Imita o jeito de usar do node:sqlite (db.prepare(...).get/all/run, db.exec),
//    assim as rotas do servidor antigo funcionam quase sem mudança.
//  - Por enquanto (Etapa 1) o banco fica guardado só neste aparelho (IndexedDB).
//    Na Etapa 2 ele passa a sincronizar com o repositório privado do GitHub.
// ============================================================
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { sqlDiasLoja } from '../utils/horarioLoja.js';
import { sqlDiasReparo, sqlDiasLojaSemEspera } from '../utils/esperaCliente.js';
import SCHEMA from './schema.sql?raw';
import { semear } from './semente.js';

let SQL = null;
let banco = null;          // instância do sql.js
let salvarTimer = null;

// norm(texto) — minúsculo e sem acento (igual ao servidor antigo)
const norm = v => v == null ? null : String(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function prepararConexao() {
  banco.create_function('norm', norm);
  banco.create_function('digitos', v => String(v ?? '').replace(/\D/g, ''));
  // Tempo no horário da loja (sem domingo, feriado e noite), com data e hora locais
  banco.create_function('dias_reparo', sqlDiasReparo);                  // sem a espera do cliente
  banco.create_function('dias_loja_sem_espera', sqlDiasLojaSemEspera);
  banco.create_function('dias_loja', sqlDiasLoja);
  banco.exec('PRAGMA foreign_keys = ON');
}

// Valores aceitos pelo sql.js (undefined vira NULL, true/false viram 1/0)
function limpar(params) {
  if (params.length === 1 && params[0] && typeof params[0] === 'object' && !Array.isArray(params[0])
      && !(params[0] instanceof Uint8Array)) {
    const o = {};
    for (const [k, v] of Object.entries(params[0])) o[/^[:@$]/.test(k) ? k : '@' + k] = valor(v);
    return o;
  }
  return params.map(valor);
}
function valor(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  return v;
}

// Objeto "db" com a mesma cara do node:sqlite
const db = {
  prepare(sql) {
    return {
      get(...params) {
        const st = banco.prepare(sql);
        try {
          st.bind(limpar(params));
          return st.step() ? st.getAsObject() : undefined;
        } finally { st.free(); }
      },
      all(...params) {
        const st = banco.prepare(sql);
        try {
          st.bind(limpar(params));
          const linhas = [];
          while (st.step()) linhas.push(st.getAsObject());
          return linhas;
        } finally { st.free(); }
      },
      run(...params) {
        banco.run(sql, limpar(params));
        const changes = banco.getRowsModified();
        const r = banco.exec('SELECT last_insert_rowid()');
        const lastInsertRowid = r.length ? r[0].values[0][0] : 0;
        agendarSalvar();
        return { changes, lastInsertRowid };
      },
    };
  },
  exec(sql) {
    banco.exec(sql);
    if (!/^\s*(PRAGMA|SELECT)/i.test(sql)) agendarSalvar();
  },
  function() { /* norm já registrado em prepararConexao */ },
};
export default db;

// ── Guardar no aparelho (IndexedDB) ─────────────────────────
const IDB_NOME = 'sistema-os-deltatech';
const IDB_LOJA = 'banco';
function abrirIDB() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(IDB_NOME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(IDB_LOJA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
export async function lerIDB(chave) {
  const idb = await abrirIDB();
  return new Promise((ok, erro) => {
    const r = idb.transaction(IDB_LOJA).objectStore(IDB_LOJA).get(chave);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
export async function gravarIDB(chave, valor) {
  const idb = await abrirIDB();
  return new Promise((ok, erro) => {
    const t = idb.transaction(IDB_LOJA, 'readwrite');
    t.objectStore(IDB_LOJA).put(valor, chave);
    t.oncomplete = () => ok();
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error || new Error('O navegador não deixou gravar.'));   // memória cheia: antes ficava esperando para sempre
  });
}

// Avisos de "o banco mudou" (a sincronização usa para enviar ao GitHub)
const ouvintes = new Set();
export function aoGravar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

function agendarSalvar() {
  clearTimeout(salvarTimer);
  salvarTimer = setTimeout(() => salvarAgora().catch(() => {}), 400);   // a falha aparece no aviso (AvisoGravacao.jsx)
  ouvintes.forEach(fn => { try { fn(); } catch (_) {} });
}

// ── Leitura/escrita de tabelas inteiras (usado pela sincronização) ──
export function nomesTabelas() {
  const r = banco.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  return r.length ? r[0].values.map(v => v[0]) : [];
}
export function chaveDe(tabela) {
  const r = banco.exec(`PRAGMA table_info("${tabela}")`);
  const col = r[0].values.find(v => v[5] === 1);   // [cid, name, type, notnull, dflt, pk]
  return col ? col[1] : 'rowid';
}
export function lerTabela(tabela) {
  const st = banco.prepare(`SELECT * FROM "${tabela}"`);
  const linhas = [];
  try { while (st.step()) linhas.push(st.getAsObject()); } finally { st.free(); }
  return linhas;
}
// Troca o conteúdo das tabelas indicadas (tudo ou nada). Não dispara "aoGravar".
// novaBase: base da sincronização gravada junto (vale o que está no GitHub)
export async function substituirTabelas(mapa, novaBase) {
  banco.exec('PRAGMA foreign_keys = OFF');
  banco.exec('BEGIN');
  try {
    for (const [tabela, linhas] of Object.entries(mapa)) {
      banco.exec(`DELETE FROM "${tabela}"`);
      for (const l of linhas) {
        const cols = Object.keys(l);
        banco.run(`INSERT INTO "${tabela}" (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
          cols.map(c => valor(l[c])));
      }
    }
    banco.exec('COMMIT');
  } catch (e) {
    banco.exec('ROLLBACK');
    throw e;
  } finally {
    banco.exec('PRAGMA foreign_keys = ON');
  }
  if (novaBase) baseSync = novaBase;
  await salvarAgora();
}
// O banco e a base da sincronização são gravados SEMPRE juntos, num registro só (CHAVE_COPIA).
// Cada aba tem o banco e a base dela na memória. Antes a base ficava à parte, comum a todas as abas: uma aba antiga,
// ao fechar, gravava o banco velho ao lado da base nova, e o sistema mandava o velho para o GitHub como se fosse
// mudança do usuário (27/12/2026, a OS-2026-0017 voltou para o cliente antigo).
const CHAVE_COPIA = 'copia';
let baseSync = null;
export const lerBaseSync = () => baseSync;
export async function gravarBaseSync(b) {
  await iniciarBanco();
  baseSync = b;
  await salvarAgora();
}
export async function salvarAgora() {
  clearTimeout(salvarTimer);
  salvarTimer = null;
  if (!banco) return;
  const bytes = banco.export();   // o export reabre a conexão: registra norm/PRAGMA de novo
  prepararConexao();
  try {
    await gravarIDB(CHAVE_COPIA, { sqlite: bytes, base: baseSync });
    avisarGravacao(null);
  } catch (e) {
    avisarGravacao(e);
    clearTimeout(salvarTimer);
    salvarTimer = setTimeout(() => salvarAgora().catch(() => {}), 10000);   // tenta de novo sozinho
    throw e;
  }
}
// Cópia do banco inteiro (arquivo SQLite) para guardar fora do navegador
export async function copiaDoBanco() {
  await salvarAgora();
  const bytes = banco.export();
  prepararConexao();
  return bytes;
}
// Aviso de "não consegui guardar neste aparelho" (AvisoGravacao.jsx)
export let falhaAoGravar = null;
function avisarGravacao(erro) {
  if (!erro && !falhaAoGravar) return;
  falhaAoGravar = erro;
  window.dispatchEvent(new Event('gravacao-no-aparelho'));
}
// Antes de trocar tudo pelo que está no GitHub, guarda uma cópia do que havia aqui (chave 'antes_de_receber')
export async function guardarCopiaAntes() {
  try { await gravarIDB('antes_de_receber', { em: new Date().toISOString(), sqlite: banco.export() }); prepararConexao(); }
  catch (e) { prepararConexao(); console.warn('[banco] sem cópia de segurança antes de receber', e); }
}
// Garante que nada se perde se a página for fechada logo depois de salvar
const gravarPendente = () => { if (salvarTimer) salvarAgora().catch(() => {}); };
window.addEventListener('pagehide', gravarPendente);
// Celular e iPad: trocar de aplicativo ou bloquear a tela pode encerrar o sistema sem passar pelo 'pagehide'
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravarPendente(); });

// Correções de tabelas de versões antigas (rodam ao abrir o banco; não mexem nos dados)
// - cliente_selos só aceitava 'mau', 'bom' e 'nenhum': o Administrador não conseguia marcar "Excelente pagador".
export function corrigirTabelasAntigas(b = banco) {
  const r = b.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='cliente_selos'");
  const sql = r[0]?.values?.[0]?.[0] || '';
  if (!sql.includes("CHECK(selo IN ('mau','bom','nenhum'))")) return false;
  const nova = SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS cliente_selos'));
  const criar = nova.slice(0, nova.indexOf(');') + 2);
  b.exec(`BEGIN;
    ALTER TABLE cliente_selos RENAME TO cliente_selos_antiga;
    ${criar}
    INSERT INTO cliente_selos (id, cliente_id, selo, motivo, usuario_id, criado_em)
      SELECT id, cliente_id, selo, motivo, usuario_id, criado_em FROM cliente_selos_antiga;
    DROP TABLE cliente_selos_antiga;
    COMMIT;`);
  return true;
}

// ── Abrir o banco ───────────────────────────────────────────
let pronto = null;
async function lerComInsistencia(chave) {
  for (let i = 0; ; i++) {
    try { return await lerIDB(chave); }
    catch (e) {
      if (i >= 3) throw Object.assign(new Error('Não consegui abrir os dados guardados neste aparelho. Feche o sistema e abra de novo. Não limpe os dados do navegador.'), { banco: true });
      await new Promise(r => setTimeout(r, 300 * (i + 1)));
    }
  }
}
export function iniciarBanco() {
  if (!pronto) pronto = (async () => {
    SQL = await initSqlJs({ locateFile: () => wasmUrl });
    // Erro ao ler não é "não existe": antes, uma falha passageira trocava os dados pelos de teste
    const copia = await lerComInsistencia(CHAVE_COPIA);
    let salvo = copia?.sqlite;
    baseSync = copia?.base || null;
    if (!copia) {
      // Vindo de versão até a 10.6: o banco e a base podem não combinar. Sem base, o GitHub vale e o aparelho recebe tudo.
      // O banco antigo continua guardado na chave 'sqlite'. Tirar 'sync_base' faz as abas antigas abertas também receberem tudo.
      salvo = await lerComInsistencia('sqlite');
      if (salvo) await gravarIDB('sync_base', null).catch(() => {});
    }
    if (salvo) {
      banco = new SQL.Database(salvo);
      prepararConexao();
      // Tabelas novas de versões mais recentes (bancos antigos não têm)
      const novas = SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS'));
      const antes = new Set(nomesTabelas());
      if (novas.startsWith('CREATE')) banco.exec(novas);
      // Tabela criada agora está vazia porque a versão antiga não a conhecia, e não porque alguém apagou tudo. A versão
      // antiga já tinha guardado na base as linhas vindas do GitHub: sem tirá-la da base, a sincronização entendia
      // "apagado aqui" e apagava em todos os aparelhos (28/12/2026, as 16 fotos das peças).
      const criadas = nomesTabelas().filter(t => !antes.has(t));
      if (baseSync && criadas.length) {
        const sem = m => Object.fromEntries(Object.entries(m || {}).filter(([t]) => !criadas.includes(t)));
        const limpa = b => ({ ...b, dados: sem(b.dados), shas: sem(b.shas) });
        baseSync = limpa(baseSync);
        if (baseSync.talvez) baseSync.talvez = limpa(baseSync.talvez);
      }
      if (corrigirTabelasAntigas()) await salvarAgora();
    } else {
      banco = new SQL.Database();
      prepararConexao();
      banco.exec(SCHEMA);
      semear(db);
      await salvarAgora();
    }
  })();
  pronto.catch(e => { console.error('[banco]', e); falhaAoGravar = e; window.dispatchEvent(new Event('gravacao-no-aparelho')); });
  return pronto;
}

// Apaga o banco deste aparelho e começa de novo com os dados de teste
export async function zerarBanco() {
  await iniciarBanco();
  baseSync = null;
  banco = new SQL.Database();
  prepararConexao();
  banco.exec(SCHEMA);
  semear(db);
  await salvarAgora();
}
