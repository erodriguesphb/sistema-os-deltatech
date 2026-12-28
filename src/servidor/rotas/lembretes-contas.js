import db from '../banco.js';
import { Router, multer, path, fs, __dirname } from '../roteador.js';
import { autenticar } from '../middleware.js';

const router = Router();
router.use(autenticar);

// Acesso restrito: perfil admin ou o usuário Eduardo Rodrigues
const EMAILS_LIBERADOS = []; // versão GitHub: um usuário só (admin)
function podeAcessar(usuario) {
  return usuario?.perfil === 'admin' || EMAILS_LIBERADOS.includes(String(usuario?.email || '').toLowerCase());
}
router.use((req, res, next) => {
  if (!podeAcessar(req.usuario)) return res.status(403).json({ erro: 'Acesso restrito.' });
  next();
});

const DIAS_ANTECEDENCIA = 7;
const CHAVE_CONFIG = 'lembretes_contas';

const PADRAO = [
  { chave: 'aluguel', nome: 'Aluguel', ativo: false, dia: 10, valor: 0, pago_mes: null },
  { chave: 'luz',     nome: 'Luz',     ativo: false, dia: 10, valor: 0, pago_mes: null },
];

// ─── Helpers de mês ("YYYY-MM") ───────────────────────────────────────────────
function mesDe(data) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}
function somarMes(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  return mesDe(new Date(a, m - 1 + n, 1));
}
// Dia 31 em mês de 30 dias (ou fevereiro) → último dia do mês
function vencimentoDoMes(mes, dia) {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(a, m, 0).getDate();
  return new Date(a, m - 1, Math.min(dia, ultimo));
}
function hojeLocal() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function lerContas() {
  try {
    const row = db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(CHAVE_CONFIG);
    if (row) {
      const salvas = JSON.parse(row.valor);
      return PADRAO.map(p => ({ ...p, ...(salvas.find(s => s.chave === p.chave) || {}) }));
    }
  } catch (_) {}
  return PADRAO.map(p => ({ ...p }));
}

function salvarContas(contas) {
  db.prepare('INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES (?, ?)')
    .run(CHAVE_CONFIG, JSON.stringify(contas));
}

// Mês "em aberto" da conta: o seguinte ao último pago (ou o mês atual se nunca pagou)
function proximaCobranca(conta, hoje = hojeLocal()) {
  const mes = conta.pago_mes ? somarMes(conta.pago_mes, 1) : mesDe(hoje);
  const venc = vencimentoDoMes(mes, conta.dia);
  const dias = Math.round((venc - hoje) / 86400000);
  return { mes, vencimento: mesDe(venc) + '-' + String(venc.getDate()).padStart(2, '0'), dias };
}

// Ao ativar ou mudar o dia: considera quitado o que já venceu,
// para não aparecer "atrasado" de um mês anterior à configuração
function baselinePago(dia, hoje = hojeLocal()) {
  const mesAtual = mesDe(hoje);
  return vencimentoDoMes(mesAtual, dia) < hoje ? mesAtual : somarMes(mesAtual, -1);
}

function montarResposta() {
  const contas = lerContas().map(c => ({ ...c, proxima: c.ativo ? proximaCobranca(c) : null }));
  const alertas = contas
    .filter(c => c.ativo && c.proxima.dias <= DIAS_ANTECEDENCIA)
    .map(c => ({ chave: c.chave, nome: c.nome, valor: c.valor, ...c.proxima }));
  return { contas, alertas, dias_antecedencia: DIAS_ANTECEDENCIA };
}

// GET /api/lembretes-contas — configuração + alertas ativos
router.get('/', (req, res) => {
  res.json(montarResposta());
});

// PUT /api/lembretes-contas — salva ativo/dia/valor de cada conta
router.put('/', (req, res) => {
  const recebidas = Array.isArray(req.body?.contas) ? req.body.contas : [];
  const atuais = lerContas();

  const novas = atuais.map(atual => {
    const r = recebidas.find(x => x.chave === atual.chave);
    if (!r) return atual;
    const dia = Math.min(31, Math.max(1, parseInt(r.dia, 10) || atual.dia));
    const ativo = !!r.ativo;
    const valor = parseFloat(r.valor) || 0;
    const mudou = ativo && (!atual.ativo || dia !== atual.dia);
    return { ...atual, ativo, dia, valor, pago_mes: mudou ? [baselinePago(dia), atual.pago_mes || ''].sort().pop() : atual.pago_mes };   // o que já foi pago não volta
  });

  salvarContas(novas);
  res.json(montarResposta());
});

// POST /api/lembretes-contas/:chave/pago — marca o mês em aberto como pago
router.post('/:chave/pago', (req, res) => {
  const contas = lerContas();
  const conta = contas.find(c => c.chave === req.params.chave);
  if (!conta) return res.status(404).json({ erro: 'Conta não encontrada.' });
  conta.pago_mes = proximaCobranca(conta).mes;
  salvarContas(contas);
  res.json(montarResposta());
});

export default router;
export { proximaCobranca };
export { baselinePago };
export { lerContas };
