# 🍕 CONTEXTO DO PROJETO: leia isto primeiro

> **Para o Claude do próximo chat:** este arquivo resume tudo o que foi construído e decidido até 30/11/2026.
> Leia este arquivo inteiro. Depois leia o `README.md` (detalhes de uso) e o código antes de propor qualquer mudança.
> O conteúdo deste repositório é **exatamente o que está no ar**.

---

## 1. O que é

Sistema de pedidos online de uma pizzaria em **Salvador (DDD 71)**. O dono é o **Eduardo**.

Ele tem duas partes:

1. **Site do cliente** (`index.html`): o cliente recebe o link pelo WhatsApp, monta a pizza, finaliza, e o WhatsApp abre com o pedido pronto para enviar à pizzaria.
2. **Painel do administrador** (`admin.html`): pedidos em tempo real com som e cronômetro, cardápio, clientes, ajustes, e uma **área de custos** protegida por PIN (cadeado 🔒), com fichas técnicas, lucro, balanço, gramas e atualização de preços pela nota fiscal.

**Stack:**
- HTML, CSS e JavaScript puro (módulos ES), **sem build**.
- **Firebase**: Firestore e Authentication por e-mail e senha.
- SDK **10.12.2** pela CDN gstatic.
- **GitHub Pages** para hospedar.
- Tudo no **plano grátis**: Firebase Spark, sem cartão cadastrado.

## 2. Onde está cada coisa

| | |
|---|---|
| Site do cliente | https://pizzaria-pedidos.github.io |
| Link personalizado | `https://pizzaria-pedidos.github.io/?tel=5571999999999` (55 + DDD + número) |
| Painel | https://pizzaria-pedidos.github.io/admin.html |
| Repositório | https://github.com/pizzaria-pedidos/pizzaria-pedidos.github.io (organização `pizzaria-pedidos`, branch `main`, Pages na raiz) |
| Firebase | projeto `pizzaria-site-ad43a` (Firestore em São Paulo). Console: https://console.firebase.google.com/project/pizzaria-site-ad43a |
| Admin | UID `KRosnMXQ9nbvaw1U81HRKyUgF0i1`, que está escrito em `firestore.rules` (função `isAdmin`) |
| Domínios autorizados no Auth | `pizzaria-pedidos.github.io` e `magalhaeseduardo71.github.io` |
| Sistema antigo (separado, NÃO mexer) | `magalhaeseduardo71.github.io/pizzaria/`, projeto Firebase `pizzaria-pedidos-61780`, repositório `magalhaeseduardo71/pizzaria` |

**Regras do Firestore:** as do arquivo `firestore.rules` deste repositório estão **publicadas**. Se mudar o arquivo, o Eduardo precisa colar e publicar de novo no console. Mostre o arquivo inteiro num bloco de código e explique onde colar.

## 3. Arquivos

```
index.html        site do cliente
admin.html        painel (login, Pedidos, Cardápio, Clientes, Ajustes, área de custos)
css/style.css     estilos (tema quente; tema azul na área de custos; modo escuro automático)
js/firebase-config.js  config do Firebase + reexporta o Firestore (versão do SDK fica aqui e no import do Auth em admin.js)
js/utils.js       funções compartilhadas (formatação, horário da loja, regras de preço, código do pedido,
                  link do WhatsApp, mensagem "pedido pronto", tempo de espera, comprimir foto…)
js/cliente.js     lógica do site do cliente
js/admin.js       lógica do painel
js/custos.js      área de custos (fichas, ingredientes, nota fiscal, lucro, balanço, gramas, PIN)
js/notas.js       leitor do resumo da nota fiscal + sugestão de ingrediente (funções puras)
firestore.rules   regras de segurança (publicadas)
README.md         manual de uso completo (passo a passo de cada função)
CONTEXTO.md       este arquivo
testes/           testes automáticos (emulador Firebase + Playwright). Veja testes/LEIA-ME.md
```

⚠️ **Versão dos arquivos: hoje é `?v=52`.** Todo `<script>`, `<link>` e `import` usa `?v=N`, para o celular não misturar versão nova e antiga. **Ao mudar qualquer JS ou CSS**, troque para o próximo número (`?v=53`) **em todos os lugares**. Depois rode `python3 testes/versao.py 53` para os testes acompanharem. Para achar: `grep -rn "?v=" index.html admin.html js`.

## 4. Dados no Firestore

