# Sistema de OS · Deltatechphb

> ## ✝ Só Deus sabe de todas as coisas.
> ## Nossa total esperança e confiança é só nELE.
>
> As previsões deste sistema são apenas para controle.
> Quem sabe como será cada mês é Deus.
> Mantenha esta frase em destaque no README, aqui e no topo de `src/servidor/previsao.js`. Nas telas do sistema ela **não** aparece mais: o dono pediu para tirar em 27/12/2026 (9.6). O versículo do dia continua no Painel.
>
> No topo do Painel, acima de "Ordens por Mês", aparece o **versículo do dia** (`src/utils/versiculos.js`).
> - A lista tem **1093 versículos** de incentivo em `src/utils/versiculos-bpm.json`, tirados da Bíblia Portuguesa Mundial (domínio público, baixada de bible-api.com).
> - O sorteio é diário: a lista é embaralhada e não repete nenhum versículo até passar por todos. O primeiro ciclo vai de 22/12/2026 até dezembro de 2029; depois a lista é embaralhada de novo.
> - O versículo muda à meia-noite e é o mesmo em todos os aparelhos.
> - O arquivo só carrega quando o Painel abre. Para trocar um versículo, edite o JSON (`t` = texto, `r` = referência).

---

## O que é

Sistema de ordens de serviço que roda **no navegador**, sem servidor:
- React + Vite + Tailwind.
- As rotas do antigo servidor Node rodam dentro do navegador, em `src/servidor/`, com SQLite via sql.js.
- Os dados ficam no repositório **privado** `erodriguesphb/sistema-os-dados`. Eles **não** são criptografados lá: quem tiver a chave ou a conta do GitHub lê tudo. Só a página do cliente é trancada.
- Cada push para a `main` **publica o site na hora** no GitHub Pages (`.github/workflows/publicar.yml`). Peça "pode publicar" ao dono antes de cada push e depois confira com `gh run watch`.

**Versão do sistema (regra do dono em 22/12/2026):** o menu mostra o selo **"Versão X.Y"** ao lado de "Versão Online" (`src/components/SeloVersao.jsx`). O número fica em `src/versaoSistema.js`. **Toda mudança publicada sobe a versão em 0.1** (7.0 → 7.1 → 7.2…). A revisão geral de erros de 22/12/2026 é a Versão 7.0.

**Aviso de versão nova** (`src/components/AvisoVersaoNova.jsx`):
- Cada build grava `versao.json` no site (`vite.config.js`, constante `__VERSAO__`).
- Os aparelhos com o sistema aberto conferem esse arquivo a cada 20 segundos, ao trocar de tela, ao voltar para a aba e quando a internet volta (12.3; antes era 1 minuto). Clicar no selo "Versão X.Y" do menu procura na hora. Se a versão mudou, aparece o aviso "Nova versão do sistema disponível".
- "Atualizar agora" grava o banco (`salvarAgora`), sincroniza com o GitHub e recarrega a página. "Depois" volta a avisar em 10 minutos, mas uma versão ainda mais nova avisa na hora.
- No `npm run dev` o aviso fica desligado. Para testar, use `npx vite preview --port 4173`, rode `npm run build` de novo e volte para a aba.

Para testar localmente:
- Rode `npm run dev` (porta 5174). Fica sem GitHub, com o banco de teste da semente.
- Entre com o login `admin@local` (as senhas de teste estão em `src/servidor/semente.js`).
- Os dados reais não abrem aqui. Para conferir números reais, peça ao dono o CSV de Relatórios → Exportar Excel ou um print.

> **Este repositório é público.** Nunca escreva aqui (nem no código, nem em commit) nome, telefone, documento ou situação de cliente, nem valores da loja. Cite só o número da OS. O que for da loja vai em `CLAUDE.local.md`, que fica só neste computador.

## Mês da loja: do dia 22 ao dia 21

O aluguel é pago no dia 22. Por isso o "mês" da loja vai do **dia 22 ao dia 21** e leva o nome do mês em que termina:
- 22/11 a 21/12 = **Dez**;
- 22/12/2026 a 21/01/2027 = **Jan/2027**, e o ano novo da loja começa em 22/12.

Vale em **todo o sistema** desde 21/12/2026:

| Onde | O que segue o mês da loja |
|---|---|
| Painel | Lista "Ordens por Mês", cartão "Líquido do mês" e a janela do líquido (`Dashboard.jsx`, `CaixaMesModal.jsx`, rota `/relatorios/dashboard` e `/relatorios/caixa-mes`) |
| Gráfico "Entrada de OS por Mês" | Padrão "Mês da loja (22→21)", com botão para "Calendário" (`GraficoOSPorMes.jsx`, rota `/relatorios/os-por-mes?modo=`) |
| Relatórios | Atalhos Mês, Trimestre e Ano; meta do mês; ponto de equilíbrio; contas fixas; aba Evolução (`Relatorios.jsx`, rotas `/periodo` e `/evolucao`) |
| Cupons → Desempenho | Atalhos "Este mês (22→21)" e "Este ano" (`Cupons.jsx`) |

Na lista "Ordens por Mês", os anos da loja que já terminaram ficam recolhidos num tópico só ("2026"), com os meses dentro (9.5). O ano atual mostra os meses direto.

**Contas fixas (aluguel e luz) só contam a partir de 22/10/2026** (`INICIO_LOJA`, regra do dono em 27/12/2026, versão 10.0): cada mês da loja entra inteiro. Um período que começa antes vale como se começasse em 22/10. Vale no Resumo (`despesasFixas`) e na Evolução.

O período "Personalizado" continua livre. Escolher de 1º ao último dia do mês ainda ativa a meta e o ponto de equilíbrio.

**Para qualquer regra nova de "mês", use as funções prontas:**
- `periodoDe`, `limitesPeriodo`, `sqlPeriodo(col, 'ciclo')` e `mesDaLojaDoIntervalo` em `src/servidor/previsao.js`;
- `chaveMesLoja`, `infoMesLoja`, `somarMesLoja` e `dataLocal` em `src/utils/mesLoja.js`.

`data_entrada` é gravada em **UTC**. Converta para a hora local antes de decidir o dia, como fazem `dataLocal()` e o `'localtime'` do SQL.

## Loja e horário

- **Entrada no ponto atual:** 22/10/2026 (`INICIO_LOJA`). As OS de antes (abr, mai e 1º a 21/10) ficam como histórico. O gráfico marca "Loja aberta 22/10".
- **Horário:** segunda a sexta das 8:30 às 12 e das 14 às 18, sábado das 9:30 às 14:30 (corrigido pelo dono em 26/12/2026), domingo fechado.
- **O tempo das OS só corre com a loja aberta** (8.7, `src/utils/horarioLoja.js`): domingo, feriado, noite e almoço não contam. Vale para a linha do tempo da OS, os avisos do cartão ("X dias na loja", "sem resposta há", "pronto há") e os tempos da aba Operacional e de Equipamentos. 1 d = 7h30 de loja aberta. Garantia, prazo de pagamento, selos e clientes sumidos seguem em dias corridos.

## Espera do cliente (Versão 8.8, 26/12/2026)

Caso que originou: OS-2026-0032 (o cliente nunca trouxe a tela). O tempo em **Aguardando cliente** é do cliente, não da loja (`src/utils/esperaCliente.js`, SQL em `src/servidor/espera.js`).
- Sai do tempo médio de reparo, do tempo das outras etapas e do alerta de OS parada. Relatórios → Operacional tem a lista própria "Esperando o cliente".
- Na Linha do tempo da OS dá para informar **desde quando** espera, se o status foi mudado depois (tabela `os_espera_cliente`, rota `PUT /ordens/:id/espera-cliente`). O histórico de status não é alterado.
- Use as funções SQL `dias_reparo` e `dias_loja_sem_espera` em qualquer tempo novo da loja.

## Selos de pagador (`src/servidor/selosClientes.js`)

