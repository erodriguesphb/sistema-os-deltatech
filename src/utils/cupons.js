// Utilitários de cupons de desconto (tela).
// O cálculo aqui é só PRÉVIA — o valor que vale é o que o servidor calcula ao salvar.
import { normalizarTelefone } from './whatsapp';

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const moeda = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Mesmo cálculo do servidor (backend/src/cupons.js → calcularDesconto)
export function calcularDescontoCupom(cupom, { status, valor_pecas, valor_mao_obra, desconto, itens }) {
  if (!cupom) return { valor: 0 };
  if (status === 'orcamento') return { valor: 0, aviso: 'Orçamento é grátis: o cupom vale quando sair do orçamento.' };
  const pecas = num(valor_pecas), mo = num(valor_mao_obra), desc = num(desconto);
  const bruto = pecas + mo;
  if (cupom.valor_minimo && bruto < cupom.valor_minimo) {
    return { valor: 0, aviso: `Cupom vale para OS a partir de ${moeda(cupom.valor_minimo)}.` };
  }
  const lista = Array.isArray(itens) ? itens : [];
  const somaTipo = t => lista.filter(i => i.tipo === t).reduce((s, i) => s + num(i.valor_total), 0);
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
  return { valor: Math.round(v * 100) / 100, aviso: v === 0 && base === 0 ? 'Não há valor para aplicar o cupom nesta OS.' : null };
}

export const SITUACAO = {
  ativo:    { label: 'Ativo',    cls: 'bg-emerald-100 text-emerald-800' },
  agendado: { label: 'Agendado', cls: 'bg-blue-100 text-blue-800' },
  expirado: { label: 'Expirado', cls: 'bg-slate-200 text-slate-600' },
  esgotado: { label: 'Esgotado', cls: 'bg-amber-100 text-amber-800' },
  pausado:  { label: 'Pausado',  cls: 'bg-red-100 text-red-700' },
};

export const ORIGEM = {
  manual:      'Manual',
  lote:        'Lote',
  pessoal:     'Pessoal',
  retorno:     'Retorno',
  aniversario: 'Aniversário',
  fidelidade:  'Fidelidade',
  indicacao:   'Indicação',
  recompensa:  'Recompensa',
};

export const APLICA_SOBRE = {
  total:    'Total da OS',
  mao_obra: 'Só mão de obra',
  pecas:    'Só peças',
  servicos: 'Só serviços',
};

export const RESTRICAO = {
  todos:   'Qualquer cliente',
  cliente: 'Só um cliente',
  novos:   'Só clientes novos',
};

// Abre o WhatsApp com a mensagem pronta (link wa.me)
export function enviarWhatsApp(telefone, mensagem) {
  const tel = normalizarTelefone(telefone);
  if (!tel) {
    copiarTexto(mensagem);
    alert('Cliente sem telefone cadastrado. A mensagem foi copiada — cole onde quiser.');
    return;
  }
  window.open(`https://wa.me/${tel}?text=${encodeURIComponent(mensagem)}`, '_blank', 'noopener');
}

export async function copiarTexto(texto) {
  try { await navigator.clipboard.writeText(texto); return true; }
  catch {
    // http://IP-DO-PC (celular na rede) não tem clipboard API: usa o método antigo
    const ta = document.createElement('textarea');
    ta.value = texto; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); return true; } catch { return false; } finally { ta.remove(); }
  }
}
