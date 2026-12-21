# Estoque Omie — ferramenta paralela

Puxa da Omie tudo o que mexe no estoque, confere se as operações estão
coerentes com o que a documentação da API define e gera um painel HTML.

É **paralela ao sistema**: não usa o banco do Tecnoar, não grava nada e só
consulta a Omie. O cliente (`omie.mjs`) recusa qualquer método que não seja de
consulta. Um `IncluirAjusteEstoque` digitado aqui por engano não chega à Omie.

## Uso

```bash
cp ferramentas/omie-estoque/.env.exemplo ferramentas/omie-estoque/.env   # preencher as chaves
npm run omie:estoque                                   # últimos 12 meses
npm run omie:estoque -- --de 01/01/2026 --ate 30/10/2026
npm run omie:estoque -- --completar                    # busca de novo só o que falhou (ex.: bloqueio da Omie)
npm run omie:estoque -- --reauditar                    # refaz o painel da última coleta, sem consultar a Omie
npm run omie:estoque -- --demo                         # dados fictícios com erros plantados
```

O resultado fica em `ferramentas/omie-estoque/dados/<data-hora>/`:
`coleta.json` (cru, como a Omie devolveu) e `painel.html` (abre direto no
navegador, funciona offline). A pasta `dados/` fica fora do git: tem custos e
fornecedores.

A coleta respeita o limite da Omie: uma consulta a cada 400 ms e, quando a Omie
bloqueia ("Tente novamente em 300 segundos"), espera o tempo pedido. Um ano da
Tecnoar são ~5.500 consultas e cerca de 40 minutos, a maior parte na ficha de
cada produto. As fotos vêm com link assinado da Omie e expiram em ~7 dias:
para revê-las depois, colete de novo.

**Diferenças da documentação encontradas na conta real:** `nSaldo` é o físico
menos o reservado (a conciliação usa o físico); o `saldo` de cada movimento
segue a ordem de lançamento, não a data; NF de pedido gerado por OS baixa o
estoque pela OS (operação 01).

## O que é coletado

| Fonte | Método Omie | Para quê |
| --- | --- | --- |
| Locais | `estoque/local/ListarLocaisEstoque` | Posição e movimento por local |
| Produtos | `geral/produtos/ListarProdutos` | Cadastro, tipo do item, inativo |
| Posição na véspera e no fim | `estoque/consulta/ListarPosEstoque` | Saldo, físico, reservado, CMC, mínimo |
| Ficha de estoque e fotos | `estoque/resumo/ObterEstoqueProduto` | Por local: físico, reservado, disponível, previsões, última compra, imagens |
| Movimentações | `estoque/consulta/ListarMovimentoEstoque` | Kardex: cada entrada e saída, mês a mês |
| Ajustes | `estoque/ajuste/ListarAjusteEstoque` | Ajustes manuais, perdas, inventário |
| Saldo pendente | `estoque/consulta/ListarSaldoPendente` | Entradas/saídas previstas |
| Recebimentos de NF-e | `produtos/recebimentonfe/ListarRecebimentos` | Compras e se geraram entrada |
| NF-e emitidas | `produtos/nfconsultar/ListarNF` | Vendas e se geraram saída |
| Pedidos de compra | `produtos/pedidocompra/PesquisarPedCompra` | Pedido × recebido |
| Pedidos de venda | `produtos/pedido/ListarPedidos` | Faturamento, itens que não baixam |
| Ordens de serviço | `servicos/os/ListarOS` | Peças usadas em cada OS (ação EST, PED ou REM) |
| Ordens de produção | `produtos/op/ListarOrdemProducao` | OP concluída × entrada da peça × consumo |
| Estruturas | `geral/malha/ListarEstruturas` | Componentes de cada produto montado |

## O painel

Abre no **Raio-X**: a ponte do estoque em R$ (valor no início + cada tipo de
entrada − cada tipo de saída = valor hoje), separando o que tem documento do
que entrou ou saiu só por ajuste; a conferência documento × estoque (compras,
vendas, NF canceladas, OS, ordens de produção); para que cada ajuste foi usado,
lido da observação (garantia, uso interno, venda, peça de OS, inventário…); e
onde agir primeiro. A aba **Onde está o gap** detalha o que o inventário
corrigiu, produto a produto, e por que cada produto ficou negativo.

A aba **Produtos** abre na lista de **produtos**, com foto, saldo e valor, e um selo: Correto,
Atenção ou Problema. Cada produto abre a ficha como está na Omie (fotos, todos
os campos do cadastro, estoque por local, histórico) e responde duas perguntas:

- **Cadastro:** foi bem alimentado? (NCM, tipo do item, preço, EAN, foto, família, mínimo)
- **Uso do estoque:** foi movimentado do jeito certo? (saldo fecha, compra entrou
  pelo recebimento, venda baixou, nada mantido na mão por ajuste)

Cada alerta vem com **como resolver** na Omie. A aba **Operação** tem o
resumo de entradas e saídas e os problemas de documentos (NF, recebimento,
pedido) que não são de um produto só.

## O que é auditado

A lista completa, com o porquê de cada regra e como resolver, está em
`auditar.mjs` (`REGRAS` e `RESOLVER`). Em resumo:

- **Conciliação:** saldo da véspera + entradas − saídas = saldo final, por
  produto e local. É a prova de que o kardex explica o saldo.
- **Saldo corrido:** o campo `saldo` de cada movimento, dia a dia.
- **Operação × sentido:** venda tem que ser saída, compra tem que ser entrada
  (códigos de `operacao` da documentação), invertendo no cancelamento.
- **Documento × movimento:** recebimento concluído gerou entrada? NF de saída
  gerou baixa? NF cancelada foi estornada?
- **Cadastro e posição:** saldo negativo, saldo sem custo (CMC zero), reservado
  maior que o físico, inativo com saldo, abaixo do mínimo, estoque parado.
- **Ajustes:** entrada sem valor (derruba o CMC), ajustes repetidos no mesmo
  produto, ajustes sem observação.

Regras que cruzam documento com movimento dependem dos ids de ligação que a
Omie preenche (`idRecebimento`, `idDoc`, `idPedido`). Se menos de 20% casarem,
a regra é suspensa e vira um aviso único, em vez de centenas de alarmes falsos.

## Arquivos

- `conciliar.mjs` — documento × estoque, uso dos ajustes e ponte do estoque.

- `omie.mjs` — cliente somente leitura, paginação, limite de chamadas.
- `coletar.mjs` — o que buscar e em que ordem.
- `auditar.mjs` — regras e indicadores (não consulta nada).
- `painel.mjs` — gera o HTML.
- `demo.mjs` — coleta fictícia; cada erro plantado deve aparecer no painel.
- `estoque.mjs` — linha de comando.