- **Excelente pagador:** pagou na hora da entrega.
- **Cumpre o que promete:** pagou até a data que prometeu.
- **Pagou com atraso** (chamava "Mau pagador" até a 10.9; no código continua `mau`): 5 dias ou mais de atraso (pago ou ainda devendo). Só sai depois de 3 pagamentos seguidos em dia.
- Pagou de 1 a 4 dias atrasado: perde o selo bom e fica sem selo.

**O atraso conta do 1º prazo que venceu sem pagamento** (regra pedida pelo dono em 21/12/2026).
- Se a loja só deu um novo prazo depois que o anterior já tinha passado, a promessa foi quebrada e o novo prazo não apaga o atraso. A tela mostra esse prazo em vermelho, como "não cumprido".
- Adiar o prazo antes de vencer, ou corrigir a data no mesmo dia, não conta como promessa quebrada.

**Os selos não ficam gravados.** Eles são calculados na hora, a partir das OS, sempre que uma tela abre (lista de Clientes, Nova OS, tela da OS e cadastro do cliente). Por isso, uma regra nova vale na hora para todos os clientes, antigos e novos.
- Só a escolha manual do Administrador fica gravada, na tabela `cliente_selos`. Os pagamentos que vierem depois dela continuam mudando o selo normalmente.
- Bancos antigos só aceitavam 'mau', 'bom' e 'nenhum' nessa tabela. `corrigirTabelasAntigas()`, em `banco.js`, ajusta isso ao abrir o sistema, para o botão "Excelente pagador" funcionar.

## Previsão de entrada de OS (`src/servidor/previsao.js`)

Usa um modelo Gamma-Poisson bayesiano, o padrão para prever contagens com pouco histórico:
1. **Calendário:** feriados nacionais, os da Páscoa (Carnaval, Sexta-feira Santa, Corpus Christi pela metade) e o Dia do Piauí (19/10). As vésperas 24/12, 31/12 e quarta de cinzas valem meio dia.
2. **Dia da semana:** parte do horário (sábado ≈ 0,67 de um dia de semana) e aprende com o histórico quanto cada dia rende.
3. **Ritmo:** OS por dia útil, com "esquecimento" de meia-vida de 42 dias. Aprende só a partir de 22/10/2026.
4. **Faixa:** 80% de chance de cair dentro, considerando a variação do dia a dia e o pouco histórico.
5. **Auto-avaliação:** refaz a previsão que teria feito no meio de cada mês passado e mostra o erro médio.

A rota `/relatorios/os-por-mes` monta tudo a partir das OS por dia, em `previsaoOS()` dentro de `src/servidor/rotas/relatorios.js`.

## Relatórios: conferência e planilha

Os números conferidos da loja ficam em `CLAUDE.local.md`, que não vai para o GitHub.

**Exportar Excel:** desde 21/12/2026 os valores (forma, desconto, total, custo e lucro) aparecem **só nas OS pagas**. As OS não pagas mostram o valor em "Previsto (não pago)", e as canceladas e sem reparo sem análise ficam em branco. Assim, somar as colunas no Excel bate com o relatório.

## OS "Sem reparo" e o dinheiro (regra do dono em 22/12/2026)

- "Sem reparo" conta como OS **concluída** (o aparelho voltou para o cliente), mas **não entra no dinheiro pelo valor da OS**.
- O único dinheiro de uma OS sem reparo é o **"Cobrado pela análise"** (tabela `os_analise_cobrada`, cartão `AnaliseSemReparo.jsx` na tela da OS, rota `PUT /ordens/:id/analise`). Começa em R$ 0,00. Não tem custos.
- Em `rotas/relatorios.js`: `sqRecebido` (Entregue = valor total; Sem reparo = análise), `RECEBEU` (o que conta como pago) e `PAGA` (só Entregue, para custos, peças e desconto). Use esses nomes em qualquer soma nova de dinheiro.
- O recibo de uma OS sem reparo mostra só a análise. Os selos de pagador só contam sem reparo como pagamento se a análise foi cobrada.
- Caso que originou a regra: OS-2026-0053. O cliente pagou, o aparelho voltou com o mesmo defeito, virou Sem reparo e a loja **devolveu tudo**. Análise = R$ 0, então não conta em mês nenhum.
- Quando um aparelho entregue volta com o mesmo defeito, o melhor é abrir uma **OS nova marcada como retorno em garantia**, e não reabrir a OS paga. Assim o pagamento antigo e o retorno ficam separados.

## Comprovantes, etiqueta e retorno em garantia (21/12/2026)

- **QR Code do acompanhamento:** o link da OS (`linkDaOS` em `src/servidor/linkStatus.js`) sai como QR Code:
  - no cupom térmico (prévia, impressão pelo sistema e Bluetooth; na térmica vai como imagem `GS v 0`, método `qr()` em `src/utils/escpos.js`);
  - no topo da impressão A4 (`OSImpressao.jsx`).
  - O QR é gerado por `src/utils/qrcode.js` (pacote `qrcode-generator`, MIT). Se a OS não tem link (cancelada, vencida ou sem a chave do link), o QR simplesmente não aparece.
- **Cupom térmico = comprovante de entrada** (pedido do dono em 21/12/2026): serve só para o cliente provar que deixou o aparelho. Mostra loja, nº da OS, entrada, previsão, cliente, aparelho (S/N, IMEI, acessórios), problema relatado e QR Code. A frase "Guarde este comprovante…" foi tirada a pedido do dono (8.6). **Não mostra** técnico, solução, peças, valores, pagamento nem garantia. Vale para a prévia, a impressão pelo sistema, o Bluetooth e o texto do WhatsApp. O comprovante de pagamento continua sendo o "Imprimir Recibo".
- **Página do cliente (link de acompanhamento):** mostra problema relatado, diagnóstico técnico e, quando preenchida, a **solução aplicada** (campo `solucao` da OS, enviado em `montarConteudo()` de `linkStatus.js` e mostrado em `src/status/pagina.js`).
  - O GitHub Pages deixa o navegador guardar `status.html` por até 10 minutos. Por isso a página do cliente confere `versao.json` ao abrir e a cada 10 minutos; se mudou, renova a cópia e recarrega uma vez.
  - Se o reenvio das páginas falha (por exemplo, logo depois de outro reenvio), o sistema tenta de novo sozinho em 1 minuto. Antes ele só tentava na próxima gravação, e a página do cliente ficava desatualizada.
  - **Tempo até o cliente ver a mudança** (medido em 22/12/2026): o sistema reenvia a página uns 8 s depois de salvar. A página do cliente lê pela API do GitHub, que entrega o dado novo na hora, e confere a cada 20 s nos 5 primeiros minutos (e ao voltar para a aba), depois a cada 2 min.
  - Limite: sem login, a API do GitHub aceita **60 consultas por hora por rede**, e a resposta "não mudou" (304) também conta. Muitos testes no Wi-Fi da loja gastam esse limite; aí a página cai no `raw.githubusercontent`, que mostra o dado de até 5 min atrás (ele ignora `?t=`). Não aumente a frequência sem levar isso em conta.