- `config/loja`: nome, logoUrl, whatsapp, endereco, horarios{dom..sab:{aberto,abre,fecha}}, fechadoManual, **fechadoAte** (ms; até quando vale o "Fechar agora"), **bairros**[{id,nome,taxa}], **entregaAtiva**, taxaEntrega, pedidoMinimo, **tempoEntrega/tempoRetirada** (texto livre), pagamentos[], chavePix, **pixNome**, **pixBanco**, **taxaCartao** (R$; 30/11/2026) (nome de quem recebe e banco, mostrados ao cliente com a chave), **msgProntoEntrega/msgProntoRetirada** (aceitam {nome} {codigo} {total}), regraPrecoPizza ('maior'), ocultarIndisponiveis, limiteRecorrente, limiteVip, diasSumido, **gruposSabor**[{id,nome,precos{tamanho:valor}}].
- `config/contador`: ultimoNumero (contador interno; o cliente vê o **código aleatório**).
- `categorias`, `produtos` (tipo 'pizza'|'simples', tamanho, fatias, maxSabores, fotoUrl, disponivel…), `sabores` (ingredientes = descrição, precos{tamanho}, **grupo**, fotoUrl), `bordas`, `adicionais`.
- `pedidos/{id}`: **💳 taxa do cartão NÃO tem campo próprio** (as regras `pedidoValido`/`hasOnly` recusariam): vai embutida em `total` = subtotal + taxaEntrega + taxa do cartão; `U.taxaCartaoDe(p)` (em `js/utils.js`) calcula de volta quando `pagamento === 'cartao'`. O ✏️ Editar pedido preserva a taxa; o Balanço mostra à parte, fora do lucro. **editado**{em, totalAntes (o total original, mesmo após várias edições), vezes} (✏️ Editar pedido, 30/11/2026: muda itens/subtotal/total, apaga `custosPedidos/{id}` para o Balanço recalcular e soma a diferença no `totalGasto` do cliente; preço da pizza preservado, só a diferença de borda/adicionais entra), itens[] (com cópia de nomes e preços), tipo, endereco{rua,numero,bairro,complemento,referencia, **bairroId?**, **foraDaLista?**}, pagamento, troco, subtotal, taxaEntrega, total, status, criadoEm, **origem** ('balcao' quando o dono registrou pelo 🏪 Pedido no balcão; ausente = cliente pelo link), **prontoEm, informadoEm, concluidoEm**, **ajuste**{recebido, desconto, motivo, em} (opcional, gravado pelo admin no 💸 Ajustar valor; `U.valorRecebido(p)` e `U.descontoAjuste(p)` em `js/utils.js`; o faturamento e o Balanço usam o recebido; itens e total ficam intactos).
- `clientes/{tel}`: nome, **apelido**, telefone, totalPedidos, totalGasto, primeiro/ultimoPedidoEm, ultimoEndereco, ultimosPedidos[].
  - **📱 Número corrigido (30/11/2026, `abrirCorrigirTel`/`corrigirTel` em `js/admin.js`):** o cadastro vai para `clientes/{telCerto}` (junta com um cadastro que já existia), todos os pedidos ganham `clienteTel` novo, `custos/contas` acompanha. Em `clientes/{telErrado}` fica só um **aviso** `{nome, telefone, totalPedidos:0, totalGasto:0, trocadoPara, trocadoEm}`, **sem `criadoEm`**. O painel esconde esses avisos da lista. No site (`js/cliente.js`): o aparelho que tinha o número errado salvo passa sozinho para o certo (`carregarDadosCliente`); o link `?tel=` errado leva ao certo; quem digita o número errado na entrada recebe "Confira o seu número" uma vez e, confirmando (`pz_tel_confirmado`), o primeiro pedido regrava o cadastro do zero (`registrarPedido` usa `set` sem `criadoEm`, que as regras aceitam). **Sem mudança nas regras.**
- `custos/fichas` (só admin): pinHash, massa{rende,itens}, base{itens}, sabores{id:{itens}}, bordas, adicionais, simples{produtoId:{qtd,preco,hist}}, tamanhos{ref,fator}, **ingredientes**{id:{nome,base:'kg'|'L'|'un',preco,emb,hist[{d,p,desc}],at}}, **apelidos**{assinatura→destino}, **lucroMinimo**. Os itens das fichas são `{id, ing, usa, meia?, terco?}`. `meia`/`terco` (só em sabores) = quantidade própria quando o sabor é ½ ou ⅓ da pizza (ex.: Portuguesa: usa 3 ovos, meia 2, terco 1); vazio ou ausente = divide sozinho (`qtdFrac` em `js/custos.js`). O antigo `fixo` (v20–v24) é convertido sozinho e removido.
- **Como `custos/fichas` é salvo (27/11/2026):** `BASE` = última versão da nuvem; `CU` = o que está na tela. `gravar()` grava **só as diferenças** com `updateDoc` + `FieldPath` (cada item de `ingredientes`, `sabores`, `bordas`, `adicionais`, `simples` e `apelidos` separado; o resto por chave). Um snapshot novo da nuvem vira a `BASE` e as alterações locais pendentes são reaplicadas por cima. Erro → "⚠️ Não salvou" e nova tentativa em 8 s; `beforeunload` avisa. **Nunca voltar a usar `setDoc(fichas, CU)` inteiro**: com o painel aberto no celular e no notebook, isso apagou o custo das bebidas e o preço da Calabresa/Frango em 26/11 (bateria de testes `sincronia`).
- `custos/contas` (só admin; 29/11/2026, módulo `js/contas.js`): `clientes{tel:{nome,taxa(%),ativa,desde(ms)}}` e `fechamentos{id:{tel,nome,pedidos[],linhas[],de,ate,qtd,vendaProdutos,entrega,subtotal,taxa,acrescimo,total,custo,lucro,fechadaEm,pago,pagoEm}}`. Nos pedidos: `naConta: true` (marcado sozinho pelo painel quando o cliente é de conta e o pedido é posterior a `desde`; `false` = o dono tirou e não é marcado de novo) e `contaFechamento: <id>` depois de fechar. **A flag de conta NÃO fica em `clientes/{tel}`**: as regras do cliente (`clienteCamposOk`, `hasOnly`) recusariam a próxima atualização do próprio cliente e o pedido dele falharia.
- `custosPedidos/{pedidoId}` (só admin): custo, venda e linhas gravados no momento do pedido.
- **Fotos** ficam como `data:image/jpeg;base64` dentro do próprio documento, reduzidas no navegador. Não usa Storage, porque o Storage exige o plano Blaze.

