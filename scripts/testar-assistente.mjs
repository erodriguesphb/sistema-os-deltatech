// Confere se o assistente de voz entende as frases: node scripts/testar-assistente.mjs
// Ficha nova: acrescente as frases dela em `casos`. 'nada' = o que ele NÃO pode achar que entendeu.
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {}, visibilityState: 'visible' };
globalThis.localStorage = globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const casos={
// Treino ao vivo com o dono em 02/01/2027, do jeito que o Chrome ouviu
empresa:['qual é o C N P J da empresa','qual o CNPJ da Delta Tech','qual é o pics da loja','Pix','CNPJ','passa o pix para o cliente pagar'],cadastro:['vamos cadastrar um produto produto na loja','vamos cadastrar no serviço'],relatorio:['me dê um relatório anual','passa um relatório anual','relatório de 2026'],versao:['Qual a versão do programa'],online:['programa está online','está sincronizado'],contas:['abrir a aba contas','abrir contas'],
imprimir:['Abrir cupom da os 001','quero imprimir iOS 001','quero imprimir aos 001','etiqueta da OS 3','recibo da OS 2','imprimir'],
'novo-cliente':['quero cadastrar um cliente','cadastrar cliente novo','novo cliente','criar um cadastro de cliente'],
ranking:['serviço mais foi feito na loja','qual o serviço mais foi feito esse mês','Qual o serviço mais feito nesse mês','qual o produto mais foi vendido na loja','Qual o serviço foi mais feito na datatec','peça mais usada este mês','qual o produto mais vendido'],
'nova-os':['Vamos abrir uma os','Vamos abrir um os','Criar uma OS','nova ordem de serviço','cadastrar OS','abre uma OS','fazer uma nova OS','quero criar uma O.S.'],
tela:['Abrir aba Git','abrir a aba kit','Abrir sincronização','Abrir permissões','dashboard','abra peças e estoque','empresa','Abra a loja','quero o cupom','abrir clientes','abrir relatórios','ir para o painel','abre a tela de clientes','me leva para a loja','abrir os clientes','abrir as ordens de serviço','relatório','abrir estoque','abrir MEI'],
'os-numero':['abre a OS 67','como está a OS-2026-0067?','OS 67','O S 12','status da ordem de serviço 5','OS sessenta e sete','abre a 67'],
'os-detalhe':['qual o valor da OS 12','qual o defeito da OS 2','qual o conteúdo da OS 001','o que tem na iOS 001','me fala sobre a OS 2','quem é o cliente da OS 3','qual o telefone do cliente da OS 3','quais as peças da OS 2','leia a OS 2'],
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
atrasadas:['tem alguma S vencida','tem alguma esse vencida','OS atrasadas','quais estão atrasadas'],
situacao:['OS aguardando peça','quais estão aguardando cliente','quantos orçamentos','em andamento','OS canceladas','quantas OS foram entregues este mês'],
ajuda:['o que você sabe fazer','ajuda','quais coisas você faz'],quem:['qual usuário está logado','quem sou eu','com quem estou falando'],
alterar:['muda a OS 67 para finalizado','apaga tudo','cancela a OS 12','vende um carregador','avisa o cliente que está pronto'],
nada:['tela','vamos','bolo de chocolate','qual a capital da França',]};
const {createServer}=await import('vite');
const s=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
const {FICHAS}=await s.ssrLoadModule('/src/assistente/fichas.js');const E=await s.ssrLoadModule('/src/assistente/entender.js');
const {VARIACOES}=await s.ssrLoadModule('/src/assistente/variacoes.js');
let e=0,t=0;
// Cada variação é conferida também com os enfeites de quem fala
const ENFEITES=[f=>f,f=>`me diz ${f}`,f=>`eu quero saber ${f}`,f=>`você pode me dizer ${f} por favor`,f=>`oi assistente ${f} aí pra mim`];
for(const[id,fs]of Object.entries(VARIACOES))for(const f of fs){const ruins=ENFEITES.map(g=>g(f)).filter(x=>{t++;return E.acharFicha([x],FICHAS)?.ficha.id!==id});if(ruins.length){e+=ruins.length;console.log('VARIACAO',id,'|',ruins[0],'=>',E.acharFicha([ruins[0]],FICHAS)?.ficha.id,`(${ruins.length} de ${ENFEITES.length})`)}}
// Frases que não estão em lugar nenhum: precisa acertar direto ou sugerir o pedido certo entre as opções
const jeito=f=>{const r=E.acharFicha([f],FICHAS);if(r)return{direto:r.ficha.id};const a=E.aproximar(f,FICHAS,VARIACOES);return{direto:a.certa?.ficha.id,sugere:a.sugestoes.map(x=>x.ficha.id)}};
const INEDITAS={'a-receber':['que clientes ainda estão me devendo dinheiro','alguém ficou de pagar e não pagou'],ranking:['que tipo de serviço a loja mais realiza','qual conserto é mais repetido'],'estoque-baixo':['que material está terminando no estoque','quais produtos preciso repor'],
relatorio:['quero um resumo mensal','me faz o fechamento de dezembro'],atrasadas:['tem conserto vencido'],prontas:['o que já terminou e dá para buscar','quais máquinas já foram concluídas'],usuarios:['me mostra os funcionários cadastrados'],cadastro:['preciso botar uma peça nova no sistema'],
dinheiro:['quanto a gente apurou de dinheiro esse mês'],'os-entradas':['quantas máquinas chegaram hoje'],abertas:['quais máquinas estão pendentes']};
for(const[id,fs]of Object.entries(INEDITAS))for(const f of fs){t++;const r=jeito(f);if(r.direto?r.direto!==id:!r.sugere.includes(id)){e++;console.log('INEDITA',f,'esperado',id,JSON.stringify(r))}else if(!r.direto)console.log('  sugere:',f,'->',r.sugere.join(', '))}
// Assunto de fora ou com palavra desconhecida: nunca responde direto
for(const f of ['bolo de chocolate','qual a capital da França','quem ganhou o jogo do Flamengo ontem','quem não está devendo','toca uma música','me conta uma piada','aparelho','qual o CNPJ da padaria','qual o Pix do João','endereço','qual o salário do técnico','liga para o fornecedor de peças']){t++;const r=jeito(f);if(r.direto){e++;console.log('ADIVINHOU',f,r.direto)}}
// Conversa em sequência: o que cada frase faz depois de uma resposta sobre uma OS, uma lista, a empresa…
const C=await s.ssrLoadModule('/src/assistente/conversa.js');
const mem=(r,ficha,hash='#/')=>{globalThis.location={hash};const m={};C.lembrar(m,r,ficha);return m};
const numOS={texto:'OS-2026-0002: Em andamento.',para:'/ordens/2',itens:[{titulo:'x',para:'/ordens/2'}]},aberta={texto:'Abrindo',para:'/ordens/2',abrir:true};
const listaOS={texto:'3 OS',para:'/ordens?status=ativas',itens:[5,6,7].map(i=>({titulo:`OS-2026-000${i} · Fulano`,detalhe:'Notebook',para:`/ordens/${i}`}))};
const empresa={texto:'CNPJ da empresa.',fala:'O CNPJ é: 1 1.',valores:[{rotulo:'CNPJ',valor:'11.222.333/0001-81'}],para:'/dados-empresa'};
const diz=(m,f)=>{const t=E.preparar(f),r=C.seguir(t,m)||(E.acharFicha([f],FICHAS)?null:C.trocarAlvo(t,m));return !r?'nova':r.ficha?`${r.ficha}:${r.args.id??r.args.os??r.args.p?.tipo??r.args.termo??r.args.nome}:${(r.args.topicos||[]).join('+')}${r.args.abrir?'abrir':''}${r.args.ordens?'ordens':''}`:Object.keys(r)[0]};
const roda=(nome,m,pares)=>{for(const[esperado,fs]of Object.entries(pares))for(const f of fs){t++;const r=diz(m,f);if(r!==esperado){e++;console.log('CONVERSA',nome,'|',f,'=>',r,'| esperado',esperado)}}};
roda('empresa',mem(empresa,{id:'empresa',args:{}}),{ler:['releia','relê','releia por favor','releia aí','repete','repita','pode repetir','de novo','fala de novo','lê de novo','leia novamente','mais uma vez','não entendi','não ouvi direito','o que você disse','leia','lê pra mim','lê isso em voz alta','mais devagar','fala mais devagar','repete mais devagar','você pode reler','releia isso','pode ler de novo para mim'],pedir:['repete o CNPJ','fala de novo o pix'],nova:['qual o pix da empresa','quais OS estão abertas','quanto entrou hoje']});
for(const[nome,m]of[['OS falada',mem(numOS,{id:'os-numero',args:{n:2}})],['OS aberta',mem(aberta,{id:'os-numero',args:{n:2}},'#/ordens/2')],['OS na tela, sem conversa',(globalThis.location={hash:'#/ordens/2'},{})]])roda(nome,m,{
'os-detalhe:2:':['qual o conteúdo da OS','qual o conteúdo dela','o que tem nessa OS','o que tem nela','me fala sobre ela','quais são os detalhes','me dá os detalhes','leia a OS','lê essa OS pra mim','o que está escrito nela','me fala tudo','quais as informações dela','resumo da OS','me resume essa OS','quais os dados da OS'],
'os-detalhe:2:defeito':['qual o defeito','qual é o problema dela','e o defeito','o que o cliente relatou','qual o problema relatado','qual o defeito do aparelho'],'os-detalhe:2:cliente':['quem é o cliente','de quem é','de quem é esse aparelho','qual o nome do cliente','quem é o dono'],
'os-detalhe:2:telefone':['qual o telefone dele','e o telefone','telefone do cliente','qual o whatsapp dele'],'os-detalhe:2:itens':['quais as peças','quais serviços','que peças foram usadas','quais os itens dela'],'os-detalhe:2:valor':['qual o valor','quanto ficou','e o preço','qual o total','quanto deu'],
'os-detalhe:2:diagnostico':['qual o diagnóstico','e o laudo'],'os-detalhe:2:solucao':['qual a solução','o que foi feito'],'os-detalhe:2:garantia':['e a garantia','tem garantia','ela está na garantia'],'os-detalhe:2:previsao':['qual a previsão de entrega','qual o prazo','quando fica pronto'],'os-detalhe:2:entrada':['quando entrou','que dia chegou','há quantos dias está aqui'],
'os-detalhe:2:tecnico':['quem é o técnico','quem está fazendo'],'os-detalhe:2:pagamento':['qual a forma de pagamento','como ele pagou','já foi pago'],'os-detalhe:2:aparelho':['qual é o aparelho','qual a marca','qual o modelo dele'],'os-detalhe:2:status':['qual o status','como ela está','já está pronta'],'os-detalhe:2:acessorios':['quais os acessórios'],'os-detalhe:2:senha':['qual a senha'],
'cliente-detalhe:2:':['qual o endereço dele'],'cliente-detalhe:2:ordens':['quais as outras OS dele','o que ele já trouxe','quais as OS desse cliente'],'cliente-detalhe:2:abrir':['abre o cadastro dele','abrir o cadastro do cliente'],
nova:['quais OS estão abertas','qual o defeito da OS 3','qual o telefone da loja','quem está devendo','quanto custa a formatação','qual o valor do carregador','qual o serviço mais feito','quantos clientes temos','cadastrar um cliente','cadastrar uma peça','abrir clientes','abrir peças','OS do João','o notebook do João está pronto','qual a última OS','quais aparelhos estão prontos','tem SSD no estoque','relatório mensal','quero o cupom','imprimir a etiqueta','OS aguardando cliente','qual o telefone do João','quanto entrou hoje','que horas são','que dia é hoje','o que está em falta no estoque','nova OS','muda o status para finalizado','tem alguma OS atrasada','abrir o painel','quem é o usuário logado']});
globalThis.location={hash:'#/'};
roda('OS aberta e relida',mem(aberta,{id:'os-numero',args:{}},'#/ordens/2'),{'os-detalhe:2:':['leia','releia','lê a tela','leia o que está na tela']});
roda('lista',mem(listaOS,{id:'abertas',args:{}}),{'os-detalhe:6:defeito':['qual o defeito da segunda','e o problema da segunda'],'os-detalhe:5:':['me fala da primeira','detalhes da primeira'],'os-detalhe:7:cliente':['quem é o cliente da terceira'],escolher:['qual o defeito','quem é o cliente'],ler:['releia','leia a lista','lê tudo'],voltar:['volta','volta para a lista'],nova:['quais aparelhos estão prontos','qual o defeito da quarta']});
{const m=mem(listaOS,{id:'abertas',args:{}});C.lembrar(m,{texto:'x',para:'/ordens/6',assunto:{os:6}},{id:'os-detalhe',args:{id:6}});roda('lista, depois uma OS',m,{'os-detalhe:6:garantia':['e a garantia dela'],'os-detalhe:7:defeito':['e o defeito da terceira'],'os-detalhe:5:':['e da primeira','me fala da primeira'],'os-detalhe:6:':['me fala dela','me fala sobre essa OS'],voltar:['voltar para a lista']})}
{const m=mem(numOS,{id:'os-detalhe',args:{id:2,topicos:['defeito']}});t++;const r=C.seguir(E.preparar('e da OS 5'),m);if(r?.args?.n!==5||r.args.topicos[0]!=='defeito'){e++;console.log('E DA OS 5',JSON.stringify(r))}}
{const m=mem(aberta,{id:'os-numero',args:{}},'#/ordens/2');globalThis.location={hash:'#/ordens/9'};roda('clicou em outra OS',m,{'os-detalhe:9:defeito':['qual o defeito']});globalThis.location={hash:'#/'}}
roda('cliente',mem({texto:'a',para:'/clientes/4'},{id:'telefone',args:{nome:'teste dois'}}),{'cliente-detalhe:4:':['qual o telefone dele','e o endereço dele'],'cliente-detalhe:4:ordens':['quais as OS dele'],'telefone:teste um:':['e o do teste um','e o teste um']});
roda('dinheiro',mem({texto:'a',valores:[{rotulo:'Entrou',valor:'R$ 10,00'}],para:'/relatorios'},{id:'dinheiro',args:{p:{tipo:'mes'}}}),{'dinheiro:hoje:':['e hoje'],'dinheiro:ontem:':['e ontem'],'dinheiro:mes:':['e no mês passado','e em novembro'],ler:['releia'],nova:['quantas OS entraram hoje']});
roda('produto',mem({texto:'a',itens:[]},{id:'produto',args:{termo:'ssd',preco:true}}),{'produto:memoria ram:':['e a memória RAM'],nova:['e quem está devendo']});
roda('nada antes',{},{nada:['releia','leia'],qualOS:['qual o defeito','qual o diagnóstico da OS','o que tem na OS'],nova:['quem é o cliente','qual o valor','peças','serviços']});
{const m=mem({texto:'De qual OS?',pergunta:true});m.espera=['defeito'];for(const[f,n]of[['67',67],['a 67',67],['OS 12',12],['vinte e três',23]]){t++;const r=C.seguir(E.preparar(f),m);if(r?.args?.n!==n||r.args.topicos[0]!=='defeito'){e++;console.log('QUAL OS',f,JSON.stringify(r))}}}
{t++;const l=C.leitura({texto:'O que tem:',fala:'OS 3. Status: Aberto. Cliente: Fulano.',valores:[{rotulo:'Status',valor:'Aberto'},{rotulo:'Cliente',valor:'Fulano'}]},'tudo');if(l.split('Aberto').length!==2){e++;console.log('LEU DUAS VEZES',l)}}
// Dinheiro e telefone nunca saem na leitura
for(const r of [{texto:'Dinheiro:',fala:'Os valores estão na tela.',valores:[{rotulo:'Entrou',valor:'R$ 1.234,00'}]},{texto:'Fulano: (86) 99999-1234',fala:'O telefone está na tela.'},{texto:'a',itens:[{titulo:'SSD',detalhe:'Peças · R$ 99,00 · 2 em estoque'},{titulo:'Y',detalhe:'(86) 99999-1234'}]},{texto:'x',valores:[{rotulo:'Endereço',valor:'Rua Z',oculto:true}]}])for(const modo of ['igual','tudo']){t++;const l=C.leitura(r,modo);if(/R\$|9999|Rua Z|1\.234|99,00/.test(l)){e++;console.log('FALOU SEGREDO',modo,l)}}
for(const f of FICHAS)if(!VARIACOES[f.id]&&f.exemplos.length&&!['tela','os-numero','os-detalhe','imprimir','produto','os-cliente','telefone','cliente'].includes(f.id))console.log('SEM VARIACOES:',f.id);
for(const[id,fs]of Object.entries(casos))for(const f of fs){t++;const r=E.acharFicha([f],FICHAS);if((r?.ficha.id||'nada')!==id){e++;console.log('ERRO',f,'=>',r?.ficha.id,JSON.stringify(r?.args),'esperado',id)}}
for(const f of FICHAS)for(const x of f.exemplos){t++;const r=E.acharFicha([x],FICHAS);if(r?.ficha.id!==f.id){e++;console.log('EXEMPLO',x,r?.ficha.id)}}
console.log(t,'frases',e,'erros');
for(const f of ['hoje','ontem','esta semana','mês passado','dezembro','este ano','semana passada','novembro','janeiro'])console.log(f,JSON.stringify(E.periodoFalado(E.preparar(f))));
for(const f of ['o notebook do João está pronto?','tem carregador de notebook','quantos SSD tem no estoque','quanto custa a formatação','OS-2026-0067','OS cento e dois'])console.log(f,JSON.stringify(E.acharFicha([f],FICHAS).args));
await s.close(); process.exit(e ? 1 : 0);