- **Data de entrada na Nova OS** (11.7): aparece só para leitura, porque é gravada sozinha. Sem ela, a entrada era digitada na Previsão de entrega (caso: OS-2026-0067).
- **Etiqueta do aparelho:** botão "🏷️ Etiqueta" na tela da OS (`OSEtiqueta.jsx`, `buildEtiqueta` em `escpos.js`). Nº da OS grande, cliente, aparelho, entrada e QR Code, na mesma bobina do cupom. O QR Code (11.4, no lugar do código de barras) abre a OS **no sistema**, com login (`src/utils/linkEtiqueta.js`, rota `#/etiqueta/:numero`, `AbrirEtiqueta.jsx`); não é o link do cliente. Sem a previsão de entrega (11.6). **Sem telefone e sem senha**, porque fica à vista.
- **Retorno em garantia** (`src/servidor/garantia.js`, tabela nova `os_retornos_garantia`, ligação na `LIGACOES` do `sincronizar.js`):
  - Em garantia = OS Entregue ou Aguardando pagamento com saída há até 90 dias.
  - Nova OS: se o cliente tem OS na garantia, aparece o aviso para marcar "É retorno da OS-X". Marcar já escolhe o mesmo aparelho.
  - Botão **"Retorno em garantia"** no topo da Nova OS (22/12/2026): lista as OS na garantia de todos os clientes, com busca por nº, cliente ou aparelho. Escolher uma já preenche o cliente, o aparelho e a ligação (rota `/ordens/garantias-ativas?todas=1`).
  - Tela da OS: a OS nova mostra "Retorno em garantia da OS-X" (com técnico e serviço feito, e opção Desmarcar); a original mostra "Este aparelho voltou em garantia". Uma OS aberta sem marcar pode ser marcada depois.
  - Relatórios: cartão "Retornos em garantia" com quantidade, entregues no período, **taxa de retorno** (retornos ÷ entregues) e retornos por técnico do serviço original.
  - **Retorno não entra no "Total de OS"** (regra do dono em 22/12/2026): o total conta só OS novas, e os retornos têm contador próprio. Vale para:
    - Painel: cartão "Total de OS" e cartão novo "Retornos em garantia" (todos os tempos);
    - Relatórios: cartões "Total de OS (novas)" e "Retornos em garantia" (com comparação ao período anterior; subir fica em vermelho). A "Taxa de conclusão" também conta só as novas;
    - Gráfico "Entrada de OS por Mês" e a previsão: retorno não é procura nova.
    - Use a condição `RETORNO` de `rotas/relatorios.js` em qualquer contagem nova de OS.
  - Só aceita ligar a uma OS do mesmo cliente que estava na garantia no dia da entrada.
  - Foi feita como tabela nova (e não coluna nova) para não quebrar a sincronização com aparelhos ainda na versão antiga.

## Cartão de OS na visão em blocos (Versão 7.5, 22/12/2026)

`src/components/OSCartao.jsx`, usado no Painel ("Ordens por Mês" → botão de blocos). Branco e compacto, escolhido pelo dono depois de recusar o estilo ingresso e o metalizado:
- foto do cliente com ponto na cor do status, etiqueta do status e número curto da OS numa **placa prateada metalizada** (`.os-placa-metal` em `index.css`, Versão 7.7);
- aparelho com ícone pelo tipo e o defeito relatado. Ícones em `src/utils/iconeAparelho.jsx` (Versão 8.2):
  - o ícone é adivinhado pelo nome do tipo (`REGRAS`, sem acento e sem maiúsculas): CPU/Desktop = gabinete, PS2/PS4/Xbox = controle, Roteador/ONT = roteador etc. Se o tipo não ajuda, tenta pela marca e modelo; senão, chave inglesa;
  - ao criar um **Novo tipo** na Nova OS, aparece a escolha do ícone (já vem marcado o adivinhado). O escolhido fica em `configuracoes` chave `tipos_equipamento_icones` (`{ "Nome": "chave" }`) e vale antes do adivinhado;
  - para um tipo novo cair sozinho no ícone certo, acrescente a palavra em `REGRAS`;
- barra de 4 etapas (Entrada, Bancada, Pronto, Entregue) na cor do status;
- aviso de prazo (`avisoDaOS`): no prazo/atrasada pela previsão de entrega, "sem resposta há X dias" (aguardando cliente), "pronto há X dias · avisar" (finalizado), data prometida de pagamento, "Garantia DD/MM" (entregue; o selo "🛡 X dias" ao lado do status continua).
- **Cores dos status** (aprovadas pelo dono, Versão 7.6): uma cor só para cada status. Orçamento cinza com contorno, Aberto azul, Em andamento violeta, Aguardando peça **marrom**, Aguardando cliente rosa, Finalizado turquesa, Aguardando pagamento amarelo, **Entregue verde cheio** e **Sem reparo grafite cheio** (letra branca, os dois de destaque), Cancelado vermelho. Ficam em `.badge-*` (`src/index.css`), no `COR` do `OSCartao.jsx` e no `ST` de `src/status/pagina.js` (página do cliente). "Ativo" e "Administrador" usam `.badge-ativo` e `.badge-admin`.
- A rota `/relatorios/dashboard` manda também `data_previsao`, `data_pagamento_prometida` e `status_desde` (último registro do histórico de status).

## Revisão geral de erros (Versão 7.0, 22/12/2026)

Regras novas que valem daqui em diante:
- **Estoque** (`ordens.js`, `moverEstoque` / `estoqueAoMudarStatus`): a peça sai do estoque enquanto a OS a usa. **Cancelado e Sem reparo devolvem as peças**; Reabrir tira de novo. O estoque pode ficar **negativo** (mostra falta de peça), em vez de travar em zero e inventar peça.
- **Cupom** usado numa OS que termina **Sem reparo** volta a valer (como no cancelamento). "Concluídas" no Desempenho dos cupons = só Entregue.
- **Relatórios:** "Total de OS", "Retornos" e "Taxa de conclusão" contam pela **data de entrada** (igual ao gráfico). O dinheiro e "Pagas" contam pela data do pagamento. "Pagas" = recebeu dinheiro (valor > 0). O Excel mostra "Desconto (com cupom)".
- **Selo de pagador:** só conta como pago quando sai de "Aguardando pagamento" para Entregue (ou Sem reparo com análise cobrada). Voltar para "Em andamento" não é pagamento.
- **Várias abas** (10.7): o banco e a base da sincronização são gravados juntos, num registro só (`copia`, em `banco.js`), e cada aba usa a base dela. Nunca separe os dois: uma aba antiga gravava o banco velho com a base nova e desfazia no GitHub o que já estava salvo.
- **Tabela nova** (12.8): ao abrir, `iniciarBanco` tira da base da sincronização as tabelas que acabou de criar. Sem isso, um aparelho que vinha de versão antiga achava que a tabela vazia era "apagado aqui" e apagava as linhas em todos (28/12/2026, as 16 fotos das peças). Não tire essa parte.
- **Envio com resposta perdida** (12.9): o envio fica guardado em `base.talvez` antes de mandar. Na rodada seguinte, `contem` pergunta ao GitHub se ele chegou; se chegou, vira a base, mesmo que outro aparelho já tenha gravado depois. Sem isso, a baixa do estoque contava em dobro. O banco também é gravado ao sair do aplicativo (`visibilitychange`), por causa do celular e do iPad.
- **Sincronização:** um aparelho em versão antiga não apaga mais as tabelas que ele não conhece (`juntar` em `sincronizar.js`). Tabelas com uma linha por OS (`os_analise_cobrada`, `os_retornos_garantia`, `cupom_usos`) ficam só com a mais recente se dois aparelhos gravarem juntos.
- **Data de saída** digitada é gravada em UTC, e `garantia.js` lê os dois formatos (com e sem "Z").
- **Usuários:** e-mail sem diferença de maiúsculas, e o sistema não deixa ficar sem administrador ativo.
- **Produtos:** editar o produto só troca o estoque se o número foi mudado no formulário.
- **Impressão A4 e Recibo:** textos escapados (`src/utils/escaparHtml.js`). Valores em dinheiro digitados usam `lerNumeroBR` (`src/utils/numeroBR.js`).
- **Nova OS:** falha nas fotos não cria OS repetida; máximo de 3 fotos; "Equipamento existente" volta a listar os aparelhos do cliente.
- **Página do cliente:** nos primeiros 10 minutos, se a OS ainda não foi publicada, mostra "Preparando o acompanhamento…" e continua tentando.
- **Trocar o cliente da OS:** o aparelho vai junto para o novo cliente (ou é copiado, se tiver outras OS) e a ligação de garantia sai.

Ficou de fora, por ser de arquitetura: as permissões valem só dentro do navegador. Quem sabe usar as ferramentas do navegador num aparelho conectado consegue se passar por administrador. Para a loja, isso só importa se alguém da equipe não for de confiança.

## Orçamento com valores (Versão 8.3, 26/12/2026)

