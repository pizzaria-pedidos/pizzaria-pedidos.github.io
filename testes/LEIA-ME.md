# Testes automáticos

São testes "de ponta a ponta":
- o **emulador do Firebase** (Firestore e Auth) roda com as **regras reais** do `firestore.rules`;
- o site é servido localmente;
- o **Playwright** abre o site como cliente (celular) e como admin.

O Firebase de verdade **não é usado**.

## Preparar (uma vez)
Precisa de Node 18+, Java 11+ (para o emulador), Python 3 e Playwright com Chromium.

```bash
cd testes
npm install                                   # firebase@10.12.2 (SDK servido no lugar da CDN) + firebase-tools
npx firebase setup:emulators:firestore        # baixa o emulador
```

O Playwright precisa estar instalado. Se ele não estiver no `node_modules` desta pasta, aponte o caminho:

```bash
export PLAYWRIGHT=/caminho/para/node_modules/playwright
```

## Rodar
```bash
bash testes/rodar.sh original custos v4-novas grupos apagar fotos tempo som pronto nota ovo bebida ajuste bairros balcao sincronia painel conta editar cartao natal graficos transporte sache
```

Cada bateria roda com o banco limpo e mostra `RESULTADO: N ok, 0 falha(s)`. As falhas aparecem com ✘. Detalhes ficam em `testes/out-<bateria>.txt`, e as capturas de tela em `testes/shots-*/`.

| Bateria | O que cobre |
|---|---|
| original | pedido completo do cliente → WhatsApp, painel em tempo real, clientes, regras de segurança |
| custos | cadeado/PIN, importar fichas antigas, fichas, balanço automático, lucro, gramas |
| v4-novas | apelido, ligar/desligar entrega, esconder produto desligado, sabores só com Grande |
| grupos | preço por grupo (Tradicionais/Especiais), "Nossos sabores" com descrição |
| apagar | apagar cliente (com e sem pedidos) |
| fotos | foto da galeria (reduzida) em produto, sabor e logo |
| tempo | tempo de espera no fim da mensagem |
| som | 6 sons, cronômetro com cores |
| pronto | cronômetro com segundos → Pedido pronto → Informar cliente (WhatsApp com mensagem) |
| bebida | bebidas dentro da tela da pizza, botão "Adicionar e finalizar", mensagem e pedido gravado |
| ovo | quantidade própria na metade e no terço (ex.: ovos da Portuguesa 3 / 2 / 1); custo do pedido, gramas |
| bairros | bairros de entrega com taxa automática, "bairro fora da lista" bloqueia a entrega, horário de Salvador, "Fechar agora" até a próxima abertura |
| conta | 🧾 comprovante e extrato em imagem (PNG, baixar, conversa) e 📒 cliente de conta: fora do faturamento/balanço do dia, conta em aberto com custo/lucro/acréscimo, extrato, fechar, pago, desfazer |
| editar | ✏️ editar pedido (borda esquecida, item, obs.; total, cliente e custo acompanham), 📱 corrigir número do cliente (pedidos, cadastro, celular do cliente se corrige sozinho, dono do número errado continua conseguindo pedir) e grifos de borda/observação |
| cartao | 🪙 troco calculado (carrinho, mensagem, painel, acompanha a edição) e 💳 taxa do cartão: campo em Ajustes, aviso e total no carrinho, mensagem do WhatsApp, card do painel, editar pedido mantém a taxa, Pix sem taxa, taxa vazia = sem aviso |
| natal | 🎄 tema de Natal em 390 px, claro e escuro: enfeites nas 3 telas, nada duplica ao redesenhar, logo e fotos sem filtro, pisca-pisca não cobre o ← Voltar, mensagem do WhatsApp sem enfeite, sem o natal.js o site volta ao normal |
| graficos | 📈 gráfico de linha só com as pizzas (sigla + data, dia sem venda = 0, linha azul), tabela dia a dia com total, 👁️ esconde R$, pedidos antigos (ontem, 10 e 40 dias) somados em 7/30 dias e por mês, cancelado fora, dica ao tocar na barra, lucro de hoje = Balanço; 📝 coluna Cadastro em Clientes (cliente novo sem pedido, antigo, sem data → 1º pedido), ordenar, ficha do cliente |
| transporte | 🚗 transporte com valor fixo por pizza (padrão R$ 1,00): registrar ida (validação, Enter, observação), resumo do mês (gastou × separado, "saiu do lucro" / "sobrou", dica), custo gravado do pedido, Balanço do dia sem distorcer, mudar o valor (vale para os próximos), mês anterior na tabela, apagar gasto |
| sache | 🧴 sachês obrigatórios na pizza: ordem da tela, 4 opções, bloqueia sem escolher, carrinho mostra e troca, mensagem do WhatsApp, pedido gravado, painel, "Sem sachê", carrinho antigo sem sachê não finaliza |
| painel | 👁️ esconder valores (por aparelho), sabores grifados, WhatsApp Web na mesma aba no PC, nome e banco do Pix |
| sincronia | custos salvos com o painel aberto em dois aparelhos (um não apaga o do outro), indicador "✓ Tudo salvo", sem internet |
| balcao | 🏪 pedido no balcão: só com o login do painel, cliente com/sem WhatsApp, cadastro, fora do horário |
| ajuste | 💸 Ajustar valor do pedido: pedido original intacto, faturamento e Balanço com o valor recebido |
| nota | lista única de ingredientes, nota fiscal real de 15/11/2026, ml/L, histórico, lucro mínimo, bebidas |

## Versão dos arquivos
Os testes importam `/js/firebase-config.js?v=N`, e esse N precisa ser **o mesmo** do site. Depois de subir a versão do site (ex.: `?v=20`), rode:

```bash
python3 testes/versao.py 20
```
