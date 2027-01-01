// Categoria de serviços, peças e produtos da Loja: sempre em maiúsculo (pedido do dono em 01/01/2027).
// As rotas usam ao gravar e ao mandar para a tela, então as antigas também aparecem em maiúsculo sem regravar tudo.
export const categoriaMaiuscula = v => String(v ?? '').trim().toLocaleUpperCase('pt-BR') || null;
