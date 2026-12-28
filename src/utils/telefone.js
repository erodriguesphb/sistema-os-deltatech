// Telefone para o WhatsApp (wa.me): só números, com 55 e DDD. Use SEMPRE esta função; vazio = não dá para enviar.
const DDD_DA_LOJA = '86';   // número salvo sem DDD é da região

export function normalizarTelefone(telefone) {
  const texto = String(telefone || '').trim();
  // Dois números no mesmo campo ("(86) 9… / (86) 9…"): vale o primeiro completo
  const partes = texto.split(/[/;,|]|\s+(?:e|ou)\s+/i).map(p => ({ mais: p.trim().startsWith('+'), n: p.replace(/\D/g, '') }));
  const { mais, n: bruto } = partes.find(p => p.n.length >= 8) || partes[0];
  if (mais && !bruto.startsWith('55')) return bruto.length >= 8 && bruto.length <= 15 ? bruto : '';   // número de outro país
  let n = bruto.replace(/^0+/, '');
  if (n.length === 8 || n.length === 9) return `55${DDD_DA_LOJA}${n}`;
  if (n.length === 10 || n.length === 11) return `55${n}`;          // inclui o DDD 55 (RS)
  if ((n.length === 12 || n.length === 13) && n.startsWith('55')) return n;
  return '';
}

export const soDigitos = v => String(v ?? '').replace(/\D/g, '');
// Busca por número só quando o texto parece um número (telefone, CPF ou CNPJ), com ou sem pontuação
export const digitosDaBusca = busca => (/^[\d\s().+/-]+$/.test(busca || '') && soDigitos(busca).length >= 3 ? soDigitos(busca) : '');