## 5. Como o cardápio está configurado (dados reais do Eduardo)

- Trabalha com **um tamanho só: Pizza Grande 35 cm, 8 fatias, até 3 sabores.** Em 26/11/2026 a Pizza Média **não existia mais** no banco (foi excluída, não só desligada). O código continua aceitando vários tamanhos, caso ele volte a vender outro.
- **Horário:** todos os dias, 18:00 às 23:00. Taxa única de entrega: R$ 5,00 (vale enquanto não houver bairros cadastrados).
- **Sabores (26/11):** Calabresa, Calabresa Acebolada, Mussarela, Frango c/ Catupiry, Milho, Baiana, Mista, Portuguesa, Atum, Atum c/ Catupiry, Bacon. **Com ficha de custo:** Calabresa, Calabresa Acebolada, Mussarela e Frango c/ Catupiry. Borda: Catupiry (R$ 7, com ficha "Catupiry Borda" 100 g).
- **Bebidas (26/11):** Antarctica 1L e Pepsi 1L (a Pepsi estava **desligada**). Nenhuma com custo do fardo preenchido.
- Os sabores ficam em **grupos de preço**: **Tradicionais** (~R$ 35) e **Especiais** (R$ 40 a 45). Pizza com vários sabores = preço do **sabor mais caro**.
- As bebidas ficam por **marca** no cardápio (ex.: "Pepsi 1L"; ele vai criar "Antártica 1L", "Coca-Cola…").
- A **embalagem** (pacote com 25 por R$ 28,99 = R$ 1,16 cada) pode ir na **Base** da área de custos.

## 6. Funcionalidades (resumo; detalhes no README)

**Cliente:**
- Entrada: WhatsApp + nome + **apelido opcional**. Nas próximas vezes entra direto, ou pelo link `?tel=`.
- Seção **"Nossos sabores"** com a descrição de cada sabor, separada por grupo.
- **Bebida dentro da tela da pizza** (25/11/2026): depois de Borda e Adicionais, a seção 🥤 Bebida lista os produtos simples das categorias com "bebida" no nome (função `bebidasParaPizza` em `js/cliente.js`). Cada bebida vira uma linha simples no carrinho. Botões **Adicionar** e **Adicionar e finalizar ➜** (`#mp-fin`), que abre o carrinho direto. A quantidade de pizzas não multiplica as bebidas. **Foto das bebidas:** preenche o quadro (`cover`), como nas pizzas. Mostrar a foto inteira com sobras brancas (`contain`) foi testado na v23 e o Eduardo **não gostou**: não refazer.
- Carrinho; entrega ou retirada (a entrega pode estar desligada no dia); Pix, Cartão ou Dinheiro com troco.
- **🏘️ Bairros** (26/11/2026): se houver bairros em `config/loja.bairros`, o cliente escolhe numa lista e a taxa entra sozinha (`taxa()`, `bairroEscolhido()`, `renderBairro()` em `js/cliente.js`). A última opção é **"❌ Meu bairro não está na lista"**: aparece "😕 Ainda não entregamos no seu bairro… Retirar no local ou falar com a gente no WhatsApp" (link sem pedido) e o finalizar fica **bloqueado** ("Não entregamos nesse bairro", em `estadoFinalizar`). **O Eduardo só entrega nos bairros da lista** (área limitada de Salvador): nunca deixar sair pedido de entrega para bairro fora dela. Com bairros cadastrados, o formulário de entrega é **só Bairro (lista) → Número da casa → Ponto de referência** (rua e complemento escondidos e gravados vazios; a mensagem sai "📍 Bairro, nº 10"); pedido do Eduardo em 26/11 (os "bairros" dele podem ser ruas/localidades, ex.: "Rua de João"). Sem bairros cadastrados: o formulário completo de antes, com o bairro digitado e a taxa única.
- **🕒 Horário:** a loja abre e fecha **sozinha** pelo horário do painel, sempre na **hora de Salvador (UTC−3)**, nunca no fuso do celular (`statusLoja` em `js/utils.js`). Fora do horário, o botão de finalizar fica bloqueado ("Loja fechada — abrimos hoje às 18h").
- Mensagem do WhatsApp:
  - começa com "🍕 *Código do seu pedido: K7Q2M9*" (6 caracteres, sem 0/O/1/I/L);
  - com pagamento **Pix**, traz logo abaixo do pagamento **"🏦 *Chave Pix:* <chave>"**, **"👤 *Nome:* <pixNome>"** e **"🏛️ *Banco:* <pixBanco>"** (os dois últimos se preenchidos em Ajustes) + "_Depois de pagar, mande o comprovante aqui._" (28/11/2026: antes a chave não ia na mensagem e um cliente ficou sem ela). A chave também aparece em destaque (`caixaPixHTML`, quadro verde com "📋 Copiar chave Pix") no carrinho e na tela "Pedido enviado". Chave do Eduardo em 28/11: telefone 71993695329;
  - termina com o **tempo de espera estimado**;
  - **NÃO** mostra "cliente novo / Nº pedido" (isso fica só no painel).

