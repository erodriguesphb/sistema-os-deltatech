// Comparação de uma OS com a versão que a tela tinha aberto (Versão 9.0, 27/12/2026).
// Serve para não gravar por cima do que outro aparelho salvou e para não perder o que ainda não foi salvo.
// O valor é o nome que aparece no aviso. Totais e cupom ficam de fora: são recalculados sozinhos.
export const CAMPOS_OS = {
  status: 'Status', cliente_id: 'Cliente', tecnico_id: 'Técnico', criado_por_id: 'Aberta por',
  data_previsao: 'Previsão de entrega', data_saida: 'Data de saída',
  problema_descrito: 'Problema', diagnostico: 'Diagnóstico', solucao: 'Solução', observacoes: 'Observações',
  valor_mao_obra: 'Mão de obra', desconto: 'Desconto', custo_mao_obra: 'Custo de mão de obra', forma_pagamento: 'Forma de pagamento',
  data_pagamento_prometida: 'Data combinada de pagamento', obs_pagamento_cliente: 'O que o cliente disse',
  equip_tipo: 'Tipo', equip_marca: 'Marca', equip_modelo: 'Modelo', numero_serie: 'Número de série', imei: 'IMEI', cor: 'Cor',
  senha_aparelho: 'Senha', acessorios: 'Acessórios', condicao_tela: 'Tela', condicao_carcaca: 'Carcaça', condicao_bateria: 'Bateria',
  condicao_carregador: 'Carregador', equip_obs: 'Obs. do aparelho',
};
const NUMEROS = ['valor_mao_obra', 'desconto', 'custo_mao_obra'];
const igual = (campo, a, b) => (NUMEROS.includes(campo) ? (Number(a) || 0) === (Number(b) || 0) : String(a ?? '') === String(b ?? ''));

const textoItens = itens => JSON.stringify((itens || []).map(i => [
  i.tipo, String(i.item_id || ''), i.descricao || '', Number(i.quantidade) || 0, Number(i.valor_unitario) || 0, Number(i.valor_custo) || 0, i.tipo === 'produto' ? i.condicao || '' : '']));

// Campos (e "itens") que são diferentes entre duas versões da OS. Campo que não veio em "a" não é comparado.
export function camposDiferentes(a, b) {
  const lista = Object.keys(CAMPOS_OS).filter(c => a[c] !== undefined && !igual(c, a[c], b[c]));
  if (a.itens && textoItens(a.itens) !== textoItens(b.itens)) lista.push('itens');
  return lista;
}
export const nomesDosCampos = lista => lista.map(c => CAMPOS_OS[c] || 'Peças e serviços').join(', ');

// Só o que é comparado, para mandar junto ao salvar
export const versaoAberta = os => ({ ...Object.fromEntries(Object.keys(CAMPOS_OS).map(c => [c, os[c] ?? null])), itens: os.itens || [] });

// A tela da OS informa aqui se há algo escrito e não salvo. Enquanto houver, a atualização automática
// (AtualizarSozinho.jsx) não recarrega a tela, porque apagaria o texto.
export const telaOS = { temNaoSalvo: null };
