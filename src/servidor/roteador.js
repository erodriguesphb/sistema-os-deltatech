// ============================================================
//  "SERVIDOR" DENTRO DO NAVEGADOR (versão GitHub)
//  Um mini-Express: as rotas do servidor antigo (router.get('/:id', ...))
//  são registradas aqui e atendidas sem rede, direto no aparelho.
// ============================================================

import db from "./banco.js";

// ── Router (imita express.Router) ───────────────────────────
export function Router() {
  const rotas = [];      // { metodo, partes, handlers }
  const antes = [];      // router.use(middleware)
  const add = metodo => (caminho, ...handlers) => {
    rotas.push({ metodo, partes: dividir(caminho), handlers });
  };
  return {
    rotas, antes,
    use: fn => { antes.push(fn); },
    get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'),
  };
}
const dividir = c => c.split('/').filter(Boolean);

function casar(partes, segs) {
  if (partes.length !== segs.length) return null;
  const params = {};
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segs[i]);
    else if (p !== segs[i]) return null;
  }
  return params;
}

// ── Montagem (igual ao server.js: app.use('/api/ordens', router)) ──
const montados = [];   // { prefixo: ['ordens'], router }
export function montar(prefixo, router) { montados.push({ prefixo: dividir(prefixo), router }); }

class ErroHttp extends Error {
  constructor(status, data) { super(data?.erro || `Erro ${status}`); this.status = status; this.data = data; }
}

// Executa a requisição e devolve { status, data }
export async function despachar(metodo, url, corpo) {
  const u = new URL(url, 'http://local');
  const segs = dividir(u.pathname);
  const query = Object.fromEntries(u.searchParams.entries());

  for (const { prefixo, router } of montados) {
    if (!prefixo.every((p, i) => segs[i] === p)) continue;
    const resto = segs.slice(prefixo.length);
    for (const rota of router.rotas) {
      if (rota.metodo !== metodo) continue;
      const params = casar(rota.partes, resto);
      if (!params) continue;
      return executar([...router.antes, ...rota.handlers], { metodo, params, query, corpo });
    }
  }
  throw new ErroHttp(404, { erro: `Função não disponível nesta versão: ${metodo} ${u.pathname}` });
}

async function executar(cadeia, { metodo, params, query, corpo }) {
  const form = corpo instanceof FormData ? corpo : null;
  const req = {
    method: metodo, params, query, headers: {},
    body: form ? Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'))
               : (corpo === undefined ? {} : JSON.parse(JSON.stringify(corpo))),
    _form: form,
    usuario: usuarioAtual(),
  };
  return new Promise((ok, falha) => {
    let respondeu = false;
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(d) { responder(this.statusCode, d); return this; },
      send(d) { responder(this.statusCode, d); return this; },
      end() { responder(this.statusCode, null); return this; },
      setHeader() { return this; }, set() { return this; }, type() { return this; },
    };
    function responder(status, data) {
      if (respondeu) return; respondeu = true;
      if (status >= 400) falha(new ErroHttp(status, data)); else ok({ status, data });
    }
    let i = 0;
    const next = async err => {
      if (respondeu) return;
      if (err) return responder(err.status || 500, { erro: err.message || String(err) });
      const h = cadeia[i++];
      if (!h) return responder(404, { erro: 'Rota sem resposta.' });
      try { await h(req, res, next); }
      catch (e) { console.error(e); responder(500, { erro: 'Erro interno: ' + (e.message || e) }); }
    };
    next();
  });
}

// ── Usuário: quem fez login neste aparelho ──
// A sessão (id do usuário) fica no sessionStorage: fechou o sistema, pede login de novo.
// O perfil é lido do banco a cada chamada: usuário desativado perde o acesso na hora.
export const CHAVE_SESSAO = 'deltatech_usuario';
let usuarioFn = () => {
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE_SESSAO) || 'null');
    if (!s?.id) return null;
    return db.prepare('SELECT id, nome, perfil, email FROM usuarios WHERE id = ? AND ativo = 1').get(s.id) || null;
  } catch { return null; }
};
export function definirUsuario(fn) { usuarioFn = fn; }
function usuarioAtual() { return usuarioFn(); }

// ── multer (envio de arquivos) ──────────────────────────────
// Lê os arquivos do FormData. Imagens são REDUZIDAS (lado maior 1280px, JPEG ~70%)
// e guardadas como "data URL" no próprio banco: o campo "arquivo"/"foto" já é a imagem.
export function multer(opcoes = {}) {
  const filtro = opcoes.fileFilter;
  const limite = opcoes.limits?.fileSize;
  const ler = async (req, campo, max) => {
    const arquivos = req._form ? req._form.getAll(campo).filter(v => v instanceof Blob) : [];
    if (max && arquivos.length > max) throw new Error(`Envie no máximo ${max} arquivos.`);
    const saida = [];
    for (const f of arquivos) {
      const info = { originalname: f.name || 'arquivo', mimetype: f.type || '', size: f.size };
      if (limite && f.size > limite && !info.mimetype.startsWith('image/')) throw new Error('Arquivo grande demais.');
      if (filtro) await new Promise((ok, erro) => filtro(req, info, (e, aceito) => e ? erro(e) : (aceito === false ? erro(new Error('Arquivo não aceito.')) : ok())));
      const dataUrl = info.mimetype.startsWith('image/') && !/svg/.test(info.mimetype)
        ? await reduzirImagem(f) : await lerComoDataUrl(f);
      saida.push({ ...info, filename: dataUrl, size: Math.round(dataUrl.length * 0.75) });
    }
    return saida;
  };
  const mw = (fn) => (req, res, next) => { fn(req).then(() => next(), next); };
  return {
    single: campo => mw(async req => { req.file = (await ler(req, campo, 1))[0]; }),
    array: (campo, max) => mw(async req => { req.files = await ler(req, campo, max); }),
  };
}
multer.diskStorage = cfg => cfg;
multer.memoryStorage = () => ({});

function lerComoDataUrl(blob) {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(r.result); r.onerror = () => erro(r.error);
    r.readAsDataURL(blob);
  });
}
export async function reduzirImagem(blob, lado = 1280, qualidade = 0.7) {
  const bmp = await createImageBitmap(blob).catch(() => null);
  if (!bmp) return lerComoDataUrl(blob);
  const esc = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);   // PNG transparente não fica preto
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL('image/jpeg', qualidade);
}

// ── Substitutos de path/fs do Node (no navegador não há pastas) ──
export const __dirname = '';
export const path = {
  join: (...p) => p.join('/'),
  extname: n => { const m = /\.[^./\\]+$/.exec(String(n || '')); return m ? m[0] : ''; },
};
export const fs = {
  existsSync: () => false, mkdirSync() {}, unlinkSync() {}, writeFileSync() {},
};