- Em **Orçamento**, peças, serviços, mão de obra e desconto são editáveis e ficam gravados: são a proposta para o cliente. Antes tudo ficava travado e zerado ("GRÁTIS").
- Orçamento não entra no caixa: os relatórios só somam OS Entregue (e a análise de Sem reparo).
- **Enviar orçamento pelo WhatsApp** (8.4): botão junto do total em Orçamento e Aguardando cliente; abre a mensagem com itens, total, prazo e validade, e salva a OS.
- **"Enviei o orçamento"** (17.0, no alto da OS ou junto do total; `OrcamentoEnviado.jsx`, tabela `os_orcamento_enviado`, rota `PUT`/`DELETE /ordens/:id/orcamento-enviado`): grava valor, dia e quem enviou, uma linha por OS. Abrir o WhatsApp não marca sozinho, só destaca o botão. Se o total muda depois, avisa para enviar de novo.
- A impressão A4 sai com "TOTAL DO ORÇAMENTO" e o valor. O cupom de desconto só pode ser aplicado depois da aprovação.
- A peça colocada no orçamento sai do estoque (como em qualquer OS não cancelada) e volta se a OS for cancelada.

## Análise Técnica e taxa de bancada (Versão 8.4, 26/12/2026)

Fluxo do dono: conversa com o cliente, avisa da taxa, o cliente concorda e só então leva o aparelho. A OS já nasce marcada.
- **Nova OS e tela da OS:** "Orçamento gratuito" (padrão) ou "🔬 Análise Técnica" com taxa de R$ 50,00, que pode mudar por OS (`AnaliseTecnica.jsx`). Marcar = cliente avisado e de acordo; grava data e quem marcou.
- **Aprovou e teve reparo:** a taxa **já está incluída** no total (reparo de R$ 150 = paga R$ 150). O sistema não soma nem desconta.
- **Não aprovou, cancelou ou sem reparo:** paga só a taxa. Ao fechar, a janela obriga a escolher "Recebi a taxa" (com a forma de pagamento) ou "Dispensar". Cancelou antes de começar a análise: dispensar.
- **Retorno em garantia** nunca tem taxa. Não dá para cobrar mais do que a taxa combinada.
- **Dados:** taxa combinada na tabela `os_taxa_bancada`; taxa recebida em `os_analise_cobrada` (a mesma do Sem reparo). OS cancelada só conta no dinheiro com as duas (`TAXA_CANCELADA` em `rotas/relatorios.js`). Reabrir apaga a taxa recebida.
- **Textos do cliente** só em `src/utils/taxaBancada.js`: cupom térmico (única exceção à regra de não mostrar valores), folha A4, recibo, WhatsApp e página do cliente. O cupom tem a opção "Via da loja", com linha de assinatura.
- **Textos curtos** (pedido do dono, 8.5): folha com o mínimo de informação. A taxa cabe em duas linhas e as condições do orçamento em uma. Orçamento ainda sem valor mostra "A definir", nunca R$ 0,00. No cupom térmico a taxa ocupa 4 linhas, e a "Via da loja" sai sem logo, contatos, QR Code e rodapé para economizar bobina.
- **CDC:** aviso antes do serviço (arts. 6º, III, e 46), orçamento detalhado e validade de 10 dias (art. 40), nada sem autorização (art. 39, VI). Não mude os textos sem levar isso em conta.

## Gravação da OS sem perder dados (Versão 9.0, 27/12/2026)

- **Outro aparelho mudou a OS:** a tela manda junto a versão que tinha aberto (`_base`) e o `PUT /ordens/:id` recusa (409) se algo mudou depois. Sem texto pendente, a tela se atualiza sozinha; com texto pendente, aparece o aviso para juntar as duas versões. Lista de campos comparados em `src/utils/edicaoOS.js`: **todo campo novo editável na OS precisa entrar em `CAMPOS_OS`**.
- Na tela da OS, grave sempre por `gravar()`. Depois de uma ação que grava à parte (reabrir, retorno em garantia), use `recarregarMantendo()`, e não `load()`, para não apagar o que ainda não foi salvo.
- **Item lançado como peça por engano** (10.6, `CorrigirItem.jsx`, rota `PUT /ordens/:id/itens/:itemId/servico`): só Administrador, só OS entregue. Vira serviço sem reabrir; valor, data do pagamento e estoque não mudam, e o motivo fica no histórico da OS. Só para erro de lançamento: peça vendida sem nota de compra continua peça. Caso que originou: OS-2026-0026 (regravação).
- **Data de saída** (9.7): só aparece na tela da OS depois que o aparelho saiu (`COM_SAIDA`). Ao entregar ou devolver, a janela de confirmação aceita outra data; em branco vale o momento atual. A Previsão de entrega aparece sempre.
- **Forma de pagamento obrigatória** (9.8, regra do dono em 27/12/2026): uma OS com valor só vira Entregue com a forma informada, na janela de confirmação e no servidor. Vale também para a análise e a taxa de bancada recebidas. OS sem valor (garantia) e "Aguardando pagamento" não pedem.
  - OS já fechadas sem a forma: aviso na tela da OS e lista em Relatórios → Resumo (`FormaPagamentoFaltando.jsx`, rota `PUT /ordens/:id/forma-pagamento`). Completa **sem reabrir**, porque reabrir mudaria a data do pagamento.
  - "Pix / Dinheiro em espécie" saiu das opções (9.9): Pix e Dinheiro ficam separados. As OS antigas com ela viram "Pix" sozinhas ao sincronizar (`corrigirFormaPagamento` em `sincronizar.js`).
- Campo apagado fica vazio de verdade. Se não pode ficar vazio (tipo do aparelho, data de saída), o sistema **avisa** em vez de voltar o valor antigo calado.
- Senha, carregador e observação do aparelho aparecem na tela da OS, mas **nunca** nas impressões, na etiqueta nem na página do cliente.
- Trocar Serviço ↔ Peça num item limpa o item escolhido (os códigos são de listas diferentes).

## Dados seguros e datas do fechamento (Versão 10.8, 27/12/2026)

- **"Sincronizado" só aparece depois de enviar.** `sujo` começa ligado ao abrir e volta a ligar em qualquer falha. Trocar a chave ou desconectar não esquece a base (`sincronizar.js`).
- **Junção de dois aparelhos** em `src/servidor/juntar.js` (só contas, sem banco): campo por campo; o estoque soma as baixas; o mesmo campo mudado nos dois fica com o mais recente, e a OS ganha uma ocorrência (`dois_aparelhos`) dizendo o que conferir. Ao receber, a base passa a ser o que está no GitHub junto com os dados: não separe os dois, senão a baixa do estoque conta em dobro quando o envio falha.
- **Itens da OS mantêm o `id`** ao salvar. Nunca volte a apagar e recriar todos.
- **Data do pagamento** é separada da saída: tabela `os_datas_fechamento`, funções em `src/servidor/datasFechamento.js`. Sem linha na tabela, vale o histórico de status. Reabrir guarda as datas originais, e fechar de novo do mesmo jeito as mantém. "Corrigir datas" (Administrador) muda sem reabrir, com motivo.
- **MEI** conta pela data de saída da OS (`sqDataServico` em `mei.js`). Se passou por "Aguardando pagamento", vale a mais antiga entre a saída e a entrada nesse status, porque nas OS antigas a saída foi trocada pela data do pagamento (caso: OS-2026-0017). Os outros relatórios, pela data do pagamento. Nenhuma das duas aceita dia antes da entrada nem no futuro.
- **Avisos no topo** (`AvisoGravacao.jsx`): não conseguiu guardar no aparelho, e sistema aberto em duas abas.

## Dinheiro, estoque e cupons (Versão 10.9, 27/12/2026)

