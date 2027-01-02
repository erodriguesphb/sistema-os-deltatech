// Vários jeitos de pedir a mesma coisa. Servem para duas coisas:
//   1. o teste (scripts/testar-assistente.mjs) confere que TODAS caem na ficha certa, também com "me diz", "eu quero saber"…
//   2. uma frase que nenhuma ficha reconheceu é comparada com estas (aproximar, em entender.js)
// Escreva em português certo, porque a frase aparece na tela; o que o Chrome ouve torto vai em `casos`, no teste.
// Só pedidos sem nome de cliente nem de produto. Ficha nova: acrescente aqui uns 6 a 10 jeitos de pedir.
export const VARIACOES = {
  ajuda: ['o que você sabe fazer', 'o que você faz', 'quais comandos você conhece', 'o que posso perguntar', 'como você funciona', 'me ajuda', 'preciso de ajuda'],
  versao: ['qual a versão do programa', 'versão do sistema', 'em que versão estamos', 'que versão é essa', 'o sistema está atualizado'],
  online: ['o programa está online', 'está conectado na internet', 'tem internet', 'os dados estão salvos', 'está tudo sincronizado', 'o sistema está no ar'],
  quem: ['quem está usando o sistema', 'qual usuário está logado', 'quem está logado', 'quem sou eu', 'com qual usuário eu entrei'],
  empresa: ['qual o CNPJ da empresa', 'qual é o CNPJ', 'CNPJ da loja', 'nosso CNPJ', 'me passa o CNPJ', 'qual o Pix da empresa', 'qual é a chave Pix', 'chave Pix da loja', 'qual o nosso Pix', 'qual o número do Pix', 'o Pix da empresa é qual', 'CNPJ e Pix da empresa',
    'qual o telefone da loja', 'qual o endereço da loja', 'qual o e-mail da empresa', 'qual a razão social da empresa', 'qual o horário da loja', 'que horas a loja abre', 'que horas a loja fecha', 'horário de funcionamento'],
  hora: ['que horas são', 'qual a hora', 'que dia é hoje', 'qual a data de hoje', 'hoje é que dia'],
  tempo: ['quantos graus está fazendo', 'qual a temperatura', 'vai chover hoje', 'como está o clima', 'está quente lá fora', 'previsão do tempo'],
  usuarios: ['quais usuários eu tenho cadastrado no programa', 'quantos usuários temos', 'quem são os usuários', 'lista de usuários', 'quem tem acesso ao sistema', 'quais técnicos estão cadastrados', 'usuários cadastrados'],
  relatorio: ['me dê o relatório mensal', 'relatório mensal', 'faça um relatório mensal', 'relatório do mês', 'gera o relatório deste mês', 'me dê o relatório anual', 'faça um relatório anual', 'relatório do ano',
    'relatório da semana', 'relatório de hoje', 'relatório diário', 'resumo do mês', 'fechamento do mês', 'balanço do mês', 'como foi o mês', 'relatório de dezembro', 'relatório do mês passado', 'como está o mês'],
  'nova-os': ['criar uma OS', 'abrir uma OS nova', 'vamos abrir uma ordem de serviço', 'cadastrar uma OS', 'nova OS', 'registrar uma OS', 'dar entrada em um aparelho', 'chegou um aparelho novo', 'chegou um cliente com um aparelho', 'lançar uma OS', 'fazer uma OS'],
  'novo-cliente': ['cadastrar um cliente', 'vamos cadastrar um cliente', 'novo cliente', 'adicionar um cliente', 'fazer o cadastro de um cliente', 'cliente novo', 'registrar um cliente', 'incluir um cliente'],
  cadastro: ['criar um cupom', 'criar cupom de desconto', 'novo cupom', 'cadastrar um cupom', 'gerar um cupom', 'fazer um cupom', 'cadastrar uma conta fixa', 'criar um lembrete de conta', 'registrar uma venda', 'vamos cadastrar um serviço', 'novo serviço', 'adicionar um serviço', 'vamos cadastrar uma peça', 'nova peça', 'incluir uma peça no estoque', 'vamos cadastrar um produto na loja', 
    'cadastrar produto', 'colocar um produto novo na loja', 'novo usuário', 'cadastrar um técnico', 'criar um usuário'],
  contas: ['abrir contas', 'abrir a aba contas', 'contas fixas', 'contas a pagar', 'ver o aluguel', 'quais contas eu tenho para pagar', 'tenho conta para pagar', 'quando vence o aluguel'],
  'a-receber': ['quem está devendo', 'quem me deve', 'tenho algum pagamento pendente', 'tenho contas a receber', 'tenho algum valor a receber', 'quanto tenho para receber', 'quem ainda não pagou', 'tem alguém devendo', 'quais clientes estão devendo',
    'pagamentos atrasados', 'OS aguardando pagamento', 'lista de devedores', 'falta alguém pagar', 'quanto estão me devendo'],
  'vendas-loja': ['quanto a loja vendeu hoje', 'vendas da loja no mês', 'quantas vendas fizemos hoje', 'o que foi vendido hoje', 'vendi quanto hoje', 'como estão as vendas'],
  ranking: ['qual equipamento eu mais recebi', 'qual a marca que eu mais recebi', 'qual modelo eu mais recebo', 'qual aparelho mais chega na loja', 'que marca mais aparece', 'quais equipamentos chegam mais', 'aparelho mais recebido', 'marcas mais comuns', 'ranking de aparelhos', 'qual o serviço mais feito', 'que serviço a gente mais faz', 'serviços mais realizados', 'qual a peça mais usada', 'qual peça sai mais', 'ranking de serviços',
    'produto mais vendido', 'o que mais vende na loja', 'o que vende mais', 'ranking da loja', 'campeão de vendas'],
  'os-entradas': ['quantas OS entraram hoje', 'quantas OS entraram este mês', 'quantos aparelhos chegaram hoje', 'quantos equipamentos recebemos esta semana', 'entrou alguma OS hoje', 'chegou algum aparelho hoje', 'quantas OS fizemos este mês', 'entrada de OS do mês'],
  dinheiro: ['quanto entrou hoje', 'quanto entrou este mês', 'qual o líquido do mês', 'quanto eu ganhei este mês', 'quanto faturamos', 'faturamento do mês', 'qual o lucro do mês', 'quanto deu hoje', 'quanto fizemos hoje', 'quanto tem no caixa', 'quanto foi o faturamento de ontem', 'quanto dinheiro entrou na semana'],
  'estoque-baixo': ['o que está em falta no estoque', 'o que está acabando', 'o que preciso comprar', 'quais peças estão acabando', 'tem peça em falta', 'estoque baixo', 'o que falta no estoque', 'preciso repor alguma coisa', 'quais peças zeraram', 'lista de compras'],
  'clientes-total': ['quantos clientes temos', 'quantos clientes eu tenho cadastrados', 'número de clientes', 'total de clientes', 'quantidade de clientes'],
  prontas: ['quais aparelhos estão prontos', 'tem aparelho pronto', 'o que já posso entregar', 'quem eu preciso avisar', 'quais OS estão finalizadas', 'tem alguma coisa pronta', 'o que está pronto para retirar', 'aparelhos para entregar', 'qual aparelho está esperando retirada'],
  atrasadas: ['quais OS estão atrasadas', 'tenho alguma OS vencida', 'tem alguma coisa atrasada', 'o que passou do prazo', 'quais aparelhos estão fora do prazo', 'tem OS atrasada', 'estamos atrasados em alguma coisa'],
  situacao: ['quais OS estão aguardando peça', 'o que está esperando peça', 'quem está esperando peça chegar', 'OS aguardando cliente', 'quais OS estão em andamento', 'o que está na bancada', 'quantos orçamentos temos', 'tem algum orçamento', 'OS canceladas', 'quais foram canceladas', 'quantas OS foram entregues', 'aparelhos sem reparo'],
  abertas: ['quais OS estão abertas', 'tenho alguma OS pendente', 'tem alguma OS', 'tenho alguma OS', 'o que tem para fazer hoje', 'o que falta fazer', 'quantas OS em aberto', 'quantas OS temos', 'quais serviços estão pendentes', 'o que está parado', 'qual aparelho está parado há mais tempo', 'serviços de hoje', 'lista de OS', 'minhas OS'],
  'ultima-os': ['qual a última OS aberta', 'última OS', 'qual foi a última OS', 'último aparelho que entrou', 'qual a OS mais recente', 'última OS entregue'],
};
