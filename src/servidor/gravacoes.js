// Gravações feitas por este aparelho no GitHub na última hora (para a tela Uso do GitHub)
const CHAVE_GRAV = 'sistema_os_gravacoes';
const umaHora = () => Date.now() - 60 * 60 * 1000;
function lerGravacoes() {
  try { return (JSON.parse(localStorage.getItem(CHAVE_GRAV) || '[]')).filter(t => t > umaHora()); } catch { return []; }
}
export function registrarGravacao() {
  try { const l = lerGravacoes(); l.push(Date.now()); localStorage.setItem(CHAVE_GRAV, JSON.stringify(l)); } catch { /* sem espaço: ignora */ }
}
export const gravacoesUltimaHora = () => lerGravacoes().length;