- **Total da OS:** o servidor sempre refaz a conta, em centavos. OS fechada não muda valor nem itens pelo `PUT /ordens/:id`; só reabrindo.
- **Cupom vale pela regra do dia em que foi aplicado** (`os_cupom_regra`, `regraDaOS` em `cupons.js`). Antes de mudar um cupom, chame `congelarUsos`. OS fechada não aceita aplicar nem tirar cupom. Trocar o cliente da OS tira o cupom que não vale para o novo cliente, com aviso.
- **Presentes** (fidelidade e recompensa): OS de R$ 0,00 não gera. Reabrir a OS pausa os que ainda não foram usados, e entregar de novo os devolve, sem repetir.
- **Excluir OS:** não pode se tem dinheiro (pago ou a receber) nem se outra OS é retorno dela. O número excluído não volta (`os_ultimo_numero_excluido` em `configuracoes`).
- **Excluir cliente:** não pode se um cupom dele foi usado. O cadastro também manda `_base`, como a OS.
- **Reabrir** apaga a análise ou taxa recebida; o valor antigo fica no motivo. Mudar análise já recebida: só Administrador.
- **Técnico não recebe** custos, faturamento nem lucro: o servidor não envia. Campo escondido não pode ser zerado quando ele salva.
- **Contas fixas:** os atalhos Hoje e Semana contam só os dias (a tela manda `tipo=`). Sem isso, o dia 22 descontava o mês inteiro.

## Documentos e o que a lei pede (Versão 11.0, 27/12/2026)

- **Textos da lei só em `src/utils/textosLei.js`** (garantia, retirada, condição da peça, aprovação). A retirada não fala em perda do aparelho nem em cobrar guarda: isso precisa de um advogado.
- **Recibo** só de OS Entregue (ou de análise/taxa recebida), com a data do **pagamento** (`pago_em`); a entrega sai separada.
- **Folha A4** de Sem reparo ou Cancelado: sem itens, garantia nem autorização. Mostra o que foi pago ou "Nada foi cobrado".
- **Peça compatível ou usada** (CDC, arts. 21 e 70): tabela `itens_condicao`. Nos documentos use `nomeItem(item)`, nunca só a descrição.
- **Aprovação do orçamento** (arts. 39, VI e 40): `os_aprovacao`, rota `PUT /ordens/:id/aprovacao`, cartão `AprovacaoOrcamento.jsx`. Avisa se o total mudou depois ou se há peça usada sem autorização; não trava a OS.
- **Lembrete de pagamento** leva razão social, CNPJ e endereço (art. 42-A). Data mais adiante ou sem data usa mensagem própria, nunca "é hoje".
- **Senha do aparelho** some quando todas as OS dele fecham (`src/servidor/senhas.js`), inclusive as antigas. O histórico do repositório de dados ainda guarda as velhas.
- **Promoções:** `cliente_promocoes`; quem disse "Não" não recebe cupom promocional.
- **Garantia** conta por dia local, e o 90º dia ainda vale.

## Acabamento (Versão 11.1, 27/12/2026)

- **Telefone:** use sempre `normalizarTelefone` (`src/utils/telefone.js`). Sem DDD vale 86; dois números no campo, vale o primeiro; vazio = não dá para enviar.
- **Busca de cliente** acha telefone e documento com ou sem pontuação (função SQL `digitos`, registrada em `banco.js`). Cadastro com telefone ou documento repetido avisa antes de criar.
- **Por Dia, Técnicos e Top Clientes:** entradas pela data de entrada, dinheiro e "Pagas" pela data do pagamento (`entradasEDinheiro`). As somas batem com o Resumo.
- **Selo:** apagar a data combinada não apaga o atraso.
- **Desempenho dos cupons:** desconto e faturamento só de OS Entregue.
- **Aparelho que já veio antes:** a Nova OS pergunta os acessórios de agora.
- **Contas fixas:** o valor é descontado mesmo com o lembrete desativado, e conta paga não volta ao mudar o dia.
- **Declaração do MEI:** mostra a mais antiga ainda não entregue; uma atrasada não some na virada do ano.
- **Planilha:** texto que começa com `=`, `+`, `-` ou `@` não vira fórmula, e IMEI/CNPJ sai inteiro.
- **Baixar cópia dos dados** (Sincronização): arquivo SQLite, sem as fotos.

## MEI: teto, declaração e documento do contador (Versão 10.1, 27/12/2026)

Relatórios → botão **"MEI e contador"** (`MeiContador.jsx`, rota `src/servidor/rotas/mei.js`, só Administrador). Regras da lei em `src/utils/mei.js`; se o teto mudar, mude só a tabela `TETOS`.
- **Teto:** R$ 81 mil em 2026, R$ 110 mil em 2027 e R$ 140 mil a partir de 2028 (LC 238/2026 e Resolução CGSN 198/2026). No ano de abertura é proporcional, e o mês da abertura conta inteiro.
- **Ano do MEI = janeiro a dezembro.** É a única parte do sistema que não segue o mês da loja.
- **A receita conta no dia em que o serviço foi entregue** (data de saída), paga ou não. "Aguardando pagamento" já entra. Por isso o total pode ser diferente dos outros relatórios.
- **Datas:** a loja abriu em 22/10/2026 (`INICIO_LOJA`) e o **CNPJ em 24/10/2026** (`ABERTURA_CNPJ` em `src/utils/mei.js`, conferido no Certificado MEI). O teto usa a do CNPJ: em 2026 são 3 meses, R$ 20.250. **O que é de antes de 22/10/2026 não existe para o MEI** (regra do dono em 27/12/2026, versão 10.2). O que entrou em 22 e 23/10 conta, e o documento avisa o contador.
- **Alertas** (`MeiAviso.jsx`, no Painel e nos Relatórios): atenção com 70% ou previsão acima do teto, quase no teto com 90%, passou, passou mais de 20%. **Declaração anual:** aparece em 1º de janeiro, fica laranja nos últimos 31 dias, vermelha depois de 31 de maio, e some ao marcar "já foi entregue".
- **Documento do contador** (`src/utils/documentoMei.js`): comércio (itens "Peça") e serviços separados, já com o desconto dividido, mês a mês, formas, clientes com CNPJ, despesas, pontos a conferir e lista das OS. Também sai em planilha.
- **Relatório Mensal das Receitas Brutas** (10.5): só no documento de 2026, no fim, uma folha por mês já terminado, no modelo oficial (Anexo X da Resolução CGSN 140/2018). Foi revogado a partir de 2027. A nota registrada na OS conta como nota de serviço; as peças ficam como "sem documento fiscal".
- **Teto de 2027 e 2028:** o art. 3º da LC 238/2026 condiciona o aumento à lei orçamentária. Confirmar em janeiro de 2027.
- **Outras receitas** (venda sem OS): tabela `mei_receitas`. Entram só no MEI, não no caixa.
- **Nota para empresa** (10.3, `MeiNotas.jsx`, tabela `os_nota_empresa`): empresa, CNPJ, número e data da nota, uma por OS. O cliente da OS não muda. Caso que originou: OS-2026-0017, no nome da pessoa e com nota para a empresa. No documento sai "Empresa (OS em nome de Fulano)", e as OS de cliente com CNPJ sem nota aparecem nos pontos a conferir.
- **PDF da nota** (10.4, `MeiNotaPdf.jsx`, `src/utils/lerNotaPdf.js`, `src/servidor/notaPdf.js`): o botão "Preencher com o PDF da nota" lê a NFS-e nacional (DANFSe v2.0) no próprio aparelho, mostra o que vai mudar e grava o cadastro da empresa, o cliente da OS, a nota e o que falta em Dados da Empresa.
  - A OS paga não é reaberta, então a data do pagamento não muda.
  - Empresa já cadastrada (pelo CNPJ ou nome): só completa os campos vazios. Se não existe, o cadastro da pessoa de contato vira o da empresa quando ela só trouxe aparelhos da empresa e não tem CPF nem aniversário; senão, cria um novo.
  - O leitor de PDF (`pdfjs-dist`) só é baixado ao escolher uma nota. O repositório do sistema é **público**: nunca coloque nota nem dados de cliente no código.
- **Pix:** não existe limite para MEI. R$ 2 mil (CPF) e R$ 6 mil (CNPJ) por mês são os valores a partir dos quais o banco informa à Receita (IN RFB 1.571/2015, art. 7º; a norma dos R$ 5 mil e R$ 15 mil foi revogada).
- **Nota fiscal em 2027:** cliente com CNPJ exige nota. Para pessoa física, a DASN-SIMEI pode servir como documento fiscal (Resolução CGSN 195/2026, art. 106-C).
- No router do sistema, `router.use()` aceita **uma função por vez**.

