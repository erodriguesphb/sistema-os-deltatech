// Textos da lei que saem nos documentos (Versão 11.0). Ficam só aqui, para o cliente ler a mesma coisa em todos.
// CDC: art. 21 e 70 (peça usada só com autorização), 26 (garantia legal), 39, VI e 40 (orçamento aprovado).
export const GARANTIA = 'Garantia legal de 90 dias para o serviço e as peças, contados da entrega (Código de Defesa do Consumidor, art. 26, II). '
  + 'Se o defeito só aparecer depois, o prazo conta de quando ele aparecer (art. 26, § 3º). '
  + 'Danos por queda, líquido, surto elétrico ou conserto feito por terceiros depois da entrega não são defeito do serviço.';
// Produto vendido na Loja (sem serviço): CDC, arts. 18 (defeito), 24 e 26 (garantia legal). Curto, porque sai na bobina.
export const GARANTIA_PRODUTO = 'Garantia legal contra defeito: 90 dias para produto durável e 30 dias para não durável, contados da entrega (CDC, art. 26). '
  + 'Se o defeito não for resolvido em até 30 dias, você pode escolher a troca, o dinheiro de volta ou o abatimento no preço (art. 18).';
// Não pode se passar por cupom fiscal: esse depende de autorização da Secretaria da Fazenda
export const NAO_FISCAL = 'NÃO É DOCUMENTO FISCAL';
// Sem perda automática do aparelho nem cobrança de guarda: isso exige orientação de um advogado
export const RETIRADA = 'Quando o aparelho estiver pronto, vamos avisar. Retire em até 90 dias após o aviso; depois disso, entraremos em contato para combinar a entrega.';

export const CONDICOES_PECA = [['', 'Nova'], ['compativel', 'Compatível (paralela)'], ['usada', 'Usada']];
export const ehUsada = i => i?.tipo === 'produto' && i.condicao === 'usada';
// Nome do item nos documentos: o cliente precisa saber quando a peça não é nova original
export const nomeItem = i => (i?.descricao || '') + (i?.tipo !== 'produto' ? '' : i.condicao === 'usada' ? ' (peça usada)' : i.condicao === 'compativel' ? ' (peça compatível)' : '');

export const CANAIS = ['WhatsApp', 'Na loja', 'Telefone'];
const br = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
const moeda = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const textoAprovacao = a => `Orçamento de ${moeda(a.valor)} aprovado por ${a.nome} em ${br(a.dia)} (${a.canal})${a.pecas_usadas ? ', com uso de peça usada' : ''}.`;