**Painel:**
- **Pedidos:**
  - cronômetro com **segundos** desde a chegada, que muda de cor pelo tempo de espera;
  - **um botão por vez**: ✅ Pedido pronto (para o cronômetro) → 📲 Informar cliente (abre o WhatsApp do cliente com a mensagem editável e conclui) → Avisar de novo;
  - "⋯ Mais opções" para mudar status ou cancelar;
  - 6 sons para escolher (vale por aparelho);
  - botões rápidos: abrir/fechar loja, entrega ligada/desligada, ⏱️ tempo de espera;
  - **"Fechar agora" vale só até a próxima abertura** do horário (`fechadoAte`, calculado por `U.fechadoAteAgora`). Ex.: fechou às 20h → abre sozinha amanhã às 18h; fechou às 17h (antes de abrir) → hoje não abre, amanhã às 18h abre. "Toque para reabrir" apaga a data. Um `fechadoManual: true` **sem** `fechadoAte` (versões antigas) continua fechado até reabrir no painel;
  - "Preparo médio" do dia.
- **Cardápio:** CRUD; **preço por grupo** de sabores; fotos da **galeria** (o painel reduz o tamanho sozinho).
- **👁️ Esconder valores** (28/11/2026): botão `#btn-olho` no título de Pedidos; `mascararValores()` troca todo "R$ 0,00" do `#v-pedidos` por "R$ •••" depois de cada `renderPedidos()`. Cuidado: a regex `RS` tem flag `g`; o teste de cada texto usa uma cópia **sem** `g` (com `g`, o `.test()` pulava o texto seguinte, e o Total de pedidos de entrega escapava; corrigido em 29/11). Guardado em `localStorage` (`pz_ocultar_valores`): **cada aparelho é independente**, como o Eduardo pediu.
- **Sabores grifados** (28/11/2026): `<mark class="sabor">` no card do pedido (`itensHTML`). O Eduardo achou o amarelo forte "grosseiro e colado": ficou **amarelo transparente** (rgba(255,212,59,.32); no escuro .22 com texto #ffe9a8), peso 700, `margin-right` 6px e linha 1.9. **Não voltar ao amarelo forte.**
- **Som sempre ligado** (28/11/2026, pedido dele: "não quero clicar em ativar"): o navegador exige um gesto, então o áudio é liberado no clique de "Entrar" e em qualquer `pointerdown`/`keydown`/`touchstart`; e o painel pede **permissão de notificação** (no login/no primeiro toque). Com ela, `notificarPedido()` mostra notificação do sistema (com o som do sistema) sempre que o áudio do navegador está bloqueado ou a aba está escondida/minimizada. A faixa `#ativar-som` só aparece se o áudio estiver bloqueado **e** sem notificação. No Edge do notebook dá para liberar de vez em `edge://settings/content/mediaAutoplay` → Permitir (passo a passo no README).
- **WhatsApp no PC** (28/11/2026): no computador (`NO_PC`, sem "Mobile" no navegador), os links do card usam `https://web.whatsapp.com/send?phone=…&text=…` com `target="whatsapp"` e **sem** `rel="noopener"` (senão o navegador não reaproveita a aba), para o WhatsApp Web abrir sempre na mesma aba. No celular continua `api.whatsapp.com` (abre o app). Funções `linkZap()` e `alvoZap()` em `js/admin.js`.
- **Faixa "ativar o som"**: some **só logo depois de um clique terminar** (`avisoSomDepoisDoToque`, sem cronômetro). Sumir no meio de um toque fazia a tela subir e o toque cair em outro botão. Deixá-la flutuando (`position: fixed`) foi testado em 29/11 e **não serve**: ela cobria botões do rodapé.
- **📒 Cliente de conta** (29/11/2026, pedido do Eduardo para revisar no dia seguinte): pedidos com `naConta` ficam **fora do faturamento** (tela Pedidos, stat "📒 Na conta") e **fora do Balanço do dia** (aviso à parte); entram no Balanço **no dia do fechamento** (venda = produtos + acréscimo; custo = soma dos `custosPedidos`; taxas de entrega à parte). Aba 🔒 → **🤝 Contas** (`renderContas`, `detalheConta`, `resumoConta`, `fecharConta` em `js/custos.js`): lista, conta em aberto, extrato (WhatsApp do cliente, com chave Pix), fechar, pago, desfazer. **Pontos em aberto para revisar:** a % é pedida com `prompt()` (simples); no site, o cliente de conta ainda escolhe uma forma de pagamento normal (talvez criar a opção "📒 Na conta" para ele); não há extrato em PDF, só texto do WhatsApp.
- **🗑️ Excluir pedido** (27/11/2026): em "⋯ Mais opções" do card (`confirmarExcluirPedido` em `js/admin.js`). Apaga `pedidos/{id}` e `custosPedidos/{id}`; se o cliente existe em `clientes`, tira o id de `ultimosPedidos` e, se o pedido não estava cancelado, desconta `totalPedidos` e `totalGasto`. Criado para apagar o pedido de teste "Chacal" (balcão, sem WhatsApp, 26/11), que o Eduardo vai excluir sozinho.
- **💸 Ajustar valor** (26/11/2026): em "⋯ Mais opções" do card do pedido. Grava `pedidos/{id}.ajuste` sem mexer nos itens e no total. O card mostra o total riscado e "💸 Recebido"; o faturamento e o Balanço usam o recebido. Criado para o pedido do Ramon de 25/11 (2 pizzas de R$ 42; uma saiu por R$ 23,76 → recebido R$ 65,76). O **Eduardo vai aplicar sozinho** nesse pedido.
- **🏪 Pedido no balcão** (27/11/2026): botão `#btn-balcao` na tela Pedidos abre `index.html?balcao=1` (nova aba). O site do cliente, com `BALCAO`, só libera se houver login do Firebase Auth **e** conseguir listar `clientes` (só o admin consegue); senão mostra "só funciona no aparelho logado no painel". Tela `#tela-balcao`: WhatsApp (opcional; se já cadastrado, preenche o nome) + nome. Faixa laranja `#faixa-balcao`. Carrinho/checkout em chaves separadas (`pz_carrinho_balcao`, `pz_checkout_balcao`); não toca em `pz_cliente`. Começa em retirada; o botão é "✅ Registrar pedido": grava pela mesma transação (`registrarPedido`) com `origem: 'balcao'`, status **novo** (toca o som no painel, decisão do Eduardo) e **não** abre o WhatsApp da pizzaria; a tela de sucesso tem "📲 Mandar resumo para o cliente" (WhatsApp do cliente) e "🏪 Novo pedido no balcão". **Fora do horário: deixa registrar com aviso** (decisão dele); o cliente comum continua bloqueado. **Sem número:** `clienteTel: ''`, sem cadastro em `clientes` (aceito pelo Eduardo); no painel aparece "(sem WhatsApp)", sem links de WhatsApp, e o botão depois de pronto é "🏁 Entregue ao cliente". As regras não mudaram: o admin já pode criar pedidos e clientes.
- **Dias desde o último pedido** (Clientes): contados pelo **calendário de Salvador** (`U.diasCalendario`, `U.textoDias`: hoje / ontem / 2d…), não por horas passadas (29/11/2026: "hoje" aparecia para pedido de ontem às 23h).
- **Clientes:** tabela ordenável; etiquetas Novo, Recorrente, VIP e Sumido; histórico; **apagar cliente** (com opção de apagar os pedidos).
- **Ajustes:** loja, horários, entrega e pagamento, **🏘️ bairros de entrega** (nome + taxa; adicionar, mudar e excluir salvam na hora, sem o botão Salvar), tempos de espera, mensagens do "pedido pronto", regras.

**Área de custos (🔒 cadeado + PIN):**
- **Balanço** do dia, com o custo gravado no momento de cada pedido.
- **📥 Nota fiscal:**
  - o Eduardo fotografa o cupom, manda ao app do Claude com o **pedido pronto** (botão "Copiar pedido para a IA") e cola o resumo;
  - o sistema lê linhas `* Produto: qtd × preço = total`;
  - calcula o preço por kg, L ou un (entende "1,5 kg", "500 g", "900 ml", "fardo com 12");
  - sugere o ingrediente mesmo com outra marca e **aprende** as escolhas;
  - na **conferência**, a quantidade vem na unidade da nota (ml/L, g/kg) e há aviso de variação estranha;
  - **Aplicar** mostra o impacto no custo e no lucro.
- **Fichas:**
  - **🧾 Ingredientes** é a lista única: preço por kg, L ou un, **histórico** (com ✕ para apagar um lançamento errado) e variação;
  - Massa, Base e tamanhos, Sabores, Bordas, Adicionais e Bebidas e outros.
- **Lucro**, com **alerta de lucro mínimo**, e **Gramas** (inteira, ½ e ⅓).
- **✏️ Quantidade diferente na metade e no terço** (26/11/2026): em Fichas → Sabores, botão em cada ingrediente que abre os campos "Na metade (½)" e "No terço (⅓)" (ex.: Portuguesa 3 / 2 / 1 ovos). Substituiu a caixinha "🥚 Quantidade fixa" (v20), que o Eduardo **não quis**: na prática a Portuguesa inteira precisa de mais de 1 ovo. **Não usar caixinhas de marcar** nas fichas. Funções em `js/custos.js`: `qtdFrac`, `recheioT(id, t, n)`, `baseT`, `bordaT`, `pizzaT`.

**Pedidos: ◀ data ▶ (09/12/2026):** `.data-nav` em `admin.html` com `#f-data-ant`, `#f-data-prox` (desligado em hoje: não vai para o futuro) e `#f-data-hoje` (só aparece fora de hoje); `mudarDia(n)` muda o `#f-data` e dispara o `change` de sempre (que já recarrega o dia). O calendário continua.

**🧴 Sachês (09/12/2026):** escolha obrigatória em cada pizza (o Eduardo viu desperdício: clientes jogavam fora). Fica no **item** do pedido: `it.sache = 'nenhum'|'maionese'|'ketchup'|'ambos'` (itens não são validados campo a campo nas regras, então **sem mudança nas regras**; pedidos antigos não têm). `U.SACHES` e `U.textoSache` em `js/utils.js`. Cliente: seção `#mp-grupo-sache` depois da Bebida (`S.m.sache`; botões bloqueados até escolher), chips no carrinho (`sacheCarrinhoHTML`, `data-ic-sache`), `estadoFinalizar` bloqueia pizza sem sachê, "Pedir de novo" repete. Painel: `mark.sache` no card. Testes: helper `escolherSache(pg)` em todas as baterias que montam pizza (escolhe "Sem sachê"); bateria nova `sache`.

**🧾 Imagens do cliente de conta (08/12/2026):** módulo novo `js/extrato-img.js` (importado por `admin.js` e `custos.js`): `gerarImagem(dados)` desenha num `<canvas>` (largura 900, altura conforme o conteúdo; mede e depois pinta) e devolve PNG; `mostrarImagem` abre a janela com 📤 compartilhar (`navigator.share` com arquivo, quando o aparelho deixa), ⬇️ baixar e 💬 abrir a conversa. **O design está todo em `TEMA` e nas funções de desenho**: o Eduardo disse que pode querer mudar. Comprovante (`enviarComprovante` em `admin.js`, botão `[data-comprovante]` nos pedidos `naConta`): cartão do pedido + "total da conta até agora" (consulta `pedidos` do cliente com `naConta == true`, sem `contaFechamento`). Extrato (`extratoImagem` em `custos.js`, botão `contaImg`): `compacto: true` = tabela, uma linha por pedido; conta fechada usa as `linhas` guardadas no fechamento. **O extrato em texto (📄/📋) foi tirado** a pedido do Eduardo (08/12/2026): só imagem; `C.textoExtrato` em `contas.js` ficou sem uso. O logo só entra se for `data:` (foto enviada pelo painel), para não travar o canvas.

**Sincronia das fichas (06/12/2026, correção):** em `diferencas`, as chaves de `MAPAS` agora são comparadas **sempre item por item**, mesmo quando a BASE (nuvem) ainda não tem a chave; antes caíam no ramo "chave inteira" e um aparelho cuja BASE não tinha `transporte` gravava `transporte = {}` por cima, apagando o gasto de R$ 36,03 (02/12) que o Eduardo tinha lançado. `_diferencas` é exportada só para o teste (bateria `transporte`, parte 7).

**Balanço (06/12/2026):** aviso "sem o custo gravado" lista os pedidos (nome + código), explica e tem `gravarFaltam` (grava só os que não têm `custosPedidos`; não mexe nos gravados, diferente de "Recalcular este dia"); card marcado `.cu-nao-gravado`. **Bug corrigido** em `gravarAutomatico`: o id ficava no `Set gravando` para sempre, então um pedido editado (✏️ apaga o custo) no mesmo dia nunca era regravado; agora sai do `gravando` depois de gravar. O Balanço também mostra as idas ao fornecedor do dia (`CU.transporte` com `d` = dia), só como histórico (não soma no custo do dia; o custo é o R$ por pizza).

**🪙 Troco (05/12/2026):** `U.trocoDe(p)` (em `js/utils.js`) = `p.troco` ("troco para", já gravado pelo site) − `U.valorRecebido(p)` (total, ou o valor do 💸 ajuste). Painel: `trocoHTML` no card ("🪙 Dar de troco: R$ x (paga com R$ y)"; negativo = aviso vermelho); carrinho: `trocoInfo()` em `#troco-info`; mensagem: "Dinheiro (troco para R$ 50,00 → troco de R$ 2,00)". Sem campo novo no pedido (nada muda nas regras).

**🚗 Transporte (04–05/12/2026), decisão do Eduardo: VALOR FIXO POR PIZZA.** Aba `transporte` em `js/custos.js`. `CU.transporteValor` = R$ por pizza (vazio = padrão **R$ 1,00**, `valorTr()`); `calcPedido` acrescenta `🚗 Transporte (R$ x por pizza)` (venda 0, custo = pizzas × valor), e o custo gravado em `custosPedidos` congela o valor do dia. Idas em `CU.transporte` `{id:{id, d, valor, obs, em}}` (em `MAPAS`). A aba mostra o **resumo mês a mês** (`carregarResumoTr`: lê `pedidos` e `custosPedidos` desde o mês da 1ª ida, no máximo 6 meses): gastou × separado nas pizzas (soma das linhas 🚗 gravadas) → "💰 Saiu do seu lucro" ou "✅ Sobrou", e a dica de quanto por pizza cobriria tudo. **Não voltar ao rateio pelos últimos 30 dias** (1ª versão, `?v=44`): com poucas vendas o valor por pizza ficava alto e distorcia o Balanço diário, que é como o Eduardo trabalha (ele faz o Balanço todo dia). Ele também pensou em tirar uma % fixa do lucro; ficou combinado que o valor fixo faz isso sozinho, e a tela mostra quanto saiu do lucro. Bateria de testes `transporte`.

**Balanço (03/12/2026):** custo e lucro em destaque, mesmo tamanho (`.cu-big-custo` vermelho `--erro`, `.cu-big-lucro` verde `--ok`, 1,7rem; antes o lucro era 1,9rem na cor primária e o custo era linha comum). Prejuízo usa a cor do custo.

**📈 Gráficos (02/12/2026):** aba `graficos` em `js/custos.js` (`carregarGraficos`, `graficoHTML`). Lê com `getDocs` (uma vez, sem ouvir) os `pedidos` e `custosPedidos` do período (7 ou 30 dias; "Por mês" lê tudo) e agrupa por dia/mês, com dia vazio = 0. Pizzas = soma de `qtd` dos itens `tipo: 'pizza'` dos não cancelados (inclusive 📒 conta); faturamento = `U.valorRecebido` sem os `C.foraDoDia`; lucro = venda − ajuste − custo (gravado ou `calcPedido`), **as mesmas contas do Balanço** (o teste confere); contas fechadas entram em `fechadaEm`. **Gráfico de LINHA só com as pizzas vendidas** (`graficoLinha`; o Eduardo achou 3 gráficos de barras, e depois 1 de barras com faturamento/lucro, grandes demais e pediu "só pizzas, em linha"): dia sem venda = 0, embaixo sigla + data (`QUA 02/12`; mês: `DEZ 2026`), dica ao tocar. **O SVG é desenhado na largura real do cartão** (`larguraGr()`, redesenha no `resize`), em vez de um desenho de 340 esticado: a letra fica sempre 7,5–8,5 px (o Eduardo achou a letra grande no computador) e numa tela larga cabem mais dias; número em cada ponto quando há ≥ 20 px por dia (senão só no maior e no último), datas a cada ~30 px. Cor `--gr-linha` (#257de0 / escuro #338ced, validadas). Faturamento e lucro ficam **só na tabela** "📋 Dia a dia" (sempre aberta, hoje em cima com marca azul, dias zerados apagados, linha Total). **👁️** da aba (`GR.ocultar`, localStorage `pz_ocultar_graficos`) troca todo R$ por "R$ •••" e redesenha sem buscar de novo (`desenharGraficos`). Clientes: `.conteudo` sem largura máxima quando a aba Clientes está aberta, nome quebra linha e fica parado (sticky) ao rolar a tabela para o lado. **Coluna 📝 Cadastro** em Clientes = `clientes.criadoEm` (gravado quando a pessoa põe número e nome na entrada do site, ou no 1º pedido se a entrada foi offline / pelo balcão); sem `criadoEm`, usa `primeiroPedidoEm`.

**🎄 Tema de Natal (30/11/2026):** `css/natal.css` + `js/natal.js`, ligados por **2 linhas** no `<head>` do `index.html` (marcadas com 🎄). O `natal.js` (script comum, sem `defer`, no `<head>`) põe a classe `natal` no `<html>` antes de a página aparecer; todo o CSS é `.natal …`. Só visual: nenhum ID, `name`, lógica ou mensagem do WhatsApp muda. Regras do Eduardo: **fotos e logo 100% originais** (o gorro é um `::before` do `.logo-img`, que sobrevive ao `innerHTML` do logo; o `img` ganha `border-radius: 50%` porque o `overflow` do círculo vira `visible`); "Seu pedido 🎅" e o 🎄/🎁 dos botões são `::after`/`::before` (o texto do `cliente.js` não muda); faixa do 1º destaque e "Destaques de Natal" reaplicados por `MutationObserver` no `#carrossel`. Neve num `<canvas>` fixo atrás de `#app`/`#tela-boasvindas` (azul-acinzentada no tema claro, branca no escuro); neve e pisca-pisca com `pointer-events: none` e desligados em `prefers-reduced-motion`. Fonte Lora via `@import` no `natal.css`. Feito na branch `tema-natal`; aprovado pelo Eduardo e publicado na `main` em 30/11/2026. Bateria de testes `natal`.

## 7. Decisões já tomadas (não refazer sem o Eduardo pedir)

- **Identidade do cliente = número do WhatsApp que envia a mensagem.** Não usar Google login, senha nem SMS por enquanto. Na fidelidade (futura), os pontos contam **só pelos pedidos concluídos pelo dono**, e o prêmio é liberado pelo dono. Não usar `totalPedidos`/`totalGasto` do cliente para prêmio, porque o próprio site do cliente escreve esses valores.
- **Links do WhatsApp por `api.whatsapp.com/send`** (função `U.linkWhats`), nunca `wa.me`, que estraga os emojis.
- **Nota fiscal pelo copiar e colar** (grátis). Ler a foto direto no site exigiria uma chave de IA paga e um servidor no plano Blaze: adiado.
- **Sem Firebase Storage** (exige Blaze): fotos reduzidas dentro do documento.
- Ao mudar as regras do Firestore, preferir mudanças que **não quebrem os pedidos** se o Eduardo demorar a publicar. Exemplo: o apelido é gravado de um jeito que não impede o pedido.
- **Nada de caixinhas de marcar nas fichas** de custo (ele não gostou da "Quantidade fixa").
- **Foto da bebida preenche o quadro** (`cover`); a versão "foto inteira com bordas brancas" foi rejeitada.
- **Horário fiel ao painel:** a loja abre e fecha sozinha; o "Fechar agora" não pode deixar a loja fechada para sempre.
- **Bairro fora da lista = não pede entrega.** (A primeira versão, que deixava mandar o pedido com ⚠️ para combinar a taxa, foi rejeitada: geraria pedido para bairro onde ele não entrega.)
- **Pedidos já feitos só mudam pelo dono, no painel.** Valor diferente do pedido (desconto, divergência) → 💸 Ajustar valor (itens intactos). Item esquecido/errado (ex.: borda que o cliente pagou mas não marcou) → ✏️ Editar pedido (30/11/2026, a pedido do Eduardo). O Claude não mexe em pedidos sozinho. Não tocar em "Recalcular este dia" do Balanço sem o Eduardo pedir.

## 8. Sobre o Eduardo (como trabalhar com ele)

- Fala **português do Brasil** e **não é programador**. Gosta de explicação **"mastigada"**: passo a passo numerado, link direto, o que clicar e o que preencher.
- Costuma mandar **prints** da tela, e isso ajuda muito.
- Às vezes escreve por voz, com erros de digitação. Interprete pela intenção e confirme quando for ambíguo.
- Antes de mudanças grandes, ele gosta de ver um **esboço resumido** e aprovar.
- No fim de cada mudança, ele espera:
  1. **testar**;
  2. **enviar ao GitHub** (commit + push na `main`);
  3. **atualizar o README**;
  4. **entregar um ZIP** do projeto.
- **Notebook dele (Windows 7):** a bateria da placa-mãe está fraca e a data e hora desregulam. Isso causa **"sem permissão no banco de dados"** no painel. A solução é sincronizar o relógio, com fuso **"(UTC-03:00) Salvador"** e não Brasília, porque o Windows 7 aplica horário de verão.
- Também roda **outras sessões do Claude pelo navegador**, que já mexeram no GitHub e no Firebase dele.
- Gosta de **testar sozinho** as novidades no painel (ex.: ele mesmo aplica o 💸 ajuste). Explique o passo a passo em vez de fazer por ele, quando ele pedir assim.
- **Acesso aos dados reais:** em 26/11/2026 ele passou o e-mail e a senha do painel para o Claude **ler** o banco (diagnóstico do Balanço), e disse que ia trocar a senha. **Nunca** gravar senha em arquivo ou no GitHub. Se precisar ver dados de novo, peça a ele. Só ler, e só alterar o banco se ele pedir explicitamente.

## 9. Pendências e próximos passos possíveis

- **Reabrir a loja uma vez no painel:** em 26/11 a loja estava com `fechadoManual: true` **sem data** (botão antigo). Até ele tocar em "toque para reabrir", ela não abre sozinha. Depois disso, o horário automático funciona.
- **Gramas conferidas em 26/11 (tabela do Eduardo):** Calabresa 120 g, Frango 110 g, Cebola 80 g (dividem na ½ e no ⅓); Molho 45 g e Muçarela 150 g na Base; Catupiry da borda 100 g. O Claude gravou Molho 40→45 e Frango 80→110 a pedido dele; o resto já estava assim. O recheio do sabor Mussarela (160 g, além dos 150 g da base) não estava na tabela e ficou como está.
- **Preencher de novo o que se perdeu em 26/11:** custo do fardo da Pepsi 1L e da Antarctica 1L (Fichas → Bebidas e outros) e o preço novo da Calabresa e do Frango (🧾 Ingredientes). O pedido do Chacal (balcão, 26/11) ficou com "sem custo" na Antarctica e "sem ficha" em Milho e Atum c/ Catupiry.
- **Cadastrar os bairros** de entrega em Ajustes → Entrega e pagamento.
- **💸 Ajuste do pedido do Ramon (25/11):** ele vai aplicar recebido R$ 65,76, motivo "divergência no pedido".
- **Fichas que faltam:** sabores Milho, Baiana, Mista, Portuguesa (com ovos 3 / 2 / 1 na metade e no terço), Atum, Atum c/ Catupiry e Bacon; custo do fardo da Antarctica 1L e da Pepsi 1L.
- **Conferir preços:** orégano a R$ 5/kg (provavelmente devia ser ~R$ 50/kg); existem "Catupiry" (R$ 12/kg) e "Catupiry Borda" (R$ 29,99/kg). Confirmar se são produtos diferentes.
- **Trocar a senha do painel** (ele passou a senha ao Claude em 26/11).
- Confirmar se os **emojis** chegam certos no WhatsApp desde a troca para `api.whatsapp.com`.
- Ideias combinadas para o futuro:
  - **fidelidade** (no modelo seguro do item 7);
  - botão **"Exportar dados"** (backup);
  - código por SMS, se um dia precisar de mais segurança.

## 10. Como testar (para quem for mexer no código)

Veja `testes/LEIA-ME.md`. Resumo:
- o emulador do Firestore e do Auth roda com as **regras reais**;
- o site é servido localmente;
- o Playwright faz o papel do cliente e do admin.

São 24 baterias e ~600 verificações. Todas passavam na versão `?v=52`. Na primeira bateria de uma máquina nova, os testes de segurança podem falhar porque o emulador liga antes do arquivo de regras existir. Rode de novo para confirmar. Rode-as antes e depois de qualquer mudança.