## Previsão do tempo (Versão 11.9, 28/12/2026)

- Botão ao lado do relógio (`PrevisaoTempo.jsx`); no celular fica no menu. Clicar abre o painel completo. Dados e contas em `src/utils/tempo.js`, ícones em `IconeTempo.jsx`.
- **Fonte: MET Norway** (api.met.no), sem chave, CC BY 4.0: uso comercial permitido, com o crédito no painel. Não troque pela Open-Meteo grátis, que só permite uso não comercial.
- Não toca no banco nem na sincronização. Busca a cada 30 min, mais ou menos (respeita o `Expires` do serviço, mínimo de 10 min), só com a aba visível. Se falhar, usa a cópia deste aparelho por até 24 h; sem cópia, o botão não aparece.
- É previsão, não medição. O serviço não informa chance de chuva em % para cá, só os milímetros: não invente porcentagem.
- O cartão "Clima" do Painel dos técnicos (busca de cidade, Open-Meteo) foi tirado a pedido do dono (13.0): a previsão ao lado do relógio vale para todos.

## Foto e ilustração das peças (Versão 12.0, 28/12/2026)

- **Sem foto**, o card mostra um desenho adivinhado pelo título (`REGRAS` em `src/utils/iconePeca.jsx`; a ordem importa). Para um nome novo cair no desenho certo, acrescente a palavra lá.
- **Com foto:** `EditarFotoPeca.jsx`, na janela da peça (grava na hora) e no formulário (grava ao Salvar). "Buscar foto" só abre o Google Imagens com o título; a pessoa copia a imagem e cola. No celular dá para tirar a foto.
- O sistema **não escolhe foto sozinho** e não usa busca paga: foto errada faz pegar a peça errada (decisão do dono).
- Tabela nova `produto_fotos`, JPEG de até 480 px. Rotas `GET /produtos/fotos` e `PUT /produtos/:id/foto`. A lista de produtos **não** leva as fotos, porque o menu a pede o tempo todo.

## Aba Loja (Versão 13.4, 01/01/2027)

- Menu entre Peças / Estoque e Cupons: vitrine para **consulta de preço**, com foto. Mesma tela (`Produtos.jsx` com `loja`) e mesmas rotas (`criarRotas` em `rotas/produtos.js`, em `/loja`).
- Tabelas próprias: `loja_produtos` e `loja_fotos`. **Não entra** em relatórios, Painel, sino, MEI nem na lista de peças da OS (pedido do dono).
- **Código interno automático** (13.6, `src/servidor/codigos.js`): `LJ0001` em diante, criado pelo sistema e sem edição. O número é o `id` em `loja_codigos`, o livro de todos os códigos já dados. **Nunca apague linha dessa tabela**: excluir o produto só deixa a linha sem produto, e por isso o número não volta. Dois aparelhos criando juntos: a junção renumera o segundo. Produtos sem código ganham o seu no fim da sincronização (`acertarCodigos`).
- **Peças / Estoque** (15.9): mesmo código automático, `PE0001`, livro `produto_codigos`. A busca das peças olha nome, categoria e código, e Enter com o código inteiro abre a peça. Código de barras (16.0) com as regras da Loja: opcional, em `produtos.codigo`, sem repetir.
- **Marca, modelo e código de barras** (13.5): marca e modelo na tabela `loja_detalhes` (e não em colunas novas, por causa dos aparelhos em versão antiga); o código de barras da embalagem usa `loja_produtos.codigo`, é opcional e não pode repetir. A busca olha nome, marca, modelo, categoria e os dois códigos. **Leitor de mão:** ele digita e manda Enter; na busca, o código inteiro abre o produto, e no formulário o Enter não salva.
- A janela do produto (Loja e Peças) fica na horizontal a partir de 768 px: foto à esquerda, informações à direita (13.7). O formulário de criar e editar também (13.8), e o de cliente (15.8). No celular continua na vertical.
- Usa as permissões de Peças / Estoque (`produtos`). O técnico não vê o custo.

## Venda na Loja (Versão 14.1, 01/01/2027)

- Três caminhos, com ou sem leitor: botão **Vender** no produto, **Venda rápida** (vários itens: leitor, nome ou toque na foto) e **Vendas** (histórico). Telas em `VendaLoja.jsx`, rotas em `rotas/vendas-loja.js` (`/loja/vendas`, montada antes de `/loja`).
- Tabela `loja_vendas`: uma linha por produto, `grupo` = a venda. **Desfazer** marca `desfeita_em` e devolve ao estoque; nunca apague a linha.
- **Desconto** (14.2) em R$ ou % da venda inteira, dividido entre os itens em centavos. Preço cheio, desconto e custo do dia ficam em `loja_venda_valores`; `loja_vendas.valor_unitario` já é com desconto. "Vendas" mostra Bruto, Desconto, Entrou (bruto − desconto) e Líquido (entrou − custo, só Administrador).
- **Cartão "Líquido da Loja"** (14.3, `CartaoVendas`): no alto da aba, só Administrador, pelo mês da loja, no estilo do "Líquido do mês" do Painel. Não soma com o do Painel. Embaixo mostra só "Entrou", já sem o desconto (14.5). Clicar nele abre as vendas; o botão "Vendas" só aparece para técnico, que não vê o cartão (14.4).
- **Ranking** (14.6, `RankingVendas`): cartão "Vendas e ranking", só Administrador. Ordena pela quantidade vendida (empate: o que trouxe mais dinheiro): 1º Diamante, 2º Ouro, 3º Prata, 4º Bronze. Venda = `grupo`; desfeita não conta.
  - **Serviços e Peças / Estoque** têm o mesmo botão (14.7, `RankingOS` em `Ranking.jsx`, rota `/relatorios/ranking-itens`): só OS entregue, pela data do pagamento, igual aos Relatórios. O botão e a janela abrem em "Desde o início" (14.8), e a janela separa por ano da loja (22/12 a 21/12), de 2026 em diante. **Serviço conta uma vez por OS**, não pela quantidade (14.9: 10 ONTs numa OS = 1 reparo); peça e Loja contam por unidade. OS só com mão de obra, sem item, não tem serviço para contar. É diferente do "Usado em N OS", que conta também as abertas.
- **Comprovante de venda** (15.3, `ComprovanteVenda.jsx`, `src/utils/comprovanteVenda.js`): abre ao confirmar a venda e pelo histórico; térmica (sistema e Bluetooth, com a logo) e WhatsApp. **Não é cupom fiscal** e diz isso no papel: nunca tire o aviso nem use o nome "cupom fiscal" (esse depende da SEFAZ, NFC-e). Pagamento, troco, cliente e CPF são opcionais e ficam em `loja_venda_comprovante`. Número `VD-AAMMDD-XXXXX`, tirado do `grupo`. Cliente com CNPJ: a tela lembra que precisa de nota fiscal. Textos em `textosLei.js`. Sem razão social, e-mail, "Guarde este comprovante" e a frase do art. 18 (15.4, pedido do dono).
  - Cliente e CPF/CNPJ procuram no cadastro e se preenchem (15.5, `CampoCliente`); nome fora do cadastro também vale. Mudar o nome apaga o CPF que veio do cadastro. O telefone só aparece na lista de busca, **nunca** no comprovante.
- Sem estoque suficiente avisa e deixa vender assim mesmo (estoque negativo). A conta é sempre do servidor.
- **Fora de relatórios, Painel e MEI** (escolha do dono). Para o MEI, a venda ainda precisa ser lançada em Outras receitas.
- Permissão própria `vendas_loja` (desligada para técnicos até o dono ligar). Quem edita produto também vende e pode dar desconto (o preço só é digitado se o cadastro está zerado). Técnico vê e desfaz só as próprias vendas.

## Aba Serviços (Versão 13.9, 01/01/2027)

