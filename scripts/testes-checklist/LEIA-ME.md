# Backtests do Checklist

Reconstrói o banco da Tecnoar aplicando o **histórico de produção inteiro**
(`supabase/historico-producao/`, o mesmo SQL que rodou no banco do cliente)
mais as migrações ainda pendentes, num PostgreSQL de verdade (PGlite, em
memória), e exercita os fluxos de ponta a ponta.

```bash
cd scripts/testes-checklist && npm install
cd ../..
npm run test:checklist     # a suíte
npm run test:modulos       # Tarefas da equipe e Atendimento (banco e funções)
npm run test:pendentes     # só: as migrações pendentes aplicam sobre produção?
npm test                   # Checklist + SOS
```

## Por que não dá para testar isso na suíte do SOS

`scripts/testes-sos/` deriva o esqueleto das **tabelas** de
`src/tipos/supabase.ts` e aplica só as migrações do SOS. As **funções** do
Checklist (recepção, OS, checklist, pátio, garantias, peças, financeiro) não
existem naquele esqueleto — só no histórico. Daí a reconstrução completa aqui.

## O que a suíte cobre

| Bloco | O que verifica |
| --- | --- |
| Integridade | Histórico aplica do zero; toda tabela com RLS; toda função `security definer` com `search_path` fixo; rotinas agendadas |
| Permissões | Recurso e ação que o código exige existem no banco; admin x perfil vazio; concessão por perfil |
| Recepção | Cadastro na hora sem duplicar; prontuário do veículo; km que não retrocede |
| OS | Abertura, totais somados pelos itens, coluna gerada que não aceita valor à mão |
| Checklist | Itens copiados da versão vigente; versão nova não mexe em checklist aberto; progresso; obrigatório; reabrir |
| Estoque | Movimento e saldo; saída além do saldo; item crítico nos indicadores |
| Pátio e saída | Pendências antes de liberar; faturamento parcelado com centavos fechando; garantia do checklist final; repetir a saída não duplica; entrada encerrada |
| Indicadores | Gestão, vendas, CRM, performance, alertas; sem permissão não respondem; anônimo não executa |
| Exclusão | Prévia; recusa sem permissão mantendo o registro; exclusão com rastro na auditoria |
| RLS na prática | No papel `authenticated`: sem permissão não lê nem escreve; anônimo não lê nada |

## Verificadores soltos

| Script | Para que serve |
| --- | --- |
| `_pendentes.mjs` | Aplica cada migração pendente sobre produção e relata **todas** as que falham, instrução por instrução |
| `_permissoes.mjs` | Cruza `pode('recurso','acao')` do código com `recursos` do banco |
| `_ambiguidades.mjs` | Varre funções `returns table` em busca de referência não qualificada a nome de coluna de retorno (a classe de bug encontrada em `garantir_cliente_e_veiculo` e `registrar_saida_patio`) |
| `_mapa.mjs` | Funções com assinatura e tabelas com RLS. `--tabelas` inclui a lista |
| `_colunas.mjs` | Colunas de uma tabela, com as obrigatórias e os enums |
| `_politicas.mjs` | Políticas de RLS de uma tabela, como o Postgres as guarda |
| `_inspecionar.mjs` | O que existe no banco **só do histórico** — para saber se uma migração está pendente de verdade |

## Bugs de produção que esta suíte encontrou

| Onde | Defeito | Consequência | Correção |
| --- | --- | --- | --- |
| `recursos` | Recurso `financeiro` nunca cadastrado, e a tela exige `pode('financeiro', …)` | Permissão impossível de conceder (chave estrangeira); Financeiro só abria para administrador | `20261003_financeiro_recurso_de_permissao.sql` |
| `garantir_cliente_e_veiculo` | `cliente_id` ambíguo (coluna de retorno × coluna da tabela) | Iniciar checklist digitando placa já cadastrada falhava com erro de banco | `20261004_garantir_cliente_veiculo_sem_ambiguidade.sql` |
| `registrar_saida_patio` | `saida_em` ambíguo **e** `situacao = 'concluida'` fora do enum | Saída do veículo falhava sempre que a OS vinha de uma entrada do pátio — o fluxo normal | `20261005_saida_patio_sem_ambiguidade.sql` |
| `supabase/migrations/20260902_financeiro.sql` | `insert into recursos (chave, nome, descricao)` — a coluna não existe | A migração não aplicava | corrigida no próprio arquivo (nunca tinha sido aplicada) |

Os backtests do SOS (`npm run test:sos`) encontraram outros dois, do mesmo tipo
— promessa que não correspondia ao estado real:

| Onde | Defeito | Consequência | Correção |
| --- | --- | --- | --- |
| `sos_adicionar_item`, `sos_os_adicionar_item` | Disponibilidade lida sem trava e item inserido depois | Dois mecânicos reservavam a mesma última peça, os dois recebendo "reservado" | `20261006_sos_reserva_atomica.sql` |
| `sos_itens_orcamento` + trava de início de serviço | Mudança de item marcava o orçamento como desatualizado, mas `orcamento_status` seguia `aprovado` — e era só esse campo que a trava olhava | Aprovação de R$ 500 autorizava escopo de R$ 1.500 | `20261007_sos_orcamento_versionado.sql` |

## Limites conhecidos

- **PGlite não tem `pg_net` nem `pg_cron`.** O andaime substitui os dois:
  `net.http_post` grava em `net.chamadas` (dá para conferir o que o banco
  tentou enviar) e `cron.schedule` registra em `cron.job`. O `create extension`
  é neutralizado na leitura do arquivo, não editando o histórico.
- **RLS exige trocar de papel.** No PGlite a consulta roda como dono das
  tabelas, e o Postgres ignora a RLS para o dono (as tabelas não têm `force row
  level security`). Teste de isolamento precisa de `set role authenticated` —
  é o que `fazerComoPapel` faz. Sem isso o teste lê tudo e não prova nada.
- O andaime não reproduz gatilhos e restrições que só existem no Supabase real
  (confirmação de e-mail, políticas de storage). Depois de aplicar uma migração
  em produção, vale um ensaio de ponta a ponta no banco real dentro de um bloco
  que se desfaz.
