// Uso do GitHub: espaço, consultas por hora e gravações por hora.
// Só lê informações (não muda nada). A consulta /rate_limit não conta no limite.
import { REPO, lerToken, conectado } from './sincronizar';
import { gravacoesUltimaHora } from './gravacoes';

export const LIMITES = {
  espacoKB: 1024 * 1024,   // 1 GB recomendado por repositório
  consultasHora: 5000,     // limite da conta (PC + celular somados)
  gravacoesHora: 500,      // limite de gravações por hora (o GitHub não informa o uso; contamos neste aparelho)
};
export const ALERTA = 0.8; // 80%

// ── Chamadas ao GitHub ──
async function gh(caminho, comResposta = false) {
  const r = await fetch('https://api.github.com' + caminho, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${lerToken()}` },
  });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  return comResposta ? r : r.json();
}

// Versão leve, para o aviso do menu (só 1 consulta contada)
export async function lerUsoResumo() {
  if (!conectado()) return null;
  const [lim, repo] = await Promise.all([gh('/rate_limit'), gh(`/repos/${REPO.dono}/${REPO.nome}`)]);
  return montar({ core: lim.resources.core, tamanhoKB: repo.size });
}

// Versão completa, para a tela
export async function lerUsoCompleto() {
  if (!conectado()) return null;
  const base = `/repos/${REPO.dono}/${REPO.nome}`;
  const [lim, repo, telas, calc, ref, commits] = await Promise.all([
    gh('/rate_limit'),
    gh(base),
    gh(`/repos/${REPO.dono}/sistema-os-deltatech`).catch(() => null),
    gh(`/repos/${REPO.dono}/calculadora-deltatech`).catch(() => null),
    gh(`${base}/git/ref/heads/${REPO.ramo}`),
    gh(`${base}/commits?per_page=1`, true),
  ]);
  // Total de gravações (commits): o GitHub diz o número da última página no cabeçalho "link"
  const link = commits.headers.get('link') || '';
  const ultimoCommit = (await commits.json())[0];
  const totalCommits = Number((link.match(/[?&]page=(\d+)>; rel="last"/) || [])[1] || 1);
  // Tamanho atual dos arquivos (sem o histórico)
  const commit = await gh(`${base}/git/commits/${ref.object.sha}`);
  const arvore = await gh(`${base}/git/trees/${commit.tree.sha}?recursive=1`);
  let dadosB = 0, fotosB = 0, fotos = 0;
  for (const e of arvore.tree) {
    if (e.type !== 'blob') continue;
    if (e.path.startsWith('arquivos/')) { fotosB += e.size; fotos++; } else dadosB += e.size;
  }
  return {
    ...montar({ core: lim.resources.core, tamanhoKB: repo.size }),
    totalCommits,
    ultimaGravacao: ultimoCommit?.commit?.author?.date || null,
    ultimaMensagem: ultimoCommit?.commit?.message || '',
    dadosB, fotosB, fotos,
    telasKB: telas?.size ?? null,
    calculadoraKB: calc?.size ?? null,
  };
}

function montar({ core, tamanhoKB }) {
  const gravacoes = gravacoesUltimaHora();
  const itens = {
    espaco:    { usado: tamanhoKB,  limite: LIMITES.espacoKB },
    consultas: { usado: core.used,  limite: core.limit || LIMITES.consultasHora, zeraEm: core.reset * 1000 },
    gravacoes: { usado: gravacoes,  limite: LIMITES.gravacoesHora },
  };
  for (const i of Object.values(itens)) i.pct = i.limite ? Math.min(1, i.usado / i.limite) : 0;
  const alerta = Object.values(itens).some(i => i.pct >= ALERTA);
  window.dispatchEvent(new CustomEvent('uso-github', { detail: { alerta } }));
  return { itens, alerta, lidoEm: Date.now() };
}