- Mesmo padrão da Loja: ícone e cor pelo nome (`REGRAS` em `src/utils/iconeServico.jsx`), janelas na horizontal e filtro por categoria. As categorias são juntadas sem olhar maiúsculas nem acento.
- **Código** `SV0001`, com as regras do da Loja (`codigos.js`, livro `servico_codigos`: nunca apague linha).
- **Usado em N OS:** conta as OS com o serviço, menos orçamento, cancelada e sem reparo. Não é número de relatório.
- Nome repetido só avisa no formulário, não trava.
- **Categoria sempre em maiúsculo** (14.0) em Serviços, Peças e Loja: `categoriaMaiuscula` em `src/utils/categoria.js`, ao gravar e ao ler.

## Ordens de Serviço: em aberto, aparelhos e status (Versão 15.0, 01/01/2027)

- `OSAbertas.jsx`, no alto da tela. **OS em aberto:** o que fazer em cada uma, da mais parada para a mais nova (rota `GET /ordens/abertas`), com WhatsApp. O número é o do Painel (sem as Finalizado); as prontas aparecem à parte.
- **Aparelhos e ranking:** por tipo, marca ou modelo (16.8; o modelo leva a marca junto), pela data de entrada, sem retorno em garantia (rota `GET /ordens/ranking-aparelhos`). Só o Administrador vê (15.6, pedido do dono). "Notebook" e "NOTEBOOK" contam juntos; marca vazia ou "N/A" fica fora.
- **Tipos de computador** (15.1, regra do dono): **CPU** (PC normal, grande; Desktop é a mesma coisa), **CPU Mini** (era Mini PC) e **All in One**. `padronizarTipo` em `tiposEquipamento.js` troca os outros nomes ao gravar, e `acertarTipos` corrige os antigos ao sincronizar (e três cadastros com o tipo errado, em `CORRECOES`, 15.2).
- **Janelas** (`Janela.jsx`, 15.7): fecham no X, ao clicar fora e no Esc. Formulário de cadastro não fecha ao clicar fora, para não perder o que foi digitado.
- **Status em botões** com a quantidade, já com a busca aplicada. Status sem nenhuma OS não aparece.
- Períodos dos rankings das OS: `limitesRanking` em `previsao.js`.

## Nova OS por voz (Versão 16.1, 01/01/2027)

- Botão **"Criar por voz"** na Nova OS, **só no computador** (`ehComputador`), no Chrome ou Edge. Gratuito e sem IA: usa a voz do próprio navegador (`src/utils/voz.js`). Não troque por serviço pago nem ponha chave no código: o repositório é público.
- Quatro perguntas obrigatórias (regra do dono): cliente, equipamento, orçamento ou Análise Técnica, e defeito. O resto é preenchido na tela da OS. Janela em `VozNovaOS.jsx`; o que entende as respostas fica em `src/utils/vozOS.js` (tipo ou marca nova: `FALAS` e `MARCAS`).
- **Nada é gravado sem clique:** a OS só é criada depois da conferência, e o cliente novo só com "Cadastrar e continuar" (telefone digitado).
- **Nunca adivinha:** só aceita o cliente direto se nome e sobrenome batem e não há outro parecido; senão mostra a lista. Resposta dúbia sobre a Análise Técnica pergunta de novo, porque tem taxa.
- Se o cliente já trouxe um aparelho do mesmo tipo, pergunta se é o mesmo. Com aparelho na garantia, avisa para usar "Completar na tela" e marcar o retorno.
- O áudio vai do navegador para o Google ou a Microsoft virar texto. O sistema não guarda áudio, e a senha do aparelho não é perguntada.

## Assistente de voz no topo (Versão 16.2, 02/01/2027)

- Botão **Assistente** no topo (ou **F2**), só no computador, gratuito e sem IA. Tela em `AssistenteVoz.jsx`; entendimento em `src/assistente/entender.js`.
- **Tudo o que ele sabe está em `src/assistente/fichas.js`. TODA FUNÇÃO OU TELA NOVA DO SISTEMA GANHA UMA FICHA LÁ** (pedido do dono: ele precisa conhecer o que for criado), com as frases em `scripts/testar-assistente.mjs`. Rode `node scripts/testar-assistente.mjs` antes de publicar. A ordem das fichas importa.
- **Etapa 1 (pronta):** consultar, abrir telas e começar a Nova OS por voz. Não grava nada. **Etapa 2:** preparar ações, sempre com clique para confirmar. **Etapa 3:** cupons, MEI e relatórios em detalhe.
- Usa as mesmas rotas das telas, para os números e as permissões baterem. A pessoa é a do login: não reconhece pela voz.
- **Dinheiro e telefone só na tela, nunca em voz alta** (pode ter cliente perto). Preço de venda pode ser falado.
- Período que ele não sabe calcular: diz que não sabe, nunca responde com outro. "Mês" é o mês da loja.
- **Variações da mesma pergunta** (16.5, pedido do dono): `src/assistente/variacoes.js` tem vários jeitos de pedir cada coisa. **Ficha nova: ponha uns 6 a 10 jeitos lá.** O teste confere todos, também com "me diz…", "você pode me dizer…". `preparar` tira esses enfeites da frase.
- **Frase que nenhuma ficha reconhece** (`aproximar`, em `entender.js`): compara com as variações. Só responde direto se todas as palavras são conhecidas naquele pedido e nenhum outro chega perto; senão mostra "Você quis dizer" com até 3 opções, escolhidas pelo número. Frase com "não" nunca responde direto por aqui. Não afrouxe: resposta errada é pior que pergunta.
- **Dados da empresa por voz** (16.6, ficha `empresa`): CNPJ, Pix, telefone, endereço e horário. **A chave Pix da loja é o CNPJ** (informado pelo dono). O número vem de Dados da Empresa, nunca do código. CNPJ ou Pix de outra pessoa ele não responde com o da loja.
- **Conversa em sequência** (16.7, pedido do dono, `src/assistente/conversa.js`): ele lembra do último assunto por 5 minutos, na memória da tela (não grava). "Releia", "mais devagar", "leia a lista", "qual o defeito?", "e a garantia dela?", "e da segunda?", "volta para a lista", "e no mês passado?". Se a pessoa clicar em outra OS, vale a que está na tela.
  - Pergunta sobre a OS: `TOPICOS` (como se fala) e `DETALHES` em `fichas.js` (o que mostra). **Campo novo na OS: ponha nos dois.** Ele lê o que está salvo, não o que está sendo digitado.
  - **Vale para qualquer resposta** (16.8): um dos valores ("e os custos?"), a lista ("e o segundo?", "quantos são?", "quais deles são da Maria?", "qual a mais antiga?"), outro dado da mesma ficha (`mesmaLinha`: "e o endereço?" depois do CNPJ, "e das peças?" depois do ranking) e o cliente ("ele está devendo?"). Ficha nova: devolva `valores` e `itens`, que isso já funciona, e ponha as sequências no teste (`roda`).
  - `seguir` só aceita a frase se não sobrar palavra desconhecida: "qual o defeito do notebook do João" é pedido novo, não da OS de antes.
  - Ao ler em voz alta (`leitura`), dinheiro, telefone, e-mail e endereço ficam só na tela. A senha do aparelho ele não mostra nem fala.
- **Tempos da OS** (16.8, tópico `tempo`): "quanto tempo a OS está aberta?", "há quantos dias está na loja?", "quanto tempo está nesse status?". Mostra a entrada, os dias corridos na loja e a mesma conta da Linha do tempo (só loja aberta, espera do cliente à parte).
- **"O cliente já foi avisado?"** (16.9, tópicos `aviso` e `aprovacao`): Finalizado usa o "Já avisei"; Orçamento e Aguardando cliente mostram a aprovação e o envio marcado em "Enviei o orçamento" (17.0); sem a marca, diz que não há envio marcado, e não que não foi enviado. Nunca responda "sim" sem registro. Depois de uma lista de OS, responde de cada uma (`os-avisos`).
- **Promessa de pagamento** (16.9, ficha `a-receber`): todas, vencidas, de hoje, de amanhã, desta semana ou sem data (`qualPromessa`). Valor só na tela e só para o Administrador.
- **Recebido por forma de pagamento** (16.9, ficha `formas`): Pix, dinheiro, crédito, débito ou todas, com os números de Relatórios (sem a Loja). "Quanto dinheiro entrou" é o total; "em dinheiro" é a forma. Forma nova em `PAGAMENTOS`: ponha em `formasFaladas`.
- **Número da OS falado** (16.8, `arrumarNumeroOS`): "OS 00 65", "zero zero 65", "nº 65" e "meia cinco" viram 65. Dígito falado um a um é juntado, não somado.
- **Só o nome do produto** (16.8, `produtoFalado`): se nenhuma ficha entendeu e todas as palavras estão num cadastro de Peças ou Loja, responde o produto. Sem um igual, mostra os parecidos dizendo que não é igual. "Chip iOS" é como o Chrome ouve "chip BIOS".
  - A busca fica em `src/assistente/pecas.js`: `procurar` (igual ao cadastro) e `parecidos` (pelo som, "quingston" = Kingston, ou nomes que valem um pelo outro, fone/headset e carregador/fonte, em `IGUAIS`). Parecido sempre sai como "não achei igual"; número nunca é aproximado (240 não é 480).
