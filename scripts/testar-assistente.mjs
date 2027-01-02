// Confere se o assistente de voz entende as frases: node scripts/testar-assistente.mjs
// Ficha nova: acrescente as frases dela em `casos`. 'nada' = o que ele NÃO pode achar que entendeu.
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
globalThis.localStorage = globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const casos={
// Treino ao vivo com o dono em 02/01/2027, do jeito que o Chrome ouviu
versao:['Qual a versão do programa'],online:['programa está online','está sincronizado'],contas:['abrir a aba contas','abrir contas'],
imprimir:['Abrir cupom da os 001','quero imprimir iOS 001','quero imprimir aos 001','etiqueta da OS 3','recibo da OS 2','imprimir'],
'novo-cliente':['quero cadastrar um cliente','cadastrar cliente novo','novo cliente','criar um cadastro de cliente'],
ranking:['serviço mais foi feito na loja','Qual o serviço foi mais feito na datatec','peça mais usada este mês','qual o produto mais vendido'],
'nova-os':['Vamos abrir uma os','Vamos abrir um os','Criar uma OS','nova ordem de serviço','cadastrar OS','abre uma OS','fazer uma nova OS','quero criar uma O.S.'],
tela:['Abrir aba Git','abrir a aba kit','Abrir sincronização','Abrir permissões','dashboard','abra peças e estoque','empresa','Abra a loja','quero o cupom','abrir clientes','abrir relatórios','ir para o painel','abre a tela de clientes','me leva para a loja','abrir os clientes','abrir as ordens de serviço','relatório','abrir estoque','abrir MEI'],
'os-numero':['abre a OS 67','como está a OS-2026-0067?','OS 67','O S 12','status da ordem de serviço 5','OS sessenta e sete','abre a 67','qual o valor da OS 12'],
abertas:['tenho OS pra fazer','tem alguma coisa para fazer','quais OS estão abertas','quantas OS em aberto','o que tenho para fazer hoje','quantas OS temos','quais são as ordens de serviço abertas'],
tempo:['quantos graus está em Parnaíba hoje','vai chover hoje','como está o tempo'],hora:['que horas são','que dia é hoje'],
'ultima-os':['qual a última OS que foi aberta','última OS','qual foi o último aparelho que entrou','última ordem de serviço entregue'],
'a-receber':['quem está devendo','quanto tenho a receber','pagamentos atrasados','quem não pagou','OS aguardando pagamento'],
'vendas-loja':['quanto a loja vendeu hoje','vendas do mês'],
'os-entradas':['quantas OS entraram hoje','quantos aparelhos chegaram esta semana','quantas OS este mês','quantas OS em dezembro','OS que entraram ontem'],
dinheiro:['quanto entrou este mês','quanto entrou hoje','líquido do mês','quanto lucrei em dezembro','faturamento do mês passado','quanto eu ganhei este ano'],
'estoque-baixo':['o que está em falta no estoque','peças acabando','o que preciso comprar','estoque baixo','quais peças estão em falta'],
produto:['tem um carregador para vender','fone de ouvido para vender','tem um cabo USB para vender','tenho memória RAM','tem SSD no estoque?','quanto custa a formatação','qual o preço do carregador','tem carregador de notebook','quantas telas tem','estoque de pasta térmica','quantos SSD tem no estoque','tem caixa de som na loja'],
telefone:['telefone do João Silva','qual o telefone do cliente teste dois'],
cliente:['abre o cadastro do João','abrir cliente Maria Souza'],
'os-cliente':['OS do João','quais as OS do cliente João Silva','o notebook do João está pronto?','aparelhos da Maria','orçamento do Pedro'],
'clientes-total':['quantos clientes temos'],
prontas:['quais aparelhos estão prontos','quem eu preciso avisar','OS finalizadas'],
atrasadas:['OS atrasadas','quais estão atrasadas'],
situacao:['OS aguardando peça','quais estão aguardando cliente','quantos orçamentos','em andamento','OS canceladas','quantas OS foram entregues este mês'],
ajuda:['o que você sabe fazer','ajuda','quais coisas você faz'],quem:['qual usuário está logado','quem sou eu','com quem estou falando'],
alterar:['muda a OS 67 para finalizado','apaga tudo','cancela a OS 12','vende um carregador','avisa o cliente que está pronto'],
nada:['tela','vamos','bolo de chocolate','qual a capital da França','tem alguma OS']};
const {createServer}=await import('vite');
const s=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
const {FICHAS}=await s.ssrLoadModule('/src/assistente/fichas.js');const E=await s.ssrLoadModule('/src/assistente/entender.js');
let e=0,t=0;for(const[id,fs]of Object.entries(casos))for(const f of fs){t++;const r=E.acharFicha([f],FICHAS);if((r?.ficha.id||'nada')!==id){e++;console.log('ERRO',f,'=>',r?.ficha.id,JSON.stringify(r?.args),'esperado',id)}}
for(const f of FICHAS)for(const x of f.exemplos){t++;const r=E.acharFicha([x],FICHAS);if(r?.ficha.id!==f.id){e++;console.log('EXEMPLO',x,r?.ficha.id)}}
console.log(t,'frases',e,'erros');
for(const f of ['hoje','ontem','esta semana','mês passado','dezembro','este ano','semana passada','novembro','janeiro'])console.log(f,JSON.stringify(E.periodoFalado(E.preparar(f))));
for(const f of ['o notebook do João está pronto?','tem carregador de notebook','quantos SSD tem no estoque','quanto custa a formatação','OS-2026-0067','OS cento e dois'])console.log(f,JSON.stringify(E.acharFicha([f],FICHAS).args));
await s.close(); process.exit(e ? 1 : 0);