- **Fala até o fim** (16.8, `falar` em `voz.js`): o texto é falado em pedaços curtos (`pedacosDaFala`) e só termina quando o navegador para de falar. Não volte a cortar pelo relógio: comia o fim do CNPJ, e o Chrome para sozinho em falas de mais de 15 s.
- **Espera a pessoa falar** (16.8, `ouvir` em `voz.js`): a frase só acaba depois de 2 s de silêncio (3 s no defeito), e há 15 s para começar. O Chrome encerra sozinho antes disso; o sistema religa e junta os trechos. Vale também na Nova OS por voz.
- **Links que ele usa:** `?novo=1` abre o formulário em branco (`useAbrirNovo`), `/relatorios?tipo=mes` ou `?de=&ate=` gera o relatório. O resumo falado do relatório usa a mesma rota da tela.
- **Visual estilo Siri** (16.4, pedido do dono): `OrbeVoz.jsx` (esfera e luz colorida em volta da tela, só CSS). O resultado fica no **meio da tela**; quando ele abre uma tela (`abrir: true`), o painel desce para uma barra embaixo, para não cobrir. A luz também aparece na Nova OS por voz. Quem pede menos movimento no computador vê tudo parado. Não mede o volume da voz: pulsa a cada palavra reconhecida.
- **Treino ao vivo** (16.3): as frases que o dono falou, do jeito que o Chrome ouviu ("iOS 001" = "a OS 001"), estão no começo de `casos` no script de teste. Não tire. Imprimir: ele só abre a prévia (`/ordens/:id?abrir=cupom`, `etiqueta`, `os` ou `recibo`); quem imprime é a pessoa. A folha e o recibo abrem com um clique no aviso, porque o navegador bloqueia aba aberta pela voz. "Cupom fiscal": avisa que o sistema não emite (SEFAZ) e oferece o térmico ou o recibo.
- Só ouve depois do clique e para no silêncio. Não fica escutando a loja, porque o áudio vai para o Google ou a Microsoft. Conversas não são guardadas.

- **Atualizar a OS por voz** (17.0, pedido do dono: o técnico faz o levantamento depois da OS criada): "atualizar a OS 65" ou o botão "Atualizar por voz". Janela `VozAtualizarOS.jsx`, no canto, com a OS visível; o entendimento fica em `src/utils/vozAtualizar.js` e as frases em `scripts/testar-assistente.mjs`.
  - Preenche diagnóstico, solução, observação do aparelho (só a loja vê; o campo `observacoes` da OS não aparece na tela), problema relatado, status, peça ou serviço do cadastro, técnico, marca, modelo, cor e acessórios. **Nada é gravado sem "Salvar a OS"**. Finalizar e fechar abrem a confirmação de sempre.
  - Texto novo entra embaixo do antigo ("trocar tudo" substitui; "desfazer" volta o último). Texto sem o campo ("placa oxidada"): pergunta onde anotar. Peça sem estoque não é lançada.
  - Valores, custos, desconto e senha ficam de fora: só digitando.

### Treino ao vivo do assistente (processo aprovado pelo dono em 02/01/2027)

Quando o dono disser **"vamos treinar"**:
1. `npm run build` e, em segundo plano, `node scripts/treinar-assistente.mjs`. Ele abre o **Chrome do dono** em `localhost:4180`, já logado no banco de teste. O navegador de dentro do aplicativo do Claude **não serve**: bloqueia o microfone.
2. Confira no registro (o caminho aparece ao ligar) a linha `LOGIN #/` antes de dizer que está pronto.
3. O dono aperta F2, permite o microfone e fala do jeito dele, com a aba na frente. Só termina quando ele disser **"acabei"**.
4. Leia o registro: `OUVIU` traz o que o Chrome entendeu (e as alternativas); `RESPONDEU`, a resposta. Procure também as respostas **erradas**, não só os "Não entendi".
5. Ensine em `fichas.js` / `entender.js`, e ponha as frases **como o Chrome ouviu** em `casos` no script de teste, sem nome de cliente. Rode `node scripts/testar-assistente.mjs`.
6. Teste na tela como administrador e como técnico. Mostre ao dono o que mudou e peça o "pode publicar".
7. No fim, desligue o treino e **apague o registro**.

Para acompanhar ao vivo, avise a cada `RESPONDEU`: esperar 10 s de silêncio não funcionou, porque ele emenda uma frase na outra.

## Canceladas e filtro por status (Versão 12.1, 28/12/2026)

- Painel → "OS por Status" conta também as canceladas (antes ficavam escondidas).
- **Progresso no cartão** (12.4, `OSPorStatus.jsx`): no topo, a % de concluídas (Entregue + Sem reparo) sobre as OS **sem as canceladas** (13.1, regra do dono; retornos contam), que aparecem só com a quantidade; embaixo, uma barra por status na cor de `COR` (`OSCartao.jsx`). Só mostra 100% se todas estiverem concluídas.
- **Estoque em uma linha** (12.6, `LinhaEstoque.jsx`): no alto da coluna direita do Painel, no lugar do cartão "Estoque Crítico". "Em falta" = zerada ou negativa; "estoque baixo" = chegou no mínimo. Conta todas as peças, sem limite de 5.
- **Colunas alinhadas** (12.7): no computador, a coluna da direita dá a altura e "Ordens por Mês" acompanha, rolando por dentro (mínimo de 560 px). No celular a lista continua com 480 px.
- Relatórios → Resumo: filtro por status na lista do período, também clicando na "Distribuição por Status". Cancelada e Sem reparo mostram o motivo (`motivo_fim`, de `os_motivos`), que vai na planilha. Os totais do período não mudam com o filtro. Cancelada sem taxa paga conta no dia da **entrada** e mostra "—" no valor.

## Equipamento pronto: avisar o cliente (Versão 12.5, 29/12/2026)

Caso que originou: OS-2026-0050 (finalizada em outro mês da loja, ficava escondida e a atendente não sabia que era para avisar).
- `EquipamentoPronto.jsx`, no cartão "OS por Status" e no sino: OS **Finalizado de qualquer mês**. Rota `GET /ordens/prontas`; a situação (`avisar`, `avisado`, `lembrar`) sai de `src/utils/avisoRetirada.js`.
- **"Já avisei"** grava quem e quando na tabela `os_avisos_retirada` (uma linha por OS, rota `PUT`/`DELETE /ordens/:id/aviso-retirada`). Abrir o WhatsApp não marca sozinho.
- Volta a chamar atenção depois de 3 dias de **loja aberta** sem retirada (`DIAS_LEMBRAR`). O aviso só vale se foi dado depois da última vez que a OS ficou pronta.
- A mensagem do WhatsApp repete o horário da loja: se mudar `HORARIO` em `previsao.js`, mude também em `avisoRetirada.js`.

## Pendências

- **OS-2026-0020**: o pagamento está com data de antes da entrada. O dono corrige na própria OS, em "Corrigir datas" (10.8). Detalhes em `CLAUDE.local.md`.
- Os **feriados municipais de Parnaíba** não estão no modelo. Acrescente-os em `feriadosDoAno` quando o dono informar as datas.
